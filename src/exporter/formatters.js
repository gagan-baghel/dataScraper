function formatAudCurrency(value) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) {
    return '';
  }

  return `A$${numericValue.toLocaleString('en-AU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

function categorizeModel(model) {
  if (/^iphone\b/i.test(model)) {
    return 'iPhone';
  }
  if (/^ipad\b/i.test(model)) {
    return 'iPad';
  }
  if (/^imac\b/i.test(model)) {
    return 'iMac';
  }
  if (/^macbook\b/i.test(model)) {
    return 'MacBook';
  }
  if (/^(watch|apple watch)\b/i.test(model)) {
    return 'Apple Watch';
  }

  return 'Other Apple Devices';
}

module.exports = {
  categorizeModel,
  formatAudCurrency,
};
