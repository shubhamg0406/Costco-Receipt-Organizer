const SEARCH_URL = 'https://search.costco.ca/api/apps/www_costco_ca/query/www_costco_ca_search';
// Public search application identifier shipped with Costco Canada's storefront.
const SEARCH_KEY = '134a4023-68d5-4138-8e03-8353667d5fb3';

function exactProduct(data, itemNumber) {
  const item = data?.response?.docs?.find(doc => String(doc.item_number) === String(itemNumber));
  if (!item || !item.item_product_name || !/^\d+$/.test(String(item.group_id))) return null;
  return {
    title: item.item_product_name,
    url: `https://www.costco.ca/p/-/${item.group_id}`,
    link: `https://www.costco.ca/p/-/${item.group_id}`,
    imageUrl: item.item_product_primary_image || item.image || '',
    query: String(itemNumber), domain: 'Costco.ca', source: 'Costco Canada product search'
  };
}

async function findCanadianProduct(itemNumber, fetcher = fetch) {
  if (!/^\d+$/.test(String(itemNumber))) return null;
  const url = new URL(SEARCH_URL);
  url.search = new URLSearchParams({ expoption: 'def', q: String(itemNumber), locale: 'en-CA', start: '0', expand: 'false', loc: '*', rows: '20' });
  const response = await fetcher(url, { headers: { Accept: 'application/json', 'x-api-key': SEARCH_KEY }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Costco Canada search unavailable (${response.status}).`);
  const data = await response.json();
  if (!Array.isArray(data?.response?.docs)) throw new Error('Costco Canada returned an invalid search response.');
  return exactProduct(data, itemNumber);
}

module.exports = { findCanadianProduct, exactProduct };
