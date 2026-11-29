const assert = require('assert');
const http = require('http');
const { app, BrowserWindow } = require('electron');
let submission;
const server = http.createServer((req, res) => {
  if (req.url === '/auth') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      submission = { method: req.method, body, referrer: req.headers.referer, agent: req.headers['user-agent'] };
      res.writeHead(200, { 'Content-Type': 'text/html', 'Set-Cookie': 'fixture_session=complete; Path=/; SameSite=Lax' });
      res.end('<script>window.opener.postMessage("fixture-auth-complete", location.origin);window.close();</script>');
    });
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end('<h1>Mock login</h1><form action="/auth" method="POST" target="fixture-login"><input name="fixture" value="test-only"></form><script>window.addEventListener("message", e => {if(e.data === "fixture-auth-complete") window.loginComplete = true;});</script>');
});
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(fn) {
  for (let i = 0; i < 100; i++) {
    const result = await fn();
    if (result) return result;
    await pause(100);
  }
  throw new Error('Login fixture timed out');
}
server.listen(0, '127.0.0.1', async () => {
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    process.env.COSTCO_RECEIPT_ORGANIZER_COSTCO_CA_URL = `${origin}/account`;
    require('../electron/main');
    await app.whenReady();
    const main = await waitFor(async () => {
      const w = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith('http://127.0.0.1:') && !w.webContents.getURL().startsWith(origin));
      return w && await w.webContents.executeJavaScript('Boolean(window.receiptDesktop)').catch(() => false) ? w : null;
    });
    await main.webContents.executeJavaScript('window.receiptDesktop.openCostcoSyncBrowser({market:"CA"})');
    const sync = BrowserWindow.getAllWindows().find(w => w.webContents.getURL() === `${origin}/account`);
    assert(sync);
    sync.webContents.on('did-create-window', popup => {
      assert.equal(popup.webContents.getLastWebPreferences().nodeIntegration, false);
      assert.equal(popup.webContents.getLastWebPreferences().sandbox, true);
    });
    await sync.webContents.executeJavaScript('document.querySelector("form").submit()');
    await waitFor(() => sync.webContents.executeJavaScript('Boolean(window.loginComplete)'));
    assert.equal(submission.method, 'POST');
    assert.equal(submission.body, 'fixture=test-only');
    assert.equal(submission.referrer, `${origin}/account`);
    assert(submission.agent.includes(`Chrome/${process.versions.chrome}`));
    assert.equal(sync.webContents.getURL(), `${origin}/account`);
    const cookies = await sync.webContents.session.cookies.get({ url: origin, name: 'fixture_session' });
    assert.equal(cookies[0]?.value, 'complete');
    console.log('Login popup passed: POST body, referrer, opener callback, shared session and browser version preserved');
    server.close();
    app.exit(0);
  } catch (error) {
    console.error(error);
    server.close();
    app.exit(1);
  }
});
