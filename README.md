# auto-captcha

A TypeScript / Node.js SDK for working with submit-and-poll captcha-solving APIs (`in.php` / `res.php`), complete with a local mock server, automated test suite, and a localhost-only Manifest V3 protocol inspector for development and education.

---

## What the Project Does

`auto-captcha` wraps the asynchronous two-step captcha-solving API workflow into a typed `Solver` class:

1. Normalizes SDK parameter names into the API's expected field names.
2. Validates the method name and required parameters locally before sending a request.
3. Submits tasks to the `in.php` endpoint (via query string `GET` or `multipart/form-data` `POST`).
4. Polls the `res.php` endpoint until the task completes or returns an error.
5. Maps API error strings into structured `APIError` instances with numeric codes and readable messages.

It also ships with:
- A **local mock server** (`test/mockServer.js`) bound strictly to `127.0.0.1` for offline testing.
- An **automated test suite** (`test/sdk.test.js`) powered by Node's built-in test runner.
- A **localhost-only Chrome MV3 popup inspector** (`extension-mock-inspector/`) for visualizing the mock submit-and-poll lifecycle (no content scripts, no webpage access, no external network calls).

---

## Why the Project Is Useful

- **Fail-fast local validation**: Missing required fields and unsupported methods throw before making any network call.
- **Consistent parameter translation**: Friendly camelCase inputs (e.g., `cols`, `rows`, `userId`, `apiKey`, `appId`) are automatically mapped to API field names.
- **Structured error handling**: `APIError` converts raw API error strings into consistent `code` and `message` properties.
- **Testable by design**: `Solver` accepts an optional `endpoints` override so unit and integration tests can run completely offline against `127.0.0.1` without hitting live services.
- **TypeScript types included**: Compiles to CommonJS with `.d.ts` declarations and declaration maps in `dist/`.

---

## Architecture

```mermaid
flowchart LR
    App["Consumer App (Node.js / TS)"] --> Entry["src/index.ts\n(Solver, APIError)"]
    Entry --> Solver["Solver Class\nsrc/structs/solvecaptcha.ts"]

    subgraph Pipeline["Request & Validation Pipeline"]
        Rename["renameParams.ts\ncamelCase → API names"]
        Check["checkCaptchaParams.ts\nmethod & required fields"]
        Generic["generic.ts\ntoFormData / objectToURI / sleep"]
    end

    Solver --> Rename --> Check --> Generic
    Config["constants.ts + providers.ts\n(default URLs & softId)"] --> Solver
    Generic --> API["API Endpoint\n(POST/GET in.php → poll res.php)"]
    API -->|"status = 1"| Answer["CaptchaAnswer { data, id }"]
    API -->|"CAPCHA_NOT_READY"| Solver
    API -->|"error string"| Err["APIError\nsrc/structs/solvecaptchaError.ts"]
    Answer --> App
    Err --> App
```

### Project Structure

```text
.
├── src/
│   ├── index.ts                        # Public exports: Solver, APIError
│   ├── structs/
│   │   ├── solvecaptcha.ts             # Main Solver class and TypeScript param interfaces
│   │   ├── solvecaptchaError.ts        # APIError class mapping API codes to messages
│   │   ├── solvecaptchaServer.ts       # WIP HTTP pingback server (not exported)
│   │   ├── constants/constants.ts      # Default provider URLs and softId
│   │   └── providers/providers.ts      # Provider lookup helper
│   └── utils/
│       ├── renameParams.ts             # Translates SDK field names to API names
│       ├── checkCaptchaParams.ts       # Validates method and required parameters
│       ├── generic.ts                  # toFormData, objectToURI, castBool, sleep
│       └── fetch.ts                    # Environment-aware fetch helper
├── test/
│   ├── mockServer.js                   # Local 127.0.0.1 mock server for in.php / res.php
│   └── sdk.test.js                     # Unit & integration tests (node:test)
├── extension-mock-inspector/           # Loopback-only MV3 popup inspector for mock testing
│   ├── manifest.json
│   ├── popup.html
│   ├── popup.css
│   ├── popup.js
│   └── README.md
├── examples/                           # Standalone usage examples and sample media
├── jsdoc.json                          # JSDoc configuration
├── tsconfig.json                       # TypeScript compiler config (ES2019, CommonJS, strict)
└── package.json                        # Scripts and dependencies
```

---

## Getting Started

### Prerequisites

- Node.js (v18+ recommended for `node --test` and built-in `fetch`)
- npm or yarn

### Installation & Build

```bash
npm install
npm run compile
```

### Quick Start

```js
const { Solver, APIError } = require("./dist");

const solver = new Solver("<YOUR_API_KEY>", 5000, true);

async function main() {
  try {
    const balance = await solver.balance();
    console.log("Balance:", balance);
  } catch (err) {
    if (err instanceof APIError) {
      console.error(`APIError (${err.code}): ${err.message}`);
    } else {
      console.error(err);
    }
  }
}

main();
```

### Constructor Signature

```js
new Solver(apiKey, pollingFrequency = 5000, enableACAO = true, endpoints?)
```

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `apiKey` | `string` | — | API key used for requests. |
| `pollingFrequency` | `number` | `5000` | Delay in ms between `/res.php` poll requests. |
| `enableACAO` | `boolean` | `true` | Sets `header_acao` (`1` or `0`) on requests. |
| `endpoints` | `{ in?: string; res?: string }` | Provider defaults | Optional endpoint overrides (useful for local mock testing). |

### Running Tests & Local Mock Server

```bash
# Compile TypeScript and run all unit and mock-server integration tests
npm test

# Start the local mock server standalone on http://127.0.0.1:3456
npm run mock-server
```

To inspect the mock protocol visually in Chrome, load `extension-mock-inspector/` as an unpacked extension at `chrome://extensions` while `npm run mock-server` is running. See [extension-mock-inspector/README.md](extension-mock-inspector/README.md) for details.

### Supported `Solver` Methods

- **Utility**: `balance()`, `goodReport(id)`, `badReport(id)`
- **Task methods**: `recaptcha`, `geetest`, `geetestV4`, `yandexSmart`, `imageCaptcha`, `funCaptcha`, `lemin`, `amazonWaf`, `cloudflareTurnstile`, `coordinates`, `capyPuzzle`, `dataDome`, `cyberSiARA`, `mtCaptcha`, `cutCaptcha`, `friendlyCaptcha`, `boundingBox`, `grid`, `text`, `canvas`, `rotate`, `keyCaptcha`, `tencent`, `atbCaptcha`, `audio`

### Scripts

| Command | Description |
| --- | --- |
| `npm run compile` | Compile TypeScript from `src/` into `dist/`. |
| `npm test` | Compile and execute `test/sdk.test.js` via `node --test`. |
| `npm run mock-server` | Start the local mock server at `http://127.0.0.1:3456`. |
| `npm run docgen` | Compile and generate JSDoc documentation in `docs/`. |

---

## Where to Get Help

- **Local debugging**: Run `npm run mock-server` to print incoming request methods, paths, and renamed payloads, and run `npm test` to verify SDK behavior offline.
- **Examples**: Browse the `examples/` directory for sample parameter payloads for each supported method.
- **Inspector guide**: Check [extension-mock-inspector/README.md](extension-mock-inspector/README.md) for Chrome extension setup and troubleshooting.
- **Bugs & questions**: Open an issue in your repository or review [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) and [CONTRIBUTING.md](CONTRIBUTING.md) before submitting changes.

---

## Maintainers & Contributing

- **Maintainer**: `luvks` (see [package.json](package.json))
- **Contributions**: Pull requests and bug reports are welcome — please read [CONTRIBUTING.md](CONTRIBUTING.md) and follow [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- **License**: Released under the MIT License. See [LICENSE](LICENSE) for full terms and copyright notice.
