# Mobile Monster Apple Scraper

Production-ready Node.js data pipeline for `https://mobilemonster.com.au` only. It crawls Apple sell flows, extracts condition-tier pricing, normalizes the dataset, validates rows, and exports a client-ready CSV.

## What it exports

The machine-friendly export is written to `output/mobilemonster-apple-devices.csv` with these columns:

- `Model`
- `Condition`
- `Variant`
- `Price`
- `URL`

It also writes:

- `output/mobilemonster-apple-devices.xlsx` as the client-facing workbook with category groupings and row styling
- `output/mobilemonster-apple-devices.raw.json` with parsed raw valuation pages
- `output/mobilemonster-apple-devices.report.json` with crawl stats, fetch failures, and invalid row tracking
- `output/mobilemonster-apple-devices.invalid.json` with rows rejected during validation

## Approach

- Uses `axios` + `cheerio` because the site is server-rendered and valuation prices are embedded in the HTML
- Host-locked to `mobilemonster.com.au`; non-site URLs are rejected before fetch
- Crawls Apple paths across phones, tablets, watches, and Macs
- Detects valuation pages by hidden per-condition price fields
- Extracts actual site condition labels and normalizes them to `Brand New`, `As New`, `Working`, and `Dead`
- Captures visible checkbox-driven price variants such as battery bonuses and single-fault deductions as separate rows under the same model/condition
- Deduplicates on normalized model, condition, price, and canonical URL
- Validates exported rows so null prices and off-domain URLs are dropped before CSV export
- Logs crawl and validation context with page URLs and pipeline stage
- Formats exported prices with `A$` and produces a styled Excel workbook grouped under headings such as `iPhone`, `iPad`, `iMac`, and `Apple Watch`
- Highlights `Dead` rows in light red in the Excel workbook for client review

## Setup

```bash
npm install
```

Optional environment overrides:

```bash
cp .env.example .env
```

This project reads configuration from environment variables such as `OUTPUT_DIR`, `LOG_LEVEL`, `REQUEST_DELAY_MS`, `MAX_RETRIES`, `FETCH_CONCURRENCY`, and `BROWSER_CONCURRENCY`.

## Run

```bash
npm run scrape
```

Optional CLI override for output location:

```bash
npm run scrape -- --output-dir=output
```

## Validate

```bash
npm run validate
```

## Project structure

- `src/pipeline/runPipeline.js`: end-to-end orchestration only
- `src/config.js`: crawl scope, URL rules, condition mappings
- `src/utils/logger.js`: structured logging
- `src/utils/cli.js`: CLI argument parsing
- `src/utils/http.js`: HTTP client, retry logic, pacing
- `src/utils/url.js`: URL normalization and valuation-page URL shaping
- `src/parser/navigationParser.js`: link extraction and pagination discovery
- `src/parser/valuationParser.js`: model, condition, and price extraction
- `src/scraper/crawl.js`: site traversal and page collection
- `src/cleaner/normalize.js`: normalization and deduplication rules
- `src/cleaner/cleanRecords.js`: cleaner stage wrapper
- `src/validator/recordValidator.js`: row and URL validation
- `src/exporter/csvExporter.js`: CSV and JSON export
- `src/index.js`: entrypoint/orchestrator only
- `src/validate.js`: output sanity checks

## Notes

- The site uses canonical URLs for model pages, so the same model URL may appear for multiple condition rows when condition is selected on-page rather than via a unique route.
- If Mobile Monster changes class names or price field IDs, update `CONDITION_ID_MAP` in `src/config.js`.
- Tooling choice is intentional: browser automation was not used because the target valuation data is present in server-rendered HTML. If the site moves pricing behind client-side rendering later, switch the scraper layer to Playwright or Puppeteer without changing parser, cleaner, validator, or exporter layers.
