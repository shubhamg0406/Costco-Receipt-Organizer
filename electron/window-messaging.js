// A parent window's WebContents can be destroyed before its window emits closed.
function sendToWindow(window, channel, payload) {
  if (!window || window.isDestroyed()) return false;
  const contents = window.webContents;
  if (!contents || contents.isDestroyed()) return false;
  try {
    contents.send(channel, payload);
    return true;
  } catch (error) {
    if (window.isDestroyed() || contents.isDestroyed()) return false;
    throw error;
  }
}

module.exports = { sendToWindow };
