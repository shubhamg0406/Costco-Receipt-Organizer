const assert = require("assert");
const { convertDigitalReceipt } = require("../src/DigitalReceiptImporter");
const { buildPriceMatches } = require("../src/DealScanner");
const { friendlySyncError } = require("../src/SyncErrors");

const base = { transactionBarcode: "1", transactionDate: "2026-01-02", warehouseCountry: "CA", warehouseState: "BC", transactionNumber: "1" };
const line = (itemNumber, itemDescription01, amount, extra = {}) => ({ itemNumber, itemDescription01, amount, unit: 1, itemUnitPriceAmount: 0, taxFlag: "", ...extra });
const convert = (lines, coupons, taxes, total, extra = {}) => convertDigitalReceipt({ ...base, itemArray: lines, couponArray: coupons.map(couponNumber => ({ couponNumber, associatedItemNumber: "0", amountCoupon: 0 })), taxes, total, ...extra });
const paid = receipt => Math.round(receipt.items.reduce((sum, item) => sum + item.total, 0) * 100) / 100;

// Savings and fees that name an item land on it, and the columns add up to what was paid.
const fryer = convert([line("5", "BANANAS", 2), line("100", "AIR FRYER", 124.99, { taxFlag: "B" }), line("900", "/100", -25), line("4330", "ECO FEE ADS/100", 1.35)], ["900"], 12, 115.34);
assert.deepEqual(fryer.items.map(item => item.name), ["BANANAS", "AIR FRYER"]);
const item = fryer.items[1];
assert.deepEqual([item.grossAmount, item.discount, item.fees, item.allocatedTax, item.total], [124.99, -25, 1.35, 12, 113.34]);
assert.equal(fryer.items[0].discount, 0);
assert.equal(paid(fryer), fryer.total);

// An item already bought at the sale price is not offered as a price match, even with a fee.
const deal = { id: "d", itemNumber: "100", name: "AIR FRYER", salePrice: 99.99, market: "CA" };
assert.equal(buildPriceMatches([fryer], [deal], { today: "2026-01-05", market: "CA" }).matches.length, 0);

// A coupon that names a product type goes to that item; two can share one item.
const pants = convert([line("7", "MILK", 5), line("8", "PJ SET", 48, { unit: 2 }), line("901", "TPD/PANTS", -5), line("901", "TPD/PANTS", -5)], ["901", "901"], 0, 43);
assert.deepEqual(pants.items.map(entry => entry.discount), [0, -10]);

// Returning a discounted item takes the savings back without becoming a purchase.
const refund = convert([line("8", "JACKET", -25), line("902", "TPD/JACKET", 5)], ["902"], 0, -20, { transactionType: "Refund" });
assert.equal(refund.items.length, 1);
assert.deepEqual([refund.items[0].eventType, refund.items[0].discount, refund.items[0].total], ["refund", 5, -20]);

// Coupon lines Costco lists twice are counted once.
const repeated = convert([line("8", "JEANS", 25), line("903", "TPD/JEANS", -8), line("903", "TPD/JEANS", -8)], ["903"], 0, 17);
assert.deepEqual([repeated.items.length, repeated.items[0].discount], [1, -8]);

// Savings for something on another receipt stay visible, but not as a return.
const orphan = convert([line("904", "TPD/555", -50)], ["904"], 0, -50, { transactionType: "Refund" });
assert.deepEqual([orphan.items.length, orphan.items[0].eventType, orphan.items[0].total], [1, "adjustment", -50]);

// Pack sizes that look like item references are left alone.
assert.equal(convert([line("8640", "SOAP", 5), line("9", "THERMO 40HC/8640", 30)], [], 0, 35).items.length, 2);

// Tax uses the printed rates and codes, after savings, unless the receipt shows otherwise.
const rates = { subTaxes: { aTaxPercent: 7, bTaxPercent: 5 } };
const taxLines = [line("1", "SHIRT", 30, { taxFlag: "B" }), line("905", "/1", -10), line("2", "CHIPS", 10, { taxFlag: "2" }), line("3", "MILK", 5, { taxFlag: "N" })];
const taxed = convert(taxLines, ["905"], 2.9, 37.9, rates);
assert.deepEqual(taxed.items.map(entry => entry.allocatedTax), [2.4, 0.5, 0]);
const fullPrice = convert(taxLines, ["905"], 4.1, 39.1, rates);
assert.deepEqual([fullPrice.items[0].allocatedTax, fullPrice.items[0].taxedBeforeSavings, paid(fullPrice)], [3.6, true, 39.1]);

// Currency follows the warehouse, not the site used to sync.
assert.equal(convert([line("9", "ROSES", 18)], [], 0, 18, { warehouseCountry: "US", currencyCode: "CAD" }).currency, "USD");

assert(friendlySyncError('400: "Unverified membership: 1"', "US").includes("Market set to Canada"));
assert(!friendlySyncError('400: "Unverified membership: 1"', "US").includes("400"));
assert.equal(friendlySyncError("Offline", "US"), "Offline");
console.log("Linked line tests passed");
