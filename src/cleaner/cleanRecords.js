const { dedupeRecords } = require('./normalize');
const { validateRecords } = require('../validator/recordValidator');

function cleanRecords(records) {
  const dedupedRecords = dedupeRecords(records);
  const { validRecords, invalidRecords } = validateRecords(dedupedRecords);

  return {
    cleanedRecords: validRecords,
    invalidRecords,
    summary: {
      inputRows: records.length,
      dedupedRows: dedupedRecords.length,
      droppedInvalidRows: invalidRecords.length,
      finalRows: validRecords.length,
    },
  };
}

module.exports = {
  cleanRecords,
};
