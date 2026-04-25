const fs = require('fs');
const { OUTPUT_DIR } = require('./config');
const { validateUrl } = require('./validator/recordValidator');

function main() {
  const reportPath = `${OUTPUT_DIR}/mobilemonster-apple-devices.report.json`;
  const csvPath = `${OUTPUT_DIR}/mobilemonster-apple-devices.csv`;
  const workbookPath = `${OUTPUT_DIR}/mobilemonster-apple-devices.xlsx`;

  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  const csv = fs.readFileSync(csvPath, 'utf8').trim().split('\n');

  if (csv[0] !== 'Model,Condition,Variant,Price,URL') {
    throw new Error('CSV header is invalid.');
  }

  if (csv.length - 1 !== report.stats.rows) {
    throw new Error('CSV row count does not match report stats.');
  }

  if (!fs.existsSync(workbookPath)) {
    throw new Error('Styled workbook output is missing.');
  }

  const invalidDataRows = csv.slice(1).filter((line) => {
    const columns = line.match(/(".*?"|[^",]+)(?=\s*,|\s*$)/g) || [];
    const rawPrice = String(columns[3] || '').replace(/^"|"$/g, '');
    const price = Number(rawPrice.replace(/[^0-9.]/g, ''));
    const url = String(columns[4] || '').replace(/^"|"$/g, '');
    return !/^A\$\d/.test(rawPrice) || !Number.isFinite(price) || !validateUrl(url);
  });

  if (invalidDataRows.length > 0) {
    throw new Error(`CSV contains ${invalidDataRows.length} invalid data rows.`);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        rows: report.stats.rows,
        uniqueModels: report.stats.uniqueModels,
        uniqueConditions: report.stats.uniqueConditions,
        errors: report.errors.length,
        invalidRows: report.invalidRecords.length,
      },
      null,
      2,
    ),
  );
}

main();
