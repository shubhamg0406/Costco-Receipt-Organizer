const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'costco-original-test-'));
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, COSTCO_RECEIPTS_DIR: dir, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server startup timed out')), 10000);
      child.stdout.on('data', data => { if (String(data).includes('running at')) { clearTimeout(timer); resolve(); } });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`Server exited ${code}`)); });
    });
    const api = (route, options) => fetch(`http://127.0.0.1:${port}${route}`, options);
    const raw = { transactionBarcode: 'archive-fixture-123', transactionDate: '2026-09-09', warehouseCountry: 'CA', warehouseNumber: '552', transactionNumber: '123', total: 10, subTotal: 10, taxes: 0, itemArray: [{ itemNumber: '123', itemDescription01: 'TEST', amount: 10, unit: 1 }] };
    const sync = async () => (await api('/api/sync/costco-receipt?market=CA', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(raw) })).json();
    const initial = await sync();
    assert.equal(initial.needsPdf, true);
    const id = initial.receipt.id;
    const pdfRoute = `/api/sync/costco-receipt/${id}/pdf`;
    const fileRoute = `/api/receipts/${id}/file`;
    const old = Buffer.from('%PDF-old generated fixture');
    const indexPath = path.join(dir, 'index.json');
    const index = JSON.parse(fs.readFileSync(indexPath));
    index.receipts[0].storedName = `${id}.pdf`;
    index.receipts[0].source.generatedPdf = true;
    fs.writeFileSync(path.join(dir, 'receipts', `${id}.pdf`), old);
    fs.writeFileSync(indexPath, JSON.stringify(index));
    assert.equal((await api(fileRoute)).status, 404, 'Legacy generated document must not open as an original');
    assert.equal((await sync()).needsPdf, true);
    assert.equal((await api(pdfRoute, { method: 'PUT', body: old })).status, 400);
    const original = Buffer.from('%PDF-original Costco print fixture');
    const upload = data => api(pdfRoute, { method: 'PUT', headers: { 'X-Receipt-Document-Source': 'costco-print' }, body: data });
    assert.equal((await upload(original)).status, 200);
    assert.deepEqual(Buffer.from(await (await api(fileRoute)).arrayBuffer()), original);
    assert.deepEqual(fs.readFileSync(path.join(dir, 'receipts', '.legacy-generated', `${id}.pdf`)), old);
    assert.equal((await sync()).needsPdf, false, 'Later sync must skip archived originals');
    assert.equal((await (await upload(old)).json()).skipped, true);
    assert.deepEqual(Buffer.from(await (await api(fileRoute)).arrayBuffer()), original, 'Original must never be overwritten');
    console.log('Original receipt archive tests passed');
  } finally { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode = 1; });
