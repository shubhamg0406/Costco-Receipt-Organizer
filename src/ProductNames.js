// Fills in product names and photos from sale listings the app has already downloaded for
// Price Match, matched by exact item number. This makes no extra requests to Costco.
const JUNK_TITLE = /^order by item number$/i;
const cleanNumber = value => String(value || "").replace(/^0+/, "").trim();

function applyDealNames(index) {
  const deals = new Map();
  for (const deal of Object.values(index.dealsByMarket || {}).flat()) {
    const number = cleanNumber(deal.itemNumber);
    if (number && deal.name && deal.pageUrl && !deals.has(number)) deals.set(number, deal);
  }
  const changed = [];
  for (const product of Object.values(index.products || {})) {
    const junk = JUNK_TITLE.test(String(product.canonicalName || "").trim());
    if (junk) Object.assign(product, { canonicalName: "", productUrl: "", imageUrl: "", autoMatched: false, source: "Receipt name", enrichmentStatus: "needs-enrichment", lookupStatus: "pending", lookupAttemptedAt: null });
    const deal = product.productUrl ? null : deals.get(cleanNumber(product.itemNumber));
    if (deal) {
      Object.assign(product, {
        canonicalName: deal.name,
        productUrl: deal.pageUrl,
        imageUrl: deal.imageUrl || "",
        source: `${deal.source} sale listing · exact item number`,
        autoMatched: true,
        enrichmentStatus: "enriched",
        lookupStatus: "matched",
        lookupAttemptedAt: new Date().toISOString()
      });
    }
    if (junk || deal) changed.push(product);
  }
  return changed;
}

module.exports = { applyDealNames };
