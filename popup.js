document.addEventListener('DOMContentLoaded', () => {
  const domainInput = document.getElementById('domainInput');
  const addButton = document.getElementById('addButton');
  const domainList = document.getElementById('domainList');

  // Load and render list
  async function renderList() {
    const data = await chrome.storage.local.get(['watchedDomains', 'activeDomains']);
    const watchedDomains = data.watchedDomains || [];
    const activeDomains = data.activeDomains || {};

    domainList.innerHTML = '';

    if (watchedDomains.length === 0) {
      domainList.innerHTML = '<div class="empty-state">No domains watched yet.</div>';
      return;
    }

    watchedDomains.forEach(domain => {
      // It is active if it exists in activeDomains and has origins listed (or at least the key exists, meaning tabs are open)
      const isActive = activeDomains[domain] && activeDomains[domain].length > 0;

      const item = document.createElement('div');
      item.className = 'domain-item';
      
      const info = document.createElement('div');
      info.className = 'domain-info';
      
      const name = document.createElement('div');
      name.className = 'domain-name';
      name.textContent = domain;
      
      const status = document.createElement('div');
      status.className = `domain-status ${isActive ? 'status-active' : 'status-idle'}`;
      
      const dot = document.createElement('div');
      dot.className = 'status-dot';
      
      const statusText = document.createTextNode(isActive ? ' Active' : ' Idle');
      status.appendChild(dot);
      status.appendChild(statusText);
      
      info.appendChild(name);
      info.appendChild(status);

      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'delete-btn';
      deleteBtn.innerHTML = '✕';
      deleteBtn.onclick = async () => {
        const newData = await chrome.storage.local.get('watchedDomains');
        let current = newData.watchedDomains || [];
        current = current.filter(d => d !== domain);
        await chrome.storage.local.set({ watchedDomains: current });
        renderList();
      };

      item.appendChild(info);
      item.appendChild(deleteBtn);
      domainList.appendChild(item);
    });
  }

  // Parse input to extract bare domain
  function cleanDomain(input) {
    let clean = input.trim();
    if (!clean) return null;
    
    // If it has protocol, try parsing as URL
    try {
      if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
        clean = 'https://' + clean;
      }
      const url = new URL(clean);
      return url.hostname;
    } catch (e) {
      // Fallback
      return input.trim().toLowerCase().replace(/[^a-z0-9.-]/g, '');
    }
  }

  addButton.addEventListener('click', async () => {
    const domain = cleanDomain(domainInput.value);
    if (!domain) return;

    const data = await chrome.storage.local.get('watchedDomains');
    const watchedDomains = data.watchedDomains || [];
    
    if (!watchedDomains.includes(domain)) {
      watchedDomains.push(domain);
      await chrome.storage.local.set({ watchedDomains });
    }
    
    domainInput.value = '';
    renderList();
  });

  domainInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addButton.click();
  });

  // Re-render when storage changes (e.g. background script updates active status)
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.watchedDomains || changes.activeDomains)) {
      renderList();
    }
  });

  renderList();
});
