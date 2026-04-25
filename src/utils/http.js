const axios = require('axios');
const { BASE_HOSTNAME, BASE_URL, MAX_RETRIES, REQUEST_DELAY_MS, USER_AGENT } = require('../config');
const { logger } = require('./logger');

const client = axios.create({
  baseURL: BASE_URL,
  headers: {
    'user-agent': USER_AGENT,
    accept: 'text/html,application/xhtml+xml',
  },
  timeout: 30000,
  maxRedirects: 5,
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchPage(url) {
  const parsedUrl = new URL(url, BASE_URL);
  if (parsedUrl.hostname !== BASE_HOSTNAME) {
    throw new Error(`Blocked non-target host: ${parsedUrl.hostname}`);
  }

  let attempt = 0;
  let lastError = null;

  while (attempt < MAX_RETRIES) {
    attempt += 1;

    try {
      const response = await client.get(parsedUrl.toString());
      await sleep(REQUEST_DELAY_MS);
      return response.data;
    } catch (error) {
      lastError = error;
      logger.warn('Fetch attempt failed', {
        attempt,
        maxRetries: MAX_RETRIES,
        message: error.message,
        url: parsedUrl.toString(),
      });
      await sleep(REQUEST_DELAY_MS * attempt);
    }
  }

  throw lastError;
}

module.exports = {
  fetchPage,
  sleep,
};
