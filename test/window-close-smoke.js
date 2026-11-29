const assert = require("assert");
const { app, BrowserWindow } = require("electron");
const failures = [];
process.on("uncaughtException", error => failures.push(error));
process.on("unhandledRejection", error => failures.push(error));
process.env.COSTCO_RECEIPT_ORGANIZER_COSTCO_CA_URL = "data:text/html,<h1>Local account fixture</h1>";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitForMain() {
  for (let i = 0; i < 100; i++) {
    const window = BrowserWindow.getAllWindows().find(w => !w.isDestroyed() && w.webContents.getURL().startsWith("http://127.0.0.1:"));
    if (window && await window.webContents.executeJavaScript("Boolean(window.receiptDesktop)").catch(() => false)) return window;
    await pause(100);
  }
  throw new Error("Main window did not open");
}
async function run() {
  require("../electron/main");
  await app.whenReady();
  const main = await waitForMain();
  await main.webContents.executeJavaScript('window.receiptDesktop.openCostcoSyncBrowser({market:"CA"})');
  const child = BrowserWindow.getAllWindows().find(w => w !== main);
  assert(child, "Sync child window should open");
  // Close sync during parent teardown, before the parent emits closed.
  main.webContents.once("destroyed", () => child.destroy());
  main.destroy();
  await pause(300);
  assert(main.isDestroyed());
  assert(child.isDestroyed(), "Closing the parent should close the sync window");
  assert.equal(failures.length, 0, failures.map(e => e.stack).join("\n"));
  app.emit("activate");
  const reopened = await waitForMain();
  assert.notEqual(reopened, main);
  reopened.destroy();
  console.log("Parent window close with sync window open: passed; main window reopens");
  app.exit(0);
}
run().catch(error => { console.error(error); app.exit(1); });
