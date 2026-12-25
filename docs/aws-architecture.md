# auto-captcha AWS Reference Architecture

![auto-captcha AWS Architecture](images/aws-architecture.svg)

## Overview

`auto-captcha` implements an asynchronous **submit-and-poll TypeScript / Node.js SDK** (`in.php` / `res.php`). The AWS Reference Architecture maps each stage of the client validation pipeline, task submission/polling lifecycle, structured error handling, and local loopback testing suite onto standard AWS building blocks.

## Component Reference

| AWS Component | Repository File / Module | Responsibility |
| --- | --- | --- |
| **Consumer App** | `dist/index.js` | Host Node.js / TypeScript application invoking `Solver`. |
| **Mock Inspector** | `extension-mock-inspector/` | Loopback-only Chrome MV3 popup inspecting `127.0.0.1:3456` mock flows. |
| **AWS Secrets Manager** | Constructor `apiKey` | Supplies API credentials and client configuration (`softId`). |
| **Solver Entry** | `src/index.ts`, `src/structs/solvecaptcha.ts` | Public SDK surface exporting `Solver` and `APIError`. |
| **Amazon API Gateway** | `/in.php`, `/res.php` | Two-step task submission and status retrieval interface. |
| **AWS Lambda** | `renameParams.ts`, `checkCaptchaParams.ts` | Translates camelCase inputs and validates required parameters before transport. |
| **Amazon SQS** | Async task queue | Models deferred task processing between submission and result polling. |
| **Amazon DynamoDB** | Task state store | Models persisted task ID, processing status, and result payloads. |
| **AWS Step Functions** | Polling loop (`pollingFrequency`) | Models repeated status checks on `CAPCHA_NOT_READY` responses. |
| **Amazon CloudWatch** | `solvecaptchaError.ts` / logs | Tracks operational errors and maps raw error codes to `APIError`. |
| **AWS IAM** | `endpoints` override | Models scoped access policies and isolated mock endpoint routing. |
| **SDK Modules & Tests** | `test/mockServer.js`, `test/sdk.test.js`, `src/utils/`, `src/structs/` | Offline integration testing, serialization helpers, and TypeScript build output (`dist/`). |

## Request & Polling Flow

1. **Consumer App → SDK Entry & Config** — Creates a `Solver` instance with API key, polling interval, and optional endpoint overrides.
2. **SDK Entry & Config → API Gateway** — Loads default URLs (`constants.ts`, `providers.ts`) or loopback mock overrides.
3. **Consumer App → API Gateway** — Dispatches `GET`/`POST /in.php` and `GET /res.php` via `src/utils/fetch.ts`.
4. **API Gateway → AWS Lambda** — Runs `renameParams.ts`, `checkCaptchaParams.ts`, and payload helpers (`generic.ts`).
5. **AWS Lambda → Amazon SQS** — Enqueues submitted tasks for asynchronous execution.
6. **AWS Lambda → Amazon DynamoDB** — Stores and retrieves task metadata and final `{ data, id }` payloads.
7. **API Gateway → AWS Step Functions** — Polls `/res.php` at `pollingFrequency` intervals until a terminal status arrives.
8. **Mock Inspector → Polling Loop** — Visualizes request/response transitions against `http://127.0.0.1:3456`.
9. **Validation & Queue → CloudWatch** — Emits logs and converts error strings into `APIError` instances (`code`, `message`).
10. **AWS IAM → Validation & Queue** — Governs scoped permissions and endpoint isolation.

## Local Development & Verification

```bash
npm install
npm test
npm run mock-server
```
