const assert = require("assert");
const http = require("http");
const { app, BrowserWindow } = require("electron");
const { injectSyncToolbar } = require("../electron/costco-sync");

const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const PRODUCT_URL = "https://www.costco.ca/p/-/licensed-womens-pajama-set-2-piece/4000442449";
const US_PRODUCT_URL = "https://www.costco.com/p/-/licensed-womens-pajama-set-2-piece/4000442449";
const IMAGE_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");

let requireVerification = false;
let delayedResult = false;
const mockServer = http.createServer((request, response) => {
  if (request.url.startsWith("/image.png")) {
    response.writeHead(200, { "Content-Type": "image/png", "Content-Length": IMAGE_PNG.length });
    return response.end(IMAGE_PNG);
  }
  if (request.url.startsWith("/search")) {
    if (requireVerification) { response.writeHead(200, { "Content-Type": "text/html" }); return response.end("<html><body>Our systems have detected unusual traffic. Verify you are not a robot.</body></html>"); }
    const origin = `http://127.0.0.1:${mockServer.address().port}`;
    const productUrl = new URL(request.url, origin).searchParams.get("q")?.startsWith("Costco.com") ? US_PRODUCT_URL : PRODUCT_URL;
    const page = `<!doctype html><html><body><main><a href="${productUrl}"><article><img src="${origin}/image.png" width="160" height="120" alt="Product"><h3>Licensed Women's Pajama Set, 2-piece</h3><span>Item 1969525</span></article></a></main></body></html>`;
    const output = delayedResult ? `<html><body><main id="delayed"></main><script>setTimeout(() => { document.getElementById("delayed").innerHTML = ${JSON.stringify(page.match(/<main>([\s\S]*)<\/main>/)[1])}; }, 2200);</script></body></html>` : page;
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": Buffer.byteLength(output) });
    return response.end(output);
  }
  const page = "<!doctype html><html><body><main><h1>Costco account fixture</h1></main></body></html>";
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": Buffer.byteLength(page) });
  response.end(page);
});

// Stand in for Costco.ca's search, which refuses automated requests. Other requests are untouched.
const canadianSearches = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.hostname !== "search.costco.ca") return realFetch(input, options);
  canadianSearches.push(url.searchParams.get("q"));
  const docs = [
    { item_number: "19695250", item_product_name: "A different item", group_id: "1" },
    { item_number: "1969525", item_product_name: "Licensed Women's Pajama Set, 2-piece", group_id: "4000442449" }
  ];
  return Promise.resolve(new Response(JSON.stringify({ response: { docs } }), { status: 200 }));
};

async function waitFor(callback, label, timeout = 25000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const value = await callback().catch(() => null);
    if (value) return value;
    await pause(150);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function run() {
  require("../electron/main");
  await app.whenReady();

  const mainWindow = await waitFor(async () => {
    const candidate = BrowserWindow.getAllWindows().find(window => /Costco Receipt Organizer/.test(window.getTitle()) && /^http:\/\/127\.0\.0\.1:/.test(window.webContents.getURL()));
    if (!candidate) return null;
    const ready = await candidate.webContents.executeJavaScript(`Boolean(window.receiptDesktop?.openCostcoSyncBrowser && document.querySelector('[data-view="receipts"]'))`);
    return ready ? candidate : null;
  }, "the Costco Receipt Organizer desktop window");

  const runs = [];
  for (const market of ["CA", "US"]) {
    const marketLabel = market === "US" ? "United States" : "Canada";
    const result = await mainWindow.webContents.executeJavaScript(`window.receiptDesktop.openCostcoSyncBrowser({ market: ${JSON.stringify(market)} })`);
    assert.equal(result.market, market);
    const syncWindow = await waitFor(async () => BrowserWindow.getAllWindows().find(window => window !== mainWindow && !window.isDestroyed()), `the Costco ${marketLabel} sync window`);
    await waitFor(async () => await syncWindow.webContents.executeJavaScript(`Boolean(document.querySelector("#receipt-costco-sync-bar"))`), `the Costco ${marketLabel} sync toolbar`);
    const loadedUrl = syncWindow.webContents.getURL();

    const toolbar = await waitFor(async () => {
      await injectSyncToolbar(syncWindow.webContents, {
        market,
        status: "105 receipts are now in Costco Receipt Organizer. Sync is up to date; choose Done to close.",
        accountLabel: "member@example.com · Member 123456789012",
        progress: 100,
        complete: true
      });
      const current = await syncWindow.webContents.executeJavaScript(`(() => {
        const bar = document.querySelector("#receipt-costco-sync-bar");
        return bar ? { text: bar.innerText, buttons: [...bar.querySelectorAll("button")].map(button => button.textContent) } : null;
      })()`);
      return current?.text.includes("member@example.com") ? current : null;
    }, `the settled Costco ${marketLabel} sync toolbar`);
    assert(toolbar.text.includes(`Costco ${marketLabel}`));
    assert(toolbar.text.includes("member@example.com"));
    assert(toolbar.text.includes("Member 123456789012"));
    assert(toolbar.text.includes("Sync is up to date"));
    assert(toolbar.buttons.includes("Done"));

    await syncWindow.webContents.executeJavaScript(`[...document.querySelectorAll("#receipt-costco-sync-bar button")].find(button => button.textContent === "Done").click()`);
    await waitFor(async () => syncWindow.isDestroyed(), `the Costco ${marketLabel} sync window to close`);
    assert.equal(BrowserWindow.getAllWindows().filter(window => !window.isDestroyed()).length, 1);
    runs.push({ opened: result, loadedUrl, toolbar, closed: true });
  }

  // Canada looks items up in Costco.ca's own search, by exact item number.
  const canadian = await mainWindow.webContents.executeJavaScript(`window.receiptDesktop.findCostcoProduct({ itemNumber: "1969525", name: "K.SPADE PJ", domain: "Costco.ca" })`);
  assert.equal(canadian.url, "https://www.costco.ca/p/-/4000442449");
  assert.equal(canadian.source, "Costco Canada product search");
  assert.deepEqual(canadianSearches, ["1969525"]);

  // The U.S. uses a web search, which can be slow or ask for verification.
  delayedResult = true;
  const automatic = await mainWindow.webContents.executeJavaScript(`window.receiptDesktop.findCostcoProduct({ itemNumber: "1969525", name: "K.SPADE PJ", domain: "Costco.com" })`);
  assert.equal(automatic.url, US_PRODUCT_URL);
  delayedResult = false;
  requireVerification = true;
  const verificationError = await mainWindow.webContents.executeJavaScript(`window.receiptDesktop.findCostcoProduct({ itemNumber: "1969525", name: "K.SPADE PJ", domain: "Costco.com" }).then(() => "", error => error.message)`);
  assert(verificationError.includes("verification"));
  requireVerification = false;
  const productResult = await mainWindow.webContents.executeJavaScript(`window.receiptDesktop.openProductBrowser({ itemNumber: "1969525", name: "K.SPADE PJ", domain: "Costco.ca" })`);
  const productWindow = await waitFor(async () => BrowserWindow.getAllWindows().find(window => window !== mainWindow && !window.isDestroyed() && window.webContents.getURL().includes("receipt-product-browser")), "the product-details mini browser");
  await waitFor(async () => await productWindow.webContents.executeJavaScript(`document.querySelector("#receipt-product-browser-bar")?.innerText.includes("Saved exact item match")`), "the first Costco result to be saved");
  const productToolbar = await productWindow.webContents.executeJavaScript(`(() => {
    const bar = document.querySelector("#receipt-product-browser-bar");
    return { text: bar.innerText, buttons: [...bar.querySelectorAll("button")].map(button => button.textContent) };
  })()`);
  const productLoadedUrl = productWindow.webContents.getURL();
  assert(productResult.query.includes("1969525"));
  assert(productToolbar.text.includes("Saved exact item match"));
  assert(productToolbar.buttons.includes("Done"));
  const savedProduct = await mainWindow.webContents.executeJavaScript(`fetch("/api/products").then(response => response.json()).then(data => data.products.find(product => String(product.key) === "1969525"))`);
  assert.equal(savedProduct.productUrl, PRODUCT_URL);
  assert.equal(savedProduct.canonicalName, "Licensed Women's Pajama Set, 2-piece");
  assert(savedProduct.imageUrl.includes("/image.png"));
  assert.equal(savedProduct.source, "Costco listing");
  await productWindow.webContents.executeJavaScript(`[...document.querySelectorAll("#receipt-product-browser-bar button")].find(button => button.textContent === "Done").click()`);
  await waitFor(async () => productWindow.isDestroyed(), "the product-details mini browser to close");

  console.log(JSON.stringify({ runs, productBrowser: { opened: productResult, loadedUrl: productLoadedUrl, toolbar: productToolbar, saved: { name: savedProduct.canonicalName, hasImage: Boolean(savedProduct.imageUrl), source: savedProduct.source }, closed: true } }, null, 2));
  mainWindow.destroy();
}

mockServer.listen(0, "127.0.0.1", async () => {
  const origin = `http://127.0.0.1:${mockServer.address().port}`;
  process.env.COSTCO_RECEIPT_ORGANIZER_PRODUCT_SEARCH_URL = `${origin}/search`;
  process.env.COSTCO_RECEIPT_ORGANIZER_COSTCO_CA_URL = `${origin}/account?market=CA`;
  process.env.COSTCO_RECEIPT_ORGANIZER_COSTCO_US_URL = `${origin}/account?market=US`;
  try {
    await run();
    await new Promise(resolve => mockServer.close(resolve));
    app.exit(0);
  } catch (error) {
    console.error(error.stack || error);
    mockServer.close();
    app.exit(1);
  }
});
