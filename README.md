# Dev Monitor

A Chrome extension for monitoring JavaScript errors and network requests with full response bodies — without opening DevTools.

## Features

- **Console monitoring** — captures `console.error`, `console.warn`, `console.log`, unhandled errors, and unhandled promise rejections
- **Network monitoring** — intercepts XHR and Fetch requests via the Chrome Debugger API
- **Full response bodies** — reads response payloads (text and JSON), not just headers
- **Request details** — method, URL, status code, request/response headers, request body, size, and duration
- **Pretty-printed JSON** — automatically formats JSON bodies for readability
- **Copy to clipboard** — one-click copy for request and response bodies
- **Clear & restart** — clear captured data at any time; toggle monitoring on/off

## Installation

1. Clone or download this repository
2. Open Chrome and navigate to `chrome://extensions`
3. Enable **Developer mode** (top-right toggle)
4. Click **Load unpacked** and select the project folder
5. The **Dev Monitor** icon will appear in the toolbar

## Usage

Click the **Dev Monitor** toolbar icon to open the popup.

- **Start / Stop** — toggle monitoring for the active tab
- **Errors tab** — lists console events with level badge (`log`, `warn`, `error`) and timestamp; click an item to expand the stack trace
- **Network tab** — lists XHR/Fetch requests; click a row to expand request headers, request body, response headers, and response body

Data is refreshed automatically every 1.5 seconds. Navigating to a new page clears captured data for that tab.

## Architecture

| File | Role |
|---|---|
| `manifest.json` | Extension manifest (MV3) |
| `background.js` | Service worker — attaches Chrome Debugger, stores per-tab errors and network data |
| `content.js` | Content script — injects `injected.js` into page context, relays console events to background |
| `injected.js` | Page-world script — patches `console.*` and listens for global errors |
| `popup.html` / `popup.js` / `popup.css` | Extension popup UI |

## Permissions

| Permission | Reason |
|---|---|
| `debugger` | Required to attach the Chrome Debugger API for network interception and response body access |
| `activeTab` | Access the currently active tab |
| `tabs` | Listen to tab lifecycle events (activate, update, remove) |

## License

MIT — see [LICENSE](LICENSE)
