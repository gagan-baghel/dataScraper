const path = require('path');

function readNumber(name, fallback) {
  const raw = process.env[name];
  if (!raw) {
    return fallback;
  }

  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value : fallback;
}

function readString(name, fallback) {
  return process.env[name] || fallback;
}

const BASE_URL = 'https://mobilemonster.com.au';
const BASE_HOSTNAME = new URL(BASE_URL).hostname;
const OUTPUT_DIR = path.join(process.cwd(), readString('OUTPUT_DIR', 'output'));

const START_URLS = [
  '/sell-your-phone/apple/mobiles',
  '/sell-your-tablet',
  '/sell-your-watch',
  '/sell-your-laptop/apple/laptops?type=laptops',
];

const ALLOWED_PREFIXES = [
  '/sell-your-phone/apple/',
  '/sell-your-tablet/apple/',
  '/sell-your-tablets/apple/',
  '/sell-your-watch/apple/',
  '/sell-your-laptop/apple/',
  '/sell-model/apple-',
];

const CONDITION_ID_MAP = {
  'hks-brandNewPrice': 'Brand New',
  BranNewPricing: 'Brand New',
  'hks-NewPrice': 'As New',
  NewPricing: 'As New',
  'hks-WorkingPrice': 'Working',
  final_price: 'Working',
  'hks-DeadPrice': 'Dead',
  'mm-dead-cond-price': 'Dead',
};

const CONDITION_NORMALIZATION_MAP = {
  'brand new': 'Brand New',
  'as new': 'As New',
  working: 'Working',
  'as working': 'Working',
  dead: 'Dead',
  'as dead': 'Dead',
};

const REQUEST_DELAY_MS = readNumber('REQUEST_DELAY_MS', 20);
const MAX_RETRIES = readNumber('MAX_RETRIES', 3);
const FETCH_CONCURRENCY = readNumber('FETCH_CONCURRENCY', 16);
const BROWSER_CONCURRENCY = Math.max(
  1,
  readNumber('BROWSER_CONCURRENCY', Math.min(FETCH_CONCURRENCY, 12)),
);
const LOG_LEVEL = readString('LOG_LEVEL', 'info');
const USER_AGENT = readString(
  'USER_AGENT',
  'Mozilla/5.0 (compatible; MobileMonsterAppleScraper/1.0; +https://mobilemonster.com.au)',
);

module.exports = {
  ALLOWED_PREFIXES,
  BASE_HOSTNAME,
  BASE_URL,
  BROWSER_CONCURRENCY,
  CONDITION_ID_MAP,
  CONDITION_NORMALIZATION_MAP,
  FETCH_CONCURRENCY,
  LOG_LEVEL,
  MAX_RETRIES,
  OUTPUT_DIR,
  REQUEST_DELAY_MS,
  START_URLS,
  USER_AGENT,
};
