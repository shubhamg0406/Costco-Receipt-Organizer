const { BrowserWindow } = require('electron');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(contents, expression, message, timeout = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (contents.isDestroyed()) throw new Error('Costco receipt renderer was closed.');
    const value = await contents.executeJavaScript(expression);
    if (value) return value;
    await pause(50);
  }
  throw new Error(message);
}

// Load Costco once per sync, sharing its authenticated browser session.
// Each receipt then uses Costco's own component and print styles, with no list navigation.
async function createOriginalReceiptBrowser(sourceContents) {
  const window = new BrowserWindow({
    show: false,
    webPreferences: { session: sourceContents.session, contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  try {
    window.webContents.setUserAgent(sourceContents.getUserAgent());
    const url = await sourceContents.executeJavaScript(`(() => {
      const link = [...document.querySelectorAll('a[href]')].find(a => /ordersandpurchases/i.test(a.href));
      return link ? link.href : location.href;
    })()`);
    await window.loadURL(url);
    await waitFor(window.webContents, `Boolean(window.webpackChunkmy_costco_web && document.querySelector('[role="tab"]'))`, 'Costco receipt application did not load.');
    // Electron hides errors thrown inside page scripts behind "Script failed to execute",
    // so the adapter returns its error message and it is rethrown here.
    const setupError = await window.webContents.executeJavaScript(`(() => { try {
      let require;
      window.webpackChunkmy_costco_web.push([['receipt-archive-' + Date.now()], {}, runtime => { require = runtime; }]);
      const modules = Object.entries(require.m);
      const find = predicate => {
        const entry = modules.find(([id, factory]) => predicate(factory.toString()));
        if (!entry) throw new Error('Costco changed its receipt renderer. Original PDFs cannot be saved until the adapter is updated.');
        return require(entry[0]);
      };
      const warehouse = find(s => s.includes('InWarehouseReceipt_OrdersAndPurchases')).default;
      const gas = find(s => s.includes('GasCarReceipt') && s.includes('dataToPrint')).default;
      const dom = find(s => /\\.createPortal=/.test(s) && /\\.render=/.test(s));
      // These dependencies are supplied by Costco's loaded application, not bundled copies.
      // Webpack module ids change whenever Costco redeploys, so the last known id is only
      // tried first; otherwise each module is found by its source and checked by its exports.
      const tryRequire = id => { try { return require(id); } catch { return null; } };
      const resolve = (label, knownId, hint, ...validators) => {
        const known = tryRequire(knownId);
        if (known && validators.some(valid => valid(known))) return known;
        for (const valid of validators) {
          for (const [id, factory] of modules) {
            if (!hint(factory.toString())) continue;
            const candidate = tryRequire(id);
            if (candidate && valid(candidate)) return candidate;
          }
        }
        throw new Error('Costco changed its receipt renderer (' + label + ' not found). Original PDFs cannot be saved until the adapter is updated.');
      };
      const isFn = value => typeof value === 'function';
      const React = resolve('React', 96540,
        s => s.includes('react.element') || s.includes('react.transitional.element'),
        m => isFn(m.createElement) && isFn(m.useState) && isFn(m.Component));
      const { Provider } = resolve('Redux Provider', 39204,
        s => s.includes('Provider') && (s.includes('useSelector') || s.includes('ReactReduxContext')),
        m => isFn(m.Provider) && (isFn(m.useSelector) || isFn(m.connect)));
      const { ThemeProvider } = resolve('ThemeProvider', 98591,
        s => s.includes('ThemeProvider'),
        m => isFn(m.ThemeProvider) && isFn(m.createTheme),
        m => isFn(m.ThemeProvider));
      const { MuiCostcoTheme: theme } = find(s => s.includes('t.MuiCostcoTheme=') && s.includes('createTheme'));
      const store = find(s => s.includes('setChangeListener') && s.includes('runSaga') && s.includes('createStore')).default;
      if (!React.createElement || !Provider || !ThemeProvider || !store?.getState || !dom.render) throw new Error('Costco receipt renderer is incompatible.');
      const host = document.createElement('div'); host.id = 'costco-original-archive'; document.body.append(host);
      window.costcoOriginalArchive = {
        render(raw) {
          dom.unmountComponentAtNode(host);
          const component = /gas|fuel|car.?wash/i.test(String(raw.documentType) + ' ' + String(raw.receiptType)) ? gas : warehouse;
          dom.render(React.createElement(Provider, { store }, React.createElement(ThemeProvider, { theme }, React.createElement(component, { warehouseReceiptData: raw, inwarehouseData: [raw], setPopup: () => {} }))), host);
          host.dataset.transactionBarcode = String(raw.transactionBarcode || '');
        },
        sourceUrl: location.href
      };
      return null;
    } catch (error) { return String(error && error.message || error); } })()`);
    if (setupError) throw new Error(setupError);
    return window;
  } catch (error) {
    window.destroy();
    throw error;
  }
}

async function captureOriginalReceiptHtml(contents, raw) {
  const barcode = String(raw.transactionBarcode || '').trim();
  if (!barcode) throw new Error('Costco receipt has no transaction barcode; its original cannot be matched safely.');
  const renderError = await contents.executeJavaScript(`(() => { try { window.costcoOriginalArchive.render(${JSON.stringify(raw)}); return null; } catch (error) { return 'Costco receipt could not be rendered: ' + String(error && error.message || error); } })()`);
  if (renderError) throw new Error(renderError);
  // Costco's Print Receipt handler copies dataToPrint.innerHTML into its print frame.
  // Archive that exact same markup, with the original logo and barcode images embedded.
  return waitFor(contents, `(() => {
    const source = document.querySelector('#costco-original-archive #dataToPrint');
    if (!source || document.getElementById('costco-original-archive').dataset.transactionBarcode !== ${JSON.stringify(barcode)}) return false;
    if (!${/gas|fuel|car.?wash/i.test(String(raw.documentType) + ' ' + String(raw.receiptType))} && !source.textContent.includes(${JSON.stringify(barcode)})) return false;
    if (![...source.querySelectorAll('img')].every(image => image.complete && image.naturalWidth > 0)) return false;
    const clone = source.cloneNode(true);
    const images = [...source.querySelectorAll('img')];
    for (const [index, image] of [...clone.querySelectorAll('img')].entries()) {
      const original = images[index];
      if (original.src.startsWith('data:')) continue;
      const canvas = document.createElement('canvas'); canvas.width = original.naturalWidth; canvas.height = original.naturalHeight;
      try { canvas.getContext('2d').drawImage(original, 0, 0); image.src = canvas.toDataURL('image/png'); }
      catch { image.src = original.src; }
    }
    return '<!doctype html><html><head><base href="' + document.baseURI.replace(/"/g, '&quot;') + '"></head><body>' + clone.innerHTML + '</body></html>';
  })()`, 'Costco original print document or its barcode did not finish rendering.');
}

async function printOriginalReceipt(renderer, html) {
  await renderer.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await waitFor(renderer.webContents, `document.readyState === 'complete' && [...document.images].every(image => image.complete && image.naturalWidth > 0)`, 'Original receipt images could not be archived.');
  await renderer.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
  return renderer.webContents.printToPDF({ printBackground: true, pageSize: 'A4', preferCSSPageSize: true });
}

module.exports = { createOriginalReceiptBrowser, captureOriginalReceiptHtml, printOriginalReceipt };
