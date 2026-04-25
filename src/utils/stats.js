function buildStats(rawPages, cleanedRecords, meta = {}) {
  const uniqueModels = new Set(cleanedRecords.map((record) => record.model));
  const uniqueConditions = new Set(cleanedRecords.map((record) => record.condition));

  const byCondition = cleanedRecords.reduce((accumulator, record) => {
    accumulator[record.condition] = (accumulator[record.condition] || 0) + 1;
    return accumulator;
  }, {});

  return {
    valuationPages: rawPages.length,
    rows: cleanedRecords.length,
    uniqueModels: uniqueModels.size,
    uniqueConditions: [...uniqueConditions],
    byCondition,
    ...meta,
  };
}

module.exports = {
  buildStats,
};
