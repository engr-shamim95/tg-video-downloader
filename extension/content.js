(function () {
  const APP_NAME = '[TG Download]';
  const DOWNLOAD_ICON = "\uE95E";
  const FORWARD_ICON = "\uE97A";
  const CONTENT_RANGE_REGEX = /^bytes (\d+)-(\d+)\/(\d+)$/;
  const REFRESH_DELAY = 500;
  let extensionEnabled = true;

  chrome.storage.local.get(['enabled'], (result) => {
    extensionEnabled = result.enabled !== false;
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message.action === 'toggle') {
      extensionEnabled = message.enabled;
    }
  });

  const log = {
    info: (msg, tag) => console.log(`${APP_NAME} ${tag ? tag + ': ' : ''}${msg}`),
    error: (msg, tag) => console.error(`${APP_NAME} ${tag ? tag + ': ' : ''}${msg}`)
  };

  const hashCode = (s) => {
    let h = 0, l = s.length, i = 0;
    if (l > 0) while (i < l) h = ((h << 5) - h + s.charCodeAt(i++)) | 0;
    return h >>> 0;
  };

  const isDarkMode = () => {
    const c = document.querySelector('html')?.classList;
    return c?.contains('night') || c?.contains('theme-dark');
  };

  function createProgressBar(id, name) {
    const dark = isDarkMode();
    let container = document.getElementById('tg-dl-progress');
    if (!container) {
      setupProgressContainer();
      container = document.getElementById('tg-dl-progress');
    }
    if (!container) return;
    const inner = document.createElement('div');
    inner.id = 'tg-dl-progress-' + id;
    Object.assign(inner.style, {
      width: '20rem', marginTop: '0.4rem', padding: '0.6rem',
      backgroundColor: dark ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.6)'
    });
    const flex = document.createElement('div');
    Object.assign(flex.style, { display: 'flex', justifyContent: 'space-between' });
    const title = document.createElement('p');
    title.className = 'tg-dl-name';
    Object.assign(title.style, { margin: 0, color: 'white' });
    title.innerText = name;
    const close = document.createElement('div');
    Object.assign(close.style, { cursor: 'pointer', fontSize: '1.2rem', color: dark ? '#8a8a8a' : 'white' });
    close.innerHTML = '&times;';
    close.onclick = () => { try { container.removeChild(inner); } catch (e) {} };
    const bar = document.createElement('div');
    bar.className = 'progress';
    Object.assign(bar.style, {
      backgroundColor: '#e2e2e2', position: 'relative', width: '100%',
      height: '1.6rem', borderRadius: '2rem', overflow: 'hidden'
    });
    const counter = document.createElement('p');
    counter.className = 'progress-text';
    Object.assign(counter.style, {
      position: 'absolute', zIndex: 5, left: '50%', top: '50%',
      transform: 'translate(-50%,-50%)', margin: 0, color: 'black'
    });
    const fill = document.createElement('div');
    fill.className = 'progress-fill';
    Object.assign(fill.style, {
      position: 'absolute', height: '100%', width: '0%',
      backgroundColor: '#6093B5', transition: 'width 0.3s ease-in-out'
    });
    bar.appendChild(counter); bar.appendChild(fill);
    flex.appendChild(title); flex.appendChild(close);
    inner.appendChild(flex); inner.appendChild(bar);
    container.appendChild(inner);
  }

  function updateProgress(id, name, pct) {
    const el = document.getElementById('tg-dl-progress-' + id);
    if (!el) return;
    el.querySelector('.tg-dl-name').innerText = name;
    const bar = el.querySelector('.progress');
    if (!bar) return;
    bar.querySelector('.progress-text').innerText = pct + '%';
    bar.querySelector('.progress-fill').style.width = pct + '%';
  }

  function completeProgress(id) {
    const el = document.getElementById('tg-dl-progress-' + id);
    if (!el) return;
    const bar = el.querySelector('.progress');
    if (!bar) return;
    bar.querySelector('.progress-text').innerText = 'Completed';
    const fill = bar.querySelector('.progress-fill');
    fill.style.backgroundColor = '#B6C649'; fill.style.width = '100%';
  }

  function abortProgress(id) {
    const el = document.getElementById('tg-dl-progress-' + id);
    if (!el) return;
    const bar = el.querySelector('.progress');
    if (!bar) return;
    bar.querySelector('.progress-text').innerText = 'Aborted';
    const fill = bar.querySelector('.progress-fill');
    fill.style.backgroundColor = '#D16666'; fill.style.width = '100%';
  }

  function setupProgressContainer() {
    if (document.getElementById('tg-dl-progress')) return;
    const body = document.querySelector('body');
    const c = document.createElement('div');
    c.id = 'tg-dl-progress';
    Object.assign(c.style, {
      position: 'fixed', bottom: '0', right: '0',
      zIndex: '999999',
      padding: '10px', display: 'flex', flexDirection: 'column-reverse'
    });
    body.appendChild(c);
  }

  const tel_download_video = (url) => {
    let fileExtension = 'mp4';
    const videoId = (Math.random() + 1).toString(36).substring(2, 10) + '_' + Date.now();
    let fileName = hashCode(url).toString(36) + '.' + fileExtension;

    try {
      const meta = JSON.parse(decodeURIComponent(url.split('/').pop()));
      if (meta.fileName) {
        fileName = meta.fileName;
        const parts = fileName.split('.');
        if (parts.length > 1) fileExtension = parts.pop();
      }
    } catch (e) {}

    log.info('Starting download: ' + url, fileName);
    createProgressBar(videoId, fileName);

    const channelId = 'tg-dl-' + videoId;

    // Listen for progress/completion messages from the main-world injected script
    const handler = (event) => {
      if (!event.data || event.data.channel !== channelId) return;

      if (event.data.type === 'progress') {
        updateProgress(videoId, fileName, event.data.pct);
      } else if (event.data.type === 'complete') {
        window.removeEventListener('message', handler);
        log.info('Download finished', fileName);
        completeProgress(videoId);
      } else if (event.data.type === 'error') {
        window.removeEventListener('message', handler);
        log.error(event.data.message, fileName);
        abortProgress(videoId);
      }
    };
    window.addEventListener('message', handler);

    // Ask background script to inject downloader into page's MAIN WORLD
    // via chrome.scripting.executeScript (bypasses CSP and isolated world)
    try {
      chrome.runtime.sendMessage({
        action: 'mainWorldDownload',
        url: url,
        fileName: fileName,
        channelId: channelId
      }, (response) => {
        if (chrome.runtime.lastError || (response && !response.success)) {
          window.removeEventListener('message', handler);
          log.error(chrome.runtime.lastError?.message || response?.error || 'Injection failed', fileName);
          abortProgress(videoId);
        }
      });
    } catch (e) {
      window.removeEventListener('message', handler);
      abortProgress(videoId);
      if (e.message?.includes('Extension context invalidated')) {
        alert('TG Video Downloader was updated. Please refresh this page (F5) to continue downloading.');
      } else {
        log.error(e.message, fileName);
      }
    }
  };

  const tel_download_audio = (url) => {
    let blobs = [];
    let nextOffset = 0;
    let totalSize = null;
    const fileName = hashCode(url).toString(36) + '.ogg';

    const saveBlob = (blobArray, name, mimeType) => {
      const blob = new Blob(blobArray, { type: mimeType });
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      document.body.appendChild(a);
      a.href = blobUrl;
      a.download = name;
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(blobUrl);
    };

    const fetchNextPart = () => {
      fetch(url, { method: 'GET', headers: { 'Range': 'bytes=' + nextOffset + '-' } })
        .then(res => {
          if (![200, 206].includes(res.status)) throw new Error('HTTP ' + res.status);
          const mime = (res.headers.get('Content-Type') || '').split(';')[0];
          if (!mime.startsWith('audio/')) throw new Error('Non-audio MIME: ' + mime);
          const cr = res.headers.get('Content-Range');
          const match = cr ? cr.match(CONTENT_RANGE_REGEX) : null;
          if (match) {
            const start = parseInt(match[1]), end = parseInt(match[2]), size = parseInt(match[3]);
            if (start !== nextOffset) throw new Error('Gap');
            if (totalSize && size !== totalSize) throw new Error('Size mismatch');
            nextOffset = end + 1; totalSize = size;
          } else if (res.status === 200 && nextOffset === 0) {
            totalSize = Number(res.headers.get('Content-Length')) || 0;
            nextOffset = totalSize;
          }
          return res.blob();
        }).then(blob => {
          if (!blob) return;
          blobs.push(blob);
        }).then(() => {
          if (nextOffset < totalSize) fetchNextPart();
          else saveBlob(blobs, fileName, 'audio/ogg');
        }).catch(reason => log.error(reason, fileName));
    };
    fetchNextPart();
  };

  const tel_download_image = (url) => {
    const fileName = (Math.random() + 1).toString(36).substring(2, 10) + '.jpg';
    const a = document.createElement('a');
    document.body.appendChild(a);
    a.href = url;
    a.download = fileName;
    a.click();
    document.body.removeChild(a);
    log.info('Download triggered', fileName);
  };

  function makeBtn(className, icon, label) {
    const btn = document.createElement('button');
    btn.className = className + ' tg-dl-btn';
    btn.innerHTML = icon;
    btn.setAttribute('type', 'button');
    btn.setAttribute('title', label || 'Download');
    btn.setAttribute('aria-label', label || 'Download');
    return btn;
  }

  setupProgressContainer();

  let injectTimeout = null;
  const injectButtons = () => {
    if (!extensionEnabled) return;

    // --- Logic 1: StoryViewer & MediaViewer ---
    const stories = document.getElementById('StoryViewer');
    if (stories) {
      const header = stories.querySelector('.GrsJNw3y') || (stories.querySelector('.DropdownMenu') ? stories.querySelector('.DropdownMenu').parentNode : null);
      if (header && !header.querySelector('.tg-dl-btn')) {
        const btn = makeBtn('Button TkphaPyQ tiny translucent-white round', '<i class="icon icon-download"></i>');
        btn.onclick = () => {
          const video = stories.querySelector('video');
          const src = video?.src || video?.currentSrc || video?.querySelector('source')?.src;
          if (src) tel_download_video(src);
          else {
            const imgs = stories.querySelectorAll('img.PVZ8TOWS');
            if (imgs.length > 0) tel_download_image(imgs[imgs.length - 1]?.src);
          }
        };
        const ref = header.querySelector('button');
        ref ? header.insertBefore(btn, ref) : header.appendChild(btn);
      }
    }

    const mc = document.querySelector('#MediaViewer .MediaViewerSlide--active');
    const ma = document.querySelector('#MediaViewer .MediaViewerActions');
    if (mc && ma) {
      const vp = mc.querySelector('.MediaViewerContent > .VideoPlayer');
      const img = mc.querySelector('.MediaViewerContent > div > img');
      const existing = ma.querySelector('button.tg-dl-btn');
      const native = ma.querySelector('button[title="Download"]');
      let url = null, isVid = false;

      if (vp) { url = vp.querySelector('video')?.currentSrc; isVid = true; }
      else if (img?.src) { url = img?.src; }

      if (url && existing) {
        existing.onclick = () => isVid ? tel_download_video(url) : tel_download_image(url);
      }
      if (url && !native && !existing) {
        const btn = makeBtn('Button smaller translucent-white round', '<i class="icon icon-download"></i>');
        btn.onclick = () => isVid ? tel_download_video(url) : tel_download_image(url);
        ma.prepend(btn);
      }
      if (url && native && existing) existing.remove();

      if (vp) {
        const ctrl = vp.querySelector('.VideoPlayerControls');
        if (ctrl) {
          const btns = ctrl.querySelector('.buttons');
          if (btns && !btns.querySelector('button.tg-dl-btn')) {
            const btn = makeBtn('Button smaller translucent-white round', '<i class="icon icon-download"></i>');
            btn.onclick = () => tel_download_video(url);
            (btns.querySelector('.spacer') || btns).after(btn);
          }
        }
      }
    }

    // --- Logic 2: Audio, stories-viewer, media-viewer-whole ---
    const pinned = document.body.querySelector('.pinned-audio');
    const audioEls = document.body.querySelectorAll('audio-element');
    if (pinned) {
      const mid = pinned.getAttribute('data-mid');
      let dlBtn = document.body.querySelector('._tg_dl_pin');
      const current = Array.from(audioEls).find(el => el.getAttribute('data-mid') === mid);
      if (current && mid) {
        const link = current.audio?.getAttribute('src');
        if (link) {
          if (!dlBtn) {
            dlBtn = document.createElement('button');
            dlBtn.className = 'btn-icon tgico-download _tg_dl_pin';
            dlBtn.innerHTML = '<span class="tgico button-icon">' + DOWNLOAD_ICON + '</span>';
            dlBtn.setAttribute('type', 'button');
            dlBtn.setAttribute('title', 'Download');
            const utils = pinned.querySelector('.pinned-container-wrapper-utils');
            if (utils) utils.appendChild(dlBtn);
          }
          if (dlBtn.getAttribute('data-mid') !== mid) {
            dlBtn.onclick = (e) => { e.stopPropagation(); tel_download_audio(link); };
            dlBtn.setAttribute('data-mid', mid);
          }
        }
      } else if (dlBtn) dlBtn.remove();
    }

    const storiesViewer = document.getElementById('stories-viewer');
    if (storiesViewer) {
      const mkBtn = () => {
        const btn = makeBtn('btn-icon rp', '<span class="tgico">' + DOWNLOAD_ICON + '</span><div class="c-ripple"></div>');
        btn.onclick = () => {
          const video = storiesViewer.querySelector('video.media-video');
          const src = video?.src || video?.currentSrc || video?.querySelector('source')?.src;
          if (src) tel_download_video(src);
          else { const img = storiesViewer.querySelector('img.media-photo')?.src; if (img) tel_download_image(img); }
        };
        return btn;
      };
      const hdr = storiesViewer.querySelector("[class^='_ViewerStoryHeaderRight']");
      if (hdr && !hdr.querySelector('.tg-dl-btn')) hdr.prepend(mkBtn());
      const ftr = storiesViewer.querySelector("[class^='_ViewerStoryFooterRight']");
      if (ftr && !ftr.querySelector('.tg-dl-btn')) ftr.prepend(mkBtn());
    }

    const mw = document.querySelector('.media-viewer-whole');
    if (!mw) return;
    const aspect = mw.querySelector('.media-viewer-movers .media-viewer-aspecter');
    const buttonList = mw.querySelector('.media-viewer-topbar .media-viewer-buttons');
    if (!aspect || !buttonList) return;

    let onDownload = null;
    for (const btn of buttonList.querySelectorAll('button.btn-icon.hide')) {
      btn.classList.remove('hide');
      if (btn.textContent === FORWARD_ICON) btn.classList.add('tgico-forward');
      if (btn.textContent === DOWNLOAD_ICON) {
        btn.classList.add('tgico-download');
        onDownload = () => btn.click();
      }
    }

    const hasNative = buttonList.querySelector('button.btn-icon.tgico-download');
    const hasCustom = buttonList.querySelector('button.tg-dl-btn');
    const videoInPlayer = aspect.querySelector('.ckin__player video');
    const videoEl = aspect.querySelector('video');
    const thumb = aspect.querySelector('img.thumbnail');

    let mediaType = null, mediaSrc = null;

    if (videoInPlayer) {
      mediaType = 'video'; mediaSrc = videoInPlayer.src;
      const ctrl = aspect.querySelector('.default__controls.ckin__controls');
      if (ctrl && !ctrl.querySelector('.tg-dl-btn')) {
        const rc = ctrl.querySelector('.bottom-controls .right-controls');
        if (rc) {
          const btn = makeBtn('btn-icon default__button tgico-download', '<span class="tgico">' + DOWNLOAD_ICON + '</span>');
          btn.onclick = onDownload || (() => tel_download_video(mediaSrc));
          rc.prepend(btn);
        }
      }
    } else if (videoEl) {
      mediaType = 'video'; mediaSrc = videoEl.src;
    } else if (thumb?.src) {
      mediaType = 'image'; mediaSrc = thumb.src;
    }

    if (mediaSrc && !hasNative) {
      let btn = hasCustom;
      if (!btn) {
        btn = makeBtn('btn-icon tgico-download', '<span class="tgico button-icon">' + DOWNLOAD_ICON + '</span>');
        buttonList.prepend(btn);
      }
      btn.onclick = onDownload || (() => {
        mediaType === 'video' ? tel_download_video(mediaSrc) : tel_download_image(mediaSrc);
      });
    } else if (!mediaSrc && hasCustom) hasCustom.remove();
  };

  // Run immediately once
  injectButtons();

  // Use MutationObserver instead of setInterval
  const observer = new MutationObserver((mutations) => {
    // Only run if there are added or removed nodes, or attribute changes
    const hasMeaningfulChange = mutations.some(m => m.addedNodes.length > 0 || m.removedNodes.length > 0 || m.type === 'attributes');
    if (hasMeaningfulChange) {
      if (injectTimeout) clearTimeout(injectTimeout);
      injectTimeout = setTimeout(injectButtons, 300); // Debounce to prevent rapid firing
    }
  });

  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'src'] });
})();
