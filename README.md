# auto-captcha

A TypeScript / Node.js SDK implementing an asynchronous **submit-and-poll API workflow** (`in.php` / `res.php`) with parameter normalization, local validation, structured error handling, an offline loopback mock server, automated tests, and a localhost-only Manifest V3 protocol inspector.

## AWS Architecture

![auto-captcha AWS Architecture](docs/images/aws-architecture.svg)

See [docs/aws-architecture.md](docs/aws-architecture.md) for the full component reference, async workflow details, and AWS-to-SDK mapping.

### Architecture Flow

| Step | Flow | Description |
| --- | --- | --- |
| **1** | Consumer App → SDK Entry & Config | Instantiates `Solver(apiKey, pollingFrequency, enableACAO, endpoints)` from `src/index.ts` with provider defaults (`constants.ts`, `providers.ts`). |
| **2** | SDK Entry & Config → API Gateway | Resolves default or overridden `in.php` / `res.php` endpoints and prepares request headers (`softId`, `header_acao`). |
| **3** | Consumer App → API Gateway | Sends task submission (`GET`/`POST /in.php`) and status polling (`GET /res.php`) requests via `src/utils/fetch.ts`. |
| **4** | API Gateway → AWS Lambda | Normalizes camelCase fields (`renameParams.ts`) and validates method names and required parameters (`checkCaptchaParams.ts`). |
| **5** | AWS Lambda → Amazon SQS | Models asynchronous task queueing for pending jobs before result retrieval. |
| **6** | AWS Lambda → Amazon DynamoDB | Tracks task identifier, processing status, and returned payload `{ data, id }`. |
| **7** | API Gateway → AWS Step Functions | Models the `pollingFrequency` retry loop (`res.php`) continuing on `CAPCHA_NOT_READY` until completion or error. |
| **8** | Mock Inspector → Polling / Mock Server | Visualizes the submit-and-poll lifecycle against the loopback mock server (`127.0.0.1:3456`). |
| **9** | Validation & Queue → CloudWatch | Records operational logs and translates provider error strings into structured `APIError` objects (`code`, `message`). |
| **10** | AWS IAM → Validation & Queue | Models scoped access policies and endpoint override controls. |

### AWS Reference to Repository Mapping

| AWS Reference Service | Repository Equivalent |
| --- | --- |
| AWS Secrets Manager | Constructor `apiKey` parameter / environment config |
| Solver Entry | `src/index.ts`, `src/structs/solvecaptcha.ts` |
| Amazon API Gateway | Provider endpoints (`/in.php`, `/res.php`) or `test/mockServer.js` |
| AWS Lambda (Validation) | `src/utils/renameParams.ts`, `src/utils/checkCaptchaParams.ts`, `src/utils/generic.ts` |
| Amazon SQS | Asynchronous task submission queue modeled by the API |
| Amazon DynamoDB | Task state & results returned by `res.php` |
| AWS Step Functions | Polling loop in `Solver` (`pollingFrequency` ms) |
| Amazon CloudWatch | `src/structs/solvecaptchaError.ts` (`APIError`) & mock server request logs |
| AWS IAM | Optional `endpoints` override & scoped credential handling |

## Features

- **Fail-fast local validation** — Unsupported methods and missing required fields throw before issuing a network request.
- **Parameter translation** — Maps friendly camelCase inputs (`cols`, `rows`, `userId`, `apiKey`, `appId`) to expected API field names.
- **Structured error handling** — `APIError` converts raw error responses into consistent numeric `code` and readable `message` fields.
- **Offline testability** — Optional `endpoints` override allows full unit and integration testing against `127.0.0.1` without external traffic.
- **TypeScript declarations** — Compiles strict CommonJS output with `.d.ts` definitions and declaration maps in `dist/`.

## Project Structure

```text
Auto-Captcha/
├── docs/
│   ├── aws-architecture.md             # AWS reference architecture documentation
│   └── images/
│       ├── aws-architecture.svg        # Vector AWS architecture diagram
│       └── aws-architecture.png        # High-resolution 2× PNG diagram
├── src/
│   ├── index.ts                        # Public exports: Solver, APIError
│   ├── structs/
│   │   ├── solvecaptcha.ts             # Main Solver class and param interfaces
│   │   ├── solvecaptchaError.ts        # APIError class (code + message mapping)
│   │   ├── solvecaptchaServer.ts       # Unexported HTTP pingback server draft
│   │   ├── constants/constants.ts      # Default provider URLs and softId
│   │   └── providers/providers.ts      # Provider lookup helper
│   └── utils/
│       ├── renameParams.ts             # SDK field name translation
│       ├── checkCaptchaParams.ts       # Method and required-field validation
│       ├── generic.ts                  # toFormData, objectToURI, castBool, sleep
│       └── fetch.ts                    # Environment-aware fetch helper
├── test/
│   ├── mockServer.js                   # Local 127.0.0.1:3456 mock server
│   └── sdk.test.js                     # Unit & integration tests (node:test)
├── extension-mock-inspector/           # Loopback-only Chrome MV3 popup inspector
│   ├── manifest.json
│   ├── popup.html
│   ├── popup.css
│   ├── popup.js
│   └── README.md
├── examples/                           # Standalone usage examples
├── jsdoc.json
├── package.json
└── tsconfig.json
```

## Getting Started

### Prerequisites

- **Node.js v18+** (recommended for `node --test` and built-in `fetch`)
- **npm** or **yarn**

### Install & Compile

```bash
git clone https://github.com/luvhac7/Auto-Captcha.git
cd Auto-Captcha
npm install
npm run compile
```

### Offline Testing & Local Mock Server

```bash
# Compile TypeScript and run unit + mock-server integration tests
npm test

# Run the standalone loopback mock server on http://127.0.0.1:3456
npm run mock-server
```

To inspect the mock submit-and-poll protocol visually in Chrome, load `extension-mock-inspector/` as an unpacked extension at `chrome://extensions` while `npm run mock-server` is running. See [extension-mock-inspector/README.md](extension-mock-inspector/README.md).

### Constructor Signature

```js
new Solver(apiKey, pollingFrequency = 5000, enableACAO = true, endpoints?)
```

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `apiKey` | `string` | — | API key used for requests. |
| `pollingFrequency` | `number` | `5000` | Delay in ms between `/res.php` poll requests. |
| `enableACAO` | `boolean` | `true` | Sets `header_acao` (`1` or `0`) on requests. |
| `endpoints` | `{ in?: string; res?: string }` | Provider defaults | Optional endpoint overrides for local mock testing. |

### Scripts

| Command | Description |
| --- | --- |
| `npm run compile` | Compile TypeScript from `src/` into `dist/`. |
| `npm test` | Compile and run `test/sdk.test.js` via `node --test`. |
| `npm run mock-server` | Start the local mock server at `http://127.0.0.1:3456`. |
| `npm run docgen` | Compile and generate JSDoc documentation in `docs/`. |

## Contributing & License

- Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- Released under the MIT License — see [LICENSE](LICENSE).
