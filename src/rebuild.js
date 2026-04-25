const fs = require('fs');
const { OUTPUT_DIR } = require('./config');
const { cleanRecords } = require('./cleaner/cleanRecords');
const { exportArtifacts } = require('./exporter/csvExporter');
const { buildStats } = require('./utils/stats');

async function main() {
  const rawPath = `${OUTPUT_DIR}/mobilemonster-apple-devices.raw.json`;
  const reportPath = `${OUTPUT_DIR}/mobilemonster-apple-devices.report.json`;

  const rawPages = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
  const previousReport = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  const { cleanedRecords, invalidRecords, summary } = cleanRecords(rawPages.flatMap((page) => page.records));
  const stats = buildStats(rawPages, cleanedRecords, {
    visitedUrls: previousReport.stats.visitedUrls,
    durationSeconds: previousReport.stats.durationSeconds,
    cleaningSummary: summary,
    skippedInvalidRows: invalidRecords.length,
  });

  const artifacts = await exportArtifacts({
    outputDir: OUTPUT_DIR,
    rawPages,
    cleanedRecords,
    errors: previousReport.errors,
    invalidRecords,
    stats,
  });

  console.log(JSON.stringify({ artifacts, stats }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
