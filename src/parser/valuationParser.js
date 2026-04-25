const cheerio = require('cheerio');
const { CONDITION_NORMALIZATION_MAP } = require('../config');
const { logger } = require('../utils/logger');

const CONDITION_SPECS = [
  {
    canonical: 'Brand New',
    containerSelectors: ['.condition_brandnew'],
    labelSelectors: ['.text-block-47', '.accept_box_brandnew .text-span-16'],
    priceSelectors: ['#BranNewPricing', '#hks-brandNewPrice'],
  },
  {
    canonical: 'As New',
    containerSelectors: ['.condition_new', '.condition_new_comp'],
    labelSelectors: ['.text-block-47', '.condition_new_comp h2'],
    priceSelectors: ['#NewPricing', '#hks-NewPrice'],
  },
  {
    canonical: 'Working',
    containerSelectors: ['.condition_working'],
    labelSelectors: ['.text-block-47'],
    priceSelectors: ['#hks-WorkingPrice', '#final_price'],
  },
  {
    canonical: 'Dead',
    containerSelectors: ['.condition_dead'],
    labelSelectors: ['.text-block-47'],
    priceSelectors: ['#hks-DeadPrice', '#mm-dead-cond-price'],
  },
];

function text(node, $) {
  return $(node).text().replace(/\s+/g, ' ').trim();
}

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

function firstNonEmpty(values) {
  return values.find(Boolean) || null;
}

function cleanModelName(value) {
  if (!value) {
    return null;
  }

  const normalized = String(value)
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) {
    return null;
  }

  return normalized
    .split('|')
    .map((part) => part.trim())
    .filter((part, index) => part && !(index === 0 && /^apple$/i.test(part)))
    .join(' ');
}

function extractModelName($, root) {
  const thumbAlt = root
    .find('#hks-DeviceThumb img[alt], #hks-DeviceThumb[alt], img[alt]')
    .map((_, image) => $(image).attr('alt'))
    .get()
    .map(cleanModelName)
    .find(Boolean);

  if (thumbAlt) {
    return thumbAlt;
  }

  const breadcrumbName = $('script[type="application/ld+json"]')
    .map((_, script) => $(script).html())
    .get()
    .reduce((model, rawJson) => {
      if (model || !rawJson) {
        return model;
      }

      try {
        const parsed = JSON.parse(rawJson);
        const items = Array.isArray(parsed?.itemListElement) ? parsed.itemListElement : [];
        const lastItem = items[items.length - 1];
        return cleanModelName(lastItem?.name);
      } catch (_) {
        return model;
      }
    }, null);

  if (breadcrumbName) {
    return breadcrumbName;
  }

  const title = $('title').text().trim();
  if (title) {
    return cleanModelName(
      title
        .replace(/^Trade in\s*&\s*Sell Your Apple\s*\|\s*/i, '')
        .split('|')
        .map((part) => part.trim())
        .filter(Boolean)
        .join(' '),
    );
  }

  return null;
}

function normalizeCondition(label) {
  const normalizedKey = label.toLowerCase().replace(/\s+condition$/i, '').trim();
  return CONDITION_NORMALIZATION_MAP[normalizedKey] || label;
}

function normalizeConditionLabel(label, fallback) {
  if (!label) {
    return fallback;
  }

  return label
    .replace(/^Criteria for /i, '')
    .replace(/^You selected:\s*/i, '')
    .replace(/\s+Condition$/i, '')
    .trim();
}

function findValuationRoot($) {
  return $('.container--transection-condition').first();
}

function findScopedText(root, selectors, $) {
  for (const selector of selectors) {
    const found = root
      .find(selector)
      .map((_, node) => text(node, $))
      .get()
      .find(Boolean);

    if (found) {
      return found;
    }
  }

  return null;
}

function findScopedPrice(root, selectors, $, scopeRoot) {
  for (const scope of [root, scopeRoot]) {
    if (!scope || !scope.length) {
      continue;
    }

    for (const selector of selectors) {
      const candidate = scope.find(selector).first();
      if (!candidate.length) {
        continue;
      }

      const price = parsePrice(candidate.text().trim());
      if (price !== null) {
        return {
          price,
          selector,
          scope: scope === root ? 'condition' : 'valuation-root',
        };
      }
    }
  }

  return null;
}

function buildConditionRecord({ model, condition, conditionOriginal, price, url }) {
  if (!model || !condition || !Number.isFinite(price) || !url) {
    return null;
  }

  return {
    model,
    modelOriginal: model,
    condition,
    conditionOriginal,
    price,
    url,
  };
}

function extractConditionRecords($, valuationRoot, model, canonicalUrl) {
  const records = [];
  const warnings = [];

  for (const spec of CONDITION_SPECS) {
    const container = firstNonEmpty(
      spec.containerSelectors.map((selector) => valuationRoot.find(selector).first()).filter((node) => node.length),
    );

    if (!container) {
      warnings.push({
        type: 'missing-condition-container',
        condition: spec.canonical,
        message: `Condition container not found for ${spec.canonical}.`,
      });
      continue;
    }

    const rawLabel = findScopedText(container, spec.labelSelectors, $);
    const conditionOriginal = normalizeConditionLabel(rawLabel, spec.canonical);
    const condition = normalizeCondition(spec.canonical);
    const priceMatch = findScopedPrice(container, spec.priceSelectors, $, valuationRoot);

    if (!priceMatch) {
      warnings.push({
        type: 'missing-scoped-price',
        condition,
        message: `No scoped price found for ${condition} inside the current valuation container.`,
      });
      continue;
    }

    if (priceMatch.scope !== 'condition') {
      warnings.push({
        type: 'root-scoped-price',
        condition,
        message: `Price for ${condition} was resolved from the valuation root instead of the local condition container.`,
        selector: priceMatch.selector,
      });
    }

    const record = buildConditionRecord({
      model,
      condition,
      conditionOriginal,
      price: priceMatch.price,
      url: canonicalUrl,
    });

    if (!record) {
      warnings.push({
        type: 'invalid-record',
        condition,
        message: 'Rejected row because model, condition, price, and url were not all present together.',
      });
      continue;
    }

    records.push(record);
  }

  return {
    records,
    warnings,
  };
}

function parseValuationPage(html, pageUrl) {
  const $ = cheerio.load(html);
  const valuationRoot = findValuationRoot($);

  if (!valuationRoot.length) {
    return null;
  }

  const model = extractModelName($, valuationRoot);
  const canonicalUrl = $('link[rel="canonical"]').attr('href') || pageUrl;

  if (!model) {
    logger.warn('Valuation parser mismatch', {
      url: canonicalUrl,
      type: 'missing-model',
      message: 'Price block found without a model context.',
    });
    return null;
  }

  const { records, warnings } = extractConditionRecords($, valuationRoot, model, canonicalUrl);

  if (!records.length) {
    return null;
  }

  warnings.forEach((warning) => {
    logger.warn('Valuation parser mismatch', {
      url: canonicalUrl,
      condition: warning.condition,
      selector: warning.selector,
      type: warning.type,
      message: warning.message,
    });
  });

  return {
    model,
    modelOriginal: model,
    url: canonicalUrl,
    records,
    warnings,
  };
}

module.exports = {
  parsePrice,
  parseValuationPage,
};
