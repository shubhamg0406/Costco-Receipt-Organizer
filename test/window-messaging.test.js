const assert = require("assert");
const { sendToWindow } = require("../electron/window-messaging");
const payload = { phase: "browser-closed" };
assert.equal(sendToWindow(null, "progress", payload), false);
assert.equal(sendToWindow({ isDestroyed: () => true }, "progress", payload), false);
const window = {
  isDestroyed: () => false,
  webContents: { isDestroyed: () => true, send: () => assert.fail("Sent to destroyed contents") }
};
assert.equal(sendToWindow(window, "progress", payload), false);
window.webContents.isDestroyed = () => false;
window.webContents.send = (channel, data) => {
  assert.equal(channel, "progress");
  assert.equal(data, payload);
};
assert.equal(sendToWindow(window, "progress", payload), true);
window.webContents.send = () => {
  window.webContents.isDestroyed = () => true;
  throw new TypeError("Object has been destroyed");
};
assert.equal(sendToWindow(window, "progress", payload), false);
window.webContents.isDestroyed = () => false;
window.webContents.send = () => { throw new Error("Unexpected send failure"); };
assert.throws(() => sendToWindow(window, "progress", payload), /Unexpected send failure/);
console.log("Window messaging tests passed");
