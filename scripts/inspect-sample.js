const fs = require('fs');
const cheerio = require('cheerio');

const html = fs.readFileSync('sample-step2.html', 'utf8');
const $ = cheerio.load(html);

console.log('TITLE:', $('title').text().trim());
console.log('CANONICAL:', $('link[rel="canonical"]').attr('href'));

console.log('\nJSON-LD blocks:\n');
$('script[type="application/ld+json"]').each((index, script) => {
  console.log(`--- block ${index + 1} ---`);
  console.log($(script).html());
});

console.log('\nElements with data-* mentioning price/condition:\n');
$('*').each((_, element) => {
  const attribs = element.attribs || {};
  const entry = Object.entries(attribs).find(([key, value]) =>
    /price|condition|offer|working|dead|new/i.test(key) ||
    /price|condition|offer|working|dead|new/i.test(String(value)),
  );

  if (!entry) {
    return;
  }

  const snippet = $.html(element).slice(0, 500).replace(/\s+/g, ' ');
  console.log(snippet);
  console.log('---');
});

console.log('\nScript blocks with price-like tokens:\n');
$('script').each((index, script) => {
  const text = $(script).html() || '';
  if (!/lowPrice|highPrice|offerCount|\$\d+|condition/i.test(text)) {
    return;
  }

  console.log(`--- script ${index + 1} ---`);
  console.log(text.slice(0, 5000));
});
