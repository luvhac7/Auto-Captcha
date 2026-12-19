# auto-captcha Local Mock Inspector (Educational Extension)

A minimal **Manifest V3** Chrome extension popup designed purely for studying the asynchronous submit-and-poll protocol (`in.php` / `res.php`) against the local mock server (`test/mockServer.js`).

## Safety Boundaries (Intentional)
- **Loopback only**: `host_permissions` is restricted to `http://127.0.0.1/*`, and `popup.js` rejects any non-`127.0.0.1` URL.
- **Zero webpage access**: No `content_scripts`, no `scripting`, no `tabs`, and no `activeTab` permissions.
- **No real CAPTCHA solving**: All tasks, balances, errors, and results come from the in-memory mock server in `../test/mockServer.js`.

## How to Run Locally

1. Start the mock server from the project root:
   ```bash
   cd solvecaptcha-javascript
   npm run mock-server
   ```
   It listens on `http://127.0.0.1:3456`.

2. Load the extension in Chrome:
   - Open `chrome://extensions`
   - Enable **Developer mode**
   - Click **Load unpacked**
   - Select the `extension-mock-inspector` folder

3. Open the **auto-captcha Mock Inspector** popup from the toolbar:
   - Click **Ping** to verify the local mock server health check (`/health`).
   - Click **Check Balance** to test `GET /res.php?action=getbalance`.
   - Click **Submit & Poll** to watch the submit → `CAPCHA_NOT_READY` → resolved result cycle (with abort support via **Stop**).
   - Switch **Simulated API Key** to see `APIError` handling for `TEST_INVALID_KEY`, `TEST_ZERO_BALANCE`, and `TEST_UNSOLVABLE`.
   - Click **Report Good** or **Report Bad** (clicking twice demonstrates `ERROR_DUPLICATE_REPORT`).
