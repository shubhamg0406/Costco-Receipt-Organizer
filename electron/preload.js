const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("receiptDesktop", {
  openReceiptFolder: receiptId => ipcRenderer.invoke("open-receipt-folder", receiptId),
  copyReceiptsToFolder: (receiptIds, labelsByReceipt) => ipcRenderer.invoke("copy-receipts-to-folder", receiptIds, labelsByReceipt),
  zipReceipts: (receiptIds, labelsByReceipt) => ipcRenderer.invoke("zip-receipts", receiptIds, labelsByReceipt),
  shareReceipts: (receiptIds, labelsByReceipt) => ipcRenderer.invoke("share-receipts", receiptIds, labelsByReceipt),
  openCostcoSyncBrowser: options => ipcRenderer.invoke("open-costco-sync-browser", options),
  openProductBrowser: item => ipcRenderer.invoke("open-product-browser", item),
  findCostcoProduct: item => ipcRenderer.invoke("find-costco-product", item),
  extractProductMetadata: productUrl => ipcRenderer.invoke("extract-product-metadata", productUrl),
  onProductSearchReady: callback => {
    const listener = () => callback();
    ipcRenderer.on("product-search-ready", listener);
    return () => ipcRenderer.removeListener("product-search-ready", listener);
  },
  onProductMetadataSaved: callback => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("product-metadata-saved", listener);
    return () => ipcRenderer.removeListener("product-metadata-saved", listener);
  },
  onReceiptSyncProgress: callback => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("receipt-sync-progress", listener);
    return () => ipcRenderer.removeListener("receipt-sync-progress", listener);
  }
});
