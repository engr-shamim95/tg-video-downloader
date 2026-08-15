# TG-Video Downloader — Master Index

> **Last Updated:** 2026-08-15  
> **Version:** 1.0.0 | **Manifest:** V3 | **Platform:** Chrome Extension

This document is the **single source of truth** for the TG-Video Downloader project.  
It is written for both human developers and AI agents — read this first before modifying any file.

---

## 1. Project Overview

TG-Video Downloader is a **Manifest V3 Chrome Extension** that adds download buttons to Telegram Web, enabling users to download **videos, images, audio, and stories** — even when Telegram hides the native download button (e.g., for protected/restricted content).

### Supported Telegram Web Clients

| Client | URL | Codename |
|---|---|---|
| Telegram Web A (React) | `https://web.telegram.org/a/` | WebZ |
| Telegram Web K (legacy) | `https://webk.telegram.org/` | WebK |
| Telegram Web Z | `https://webz.telegram.org/` | WebZ |

### Supported Media Types

| Type | Format | Download Method |
|---|---|---|
| Video | MP4, WebM | Chunked Range-fetch via main-world injection |
| Image | JPG, PNG | Direct `<a download>` click |
| Audio | OGG | Chunked Range-fetch (content script) |
| Stories | Video/Image | Detects media in story viewer |

---

## 2. Architecture

The extension uses a **3-layer architecture** to bypass Telegram's Service Worker restrictions and CSP:

```
┌──────────────────────────────────────────────────────────────────┐
│                        TELEGRAM WEB PAGE                         │
│                                                                  │
│  ┌─────────────────────┐    postMessage     ┌──────────────────┐ │
│  │  Main World Script  │ ────────────────►  │  Content Script  │ │
│  │  (mainWorldDownloader) │  (progress/done)   │  (content.js)    │ │
│  │  • fetch() with Range│                   │  • Progress bar  │ │
│  │  • Blob stitching    │                   │  • Button inject │ │
│  │  • <a download> click│                   │  • MutationObserv│ │
│  └─────────────────────┘                   └────────┬─────────┘ │
│        ▲  injected via                              │            │
│        │  chrome.scripting.executeScript             │            │
│        │  (world: 'MAIN')                            │            │
└────────┼────────────────────────────────────────────┼────────────┘
         │                                            │
         │  sendMessage                     sendMessage│
         │  ('mainWorldDownload')           ('toggle') │
         │                                            │
┌────────┴────────────────────────────────────────────┴────────────┐
│                    EXTENSION BACKGROUND                          │
│                    (background.js — Service Worker)              │
│                                                                  │
│  • Handles 'mainWorldDownload': injects mainWorldDownloader()    │
│  • Handles 'download': triggers chrome.downloads.download()      │
│  • Handles install: sets default storage state                   │
└──────────────────────────────────────────────────────────────────┘
```

### Why 3 Layers?

| Problem | Root Cause | Solution |
|---|---|---|
| `HTTP 302` on video fetch | Content script runs in Chrome's **isolated world**. Telegram's SW rejects fetch requests that don't come from Telegram's own code. | Inject the fetch into the page's **main world** via `chrome.scripting.executeScript({ world: 'MAIN' })`. |
| `CSP violation` on inline script | Telegram's page has a strict Content Security Policy blocking inline `<script>` tags. | Use `chrome.scripting.executeScript` (Chrome's official API) instead of inline script injection. It bypasses page CSP. |
| Incomplete video (won't play) | Telegram's SW serves video in **small chunks** (~512KB) via `Content-Range` headers. A single fetch only gets the first chunk. | Loop with incrementing `Range: bytes=N-` offsets until `nextOffset >= totalSize`. |

---

## 3. File Directory

### Root

| File | Purpose |
|---|---|
| [`MASTER_INDEX.md`](./MASTER_INDEX.md) | This file. Central documentation for humans and AI agents. |

### `/extension` — Extension Source

| File | Lines | Purpose | Key Functions / Sections |
|---|---|---|---|
| [`manifest.json`](./extension/manifest.json) | 45 | Extension config. MV3, permissions, host patterns. | Permissions: `storage`, `downloads`, `scripting` |
| [`background.js`](./extension/background.js) | 111 | Extension service worker. Injects main-world downloader and handles native downloads. | `mainWorldDownloader()` — runs in page's main world; message listener for `mainWorldDownload` and `download` actions |
| [`content.js`](./extension/content.js) | 431 | Core engine injected into Telegram pages. Handles button injection, progress bars, and download orchestration. | `tel_download_video()` L126, `tel_download_audio()` L191, `tel_download_image()` L225, `injectButtons()` L252, `MutationObserver` L419 |
| [`popup.html`](./extension/popup.html) | 146 | Popup UI with dark theme, toggle switch, feature list. | Inline `<style>` for self-contained popup |
| [`popup.js`](./extension/popup.js) | 31 | Toggle extension on/off, syncs state via `chrome.storage.local`. | `updateUI()`, broadcasts toggle to all Telegram tabs |

### `/extension/icons`

| File | Size |
|---|---|
| `icon16.svg` | 352B |
| `icon48.svg` | 388B |
| `icon128.svg` | 408B |

---

## 4. Key Code Paths

### Video Download Flow (the most complex path)

```
User clicks download button
  → content.js: tel_download_video(url)
    → Creates progress bar in bottom-right corner
    → Sets up postMessage listener for progress updates
    → Sends 'mainWorldDownload' message to background.js
      → background.js: chrome.scripting.executeScript({ world: 'MAIN' })
        → mainWorldDownloader() runs IN THE PAGE'S JS CONTEXT
          → Loop: fetch(url, { Range: 'bytes=N-' })
            → Reads Content-Range header to get chunk boundaries and total size
            → Reads response body via getReader()
            → Posts progress % back via window.postMessage()
            → Increments offset, repeats until all bytes received
          → Stitches all chunks into Blob
          → Creates <a download> and clicks it → browser saves file
          → Posts 'complete' message
    → content.js receives 'complete' → marks progress bar green
```

### Button Injection Flow

```
MutationObserver detects DOM change
  → Debounce 300ms
    → injectButtons()
      → Checks for #StoryViewer, #MediaViewer, #stories-viewer, .media-viewer-whole
      → For each viewer found, checks if .tg-dl-btn already exists
      → If not, creates button with makeBtn() and attaches onclick handler
      → Prefers Telegram's native download button when available
```

### Audio Download Flow

```
User clicks audio download button
  → content.js: tel_download_audio(url)
    → Loop: fetch(url, { Range: 'bytes=N-' }) — runs in content script (NOT main world)
    → Stitches blobs, triggers <a download> click
```

> ⚠️ **Note:** Audio download still uses the content script's isolated-world fetch (not main-world injection). This works because audio URLs in Telegram Web K use a different URL scheme that the SW serves without rejection. If this breaks in the future, apply the same main-world pattern used for video.

---

## 5. Permissions Explained

| Permission | Why |
|---|---|
| `storage` | Persist enabled/disabled state across sessions |
| `downloads` | Trigger native Chrome downloads via `chrome.downloads.download()` |
| `scripting` | Required for `chrome.scripting.executeScript({ world: 'MAIN' })` to inject the video downloader into the page's main world |

### Host Permissions

All three Telegram Web origins are listed so the content script is injected and `chrome.scripting.executeScript` is allowed.

---

## 6. Known Limitations & Technical Debt

### 6.1 Large File RAM Usage
**Status:** ⚠️ Open  
**Impact:** High for videos > 1GB  
**Details:** `mainWorldDownloader()` stores all chunks in an array in RAM before stitching them into a Blob. For a 2GB video, this requires ~2GB of RAM and may crash the tab.  
**Fix:** Use the File System Access API (`showSaveFilePicker`) inside the main-world script to stream chunks directly to disk. This requires careful handling since the API needs user gesture context.

### 6.2 Code Modularity
**Status:** ℹ️ Informational  
**Details:** `content.js` is a single monolithic file (~430 lines). If a bundler (Vite/Webpack) is ever introduced, it should be split into modules: `Downloader`, `UIController`, `DOMObserver`.

### 6.3 Audio Download Path
**Status:** ℹ️ Monitor  
**Details:** Audio downloads still use isolated-world fetch with Range headers. This currently works for Telegram Web K audio URLs but may break if Telegram changes their SW behavior. If it breaks, apply the same `mainWorldDownload` pattern used for video.

### 6.4 Fragile DOM Selectors
**Status:** ⚠️ Ongoing Risk  
**Details:** Telegram Web frequently updates its CSS class names. Selectors like `.GrsJNw3y`, `.PVZ8TOWS`, `.ckin__player`, `_ViewerStoryHeaderRight` are hardcoded and may break without warning. When buttons stop appearing, check these selectors first.

### 6.5 Extension Context Invalidation
**Status:** ✅ Handled  
**Details:** When the extension is reloaded but the Telegram tab is not refreshed, `chrome.runtime.sendMessage()` throws `Extension context invalidated`. This is now caught with a try-catch that shows a friendly alert asking the user to refresh the page.

---

## 7. AI Agent Context Rules

If an AI agent is reading this file to help maintain or update the project, follow these rules:

1. **Manifest V3 only.** Do not use MV2 APIs (`chrome.browserAction`, background pages, etc.). Use `chrome.action`, service workers, and `chrome.scripting`.
2. **No build tools.** This project uses vanilla JavaScript with zero dependencies. Do not introduce Webpack, Vite, npm, or any bundler unless explicitly requested.
3. **Video downloads MUST use main-world injection.** Never call `fetch()` for `/progressive/` URLs from the content script. It will always fail with HTTP 302. Use the `mainWorldDownload` message → `chrome.scripting.executeScript({ world: 'MAIN' })` pattern.
4. **DOM selectors are fragile.** If buttons stop appearing, the first thing to check is whether Telegram updated its class names. The key selectors to verify are:
   - `#StoryViewer`, `.GrsJNw3y` — Story viewer (Web A)
   - `#MediaViewer`, `.MediaViewerSlide--active`, `.MediaViewerActions` — Media viewer (Web A)
   - `#stories-viewer`, `_ViewerStoryHeaderRight`, `_ViewerStoryFooterRight` — Stories (Web K)
   - `.media-viewer-whole`, `.media-viewer-aspecter`, `.ckin__player` — Media viewer (Web K)
   - `.pinned-audio`, `audio-element` — Pinned audio player (Web K)
5. **Progress bar uses explicit class selectors.** The progress bar elements use `.progress`, `.progress-text`, `.progress-fill`, and `.tg-dl-name`. Do not change these without updating all three functions: `updateProgress()`, `completeProgress()`, `abortProgress()`.
6. **Test on ALL three Telegram clients** after any change: `/a/`, `/k/`, and `webz.telegram.org`.

---

## 8. Changelog

| Date | Change |
|---|---|
| 2026-08-15 | **Audit & Refactor:** Replaced `setInterval` polling with `MutationObserver` (debounced 300ms). Fixed progress bar selectors (`.progress`, `.progress-text`, `.progress-fill`). Fixed progress container z-index (`999999`) and auto-recreation. |
| 2026-08-15 | **Video Download Rewrite:** Moved video fetch to page's main world via `chrome.scripting.executeScript({ world: 'MAIN' })` to bypass Telegram SW's 302 rejection and page CSP. Added `scripting` permission. Implemented chunked Range-fetch loop in `mainWorldDownloader()`. |
| 2026-08-15 | **Error Handling:** Added try-catch for `Extension context invalidated` with user-facing alert. |
| 2026-08-15 | **Documentation:** Created `MASTER_INDEX.md`. |
