document.addEventListener('DOMContentLoaded', () => {
  const toggleBtn = document.getElementById('toggleBtn');
  const statusText = document.getElementById('statusText');

  chrome.storage.local.get(['enabled'], (result) => {
    const enabled = result.enabled !== false;
    updateUI(enabled);
  });

  toggleBtn.addEventListener('click', () => {
    chrome.storage.local.get(['enabled'], (result) => {
      const newState = !(result.enabled !== false);
      chrome.storage.local.set({ enabled: newState }, () => {
        updateUI(newState);
        chrome.tabs.query({ url: ['https://web.telegram.org/*', 'https://webk.telegram.org/*', 'https://webz.telegram.org/*'] }, (tabs) => {
          tabs.forEach(tab => {
            chrome.tabs.sendMessage(tab.id, { action: 'toggle', enabled: newState }).catch(() => {});
          });
        });
      });
    });
  });

  function updateUI(enabled) {
    toggleBtn.classList.toggle('active', enabled);
    toggleBtn.setAttribute('aria-checked', enabled);
    statusText.textContent = enabled ? 'Active' : 'Disabled';
    statusText.className = `value ${enabled ? 'active' : 'inactive'}`;
  }
});
