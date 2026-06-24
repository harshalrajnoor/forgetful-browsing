// background.js

let isEvaluating = false;
let evaluatePending = false;

// We debounce the evaluation slightly to batch multiple tab closures that happen at once
let evaluateTimeout = null;

function triggerEvaluation() {
  if (evaluateTimeout) clearTimeout(evaluateTimeout);
  evaluateTimeout = setTimeout(() => {
    runEvaluation();
  }, 200);
}

async function runEvaluation() {
  if (isEvaluating) {
    evaluatePending = true;
    return;
  }
  isEvaluating = true;
  try {
    await evaluateDomains();
  } catch (err) {
    console.error("[Forgetful Browsing] Error during evaluation:", err);
  } finally {
    isEvaluating = false;
    if (evaluatePending) {
      evaluatePending = false;
      triggerEvaluation();
    }
  }
}

async function evaluateDomains() {
  const data = await chrome.storage.local.get(['watchedDomains', 'activeDomains']);
  const watchedDomains = data.watchedDomains || [];
  let activeDomains = data.activeDomains || {}; 
  if (Array.isArray(activeDomains)) activeDomains = {}; // Migration safety

  const tabs = await chrome.tabs.query({});
  
  // Map of watchedDomain -> currently open origins
  const currentlyOpenWatched = {};
  
  for (const tab of tabs) {
    if (tab.url) {
      try {
        const urlObj = new URL(tab.url);
        if (['http:', 'https:'].includes(urlObj.protocol)) {
          const host = urlObj.hostname;
          const origin = urlObj.origin;
          
          for (const watched of watchedDomains) {
            // Match exact domain or subdomain
            if (host === watched || host.endsWith('.' + watched)) {
              if (!currentlyOpenWatched[watched]) {
                currentlyOpenWatched[watched] = new Set();
              }
              currentlyOpenWatched[watched].add(origin);
              
              // Also add to activeDomains so we remember this origin until the domain is fully closed
              if (!activeDomains[watched]) {
                activeDomains[watched] = [];
              }
              if (!activeDomains[watched].includes(origin)) {
                activeDomains[watched].push(origin);
              }
            }
          }
        }
      } catch (e) {
        // Ignore invalid URLs (like chrome://)
      }
    }
  }

  const domainsToClean = [];
  const updatedActiveDomains = {};

  // Check which previously active domains are no longer open
  for (const watched of Object.keys(activeDomains)) {
    // Only care if it's still in the watched list
    if (!watchedDomains.includes(watched)) continue;

    if (currentlyOpenWatched[watched]) {
      // Still open. Merge existing active origins with currently open ones
      const mergedOrigins = new Set([
        ...activeDomains[watched],
        ...currentlyOpenWatched[watched]
      ]);
      updatedActiveDomains[watched] = Array.from(mergedOrigins);
    } else {
      // No longer open! Add to clean list
      domainsToClean.push({
        domain: watched,
        origins: activeDomains[watched]
      });
    }
  }

  // Add any newly opened watched domains that weren't in activeDomains
  for (const watched of Object.keys(currentlyOpenWatched)) {
    if (!updatedActiveDomains[watched]) {
      updatedActiveDomains[watched] = Array.from(currentlyOpenWatched[watched]);
    }
  }

  await chrome.storage.local.set({ activeDomains: updatedActiveDomains });

  // Perform cleanup for domains that have no open tabs
  for (const item of domainsToClean) {
    await performCleanup(item.domain, item.origins);
  }
}

async function performCleanup(domain, origins) {
  console.log(`[Forgetful Browsing] Triggering cleanup for: ${domain}`);

  // 1. Clear cookies
  // We use chrome.cookies.getAll because there's no "clear domain" browsingData API.
  // This explicitly scopes to the matched domain so no other site's cookies are touched.
  try {
    const cookies = await chrome.cookies.getAll({ domain });
    let removedCount = 0;
    for (const cookie of cookies) {
      const protocol = cookie.secure ? 'https:' : 'http:';
      const cookieHost = cookie.domain.startsWith('.') ? cookie.domain.substring(1) : cookie.domain;
      const cookieUrl = `${protocol}//${cookieHost}${cookie.path}`;
      
      await chrome.cookies.remove({
        url: cookieUrl,
        name: cookie.name,
        storeId: cookie.storeId
      });
      removedCount++;
    }
    console.log(`[Forgetful Browsing] Cleared ${removedCount} cookies for ${domain}`);
  } catch (e) {
    console.error(`[Forgetful Browsing] Failed to clear cookies for ${domain}:`, e);
  }

  // 2. Clear localStorage and sessionStorage via browsingData
  // Constraint explanation:
  // chrome.browsingData.remove clears at the origin level, not the domain level.
  // To work around this, we track the exact origins (e.g. https://www.example.com) 
  // the user visited while the domain was open, and clear only those origins.
  if (origins && origins.length > 0) {
    try {
      await chrome.browsingData.remove({
        origins: origins
      }, {
        localStorage: true,
        cookies: true // redundant with the above, but adheres to instruction to restrict to cookies/localStorage
      });
      console.log(`[Forgetful Browsing] Cleared browsing data for origins:`, origins);
    } catch (e) {
      console.error(`[Forgetful Browsing] Failed to clear browsing data for ${domain}:`, e);
    }
  }
}

// Event Listeners
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' || changeInfo.url) {
    triggerEvaluation();
  }
});
chrome.tabs.onRemoved.addListener(() => { triggerEvaluation(); });
chrome.windows.onRemoved.addListener(() => { triggerEvaluation(); });

// Re-evaluate if the watch list changes
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.watchedDomains) {
    triggerEvaluation();
  }
});

// Run once on startup
triggerEvaluation();
