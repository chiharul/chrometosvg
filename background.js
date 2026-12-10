// Toolbar click or Alt+Shift+S: inject the selection overlay into the current tab.
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["vector.js", "content.js"],
    });
  } catch (err) {
    // chrome://, the Web Store and some other pages don't allow scripts.
    console.warn("Area to SVG: can't run on this page:", err);
    await chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: "#ef4444" });
    await chrome.action.setBadgeText({ tabId: tab.id, text: "✕" });
    await chrome.action.setTitle({ tabId: tab.id, title: "Area to SVG can't run on this page" });
    setTimeout(() => {
      chrome.action.setBadgeText({ tabId: tab.id, text: "" }).catch(() => {});
    }, 2500);
  }
});

// The content script asks for a screenshot of the visible tab once the user
// has finished dragging (and the overlay has been removed).
const HOST = "com.areatosvg.clipboard";

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Hand the SVG to the local helper, which saves it and puts the file on the
  // Windows clipboard (see helper/), so Obsidian pastes it as an attachment.
  if (msg?.type === "copySvgFile") {
    chrome.runtime
      .sendNativeMessage(HOST, { svg: msg.svg, name: msg.name })
      .then((r) => sendResponse(r || { ok: false, error: "No reply from helper" }))
      .catch((err) => {
        const error = String(err?.message || err);
        sendResponse({ ok: false, error, missing: /not found|forbidden/i.test(error) });
      });
    return true;
  }

  if (msg?.type !== "capture") return;
  chrome.tabs
    .captureVisibleTab(sender.tab.windowId, { format: "png" })
    .then((dataUrl) => sendResponse({ dataUrl }))
    .catch((err) => sendResponse({ error: String(err?.message || err) }));
  return true; // keep the channel open for the async response
});
