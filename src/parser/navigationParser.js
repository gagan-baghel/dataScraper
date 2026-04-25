const cheerio = require('cheerio');
const { isAllowedAppleUrl, normalizeUrl, toAbsoluteUrl } = require('../utils/url');

function extractLinks(html, sourceUrl) {
  const $ = cheerio.load(html);
  const links = new Set();

  $('a[href]').each((_, anchor) => {
    const href = $(anchor).attr('href');
    const absoluteUrl = toAbsoluteUrl(href || sourceUrl);

    if (!absoluteUrl || !isAllowedAppleUrl(absoluteUrl)) {
      return;
    }

    const normalized = normalizeUrl(absoluteUrl);
    if (normalized) {
      links.add(normalized);
    }
  });

  const nextHref =
    $('link[rel="next"]').attr('href') ||
    $('a[rel="next"]').attr('href') ||
    $('a:contains("Next")').attr('href');

  if (nextHref) {
    const normalizedNext = normalizeUrl(nextHref);
    if (normalizedNext && isAllowedAppleUrl(normalizedNext)) {
      links.add(normalizedNext);
    }
  }

  return [...links];
}

module.exports = {
  extractLinks,
};
