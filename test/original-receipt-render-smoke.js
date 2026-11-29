const { app, BrowserWindow } = require('electron');
const fs=require('fs'),http=require('http');
const {createOriginalReceiptBrowser,captureOriginalReceiptHtml,printOriginalReceipt}=require('../electron/costco-original-receipts');
const assetDirectory = process.env.COSTCO_PUBLIC_ASSET_DIR;
if (!assetDirectory) throw new Error('Set COSTCO_PUBLIC_ASSET_DIR to a directory containing the current public Costco JS bundles and logo for this compatibility test.');
const asset = name => require('path').join(assetDirectory, name);
const server=http.createServer((req,res)=>{
 if(req.url.includes('costco-logo-black')) {res.setHeader('Content-Type','image/svg+xml');return res.end(fs.readFileSync(asset('costco-official-logo.svg')));}
 const paths={'/runtime.js':asset('costco-webpack.js'),'/framework.js':asset('costco-framework.js'),'/app.js':asset('costco-app.js'),'/ce.js':asset('costco-ce.js')};
 if(paths[req.url]) {res.setHeader('Content-Type','application/javascript');return res.end(fs.readFileSync(paths[req.url]));}
 res.setHeader('Content-Type','text/html');res.end(`<button role="tab">Warehouse</button><script src="/runtime.js"></script><script>const originalPush=webpackChunkmy_costco_web.push;webpackChunkmy_costco_web.push=function(x){return originalPush([x[0],x[1]]);};</script><script src="/framework.js"></script><script src="/ce.js"></script><script src="/app.js"></script><script>webpackChunkmy_costco_web.push=originalPush;</script>`);
});
server.listen(0,'127.0.0.1',async()=>{await app.whenReady();const source=new BrowserWindow({show:false});let browser,renderer;try{
 await source.loadURL(`http://127.0.0.1:${server.address().port}`);
 browser=await createOriginalReceiptBrowser(source.webContents);
 browser.webContents.on('console-message',(event,...args)=>console.log('renderer',...args));
 const raw={transactionBarcode:'22055220305092609092037',transactionDate:'2026-09-09',transactionDateTime:'2026-09-09T20:37:00',companyNumber:'4',warehouseName:'VANCOUVER BC',warehouseNumber:'552',warehouseCountry:'CA',warehouseState:'BC',warehouseCity:'VANCOUVER',warehouseAddress1:'605 EXPO BLVD',registerNumber:'203',transactionNumber:'509',operatorNumber:'703',documentType:'InWarehouse',transactionType:'purchase',membershipNumber:'fixture',totalItemCount:1,subTotal:10,taxes:1.2,total:11.2,itemArray:[{itemNumber:'123',itemDescription01:'FIXTURE ORIGINAL',unit:1,amount:10,taxFlag:'B'}],tenderArray:[],subTaxes:{aTaxAmount:0.7,aTaxLegend:'PST',bTaxAmount:0.5,bTaxLegend:'GST'},instantSavings:0};
 const html=await captureOriginalReceiptHtml(browser.webContents,raw);
 renderer=new BrowserWindow({show:false});const pdf=await printOriginalReceipt(renderer,html);if (!pdf.subarray(0, 4).equals(Buffer.from('%PDF'))) throw new Error('Invalid original PDF');console.log('Official Costco renderer PDF passed',pdf.length);app.exit(0);
}catch(e){console.error(e);if(browser) console.log(await browser.webContents.executeJavaScript('document.body.innerHTML.slice(-7000)'));app.exit(1);}});
