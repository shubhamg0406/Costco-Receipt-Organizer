const assert = require("node:assert/strict");
const { bundleFileName, normalizeReturnLabels } = require("../electron/receipt-bundle-names");

const receipt = { id: "costco-abc", fileName: "Costco 2026-11-26 631.pdf" };

assert.equal(bundleFileName(receipt, new Set()), "Costco 2026-11-26 631.pdf", "No labels keeps the library name");
assert.equal(bundleFileName(receipt, new Set(), []), "Costco 2026-11-26 631.pdf");
assert.equal(bundleFileName(receipt, new Set(), ["CK gene"]), "CK gene.pdf");
assert.equal(bundleFileName(receipt, new Set(), ["CK gene", "Serum"]), "CK gene, Serum.pdf", "Labels join in the order added");

assert.deepEqual(normalizeReturnLabels(["  CK  gene ", "ck gene", "", null, "Serum"]), ["CK gene", "Serum"], "Trims, collapses spaces, drops blanks and case-insensitive duplicates");
assert.equal(bundleFileName(receipt, new Set(), ["Shirt 2/3: blue\\red"]), "Shirt 2-3- blue-red.pdf", "Path separators cannot escape the folder");
assert.equal(bundleFileName(receipt, new Set(), ["..hidden"]), "hidden.pdf", "No hidden files");
assert.equal(bundleFileName(receipt, new Set(), ["x".repeat(400)]).length, 154, "Long names are capped");

const used = new Set();
assert.equal(bundleFileName(receipt, used, ["Serum"]), "Serum.pdf");
assert.equal(bundleFileName({ id: "costco-def", fileName: "Other.pdf" }, used, ["serum"]), "serum (2).pdf", "Two receipts with the same label do not overwrite each other");

assert.equal(bundleFileName({ id: "costco-xyz" }, new Set()), "costco-xyz.pdf", "Falls back to the receipt id");

console.log("Receipt bundle name tests passed");
