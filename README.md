# Forgetful Browsing

Forgetful Browsing is a per-site incognito mode. It allows you to maintain a list of domains for which all browsing data (cookies, local storage) is automatically wiped when the last tab for that domain is closed.

## Setup

1. Open your Chromium-based browser and navigate to `chrome://extensions/`.
2. Enable **Developer mode** (usually a toggle in the top right corner).
3. Click **Load unpacked** and select the folder containing this extension's files.
4. The extension is now installed! Pin the extension icon to your toolbar for easy access.

## How it works

The extension uses a Manifest V3 background service worker to monitor open tabs. It maintains a mapping of currently active domains based on your watch list. When the last tab associated with a watched domain is closed, the extension triggers a cleanup process targeted specifically at that domain.

### Privacy & Scoping

- **Strict Scoping**: Every data clearing operation is scoped exclusively to the matched domain. Your history, passwords, cache, and other site data remain completely untouched.
- **Cookies**: Since there is no single API to "clear all cookies for a domain", the extension fetches all cookies matching the domain using `chrome.cookies.getAll({domain})` and removes them individually.
- **Local Storage constraint**: The `chrome.browsingData.remove()` API operates at the **origin** granularity (e.g., `https://www.example.com`), not at the arbitrary partial-domain level. To handle this, the extension tracks the exact origins you visit under a watched domain and specifically clears those origins when the domain is closed. 

### Why `<all_urls>` permission?

You'll notice the extension requests `host_permissions: ["<all_urls>"]`. This is **unavoidable** and strictly necessary for the following reasons:
1. To query open tabs and extract their domains to see if they match your watch list.
2. To have the authority to clear cookies and browsing data across arbitrary domains that you add to your watch list. Without this, the extension's API calls to `chrome.cookies.remove` and `chrome.browsingData.remove` would be blocked by Chrome for any domain not explicitly listed in the permissions beforehand.
