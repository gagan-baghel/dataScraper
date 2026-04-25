function titleCaseWord(word) {
  if (!word) {
    return word;
  }

  if (/^(iphone|ipad|imac|macbook|wifi|gps|usb|se|gpu|cpu|ram|gb|tb|mm|cellular)$/i.test(word)) {
    const exactMap = {
      iphone: 'iPhone',
      ipad: 'iPad',
      imac: 'iMac',
      macbook: 'MacBook',
      wifi: 'WiFi',
      gps: 'GPS',
      usb: 'USB',
      se: 'SE',
      gpu: 'GPU',
      cpu: 'CPU',
      ram: 'RAM',
      gb: 'GB',
      tb: 'TB',
      mm: 'mm',
      cellular: 'Cellular',
    };

    return exactMap[word.toLowerCase()] || word;
  }

  return word.charAt(0).toUpperCase() + word.slice(1);
}

function cleanModelInput(value) {
  return String(value || '')
    .replace(/[-_]+/g, ' ')
    .replace(/^Trade in\s*&\s*Sell Your Apple\s+/i, '')
    .replace(/^Sell your Apple\s+/i, '')
    .replace(/^Apple\s+/i, '')
    .replace(/\bnone\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeModel(value) {
  return cleanModelInput(value)
    .replace(/[()[\],/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((token) => token.toLowerCase());
}

function findTokenSequenceIndex(haystack, needle) {
  if (!needle.length || needle.length > haystack.length) {
    return -1;
  }

  for (let index = 0; index <= haystack.length - needle.length; index += 1) {
    const matches = needle.every((token, offset) => haystack[index + offset] === token);
    if (matches) {
      return index;
    }
  }

  return -1;
}

function prettifySlug(url) {
  try {
    const pathname = new URL(url).pathname;
    const slug = pathname.split('/').filter(Boolean).pop();
    if (!slug) {
      return null;
    }

    return slug
      .replace(/[-_]+/g, ' ')
      .replace(/\bnone\b/gi, ' ')
      .replace(/(\d)(gb|tb|mm)\b/gi, '$1 $2')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .map(titleCaseWord)
      .join(' ')
      .replace(/\b5k\b/g, '5K')
      .replace(/\b4k\b/g, '4K')
      .replace(/\bMagsafe\b/g, 'MagSafe');
  } catch (_) {
    return null;
  }
}

function normalizeModelName(model, url) {
  const cleaned = cleanModelInput(model);

  const shouldUseSlug =
    !cleaned ||
    /^(APPLE|IPHONE|IPAD|IMAC|MACBOOK)[-\sA-Z0-9]+$/.test(String(model || '')) ||
    /^Trade in\s*&\s*Sell Your Apple/i.test(String(model || '')) ||
    /^Sell your Apple/i.test(String(model || ''));

  const slugSource = prettifySlug(url);
  let source = shouldUseSlug ? slugSource || cleaned : cleaned;

  if (cleaned && slugSource) {
    const cleanedTokens = tokenizeModel(cleaned);
    const slugTokens = tokenizeModel(slugSource);
    const matchedIndex = findTokenSequenceIndex(slugTokens, cleanedTokens);

    if (matchedIndex >= 0) {
      const suffixTokens = slugTokens.slice(matchedIndex + cleanedTokens.length);
      if (suffixTokens.length > 0) {
        source = `${cleaned} ${suffixTokens.join(' ')}`;
      } else {
        source = cleaned;
      }
    }
  }

  return source
    .split(' ')
    .map(titleCaseWord)
    .join(' ')
    .replace(/\bGps\b/g, 'GPS')
    .replace(/\bWifi\b/g, 'WiFi')
    .replace(/\b5k\b/g, '5K')
    .replace(/\b4k\b/g, '4K');
}

function normalizeConditionLabel(condition) {
  const key = condition.toLowerCase().trim();
  if (key === 'as working') {
    return 'Working';
  }
  if (key === 'as dead') {
    return 'Dead';
  }
  return condition;
}

function normalizeVariantLabel(variant) {
  const normalized = String(variant || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return normalized || 'Base';
}

function dedupeRecords(records) {
  const map = new Map();

  for (const record of records) {
    const normalizedModel = normalizeModelName(record.model, record.url);
    const normalizedCondition = normalizeConditionLabel(record.condition);
    const normalizedVariant = normalizeVariantLabel(record.variant);
    const key = [normalizedModel, normalizedCondition, normalizedVariant, record.price, record.url].join('||');

    if (!map.has(key)) {
      map.set(key, {
        ...record,
        model: normalizedModel,
        condition: normalizedCondition,
        variant: normalizedVariant,
      });
    }
  }

  return [...map.values()].sort((left, right) => {
    const leftVariantRank = left.variant === 'Base' ? 0 : 1;
    const rightVariantRank = right.variant === 'Base' ? 0 : 1;

    return (
      left.model.localeCompare(right.model) ||
      left.condition.localeCompare(right.condition) ||
      leftVariantRank - rightVariantRank ||
      left.variant.localeCompare(right.variant) ||
      left.price - right.price
    );
  });
}

module.exports = {
  dedupeRecords,
  normalizeConditionLabel,
  normalizeModelName,
  normalizeVariantLabel,
};
