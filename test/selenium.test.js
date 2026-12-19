const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { Builder, By, until } = require("selenium-webdriver");
const chrome = require("selenium-webdriver/chrome");

const { createMockServer } = require("./mockServer.js");

/**
 * Strictly local Selenium WebDriver end-to-end tests against the 127.0.0.1
 * mock server and synthetic /demo page. Does not access external websites
 * or real CAPTCHAs.
 */
describe("Selenium local mock demo (127.0.0.1)", () => {
  let mock;
  let baseUrl;
  let driver;

  before(async () => {
    mock = createMockServer({ pollsBeforeReady: 1, balance: 12.5 });
    const started = await mock.listen(0);
    baseUrl = started.baseUrl;

    const options = new chrome.Options();
    options.addArguments("--headless=new", "--no-sandbox", "--disable-dev-shm-usage");

    driver = await new Builder()
      .forBrowser("chrome")
      .setChromeOptions(options)
      .build();
  });

  after(async () => {
    if (driver) await driver.quit();
    if (mock) await mock.close();
  });

  beforeEach(async () => {
    mock.reset();
    await driver.get(`${baseUrl}/demo`);
  });

  async function selectKey(key) {
    const option = await driver.findElement(
      By.css(`#apiKey option[value="${key}"]`)
    );
    await option.click();
  }

  async function waitForText(id, expected) {
    const el = await driver.findElement(By.id(id));
    await driver.wait(until.elementTextIs(el, expected), 5000);
    return el.getText();
  }

  it("loads the local-only mock demo page", async () => {
    const title = await driver.getTitle();
    assert.equal(title, "auto-captcha Local Mock Demo");
    const notice = await driver.findElement(By.css(".notice")).getText();
    assert.match(notice, /127\.0\.0\.1/);
  });

  it("checks balance against the local mock server", async () => {
    await driver.findElement(By.id("balanceBtn")).click();
    assert.equal(await waitForText("status", "Balance OK"), "Balance OK");
    assert.equal(await driver.findElement(By.id("balance")).getText(), "12.50");
  });

  it("runs submit-and-poll cycle through CAPCHA_NOT_READY to Resolved", async () => {
    await driver.findElement(By.id("submitBtn")).click();
    assert.equal(await waitForText("status", "Resolved"), "Resolved");
    assert.equal(await driver.findElement(By.id("taskId")).getText(), "1001");
    assert.equal(
      await driver.findElement(By.id("result")).getText(),
      "MOCK_RESULT_demo_1001"
    );

    const apiCalls = mock.requests.filter(
      (r) => r.pathname === "/in.php" || r.pathname === "/res.php"
    );
    assert.equal(apiCalls.length, 3);
  });

  it("displays ERROR_WRONG_USER_KEY for TEST_INVALID_KEY on balance check", async () => {
    await selectKey("TEST_INVALID_KEY");
    await driver.findElement(By.id("balanceBtn")).click();
    assert.equal(await waitForText("status", "Error"), "Error");
    assert.equal(
      await driver.findElement(By.id("error")).getText(),
      "ERROR_WRONG_USER_KEY"
    );
  });

  it("displays ERROR_CAPTCHA_UNSOLVABLE for TEST_UNSOLVABLE on task submit", async () => {
    await selectKey("TEST_UNSOLVABLE");
    await driver.findElement(By.id("submitBtn")).click();
    assert.equal(await waitForText("status", "Error"), "Error");
    assert.equal(
      await driver.findElement(By.id("error")).getText(),
      "ERROR_CAPTCHA_UNSOLVABLE"
    );
  });
});
