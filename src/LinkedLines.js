// Costco prints instant savings and fees as separate receipt lines that name the item
// they belong to, e.g. "/2055376", "TPD/JACKET" or "ECO FEE ADS/2055376". This module
// moves those amounts onto that item so they are not treated as purchases or returns.

const COUPON_NAME = /^(?:TPD|CPN)?\s*\/\s*(\S.*)$/i;
const FEE_NAME = /(?:FEE|DEPOSIT|\bDEP\b|ECO\b|ENVIRO|\bCRV\b|REDEMP|RECYCL|SURCHARGE|LEVY).*\/\s*(\d+)\s*$/i;

const round = value => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
const cleanNumber = value => String(value || "").replace(/^0+/, "").trim();

function parseLinkedLine(item, couponNumbers = new Set()) {
  const name = String(item.name || "").trim();
  const coupon = name.match(COUPON_NAME);
  if (coupon) return { type: "discount", target: coupon[1].trim() };
  const fee = name.match(FEE_NAME);
  if (fee) return { type: "fee", target: fee[1] };
  if (couponNumbers.has(cleanNumber(item.itemNumber))) return { type: "discount", target: "" };
  return null;
}

function findTarget(items, position, line, link, links) {
  const amount = Number(line.grossAmount ?? line.amount ?? 0);
  // Savings carry the opposite sign of their item; fees carry the same sign.
  const wantsPositive = link.type === "discount" ? amount < 0 : amount > 0;
  const candidates = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !links.has(item) && item.eventType !== "adjustment" && Number(item.grossAmount ?? item.amount ?? 0) !== 0
      && (Number(item.grossAmount ?? item.amount) > 0) === wantsPositive);
  const nearest = list => {
    const before = list.filter(entry => entry.index < position).reverse();
    const ordered = [...before, ...list.filter(entry => entry.index > position)];
    const unused = ordered.find(({ item }) => !(item.adjustments || []).some(entry => entry.lineNumber === line.itemNumber));
    return (unused || ordered[0])?.item || null;
  };
  const number = link.target.match(/^(\d+)\b/)?.[1];
  if (number) return nearest(candidates.filter(({ item }) => cleanNumber(item.itemNumber) === cleanNumber(number)));
  const word = link.target.toUpperCase().replace(/[^A-Z]/g, "").replace(/S$/, "");
  if (word.length >= 3) {
    const named = nearest(candidates.filter(({ item }) => String(item.name || "").toUpperCase().includes(word)));
    if (named) return named;
  }
  // Without an item number, rely on Costco printing savings directly below the item.
  let above = position - 1;
  while (above >= 0 && links.has(items[above])) above -= 1;
  const previous = candidates.find(entry => entry.index === above)?.item;
  return previous && Math.abs(amount) < Math.abs(Number(previous.grossAmount ?? previous.amount)) ? previous : null;
}

function applyAdjustments(item) {
  const sum = types => round(item.adjustments.filter(entry => types.includes(entry.type)).reduce((total, entry) => total + Number(entry.amount || 0), 0));
  item.discount = sum(["discount"]);
  item.fees = sum(["fee", "surcharge"]);
  item.adjustmentTotal = round(item.adjustments.reduce((total, entry) => total + Number(entry.amount || 0), 0));
  item.otherAdjustments = round(item.adjustmentTotal - item.discount - item.fees);
  item.amount = round(Number(item.grossAmount || 0) + item.adjustmentTotal);
  if (item.allocatedTax !== undefined) item.total = round(item.amount + item.allocatedTax);
}

function foldLinkedLines(items, couponNumbers = new Set()) {
  const links = new Map();
  for (const item of items) {
    if (item.eventType === "adjustment") continue;
    const link = parseLinkedLine(item, couponNumbers);
    if (link) links.set(item, link);
  }
  const folded = new Set();
  items.forEach((line, position) => {
    const link = links.get(line);
    if (!link) return;
    const adjustment = {
      amount: round(line.grossAmount ?? line.amount),
      type: link.type,
      label: link.type === "fee" ? line.name.replace(/\s*\/\s*\d+\s*$/, "") : "Instant savings",
      lineNumber: line.itemNumber,
      sourceLine: line.name
    };
    const target = findTarget(items, position, line, link, links);
    if (target) {
      target.adjustments = [...(target.adjustments || []), adjustment];
      if (line.allocatedTax) target.allocatedTax = round(Number(target.allocatedTax || 0) + line.allocatedTax);
      applyAdjustments(target);
      folded.add(line);
      return;
    }
    // Savings or fees for an item on another receipt, e.g. a later price adjustment.
    Object.assign(line, { eventType: "adjustment", status: "adjustment", grossAmount: 0, unitAmount: 0, adjustments: [adjustment] });
    applyAdjustments(line);
  });
  return items.filter(item => !folded.has(item));
}

module.exports = { foldLinkedLines, parseLinkedLine };
