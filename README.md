# TG Video Downloader

A powerful, high-speed Google Chrome Extension built to seamlessly download videos, images, audio, and stories directly from Telegram Web. It is specifically designed to bypass Telegram's restrictions and download media even when native download buttons are hidden or disabled by channel admins.

## 🌟 Key Features

*   **Universal Media Support**: Download videos (MP4, WebM), images (JPG, PNG), and audio (OGG) with a single click.
*   **Bypass Restrictions**: Injects a custom download button on protected or restricted content where the "Save to Device" option is disabled.
*   **All Telegram Web Clients**: Fully supports Telegram Web A (`/a/`), Web K (`/k/`), and Web Z (`/webz/`).
*   **Seamless Progressive Streaming**: Uses a custom chunked `Range` fetch system running directly in the page's main JS context. This outsmarts Telegram's Service Worker MTProto decrypter, allowing you to download actively playing videos without corrupting the stream or causing `[Invalid encrypted packet]` errors.
*   **Live Progress Bar**: Displays a beautiful, non-intrusive progress bar in the bottom corner of your screen for large video downloads.
*   **Zero Dependencies**: A pure, vanilla JavaScript Manifest V3 extension. No React, no Webpack, no heavy node modules.

## 🚀 Installation (Unpacked Extension)

Since this extension is not currently listed on the Chrome Web Store, you can easily install it locally in Developer Mode.

1. Clone or download this repository to your local machine:
   ```bash
   git clone https://github.com/engr-shamim95/tg-video-downloader.git
   ```
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** using the toggle switch in the top right corner.
4. Click the **Load unpacked** button in the top left.
5. Select the `extension/` folder from the cloned repository.
6. The extension is now installed! You can pin it to your toolbar for easy access.

## 🛠️ How It Works (Under the Hood)

Telegram Web heavily protects its media streams using an intricate Service Worker and MTProto client-side decryption. To bypass this, the extension utilizes a robust **3-layer architecture**:

1.  **Isolated World (content.js)**: Observes the DOM for media viewers and injects the download UI/buttons.
2.  **Service Worker (background.js)**: Acts as a bridge to bypass Content Security Policy (CSP) limitations.
3.  **Main World Injection**: When a video download is requested, the background script injects the downloader directly into the page's *Main World* using `chrome.scripting.executeScript({ world: 'MAIN' })`. This allows the extension's `fetch()` requests to appear exactly like Telegram's native network requests, preventing Telegram's Service Worker from throwing `HTTP 302` rejections.

For a deeper dive into the architecture, known limitations, and code structure, please read the [MASTER_INDEX.md](MASTER_INDEX.md).

## 📝 Usage

1. Open [Telegram Web](https://web.telegram.org/).
2. Open any chat, channel, or story.
3. Click on a video or image to open it in the full-screen media viewer.
4. Look for the custom **Download Icon** (↓) in the top-right corner or on the media controls.
5. Click it, and watch the progress bar appear in the bottom-right corner as your file is processed and saved!

## ⚙️ Settings

Click on the extension icon in your Chrome toolbar to open the popup interface. Here you can:
*   **Toggle Extension**: Quickly enable or disable the extension's functionality without having to uninstall it.
*   **Dark Mode**: The extension respects Telegram's native dark mode settings and will automatically adjust the popup and progress bar UI accordingly.

## 🤝 Contributing

Contributions, issues, and feature requests are welcome!
Feel free to check the [issues page](https://github.com/engr-shamim95/tg-video-downloader/issues).
