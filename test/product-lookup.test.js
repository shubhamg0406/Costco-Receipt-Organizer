const assert = require('node:assert/strict');
const vm = require('node:vm');
const { googleCostcoResultScript, productQuery } = require('../electron/product-lookup');
const anchor = (href, title, context = title) => ({ href, textContent: title, parentElement: { textContent: context, parentElement: null, querySelectorAll: () => [] }, querySelector: () => ({ textContent: title }), querySelectorAll: () => [] });
const run = anchors => vm.runInNewContext(googleCostcoResultScript('Costco.ca', '1969525'), { URL, location: { href: 'https://www.google.com/search' }, document: { querySelectorAll: () => anchors } });
assert.equal(run([anchor('https://www.costco.ca/womens-sleepwear.html', 'Pajamas category 1969525')]), null);
assert.equal(run([anchor('https://www.costco.ca/p/-/other/40001234', 'Unrelated pajamas', 'Item 1969526')]), null);
assert.equal(run([anchor('https://cocoeast.ca/19695250-other', 'Other product')]), null);
assert.equal(run([anchor('https://untrusted.example/1969525', '1969525 Pajamas')]), null);
const result = run([anchor('https://cocoeast.ca/1969525-kate-spade-pyjama', '1969525 KATE SPADE 2 PIECE PYJAMA SET')]);
assert.equal(result.source, 'cocoeast.ca · exact item number');
assert(result.title.includes('KATE SPADE'));
assert.equal(run([anchor('https://www.costco.ca/p/-/pajamas/4000442449', 'Kate Spade', 'Item 1969525')]).source, 'Costco listing');
console.log('Product lookup tests passed');

assert.equal(productQuery("Costco.ca", "1969525", "K.SPADE PJ C24 L96 P384 D61 $24.99"), "Costco.ca Item 1969525 K.SPADE PJ");
assert.equal(productQuery("Costco.ca", "1994132", "CK JEAN C28 L112 P448 D40 $29.99"), "Costco.ca Item 1994132 CK JEAN");
