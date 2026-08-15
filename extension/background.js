chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") {
    chrome.storage.local.set({ enabled: true, darkMode: false });
  }
});

// This function runs inside the PAGE'S MAIN WORLD (not the extension context).
// It has access to the page's fetch (which Telegram's SW will serve correctly).
// Telegram's SW serves video in partial chunks via Content-Range, so we must
// loop with incrementing Range offsets until all bytes are received.
function mainWorldDownloader(url, fileName, channelId) {
  const RANGE_REGEX = /^bytes (\d+)-(\d+)\/(\d+)$/;

  (async () => {
    try {
      const allChunks = [];
      let nextOffset = 0;
      let totalSize = null;

      while (true) {
        const res = await fetch(url, {
          method: 'GET',
          headers: { 'Range': 'bytes=' + nextOffset + '-' }
        });

        if (![200, 206].includes(res.status)) {
          throw new Error('HTTP ' + res.status);
        }

        const cr = res.headers.get('Content-Range');
        const match = cr ? cr.match(RANGE_REGEX) : null;

        if (match) {
          const start = parseInt(match[1], 10);
          const end = parseInt(match[2], 10);
          const size = parseInt(match[3], 10);
          if (start !== nextOffset) throw new Error('Gap: expected ' + nextOffset + ' got ' + start);
          totalSize = size;
          nextOffset = end + 1;
        } else if (res.status === 200 && nextOffset === 0) {
          // Server returned full file in one response (no Range support)
          totalSize = parseInt(res.headers.get('Content-Length') || '0', 10);
          nextOffset = totalSize; // will exit loop after reading this response
        } else {
          throw new Error('Missing Content-Range header');
        }

        // Read this chunk's body
        const reader = res.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          allChunks.push(value);
        }

        // Report progress
        const pct = totalSize ? Math.round((nextOffset / totalSize) * 100) : 0;
        window.postMessage({ channel: channelId, type: 'progress', pct });

        // Check if we have all bytes
        if (totalSize && nextOffset >= totalSize) break;
        if (res.status === 200) break; // full response, no more chunks
      }

      // Stitch all chunks into a single blob and trigger download
      const mimeType = 'video/mp4';
      const blob = new Blob(allChunks, { type: mimeType });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);

      window.postMessage({ channel: channelId, type: 'complete' });
    } catch (e) {
      window.postMessage({ channel: channelId, type: 'error', message: e.message });
    }
  })();
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "download" && message.url) {
    chrome.downloads.download({
      url: message.url,
      filename: message.filename || "telegram_video.mp4",
      saveAs: true
    }, (downloadId) => {
      sendResponse({ success: true, downloadId });
    });
    return true;
  }

  if (message.action === "mainWorldDownload" && message.url) {
    const tabId = sender.tab.id;
    chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: mainWorldDownloader,
      args: [message.url, message.fileName, message.channelId]
    }).then(() => {
      sendResponse({ success: true });
    }).catch((err) => {
      sendResponse({ success: false, error: err.message });
    });
    return true;
  }
});
