const fs = require('fs/promises');
const path = require('path');
const { stringify } = require('csv-stringify/sync');
const { formatAudCurrency } = require('./formatters');
const { writeWorkbook } = require('./xlsxExporter');

async function ensureOutputDir(outputDir) {
  await fs.mkdir(outputDir, { recursive: true });
}

async function writeCsv(records, outputFile) {
  const csv = stringify(records, {
    header: true,
    columns: ['Model', 'Condition', 'Variant', 'Price', 'URL'],
  });

  await fs.writeFile(outputFile, csv, 'utf8');
}

async function writeJson(payload, outputFile) {
  await fs.writeFile(outputFile, JSON.stringify(payload, null, 2), 'utf8');
}

function mapClientRows(records) {
  return records.map((record) => ({
    Model: record.model,
    Condition: record.condition,
    Variant: record.variant,
    Price: formatAudCurrency(record.price),
    URL: record.url,
  }));
}

async function exportArtifacts({ outputDir, rawPages, cleanedRecords, errors, invalidRecords, stats }) {
  await ensureOutputDir(outputDir);

  const csvPath = path.join(outputDir, 'mobilemonster-apple-devices.csv');
  const rawPath = path.join(outputDir, 'mobilemonster-apple-devices.raw.json');
  const reportPath = path.join(outputDir, 'mobilemonster-apple-devices.report.json');
  const invalidPath = path.join(outputDir, 'mobilemonster-apple-devices.invalid.json');
  const workbookPath = path.join(outputDir, 'mobilemonster-apple-devices.xlsx');

  await writeCsv(mapClientRows(cleanedRecords), csvPath);
  await writeWorkbook(cleanedRecords, workbookPath);
  await writeJson(rawPages, rawPath);
  await writeJson({ stats, errors, invalidRecords }, reportPath);
  await writeJson(invalidRecords, invalidPath);

  return {
    csvPath,
    invalidPath,
    rawPath,
    reportPath,
    workbookPath,
  };
}

module.exports = {
  exportArtifacts,
};
