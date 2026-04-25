const { parseCliArgs } = require('./utils/cli');
const { logger } = require('./utils/logger');
const { runPipeline } = require('./pipeline/runPipeline');

async function main() {
  const cliArgs = parseCliArgs(process.argv.slice(2));
  const result = await runPipeline({
    outputDir: cliArgs['output-dir'],
  });

  console.log(
    JSON.stringify(
      {
        artifacts: result.artifacts,
        stats: result.stats,
        errors: result.errors.length,
        invalidRows: result.invalidRecords.length,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  logger.error('Scrape pipeline failed', { message: error.message });
  process.exit(1);
});
