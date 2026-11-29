const assert = require('node:assert/strict');
const { exactProduct, findCanadianProduct } = require('../src/CostcoProductSearch');
const product = { item_number: '123456', group_id: '400001', item_product_name: 'Real product', image: 'https://example.com/image.png' };
(async () => {
  assert.equal(exactProduct({ response: { docs: [product] } }, '123'), null, 'Partial numbers must never match');
  assert.equal(exactProduct({ response: { docs: [product] } }, '999999'), null, 'Unrelated fallback search results must be rejected');
  const result = await findCanadianProduct('123456', async (url, options) => {
    assert.equal(url.searchParams.get('q'), '123456');
    assert.equal(url.searchParams.get('locale'), 'en-CA');
    assert(options.signal);
    return { ok: true, json: async () => ({ response: { docs: [{ ...product, item_number: '999' }, product] } }) };
  });
  assert.equal(result.title, product.item_product_name);
  assert.equal(result.url, 'https://www.costco.ca/p/-/400001');
  assert.equal(result.imageUrl, product.image);
  await assert.rejects(findCanadianProduct('123456', async () => ({ ok: false, status: 429 })), /429/);
  await assert.rejects(findCanadianProduct('123456', async () => ({ ok: true, json: async () => ({}) })), /invalid/);
  assert.equal(await findCanadianProduct('name:not-an-item', () => { throw Error('must not fetch'); }), null);
  console.log('Costco Canada product search tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
