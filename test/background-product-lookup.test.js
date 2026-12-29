const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../app/app.js'), 'utf8');
const items = Array.from({ length: 30 }, (_, index) => ({ itemNumber: String(100000 + index), name: 'Product', product: index === 0 ? { productUrl: 'https://www.costco.ca/p/-/product/100000' } : null }));
const searches = [], details = [];
const saved = new Map(items.map(item => [item.itemNumber, item.product]));
const context = {
  state: { usingDemo: false, selectedItem: null },
  queuedProducts: new Set(), enrichmentQueue: [], enrichmentWorkerRunning: false,
  activeEnrichmentItem: '', enrichmentPausedForVerification: false,
  lookupPausedUntil: 0, LOOKUP_PAUSE: 60000, LOOKUP_SPACING: 0,
  allItems: () => items, $$: () => [], costcoDomainForItem: () => 'Costco.ca',
  setTimeout: resolve => queueMicrotask(resolve),
  window: { receiptDesktop: { findCostcoProduct: async item => { searches.push(item.itemNumber); return { url: `https://www.costco.ca/p/-/product/${item.itemNumber}` }; } } },
  saveAutomaticMatch: async (item, result) => { const product = { productUrl: result.url, lookupStatus: "matched" }; saved.set(item.itemNumber, product); return product; },
  saveExtractedMetadata: async (item, product) => { details.push(item.itemNumber); const enriched = { ...product, imageUrl: 'https://images.example/product.png' }; saved.set(item.itemNumber, enriched); return enriched; },
  applyProductToState: (number, product) => { items.find(item => item.itemNumber === number).product = product; },
  fetch: async (url, options) => ({ json: async () => ({ product: { ...saved.get(items.find(item => url.includes(item.itemNumber)).itemNumber), ...JSON.parse(options.body) } }) })
};
vm.createContext(context);
vm.runInContext(source.slice(source.indexOf('async function enrichProduct('), source.indexOf('async function openReceiptFolder(')), context);
(async () => {
  vm.runInContext('queueProductEnrichment(allItems())', context);
  for (let count = 0; context.enrichmentWorkerRunning && count < 100; count++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(context.enrichmentWorkerRunning, false);
  assert.equal(searches.length, 29, 'Every missing product must search without opening a drawer');
  assert.equal(details.length, 30, 'Background work must fetch details, including saved links with missing images');
  assert(items.every(item => item.product.imageUrl), 'All rows, including rows beyond the first 20, must finish');
  assert.equal(context.queuedProducts.size, 0);

  // One refusal from Costco stops the queue and is remembered; nothing else is requested.
  let refused = 0, savedPause;
  items.forEach(item => { item.product = null; });
  context.window.receiptDesktop.findCostcoProduct = async () => { refused += 1; throw new Error('Costco Canada search unavailable (403).'); };
  context.fetch = async (url, options) => { savedPause = JSON.parse(options.body).productLookupPausedUntil; return { json: async () => ({}) }; };
  vm.runInContext('queueProductEnrichment(allItems())', context);
  for (let count = 0; context.enrichmentWorkerRunning && count < 100; count++) await new Promise(resolve => setImmediate(resolve));
  vm.runInContext('queueProductEnrichment(allItems())', context);
  assert.equal(refused, 1);
  assert(savedPause > Date.now());
  assert.equal(context.enrichmentQueue.length, 0);
  console.log('Background product lookup tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
