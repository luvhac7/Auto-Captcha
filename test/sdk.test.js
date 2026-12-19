const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const { Solver, APIError } = require("../dist/index.js");
const checkCaptchaParams = require("../dist/utils/checkCaptchaParams.js").default;
const renameParams = require("../dist/utils/renameParams.js").default;
const utils = require("../dist/utils/generic.js");
const { createMockServer } = require("./mockServer.js");

describe("renameParams", () => {
  it("renames grid, keycaptcha, cutcaptcha, tencent, and atbCAPTCHA fields", () => {
    const input = {
      cols: 3,
      rows: 3,
      minClicks: 1,
      maxClicks: 4,
      canSkip: 1,
      previousId: "prev-1",
      imgType: "png",
      userId: "u1",
      sessionId: "s1",
      webServerSign: "w1",
      webServerSign2: "w2",
      miseryKey: "mk",
      apiKey: "ak",
      appId: "app1",
      apiServer: "https://example.invalid",
      unchanged: "keep-me",
    };

    const output = renameParams(input);
    assert.equal(output.recaptchacols, 3);
    assert.equal(output.recaptcharows, 3);
    assert.equal(output.min_clicks, 1);
    assert.equal(output.max_clicks, 4);
    assert.equal(output.can_no_answer, 1);
    assert.equal(output.previousID, "prev-1");
    assert.equal(output.img_type, "png");
    assert.equal(output.s_s_c_user_id, "u1");
    assert.equal(output.s_s_c_session_id, "s1");
    assert.equal(output.s_s_c_web_server_sign, "w1");
    assert.equal(output.s_s_c_web_server_sign2, "w2");
    assert.equal(output.misery_key, "mk");
    assert.equal(output.api_key, "ak");
    assert.equal(output.app_id, "app1");
    assert.equal(output.api_server, "https://example.invalid");
    assert.equal(output.unchanged, "keep-me");
    assert.equal("cols" in output, false);
  });
});

describe("checkCaptchaParams", () => {
  it("accepts valid params for supported methods", () => {
    assert.equal(
      checkCaptchaParams(
        { pageurl: "https://example.invalid", googlekey: "dummy-key" },
        "userrecaptcha"
      ),
      true
    );
    assert.equal(
      checkCaptchaParams(
        { pageurl: "https://example.invalid", sitekey: "dummy-key" },
        "turnstile"
      ),
      true
    );
    assert.equal(
      checkCaptchaParams(
        { body: "ZHVtbXk=", textinstructions: "select squares" },
        "grid"
      ),
      true
    );
  });

  it("throws on unsupported method", () => {
    assert.throws(
      () => checkCaptchaParams({}, "non_existent_method"),
      /Not found "non_existent_method"/
    );
  });

  it("throws when a required field is missing", () => {
    assert.throws(
      () => checkCaptchaParams({ pageurl: "https://example.invalid" }, "userrecaptcha"),
      /googlekey/
    );
  });

  it("requires textinstructions or imginstructions for grid, bounding_box, and canvas", () => {
    assert.throws(
      () => checkCaptchaParams({ body: "ZHVtbXk=" }, "grid"),
      /textinstructions/
    );
    assert.throws(
      () => checkCaptchaParams({ image: "ZHVtbXk=" }, "bounding_box"),
      /textinstructions/
    );
    assert.throws(
      () => checkCaptchaParams({ body: "ZHVtbXk=" }, "canvas"),
      /textinstructions/
    );
    assert.equal(
      checkCaptchaParams(
        { body: "ZHVtbXk=", imginstructions: "aW1n" },
        "canvas"
      ),
      true
    );
  });
});

describe("generic utils", () => {
  it("castBool converts booleans and numbers to 0 or 1", () => {
    assert.equal(utils.castBool(false), 0);
    assert.equal(utils.castBool(true), 1);
    assert.equal(utils.castBool(0), 0);
    assert.equal(utils.castBool(1), 1);
    assert.equal(utils.castBool(42), 0);
  });

  it("objectToURI encodes keys and values into a query string", () => {
    const uri = utils.objectToURI({ a: "hello world", b: 2 });
    assert.equal(uri, "?a=hello%20world&b=2");
  });

  it("toFormData omits undefined fields", () => {
    const form = utils.toFormData({ present: "yes", missing: undefined });
    const raw = form.getBuffer().toString("utf8");
    assert.match(raw, /name="present"/);
    assert.match(raw, /yes/);
    assert.doesNotMatch(raw, /name="missing"/);
  });
});

describe("APIError", () => {
  it("maps known API error strings to codes", () => {
    assert.equal(new APIError("ERROR_CAPTCHA_UNSOLVABLE").code, 1);
    assert.equal(new APIError("ERROR_WRONG_USER_KEY").code, 2);
    assert.equal(new APIError("ERROR_ZERO_BALANCE").code, 9);
  });

  it("falls back to code 0 for unknown errors", () => {
    const err = new APIError("SOME_UNKNOWN_TEST_ERROR");
    assert.equal(err.code, 0);
    assert.equal(err.name, "APIError");
  });

  it("matches first switch branch for duplicate error cases", () => {
    assert.equal(new APIError("ERROR_BAD_DUPLICATES").code, 4);
    assert.equal(new APIError("ERROR_DUPLICATE_REPORT").code, 6);
  });
});

describe("Solver against local mock server (127.0.0.1)", () => {
  let mock;
  let endpoints;

  before(async () => {
    mock = createMockServer({ pollsBeforeReady: 1, balance: 12.5 });
    const started = await mock.listen(0);
    endpoints = started.endpoints;
  });

  after(async () => {
    await mock.close();
  });

  beforeEach(() => {
    mock.reset();
  });

  it("fetches numeric balance", async () => {
    const solver = new Solver("TEST_VALID_KEY", 10, true, endpoints);
    const bal = await solver.balance();
    assert.equal(bal, 12.5);
  });

  it("throws typed APIError when balance returns an API error", async () => {
    const solver = new Solver("TEST_INVALID_KEY", 10, true, endpoints);
    await assert.rejects(
      () => solver.balance(),
      (err) => err instanceof APIError && err.err === "ERROR_WRONG_USER_KEY" && err.code === 2
    );
  });

  it("validates params locally before sending network request", async () => {
    const solver = new Solver("TEST_VALID_KEY", 10, true, endpoints);
    await assert.rejects(
      () => solver.recaptcha({ pageurl: "https://example.invalid" }),
      /googlekey/
    );
    assert.equal(mock.requests.length, 0);
  });

  it("submits recaptcha task, polls through CAPCHA_NOT_READY, and returns result", async () => {
    const solver = new Solver("TEST_VALID_KEY", 10, true, endpoints);
    const res = await solver.recaptcha({
      pageurl: "https://example.invalid/demo",
      googlekey: "dummy-sitekey",
    });

    assert.equal(res.status, 1);
    assert.equal(res.id, "1001");
    assert.equal(res.data, "MOCK_RESULT_userrecaptcha_1001");
    // 1 submit + 1 CAPCHA_NOT_READY poll + 1 ready poll
    assert.equal(mock.requests.length, 3);
    assert.equal(mock.requests[0].pathname, "/in.php");
    assert.equal(mock.requests[1].pathname, "/res.php");
    assert.equal(mock.requests[2].pathname, "/res.php");
  });

  it("submits imageCaptcha as multipart POST and resolves after polling", async () => {
    const solver = new Solver("TEST_VALID_KEY", 10, true, endpoints);
    const res = await solver.imageCaptcha({ body: "ZHVtbXk=" });
    assert.equal(res.data, "MOCK_RESULT_base64_1001");
    assert.equal(mock.requests[0].method, "POST");
    assert.equal(mock.requests[0].params.method, "base64");
    assert.equal(mock.requests[0].params.body, "ZHVtbXk=");
  });

  it("renames grid params before sending multipart POST", async () => {
    const solver = new Solver("TEST_VALID_KEY", 10, true, endpoints);
    const res = await solver.grid({
      body: "ZHVtbXk=",
      recaptcha: 1,
      rows: 3,
      cols: 3,
      minClicks: 1,
      maxClicks: 3,
      canSkip: 1,
      previousId: "999",
      imgType: "jpg",
      textinstructions: "mock instruction",
    });

    assert.equal(res.data, "MOCK_RESULT_base64_1001");
    const sent = mock.requests[0].params;
    assert.equal(sent.recaptcharows, "3");
    assert.equal(sent.recaptchacols, "3");
    assert.equal(sent.min_clicks, "1");
    assert.equal(sent.max_clicks, "3");
    assert.equal(sent.can_no_answer, "1");
    assert.equal(sent.previousID, "999");
    assert.equal(sent.img_type, "jpg");
  });

  it("handles goodReport, badReport, and duplicate report errors", async () => {
    const solver = new Solver("TEST_VALID_KEY", 10, true, endpoints);
    const good = await solver.goodReport("1001");
    assert.equal(good, "OK_REPORT_RECORDED");

    await assert.rejects(
      () => solver.goodReport("1001"),
      (err) => err instanceof APIError && err.code === 6
    );

    const bad = await solver.badReport("1002");
    assert.equal(bad, "OK_REPORT_RECORDED");
  });

  it("propagates API errors from /in.php", async () => {
    const zeroBalance = new Solver("TEST_ZERO_BALANCE", 10, true, endpoints);
    await assert.rejects(
      () =>
        zeroBalance.recaptcha({
          pageurl: "https://example.invalid",
          googlekey: "dummy",
        }),
      (err) => err instanceof APIError && err.code === 9
    );

    const unsolvable = new Solver("TEST_UNSOLVABLE", 10, true, endpoints);
    await assert.rejects(
      () =>
        unsolvable.recaptcha({
          pageurl: "https://example.invalid",
          googlekey: "dummy",
        }),
      (err) => err instanceof APIError && err.code === 1
    );
  });
});
