"use strict";

// Mirrors the error code table from src/structs/solvecaptchaError.ts for display.
const ERROR_CODES = {
  ERROR_CAPTCHA_UNSOLVABLE: {
    code: 1,
    message: "Simulated unsolvable task error.",
  },
  ERROR_WRONG_USER_KEY: {
    code: 2,
    message: "Simulated invalid API key error.",
  },
  ERROR_DUPLICATE_REPORT: {
    code: 6,
    message: "This mock task ID was already reported.",
  },
  ERROR_ZERO_BALANCE: {
    code: 9,
    message: "Simulated zero-balance error.",
  },
  ERROR_BAD_PARAMETERS: {
    code: 23,
    message: "Missing required mock parameters.",
  },
  CAPCHA_NOT_READY: {
    code: 25,
    message: "Task is still pending on the mock server.",
  },
  ERROR_WRONG_CAPTCHA_ID: {
    code: 27,
    message: "Unknown mock task ID.",
  },
};

const POLL_INTERVAL_MS = 800;
const MAX_POLL_ATTEMPTS = 20;

const el = {
  baseUrl: document.getElementById("baseUrl"),
  apiKey: document.getElementById("apiKey"),
  method: document.getElementById("method"),
  healthBadge: document.getElementById("healthBadge"),
  checkHealthBtn: document.getElementById("checkHealthBtn"),
  balanceBtn: document.getElementById("balanceBtn"),
  submitBtn: document.getElementById("submitBtn"),
  stopBtn: document.getElementById("stopBtn"),
  reportGoodBtn: document.getElementById("reportGoodBtn"),
  reportBadBtn: document.getElementById("reportBadBtn"),
  clearLogBtn: document.getElementById("clearLogBtn"),
  lastTaskId: document.getElementById("lastTaskId"),
  log: document.getElementById("log"),
};

let activeController = null;
let lastTaskId = null;

function appendLog(kind, text) {
  const entry = document.createElement("div");
  const ts = new Date().toLocaleTimeString("en-GB", { hour12: false });
  entry.className = `log-entry log-${kind}`;
  entry.textContent = `[${ts}] ${text}`;
  el.log.appendChild(entry);
  el.log.scrollTop = el.log.scrollHeight;
}

function setHealthBadge(status, label) {
  el.healthBadge.className = `badge badge-${status}`;
  el.healthBadge.textContent = label;
}

function setLastTask(id) {
  lastTaskId = id;
  el.lastTaskId.textContent = `Task ID: ${id || "—"}`;
  el.reportGoodBtn.disabled = !id;
  el.reportBadBtn.disabled = !id;
}

/**
 * Enforces strictly local loopback access (http://127.0.0.1 only).
 * Prevents this educational inspector from ever calling external hosts.
 */
function getSafeBaseUrl() {
  let parsed;
  try {
    parsed = new URL(el.baseUrl.value.trim());
  } catch {
    throw new Error("Invalid URL format. Expected http://127.0.0.1:3456");
  }

  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1") {
    throw new Error("Blocked: only http://127.0.0.1 loopback URLs are allowed.");
  }

  return parsed.origin;
}

function formatApiError(codeStr) {
  const meta = ERROR_CODES[codeStr];
  if (meta) {
    return `${codeStr} (code ${meta.code}): ${meta.message}`;
  }
  return `${codeStr} (code 0): Unknown error`;
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Polling stopped by user", "AbortError"));
      return;
    }

    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Polling stopped by user", "AbortError"));
    };

    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`HTTP ${res.status}: non-JSON response (${text.slice(0, 120)})`);
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${data?.error || data?.request || "Request failed"}`);
  }
  return data;
}

function buildMockPayload(method, key) {
  const base = {
    key,
    json: 1,
    header_acao: 1,
    soft_id: 4845,
    method,
  };

  if (method === "userrecaptcha") {
    return {
      ...base,
      pageurl: "https://example.invalid/mock-demo",
      googlekey: "DUMMY_SITEKEY",
    };
  }
  if (method === "turnstile") {
    return {
      ...base,
      pageurl: "https://example.invalid/mock-demo",
      sitekey: "DUMMY_SITEKEY",
    };
  }
  return {
    ...base,
    body: "ZHVtbXktaW1hZ2UtZGF0YQ==",
  };
}

function setRunningState(running) {
  el.submitBtn.disabled = running;
  el.balanceBtn.disabled = running;
  el.checkHealthBtn.disabled = running;
  el.reportGoodBtn.disabled = running || !lastTaskId;
  el.reportBadBtn.disabled = running || !lastTaskId;
  el.stopBtn.disabled = !running;
}

async function pingHealth() {
  try {
    const origin = getSafeBaseUrl();
    appendLog("info", `GET ${origin}/health`);
    const data = await fetchJson(`${origin}/health`);
    if (data.ok && data.mode === "local-mock-only") {
      setHealthBadge("ok", "Online");
      appendLog("ok", `Mock server ready (${data.tasks} tasks in memory)`);
    } else {
      setHealthBadge("err", "Unexpected");
      appendLog("warn", `Unexpected /health response: ${JSON.stringify(data)}`);
    }
  } catch (err) {
    setHealthBadge("err", "Offline");
    appendLog("err", err.message);
  }
}

async function checkBalance() {
  try {
    const origin = getSafeBaseUrl();
    const params = new URLSearchParams({
      key: el.apiKey.value,
      json: "1",
      action: "getbalance",
    });
    appendLog("info", `GET ${origin}/res.php?${params.toString()}`);
    const data = await fetchJson(`${origin}/res.php?${params.toString()}`);
    if (data.status === 1) {
      const value = parseFloat(data.request);
      if (!Number.isFinite(value)) {
        appendLog("err", `Invalid balance response: ${String(data.request)}`);
        return;
      }
      appendLog("ok", `Balance: ${value.toFixed(2)}`);
    } else {
      appendLog("err", `APIError -> ${formatApiError(data.request)}`);
    }
  } catch (err) {
    appendLog("err", err.message);
  }
}

async function submitAndPoll() {
  let origin;
  try {
    origin = getSafeBaseUrl();
  } catch (err) {
    appendLog("err", err.message);
    return;
  }

  const controller = new AbortController();
  activeController = controller;
  setRunningState(true);

  const method = el.method.value;
  const apiKey = el.apiKey.value;
  const payload = buildMockPayload(method, apiKey);

  try {
    let submitData;
    if (method === "base64") {
      const form = new FormData();
      for (const [k, v] of Object.entries(payload)) {
        form.append(k, String(v));
      }
      appendLog("info", `POST ${origin}/in.php (FormData, method=${method})`);
      submitData = await fetchJson(`${origin}/in.php`, {
        method: "POST",
        body: form,
        signal: controller.signal,
      });
    } else {
      const qs = new URLSearchParams(
        Object.entries(payload).map(([k, v]) => [k, String(v)])
      );
      appendLog("info", `GET ${origin}/in.php (method=${method})`);
      submitData = await fetchJson(`${origin}/in.php?${qs.toString()}`, {
        signal: controller.signal,
      });
    }

    if (submitData.status !== 1) {
      appendLog("err", `APIError -> ${formatApiError(submitData.request)}`);
      return;
    }

    const taskId = String(submitData.request);
    setLastTask(taskId);
    appendLog("ok", `Accepted task id=${taskId}`);

    for (let attempt = 1; attempt <= MAX_POLL_ATTEMPTS; attempt += 1) {
      appendLog("info", `Waiting ${POLL_INTERVAL_MS}ms before poll #${attempt}...`);
      await sleep(POLL_INTERVAL_MS, controller.signal);

      const pollParams = new URLSearchParams({
        key: apiKey,
        json: "1",
        action: "get",
        id: taskId,
      });
      const pollData = await fetchJson(`${origin}/res.php?${pollParams.toString()}`, {
        signal: controller.signal,
      });

      if (pollData.status === 1) {
        appendLog("ok", `Resolved id=${taskId} -> data="${pollData.request}"`);
        return;
      }

      if (pollData.request === "CAPCHA_NOT_READY") {
        appendLog("warn", `Poll #${attempt}: CAPCHA_NOT_READY (retrying...)`);
        continue;
      }

      appendLog("err", `APIError -> ${formatApiError(pollData.request)}`);
      return;
    }

    appendLog("err", `Timed out after ${MAX_POLL_ATTEMPTS} poll attempts.`);
  } catch (err) {
    if (err.name === "AbortError") {
      appendLog("warn", "Polling stopped by user.");
    } else {
      appendLog("err", err.message);
    }
  } finally {
    if (activeController === controller) {
      activeController = null;
    }
    setRunningState(false);
  }
}

async function sendReport(action) {
  if (!lastTaskId) return;
  el.reportGoodBtn.disabled = true;
  el.reportBadBtn.disabled = true;
  try {
    const origin = getSafeBaseUrl();
    const params = new URLSearchParams({
      key: el.apiKey.value,
      json: "1",
      action,
      id: lastTaskId,
    });
    appendLog("info", `GET ${origin}/res.php?${params.toString()}`);
    const data = await fetchJson(`${origin}/res.php?${params.toString()}`);
    if (data.status === 1) {
      appendLog("ok", `Report (${action}) -> ${data.request}`);
    } else {
      appendLog("err", `APIError -> ${formatApiError(data.request)}`);
    }
  } catch (err) {
    appendLog("err", err.message);
  } finally {
    el.reportGoodBtn.disabled = !lastTaskId;
    el.reportBadBtn.disabled = !lastTaskId;
  }
}

el.checkHealthBtn.addEventListener("click", pingHealth);
el.balanceBtn.addEventListener("click", checkBalance);
el.submitBtn.addEventListener("click", submitAndPoll);
el.stopBtn.addEventListener("click", () => {
  if (activeController) activeController.abort();
});
el.reportGoodBtn.addEventListener("click", () => sendReport("reportgood"));
el.reportBadBtn.addEventListener("click", () => sendReport("reportbad"));
el.clearLogBtn.addEventListener("click", () => {
  el.log.replaceChildren();
});

appendLog("info", "Inspector loaded. Start `npm run mock-server` and click Ping.");
