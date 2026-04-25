const { OUTPUT_DIR, START_URLS } = require('../config');
const { cleanRecords } = require('../cleaner/cleanRecords');
const { exportArtifacts } = require('../exporter/csvExporter');
const { crawlApplePages } = require('../scraper/crawl');
const { buildStats } = require('../utils/stats');
const { logger } = require('../utils/logger');

function pickVerificationSamples(records, sampleSize = 5) {
  const pool = [...records];
  const samples = [];

  while (pool.length > 0 && samples.length < sampleSize) {
    const index = Math.floor(Math.random() * pool.length);
    const [sample] = pool.splice(index, 1);
    samples.push(sample);
  }

  return samples;
}

function logVerificationSamples(records) {
  const samples = pickVerificationSamples(records, 5);

  if (samples.length === 0) {
    logger.warn('Verification skipped', {
      message: 'No cleaned records available for trace sampling.',
    });
    return [];
  }

  samples.forEach((record, index) => {
    logger.info('Verification trace', {
      sample: index + 1,
      url: record.url,
      model: record.model,
      condition: record.condition,
      variant: record.variant,
      price: record.price,
      trace: `${record.url} -> ${record.model} -> ${record.condition} -> ${record.variant} -> ${record.price}`,
    });
  });

  return samples;
}

async function runPipeline(options = {}) {
  const startedAt = Date.now();
  const startUrls = options.startUrls || START_URLS;
  const outputDir = options.outputDir || OUTPUT_DIR;

  logger.info('Starting scrape pipeline', { baseUrl: 'https://mobilemonster.com.au', startUrls });

  const { valuationPages, visitedUrls, errors } = await crawlApplePages(startUrls);
  const { cleanedRecords, invalidRecords, summary } = cleanRecords(
    valuationPages.flatMap((page) => page.records),
  );

  if (invalidRecords.length > 0) {
    logger.warn('Dropped invalid records during cleaning', { count: invalidRecords.length });
  }

  const verificationSamples = logVerificationSamples(cleanedRecords);

  const stats = buildStats(valuationPages, cleanedRecords, {
    visitedUrls: visitedUrls.length,
    durationSeconds: Number(((Date.now() - startedAt) / 1000).toFixed(1)),
    cleaningSummary: summary,
    skippedInvalidRows: invalidRecords.length,
    verificationSamples,
  });

  const artifacts = await exportArtifacts({
    outputDir,
    rawPages: valuationPages,
    cleanedRecords,
    errors,
    invalidRecords,
    stats,
  });

  return {
    artifacts,
    errors,
    invalidRecords,
    stats,
  };
}

module.exports = {
  runPipeline,
};
