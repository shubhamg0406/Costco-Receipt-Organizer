// Costco can sign a member in but still refuse to return receipts when that country's site
// does not recognize the membership number, for example after a card is replaced.
function friendlySyncError(message, market = "CA") {
  const text = String(message || "Costco Sync could not finish");
  if (!/unverified membership/i.test(text)) return text;
  const us = String(market).toUpperCase() === "US";
  const [site, here, other] = us ? ["Costco.com", "U.S.", "Canada"] : ["Costco.ca", "Canadian", "United States"];
  return `${site} could not verify this membership. This can happen after a card is replaced or if you joined in the other country. Try syncing with Market set to ${other}; it can include ${here} purchases too.`;
}

module.exports = { friendlySyncError };
