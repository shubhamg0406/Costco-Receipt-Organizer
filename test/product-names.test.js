const assert = require("assert");
const { applyDealNames } = require("../src/ProductNames");
const product = (itemNumber, extra = {}) => ({ key: itemNumber, itemNumber, canonicalName: `RECEIPT ${itemNumber}`, productUrl: "", lookupStatus: "error", source: "Receipt name", ...extra });
const index = {
  dealsByMarket: { CA: [{ itemNumber: "0100", name: "AIR FRYER", pageUrl: "https://cocowest.ca/a", imageUrl: "https://example.com/a.jpg", source: "CocoWest" }], US: [] },
  products: { 100: product("100"), 200: product("200"), 300: product("300", { canonicalName: "Order By Item Number", productUrl: "https://www.costco.ca/x" }), 400: product("400", { canonicalName: "Saved", productUrl: "https://www.costco.ca/y" }) }
};
assert.deepEqual(applyDealNames(index).map(entry => entry.key), ["100", "300"]);
assert.deepEqual([index.products[100].canonicalName, index.products[100].lookupStatus], ["AIR FRYER", "matched"]);
assert.equal(index.products[200].lookupStatus, "error");
assert.deepEqual([index.products[300].productUrl, index.products[300].lookupStatus], ["", "pending"]);
assert.equal(index.products[400].canonicalName, "Saved");
assert.equal(applyDealNames(index).length, 0);
console.log("Product name tests passed");
