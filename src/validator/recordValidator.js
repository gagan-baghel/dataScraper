const { BASE_HOSTNAME } = require('../config');

function validateUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.hostname === BASE_HOSTNAME;
  } catch (_) {
    return false;
  }
}

function validateRecord(record) {
  const issues = [];

  if (!record.model || typeof record.model !== 'string') {
    issues.push('Missing model');
  }

  if (!record.condition || typeof record.condition !== 'string') {
    issues.push('Missing condition');
  }

  if (record.variant !== undefined && typeof record.variant !== 'string') {
    issues.push('Variant is not text');
  }

  if (!Number.isFinite(record.price)) {
    issues.push('Price is not numeric');
  }

  if (!validateUrl(record.url)) {
    issues.push('URL is outside mobilemonster.com.au');
  }

  return {
    isValid: issues.length === 0,
    issues,
  };
}

function validateRecords(records) {
  const validRecords = [];
  const invalidRecords = [];

  for (const record of records) {
    const validation = validateRecord(record);
    if (validation.isValid) {
      validRecords.push(record);
      continue;
    }

    invalidRecords.push({
      record,
      issues: validation.issues,
    });
  }

  return {
    invalidRecords,
    validRecords,
  };
}

module.exports = {
  validateRecord,
  validateRecords,
  validateUrl,
};
