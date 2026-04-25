const { extractLinks } = require('../parser/navigationParser');
const { createContext, extractValuationPage, launchBrowser } = require('./browserValuationExtractor');
const { BROWSER_CONCURRENCY, FETCH_CONCURRENCY } = require('../config');
const { fetchPage } = require('../utils/http');
const { logger } = require('../utils/logger');
const { getPathname, normalizeUrl } = require('../utils/url');

function isCandidateValuationUrl(url) {
  const pathname = getPathname(url);
  if (!pathname) {
    return false;
  }

  if (pathname.startsWith('/sell-model/apple-')) {
    return true;
  }

  return pathname.split('/').filter(Boolean).length >= 5;
}

async function runWorkerQueue({ initialItems, workerCount, onItem }) {
  const queue = [...initialItems];
  let nextIndex = 0;

  function enqueue(item) {
    if (!item) {
      return;
    }

    queue.push(item);
  }

  async function worker() {
    while (true) {
      const currentIndex = nextIndex;
      nextIndex += 1;

      if (currentIndex >= queue.length) {
        return;
      }

      await onItem(queue[currentIndex], enqueue);
    }
  }

  await Promise.all(
    Array.from({ length: Math.max(1, workerCount) }, () => worker()),
  );
}

async function discoverCandidateUrls(startUrls) {
  const queue = [...new Set(startUrls.map(normalizeUrl).filter(Boolean))];
  const visitedListingUrls = new Set();
  const discoveredListingUrls = new Set(queue);
  const candidateUrls = new Set();
  const errors = [];

  await runWorkerQueue({
    initialItems: queue,
    workerCount: FETCH_CONCURRENCY,
    onItem: async (currentUrl, enqueue) => {
      if (!currentUrl || visitedListingUrls.has(currentUrl)) {
        return;
      }

      visitedListingUrls.add(currentUrl);
      if (visitedListingUrls.size % 10 === 0) {
        logger.info('Discovery progress', {
          visitedListingPages: visitedListingUrls.size,
          queuedListingPages: discoveredListingUrls.size - visitedListingUrls.size,
          candidateUrls: candidateUrls.size,
          concurrency: FETCH_CONCURRENCY,
        });
      }

      try {
        const html = await fetchPage(currentUrl);
        const links = extractLinks(html, currentUrl);

        for (const link of links) {
          if (isCandidateValuationUrl(link)) {
            candidateUrls.add(link);
            continue;
          }

          if (!discoveredListingUrls.has(link)) {
            discoveredListingUrls.add(link);
            enqueue(link);
          }
        }
      } catch (error) {
        errors.push({
          stage: 'discovery',
          url: currentUrl,
          message: error.message,
        });
      }
    },
  });

  return {
    candidateUrls: [...candidateUrls],
    errors,
    visitedListingUrls: [...visitedListingUrls],
  };
}

async function crawlApplePages(startUrls) {
  const discovery = await discoverCandidateUrls(startUrls);
  const queue = [...discovery.candidateUrls];
  const queuedUrls = new Set(queue);
  const processedUrls = new Set();
  logger.info('Discovery complete', {
    listingPages: discovery.visitedListingUrls.length,
    candidateUrls: discovery.candidateUrls.length,
  });
  const valuationPages = [];
  const errors = [...discovery.errors];
  const browser = await launchBrowser();
  const context = await createContext(browser);
  let processedCandidates = 0;

  try {
    await runWorkerQueue({
      initialItems: queue,
      workerCount: BROWSER_CONCURRENCY,
      onItem: async (candidateUrl, enqueue) => {
        if (!candidateUrl || processedUrls.has(candidateUrl)) {
          return;
        }

        processedUrls.add(candidateUrl);
        processedCandidates += 1;

        if (processedCandidates % 10 === 0) {
          logger.info('Valuation browser progress', {
            fetched: processedCandidates,
            queued: queuedUrls.size - processedUrls.size,
            scraped: valuationPages.length,
            concurrency: BROWSER_CONCURRENCY,
          });
        }

        try {
          const parsed = await extractValuationPage(context, candidateUrl);

          if (parsed) {
            if (parsed.kind === 'selector') {
              for (const discoveredUrl of parsed.discoveredUrls) {
                if (!queuedUrls.has(discoveredUrl) && !processedUrls.has(discoveredUrl)) {
                  queuedUrls.add(discoveredUrl);
                  enqueue(discoveredUrl);
                }
              }
              return;
            }

            valuationPages.push(parsed);
            return;
          }

          errors.push({
            stage: 'valuation-parse',
            url: candidateUrl,
            message: 'No browser valuation data found on candidate page.',
          });
        } catch (error) {
          errors.push({
            stage: 'valuation-fetch',
            url: candidateUrl,
            message: error.message,
          });
        }
      },
    });
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }

  return {
    errors,
    valuationPages,
    visitedUrls: discovery.visitedListingUrls,
  };
}

module.exports = {
  crawlApplePages,
};
