const path = require("node:path");

const MAX_BASE_LENGTH = 150;

function cleanSegment(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[/:\\]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

// Return labels the user typed in the receipt cart, cleaned and de-duplicated.
function normalizeReturnLabels(labels) {
  const seen = new Set();
  const result = [];
  for (const label of Array.isArray(labels) ? labels : []) {
    const clean = cleanSegment(label);
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    result.push(clean);
  }
  return result;
}

// File name for a receipt in a bundle: its return labels ("CK gene, Serum.pdf")
// when it has any, otherwise its library file name. Duplicates get " (2)", " (3)".
function bundleFileName(receipt, usedNames, labels) {
  const returnLabels = normalizeReturnLabels(labels);
  const original = cleanSegment(receipt.fileName || `${receipt.id}.pdf`).replace(/^\.+/, "") || `${receipt.id}.pdf`;
  const extension = path.extname(original) || ".pdf";
  let base = returnLabels.length ? returnLabels.join(", ") : path.basename(original, path.extname(original));
  base = base.replace(/^\.+/, "").slice(0, MAX_BASE_LENGTH).trim() || String(receipt.id);
  let name = `${base}${extension}`;
  let copy = 2;
  while (usedNames.has(name.toLowerCase())) name = `${base} (${copy++})${extension}`;
  usedNames.add(name.toLowerCase());
  return name;
}

module.exports = { normalizeReturnLabels, bundleFileName };
