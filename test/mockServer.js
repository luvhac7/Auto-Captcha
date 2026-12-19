const http = require("http");

/**
 * Parses a simple multipart/form-data payload into a plain object.
 * Used strictly by the local mock server to inspect POST bodies from form-data.
 */
function parseMultipart(body, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType || "");
  if (!match) return {};
  const boundary = `--${match[1] || match[2]}`;
  const fields = {};

  for (const part of body.split(boundary)) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === "--") continue;
    const headerEnd = part.indexOf("\r\n\r\n");
    if (headerEnd === -1) continue;
    const headers = part.slice(0, headerEnd);
    const nameMatch = /name="([^"]+)"/i.exec(headers);
    if (!nameMatch) continue;
    const value = part.slice(headerEnd + 4).replace(/\r\n$/, "");
    fields[nameMatch[1]] = value;
  }

  return fields;
}

/**
 * Parses application/x-www-form-urlencoded or multipart/form-data or JSON body.
 */
function parseBody(rawBody, contentType) {
  if (!rawBody) return {};
  if ((contentType || "").includes("multipart/form-data")) {
    return parseMultipart(rawBody, contentType);
  }
  if ((contentType || "").includes("application/json")) {
    try {
      return JSON.parse(rawBody);
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(rawBody));
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(JSON.stringify(payload));
}

function sendHtml(res, statusCode, html) {
  res.writeHead(statusCode, { "Content-Type": "text/html; charset=utf-8" });
  res.end(html);
}

// Synthetic local-only demo page for educational Selenium testing.
// Calls only relative /in.php and /res.php endpoints on 127.0.0.1.
const DEMO_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>auto-captcha Local Mock Demo</title>
    <style>
      body { font-family: system-ui, sans-serif; max-width: 520px; margin: 40px auto; padding: 0 16px; }
      .notice { background: #eff6ff; border: 1px solid #bfdbfe; padding: 10px 12px; border-radius: 6px; margin-bottom: 16px; }
      button, select { padding: 8px 12px; margin-right: 8px; }
      pre { background: #0f172a; color: #e2e8f0; padding: 12px; border-radius: 6px; }
    </style>
  </head>
  <body>
    <h1>auto-captcha Local Mock Demo</h1>
    <div class="notice">Localhost-only mock sandbox (127.0.0.1). No external requests or real CAPTCHAs.</div>
    <p>
      <label for="apiKey">Simulated API Key: </label>
      <select id="apiKey">
        <option value="TEST_VALID_KEY">TEST_VALID_KEY</option>
        <option value="TEST_INVALID_KEY">TEST_INVALID_KEY</option>
        <option value="TEST_ZERO_BALANCE">TEST_ZERO_BALANCE</option>
        <option value="TEST_UNSOLVABLE">TEST_UNSOLVABLE</option>
      </select>
    </p>
    <p>
      <button id="balanceBtn" type="button">Check Balance</button>
      <button id="submitBtn" type="button">Run Mock Async Flow</button>
    </p>
    <pre>Status:  <span id="status">Idle</span>
Balance: <span id="balance">—</span>
Task ID: <span id="taskId">—</span>
Result:  <span id="result">—</span>
Error:   <span id="error">—</span></pre>
    <script>
      const $ = (id) => document.getElementById(id);
      const resetOutput = () => {
        $("error").textContent = "—";
        $("result").textContent = "—";
        $("taskId").textContent = "—";
      };
      $("balanceBtn").addEventListener("click", async () => {
        $("error").textContent = "—";
        $("status").textContent = "Checking balance...";
        const key = $("apiKey").value;
        const res = await fetch("/res.php?key=" + encodeURIComponent(key) + "&json=1&action=getbalance");
        const data = await res.json();
        if (data.status === 1) {
          $("balance").textContent = parseFloat(data.request).toFixed(2);
          $("status").textContent = "Balance OK";
        } else {
          $("balance").textContent = "—";
          $("error").textContent = data.request;
          $("status").textContent = "Error";
        }
      });
      $("submitBtn").addEventListener("click", async () => {
        resetOutput();
        $("status").textContent = "Submitting...";
        const key = $("apiKey").value;
        const sub = await fetch("/in.php?key=" + encodeURIComponent(key) + "&json=1&method=demo");
        const subData = await sub.json();
        if (subData.status !== 1) {
          $("error").textContent = subData.request;
          $("status").textContent = "Error";
          return;
        }
        const id = subData.request;
        $("taskId").textContent = id;
        $("status").textContent = "Polling...";
        for (let i = 0; i < 10; i += 1) {
          await new Promise((r) => setTimeout(r, 80));
          const poll = await fetch("/res.php?key=" + encodeURIComponent(key) + "&json=1&action=get&id=" + encodeURIComponent(id));
          const pollData = await poll.json();
          if (pollData.status === 1) {
            $("result").textContent = pollData.request;
            $("status").textContent = "Resolved";
            return;
          }
          if (pollData.request !== "CAPCHA_NOT_READY") {
            $("error").textContent = pollData.request;
            $("status").textContent = "Error";
            return;
          }
        }
        $("error").textContent = "TIMEOUT";
        $("status").textContent = "Error";
      });
    </script>
  </body>
</html>`;

/**
 * Creates a strictly local (127.0.0.1) mock server that simulates the
 * submit-and-poll protocol (in.php / res.php) for unit/integration testing
 * and educational inspection of the SDK lifecycle.
 *
 * Makes zero external network calls and performs no real captcha solving.
 */
function createMockServer(options = {}) {
  const {
    pollsBeforeReady = 1,
    balance = 12.5,
    verbose = false,
  } = options;

  let nextId = 1001;
  const tasks = new Map();
  const reportedIds = new Set();
  const requests = [];

  const server = http.createServer((req, res) => {
    const parsedUrl = new URL(req.url, "http://127.0.0.1");
    const chunks = [];

    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const rawBody = Buffer.concat(chunks).toString("utf8");
      const queryParams = Object.fromEntries(parsedUrl.searchParams.entries());
      const bodyParams = parseBody(rawBody, req.headers["content-type"]);
      const params = { ...queryParams, ...bodyParams };

      requests.push({
        method: req.method,
        pathname: parsedUrl.pathname,
        params,
      });

      if (verbose) {
        console.log(`[mock] ${req.method} ${parsedUrl.pathname}`, params);
      }

      if (parsedUrl.pathname === "/demo") {
        return sendHtml(res, 200, DEMO_HTML);
      }

      if (parsedUrl.pathname === "/health") {
        return sendJson(res, 200, {
          ok: true,
          mode: "local-mock-only",
          tasks: tasks.size,
        });
      }

      const apiKey = params.key;
      if (apiKey === "TEST_INVALID_KEY") {
        return sendJson(res, 200, {
          status: 0,
          request: "ERROR_WRONG_USER_KEY",
        });
      }

      if (parsedUrl.pathname === "/in.php") {
        if (apiKey === "TEST_ZERO_BALANCE") {
          return sendJson(res, 200, {
            status: 0,
            request: "ERROR_ZERO_BALANCE",
          });
        }
        if (apiKey === "TEST_UNSOLVABLE") {
          return sendJson(res, 200, {
            status: 0,
            request: "ERROR_CAPTCHA_UNSOLVABLE",
          });
        }
        if (!params.method) {
          return sendJson(res, 200, {
            status: 0,
            request: "ERROR_BAD_PARAMETERS",
          });
        }

        const id = String(nextId++);
        tasks.set(id, {
          id,
          method: params.method,
          pollsRemaining: pollsBeforeReady,
          answer: `MOCK_RESULT_${params.method}_${id}`,
        });

        return sendJson(res, 200, { status: 1, request: id });
      }

      if (parsedUrl.pathname === "/res.php") {
        const action = params.action;

        if (action === "getbalance") {
          return sendJson(res, 200, {
            status: 1,
            request: balance.toFixed(2),
          });
        }

        if (action === "get") {
          const task = tasks.get(params.id);
          if (!task) {
            return sendJson(res, 200, {
              status: 0,
              request: "ERROR_WRONG_CAPTCHA_ID",
            });
          }
          if (task.pollsRemaining > 0) {
            task.pollsRemaining -= 1;
            return sendJson(res, 200, {
              status: 0,
              request: "CAPCHA_NOT_READY",
            });
          }
          return sendJson(res, 200, {
            status: 1,
            request: task.answer,
          });
        }

        if (action === "reportgood" || action === "reportbad") {
          if (reportedIds.has(params.id)) {
            return sendJson(res, 200, {
              status: 0,
              request: "ERROR_DUPLICATE_REPORT",
            });
          }
          reportedIds.add(params.id);
          return sendJson(res, 200, {
            status: 1,
            request: "OK_REPORT_RECORDED",
          });
        }

        return sendJson(res, 200, {
          status: 0,
          request: "ERROR_BAD_PARAMETERS",
        });
      }

      return sendJson(res, 404, { error: "Not found" });
    });
  });

  return {
    server,
    requests,
    reset() {
      nextId = 1001;
      tasks.clear();
      reportedIds.clear();
      requests.length = 0;
    },
    listen(port = 0) {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => {
          const address = server.address();
          const baseUrl = `http://127.0.0.1:${address.port}`;
          resolve({
            port: address.port,
            baseUrl,
            endpoints: {
              in: `${baseUrl}/in.php`,
              res: `${baseUrl}/res.php`,
            },
          });
        });
      });
    },
    close() {
      return new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3456;
  const mock = createMockServer({ verbose: true });
  mock.listen(port).then(({ baseUrl, endpoints }) => {
    console.log(`Local mock server listening at ${baseUrl}`);
    console.log(`  Submit endpoint: ${endpoints.in}`);
    console.log(`  Result endpoint: ${endpoints.res}`);
    console.log(`  Health check:    ${baseUrl}/health`);
    console.log(`Press Ctrl+C to stop.`);
  });
}

module.exports = { createMockServer };
