const { ALLOWED_PREFIXES, BASE_HOSTNAME, BASE_URL } = require('../config');

function toAbsoluteUrl(input) {
  try {
    return new URL(input, BASE_URL).toString();
  } catch (_) {
    return null;
  }
}

function normalizeUrl(input) {
  const absoluteUrl = toAbsoluteUrl(input);
  if (!absoluteUrl) {
    return null;
  }

  const url = new URL(absoluteUrl);
  if (url.hostname !== BASE_HOSTNAME) {
    return null;
  }
  url.hash = '';

  const keepType = url.searchParams.get('type');
  url.search = '';

  if (keepType && /\/sell-your-laptop\/apple\/laptops$/.test(url.pathname)) {
    url.searchParams.set('type', keepType);
  }

  return url.toString();
}

function getPathname(input) {
  const absoluteUrl = toAbsoluteUrl(input);
  return absoluteUrl ? new URL(absoluteUrl).pathname : null;
}

function isAllowedAppleUrl(input) {
  const pathname = getPathname(input);
  if (!pathname) {
    return false;
  }

  return ALLOWED_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function buildValuationFetchUrl(input) {
  const absoluteUrl = normalizeUrl(input);
  if (!absoluteUrl) {
    return null;
  }

  const url = new URL(absoluteUrl);
  const pathSegments = url.pathname.split('/').filter(Boolean);
  const isLegacyModelPage = url.pathname.startsWith('/sell-model/apple-');
  const isDeepSellPage = pathSegments.length >= 6;

  if (isLegacyModelPage || isDeepSellPage) {
    url.searchParams.set('step', '2');
  }

  return url.toString();
}

module.exports = {
  buildValuationFetchUrl,
  getPathname,
  isAllowedAppleUrl,
  normalizeUrl,
  toAbsoluteUrl,
};
