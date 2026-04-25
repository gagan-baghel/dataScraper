const { chromium } = require('playwright');
const { USER_AGENT } = require('../config');
const { normalizeModelName } = require('../cleaner/normalize');
const { validateRecord, validateUrl } = require('../validator/recordValidator');
const { logger } = require('../utils/logger');
const { buildValuationFetchUrl, getPathname, normalizeUrl } = require('../utils/url');

const CONDITION_ORDER = ['Brand New', 'As New', 'Working', 'Dead'];
const CONDITION_ALIASES = {
  'brand new': 'Brand New',
  'as new': 'As New',
  'working': 'Working',
  'as working': 'Working',
  'dead': 'Dead',
  'as dead': 'Dead',
};
const BLOCKED_RESOURCE_TYPES = new Set(['font', 'image', 'media', 'stylesheet']);
const BLOCKED_URL_PATTERNS = [
  /google-analytics/i,
  /googletagmanager/i,
  /googleadservices/i,
  /doubleclick\.net/i,
  /trustpilot/i,
  /clarity\.ms/i,
];
const DEFAULT_VARIANT = 'Base';

function parsePrice(value) {
  if (!value) {
    return null;
  }

  const cleaned = String(value).replace(/[^0-9.]/g, '');
  if (!cleaned) {
    return null;
  }

  const numeric = Number.parseFloat(cleaned);
  return Number.isFinite(numeric) ? numeric : null;
}

function normalizeCondition(value) {
  if (!value) {
    return null;
  }

  const normalized = String(value)
    .replace(/^criteria for /i, '')
    .replace(/^you selected:\s*/i, '')
    .replace(/\s+condition$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  return CONDITION_ALIASES[normalized] || null;
}

function normalizeText(value) {
  return String(value || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseModifierDelta(modifier) {
  if (!modifier) {
    return null;
  }

  if (modifier.kind === 'fault') {
    const numeric = Number.parseFloat(String(modifier.rawValue || '').replace(/[^0-9.]/g, ''));
    return Number.isFinite(numeric) ? -numeric : null;
  }

  if (modifier.kind === 'bonus') {
    const matched = normalizeText(modifier.label).match(/(?:A\$|\$)\s*([0-9]+(?:\.[0-9]+)?)/i);
    if (!matched) {
      return null;
    }

    const numeric = Number.parseFloat(matched[1]);
    return Number.isFinite(numeric) ? numeric : null;
  }

  return null;
}

function buildVariantLabel(modifier) {
  if (!modifier || !modifier.label) {
    return DEFAULT_VARIANT;
  }

  const prefix = modifier.kind === 'bonus' ? 'Bonus' : 'Fault';
  return `${prefix}: ${normalizeText(modifier.label)}`;
}

function buildVariantRecords(baseRecord, modifiers = []) {
  const records = [{ ...baseRecord, variant: DEFAULT_VARIANT }];
  const warnings = [];
  const seenVariants = new Set([DEFAULT_VARIANT]);
  const relevantModifiers = modifiers.filter((modifier) => {
    if (baseRecord.condition === 'As New') {
      return modifier.kind === 'bonus';
    }

    if (baseRecord.condition === 'Working') {
      return modifier.kind === 'fault';
    }

    return false;
  });

  for (const modifier of relevantModifiers) {
    const delta = parseModifierDelta(modifier);
    const variant = buildVariantLabel(modifier);

    if (!Number.isFinite(delta)) {
      warnings.push({
        type: 'invalid-modifier-delta',
        condition: baseRecord.condition,
        modifier: normalizeText(modifier.label),
        message: 'Visible price modifier did not expose a numeric adjustment.',
      });
      continue;
    }

    if (seenVariants.has(variant)) {
      continue;
    }

    seenVariants.add(variant);
    records.push({
      ...baseRecord,
      price: Math.max(0, Number((baseRecord.price + delta).toFixed(2))),
      variant,
    });
  }

  return {
    records,
    warnings,
  };
}

function parseConditionFromCardSource(sourceUrl) {
  if (!sourceUrl) {
    return null;
  }

  const decoded = decodeURIComponent(sourceUrl).toLowerCase();
  if (decoded.includes('brand new')) {
    return 'Brand New';
  }

  if (decoded.includes('as new')) {
    return 'As New';
  }

  if (decoded.includes('working')) {
    return 'Working';
  }

  if (decoded.includes('dead')) {
    return 'Dead';
  }

  return null;
}

function uniqueUrls(url) {
  return [...new Set([normalizeUrl(url), buildValuationFetchUrl(url)].filter(Boolean))];
}

async function launchBrowser() {
  try {
    return await chromium.launch({
      channel: 'chrome',
      headless: true,
    });
  } catch (error) {
    logger.warn('Chrome channel launch failed, falling back to bundled Chromium', {
      message: error.message,
    });
    try {
      return await chromium.launch({
        headless: true,
      });
    } catch (fallbackError) {
      throw new Error(
        [
          'Unable to launch a Playwright browser.',
          'Run `npx playwright install chromium` or provide a working local Chrome/Chromium runtime.',
          fallbackError.message,
        ].join(' '),
      );
    }
  }
}

async function createContext(browser) {
  const context = await browser.newContext({
    userAgent: USER_AGENT,
    viewport: {
      width: 1440,
      height: 1600,
    },
  });

  await context.route('**/*', (route) => {
    const request = route.request();

    if (BLOCKED_RESOURCE_TYPES.has(request.resourceType())) {
      return route.abort();
    }

    if (BLOCKED_URL_PATTERNS.some((pattern) => pattern.test(request.url()))) {
      return route.abort();
    }

    return route.continue();
  });

  return context;
}

async function navigateToCandidatePage(page, candidateUrl) {
  const attempts = uniqueUrls(candidateUrl);
  let lastResolvedUrl = null;

  for (const targetUrl of attempts) {
    await page.goto(targetUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    await Promise.race([
      page.waitForSelector('.condition-card', { timeout: 2500 }),
      page.waitForSelector('.device-info-section', { timeout: 2500 }),
      page.waitForTimeout(250),
    ]).catch(() => {});

    lastResolvedUrl = page.url();

    const ready = await page.evaluate(() => {
      return Boolean(document.querySelector('.condition-card')) &&
        Boolean(document.querySelector('.device-info-section'));
    });

    if (ready) {
      return {
        hasValuationUi: true,
        resolvedUrl: lastResolvedUrl,
      };
    }
  }

  return {
    hasValuationUi: false,
    resolvedUrl: lastResolvedUrl || candidateUrl,
  };
}

async function extractSelectorUrls(page, sourceUrl) {
  const currentPathname = getPathname(sourceUrl);
  if (!currentPathname) {
    return [];
  }

  const hrefs = await page.evaluate(() => {
    return [...document.querySelectorAll('a[href]')]
      .map((anchor) => anchor.getAttribute('href'))
      .filter(Boolean);
  });

  return [...new Set(
    hrefs
      .map((href) => normalizeUrl(href))
      .filter(Boolean)
      .filter((href) => {
        const pathname = getPathname(href);
        return pathname && pathname.startsWith(`${currentPathname}/`);
      }),
  )];
}

async function readConditionState(page) {
  return page.evaluate(() => {
    function normalizeDomText(value) {
      return String(value || '')
        .replace(/\u00a0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function isVisible(node) {
      if (!node) {
        return false;
      }

      const style = window.getComputedStyle(node);
      return style.display !== 'none' && style.visibility !== 'hidden' && node.getClientRects().length > 0;
    }

    function getModifierPresentationNode(input) {
      const candidates = [
        input.closest('label'),
        input.parentElement,
        input.nextElementSibling,
        input.parentElement?.nextElementSibling,
      ];

      return candidates.find((candidate) => {
        return candidate && isVisible(candidate) && normalizeDomText(candidate.textContent).length > 0;
      }) || null;
    }

    const modifierMap = new Map();
    for (const input of [...document.querySelectorAll('input[type="checkbox"]')]) {
      if (!['btry_health_90', 'mmcheckbox'].includes(input.name)) {
        continue;
      }

      const presentationNode = getModifierPresentationNode(input);
      if (!presentationNode) {
        continue;
      }

      const label = normalizeDomText(presentationNode.textContent);
      if (!label) {
        continue;
      }

      const kind = input.name === 'btry_health_90' ? 'bonus' : 'fault';
      modifierMap.set(`${kind}::${label}`, {
        kind,
        label,
        rawValue: input.getAttribute('value') || null,
      });
    }

    const heading =
      document.querySelector('.criteria-section .criteria-heading')?.textContent ||
      document.querySelector('.device-info-section .selected-condition')?.textContent ||
      null;
    const selectedText = document.querySelector('.device-info-section .selected-condition')?.textContent || null;
    const priceText = document.querySelector('.device-info-section .selection-price .price')?.textContent || null;
    const infoText = document.querySelector('.device-info-section')?.innerText || null;

    return {
      heading,
      infoText,
      modifiers: [...modifierMap.values()],
      priceText,
      selectedText,
    };
  });
}

async function clickConditionCard(page, cardIndex, previousText) {
  await page.locator('.condition-card').nth(cardIndex).click();
  await page.waitForFunction((previous) => {
    const infoText = document.querySelector('.device-info-section')?.innerText || '';
    const normalized = infoText.replace(/\s+/g, ' ').trim();
    return Boolean(normalized) && normalized !== previous;
  }, previousText.replace(/\s+/g, ' ').trim(), { timeout: 1500 }).catch(() => {});
}

async function extractRowsFromPage(page, sourceUrl) {
  const pageState = await page.evaluate(() => {
    const model = document.querySelector('h1')?.textContent || null;
    const canonicalUrl = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || location.href;
    const cards = [...document.querySelectorAll('.condition-card')].map((card, index) => ({
      index,
      imgSrc: card.querySelector('img')?.getAttribute('src') || null,
    }));

    return {
      canonicalUrl,
      cards,
      model,
    };
  });

  const url = pageState.canonicalUrl || sourceUrl;
  const model = normalizeModelName(pageState.model, url);
  const rows = [];
  const warnings = [];

  if (!model) {
    warnings.push({
      type: 'missing-model',
      message: 'Visible pricing section loaded without a model heading.',
    });
    return { rows, url, warnings };
  }

  if (!validateUrl(url)) {
    warnings.push({
      type: 'invalid-url',
      message: 'Visible pricing section produced an invalid canonical URL.',
      url,
    });
    return { rows, url, warnings };
  }

  for (const card of pageState.cards) {
    const expectedCondition = parseConditionFromCardSource(card.imgSrc);
    let previousText = await page.locator('.device-info-section').first().innerText().catch(() => '');
    await clickConditionCard(page, card.index, previousText);

    let state = await readConditionState(page);
    let condition = normalizeCondition(state.heading || state.selectedText);

    if (expectedCondition && condition !== expectedCondition) {
      previousText = state.infoText || previousText;
      await clickConditionCard(page, card.index, previousText);
      state = await readConditionState(page);
      condition = normalizeCondition(state.heading || state.selectedText);
    }

    if (condition === 'Working' && state.modifiers.length === 0) {
      await page.waitForFunction(() => {
        return document.querySelectorAll('input[name="mmcheckbox"]').length > 0;
      }, undefined, { timeout: 2500 }).catch(() => {});
      state = await readConditionState(page);
      condition = normalizeCondition(state.heading || state.selectedText);
    }

    const price = parsePrice(state.priceText);
    const currentText = (state.infoText || '').replace(/\s+/g, ' ').trim();

    if (!condition || !Number.isFinite(price) || !currentText) {
      warnings.push({
        type: 'missing-condition-data',
        expectedCondition,
        message: 'Visible condition card did not produce a complete condition/price payload.',
      });
      continue;
    }

    if (expectedCondition && condition !== expectedCondition) {
      warnings.push({
        type: 'condition-mismatch',
        expectedCondition,
        actualCondition: condition,
        message: 'Clicked card label did not match the visible condition payload.',
      });
      continue;
    }

    if (previousText === currentText && card.index !== 0) {
      warnings.push({
        type: 'stale-condition-state',
        condition,
        message: 'Condition click did not change the visible state before extraction.',
      });
    }

    const record = {
      model,
      condition,
      price,
      url,
    };

    const validation = validateRecord(record);
    if (!validation.isValid) {
      warnings.push({
        type: 'invalid-record',
        condition,
        message: `Rejected extracted row: ${validation.issues.join(', ')}`,
      });
      continue;
    }

    const { records: variantRecords, warnings: modifierWarnings } = buildVariantRecords(record, state.modifiers);
    modifierWarnings.forEach((warning) => warnings.push(warning));
    rows.push(...variantRecords);
  }

  return {
    rows: rows
      .sort((left, right) => {
        const baseOrder = CONDITION_ORDER.indexOf(left.condition) - CONDITION_ORDER.indexOf(right.condition);
        if (baseOrder !== 0) {
          return baseOrder;
        }

        if (left.variant === DEFAULT_VARIANT && right.variant !== DEFAULT_VARIANT) {
          return -1;
        }

        if (left.variant !== DEFAULT_VARIANT && right.variant === DEFAULT_VARIANT) {
          return 1;
        }

        return left.variant.localeCompare(right.variant);
      }),
    url,
    warnings,
  };
}

async function extractValuationPage(context, candidateUrl) {
  const page = await context.newPage();

  try {
    const navigation = await navigateToCandidatePage(page, candidateUrl);
    const selectorUrls = await extractSelectorUrls(page, navigation.resolvedUrl);

    if (!navigation.hasValuationUi) {
      if (selectorUrls.length > 0) {
        return {
          discoveredUrls: selectorUrls,
          kind: 'selector',
          url: navigation.resolvedUrl,
        };
      }

      logger.warn('No visible valuation UI found', { url: candidateUrl });
      return null;
    }

    if (selectorUrls.length > 0) {
      return {
        discoveredUrls: selectorUrls,
        kind: 'selector',
        url: navigation.resolvedUrl,
      };
    }

    const { rows, url, warnings } = await extractRowsFromPage(page, navigation.resolvedUrl);

    warnings.forEach((warning) => {
      logger.warn('Browser valuation mismatch', {
        url: url || candidateUrl,
        type: warning.type,
        expectedCondition: warning.expectedCondition,
        actualCondition: warning.actualCondition,
        message: warning.message,
      });
    });

    if (!rows.length) {
      return null;
    }

    return {
      kind: 'valuation',
      model: rows[0].model,
      modelOriginal: rows[0].model,
      url,
      records: rows.map((row) => ({
        ...row,
        modelOriginal: row.model,
        conditionOriginal: row.condition,
        variantOriginal: row.variant,
      })),
      warnings,
    };
  } finally {
    await page.close().catch(() => {});
  }
}

module.exports = {
  createContext,
  extractValuationPage,
  launchBrowser,
};
