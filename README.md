# 🤖 AI-Powered API Test Intelligence Platform

> **Automatically generate comprehensive API test suites from OpenAPI/Swagger specifications using GPT-4o.**

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green?logo=node.js)](https://nodejs.org)
[![OpenAI](https://img.shields.io/badge/OpenAI-GPT--4o-blue?logo=openai)](https://openai.com)
[![OpenAPI](https://img.shields.io/badge/OpenAPI-3.x-orange?logo=swagger)](https://swagger.io)
[![License](https://img.shields.io/badge/License-ISC-yellow)](LICENSE)

---

## 📋 Table of Contents

- [What Is This?](#-what-is-this)
- [How It Works](#-how-it-works)
- [Project Architecture](#-project-architecture)
- [Key Benefits](#-key-benefits)
- [Prerequisites](#-prerequisites)
- [Installation](#-installation)
- [Configuration](#️-configuration)
- [Usage — Step by Step](#-usage--step-by-step)
- [Understanding the Output](#-understanding-the-output)
- [Test Categories Generated](#-test-categories-generated)
- [Roadmap](#-roadmap)

---

## 🔍 What Is This?

The **AI-Powered API Test Intelligence Platform** is a developer tool that reads your **OpenAPI / Swagger specification** (`.yaml` or `.json`) and automatically produces a **complete, structured JSON test suite** — covering:

- ✅ Happy-path (positive) scenarios
- ❌ Negative edge cases (missing fields, wrong types, invalid enums)
- ⚖️ Boundary value tests (min/max, length limits)
- 🔐 Authentication / authorization tests
- 🧠 Business-logic edge cases

All test cases are written in a **portable JSON format** that a separate execution engine (Phase 2 — coming soon) can run against any live API.

No more writing boilerplate test code by hand. Point the tool at your spec, hit run, and get a full test plan in seconds.

---

## ⚙️ How It Works

```
┌─────────────────┐     ┌───────────────┐     ┌──────────────────┐     ┌──────────────────┐
│  OpenAPI Spec   │────▶│  SwaggerParser │────▶│ SchemaExtractor  │────▶│  AITestGenerator │
│ (.yaml / .json) │     │               │     │                  │     │    (GPT-4o)      │
└─────────────────┘     └───────────────┘     └──────────────────┘     └────────┬─────────┘
                                                                                  │
                                                                                  ▼
                                                                     ┌──────────────────────┐
                                                                     │ TestDefinitionWriter │
                                                                     │   (JSON output)      │
                                                                     └──────────────────────┘
```

1. **Parse** — The spec is validated and parsed into a structured API model.
2. **Extract** — Endpoint metadata (paths, methods, parameters, schemas, security) is extracted.
3. **Generate** — GPT-4o synthesizes creative, realistic test cases for every endpoint.
4. **Write** — JSON test definitions are written to disk, ready for execution.

---

## 🗂️ Project Architecture

```
AIAPITESTING/
│
├── .env                          # 🔑 Your local secrets (API key) — never committed
├── .env.example                  # 📝 Template showing required environment variables
├── .gitignore                    # 🚫 Ensures .env and output/ are never pushed to Git
├── package.json                  # 📦 NPM scripts, dependencies, project metadata
│
├── samples/
│   ├── petstore.yaml             # 🐾 Example OpenAPI spec (Petstore API)
│   └── example-output.json       # 📄 Sample of the JSON test suite that gets generated
│
└── src/
    └── phase1/                   # 🏗️ Phase 1: Swagger → Test Generator
        │
        ├── cli.js                # 🖥️  CLI entry point — parses arguments, bootstraps run
        │
        ├── parser/
        │   └── SwaggerParser.js  # 📖 Validates & parses OpenAPI 2/3 specs (JSON + YAML)
        │
        ├── extractor/
        │   └── SchemaExtractor.js # 🔬 Extracts endpoints, params, schemas, security info
        │
        ├── generator/
        │   └── AITestGenerator.js # 🤖 Sends prompts to GPT-4o; parses AI test case output
        │
        ├── writer/
        │   └── TestDefinitionWriter.js # 💾 Writes JSON test files + manifest to disk
        │
        ├── orchestrator/
        │   └── TestGenerationOrchestrator.js # 🎼 Coordinates all phases end-to-end
        │
        └── __tests__/            # 🧪 Unit tests for Phase 1 modules
```

---

## 🌟 Key Benefits

### 1. ⚡ Save Hours of Test Writing Time
Writing thorough API tests manually — especially negative and boundary cases — can take hours per endpoint. This tool generates them in **seconds** by reading your spec directly.

### 2. 🧠 AI-Driven Test Intelligence
GPT-4o doesn't just template tests — it **reasons** about your API's intent, infers realistic payloads, and identifies edge cases a human tester might miss (e.g., Unicode injection, concurrent update conflicts, type coercion issues).

### 3. 📐 Spec-First Accuracy
Test cases are derived directly from your **OpenAPI schema constraints** — field types, `minLength`/`maxLength`, `enum` values, required fields, `minimum`/`maximum` bounds — so every boundary test is grounded in what the spec actually says.

### 4. 🗂️ Portable, Framework-Agnostic Output
Generated tests are **plain JSON** — not tied to any test runner. You can feed them into:
- Playwright (Phase 2 of this platform)
- Postman collections
- Custom Node.js runners
- Any CI/CD pipeline

### 5. 🔐 Security Test Coverage Built-In
The generator automatically creates **401 Unauthorized** and **403 Forbidden** test cases for any endpoint that requires `bearerAuth` or API key authentication — ensuring your auth layer is always verified.

### 6. 🎛️ Fully Configurable via CLI or .env
Every aspect of generation is controllable:
- Filter by endpoint **tags**, **methods**, or **path patterns**
- Toggle positive / negative / boundary test categories
- Swap in any OpenAI model (`gpt-4o`, `gpt-4-turbo`, etc.)
- Control temperature for test variety vs. consistency

### 7. 📊 Prioritised Test Cases
Every test case receives a **P1–P5 priority label** so QA teams can run critical smoke tests first in CI and defer exploratory edge cases to scheduled runs.

### 8. 🔄 Scales With Your API
Whether your spec has 5 endpoints or 500, the orchestrator processes them in parallel and writes a **manifest index file** for easy integration with downstream tooling.

---

## 🛠️ Prerequisites

| Requirement | Version | Notes |
|-------------|---------|-------|
| **Node.js** | ≥ 18.x | Required for ES Modules (`"type": "module"`) |
| **npm** | ≥ 9.x | Bundled with Node.js |
| **OpenAI API Key** | — | Get one at [platform.openai.com](https://platform.openai.com/api-keys) |
| **OpenAPI Spec** | 2.x / 3.x | JSON or YAML format |

---

## 📥 Installation

### Step 1 — Clone the Repository

```bash
git clone https://github.com/your-username/AIAPITESTING.git
cd AIAPITESTING
```

### Step 2 — Install Dependencies

```bash
npm install
```

This installs:
- `openai` — Official OpenAI Node.js SDK
- `@apidevtools/swagger-parser` — Validates and dereferences OpenAPI specs
- `js-yaml` — Parses YAML spec files
- `ajv` + `ajv-formats` — JSON Schema validation
- `dotenv` — Loads environment variables from `.env`
- `chalk` — Colorized terminal output
- `uuid` — Unique IDs for generated test cases

---

## ⚙️ Configuration

### Step 3 — Set Up Your Environment File

Copy the example file and add your OpenAI key:

```bash
# On Windows (PowerShell)
Copy-Item .env.example .env

# On macOS / Linux
cp .env.example .env
```

Then open `.env` and configure it:

```env
# Required — your OpenAI API key
OPENAI_API_KEY=sk-proj-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx

# Optional — defaults shown below
OPENAI_MODEL=gpt-4o
OPENAI_MAX_TOKENS=4096
OPENAI_TEMPERATURE=0.3

# Output directory for generated test files
TEST_GENERATOR_OUTPUT_DIR=./output/test-definitions

# Toggle test categories
TEST_GENERATOR_POSITIVE_TESTS=true
TEST_GENERATOR_NEGATIVE_TESTS=true
TEST_GENERATOR_BOUNDARY_TESTS=true

# Logging level: info | debug
LOG_LEVEL=info
```

> **⚠️ Important:** `.env` is listed in `.gitignore` and will **never** be committed. Keep your API key safe.

---

## 🚀 Usage — Step by Step

### Step 4 — Run Against the Sample Spec

The repo includes a ready-to-use Petstore spec under `samples/petstore.yaml`. Run it with:

```bash
npm run generate:sample
```

This is equivalent to:

```bash
node src/phase1/cli.js --spec samples/petstore.yaml --output output/test-definitions
```

You will see output like:

```
✅ Parsed spec: Petstore API v1.0.0
📦 Extracted 6 endpoints
🤖 Generating tests for POST /pets ...
🤖 Generating tests for GET /pets ...
🤖 Generating tests for GET /pets/{petId} ...
...
✅ Phase 1 complete. Test definitions ready for Phase 2 Executor.
📁 Manifest: output/test-definitions/manifest.json
```

---

### Step 5 — Run Against Your Own API Spec

```bash
node src/phase1/cli.js --spec path/to/your-api.yaml
```

Or with a remote spec URL:

```bash
node src/phase1/cli.js --spec https://your-api.com/openapi.json
```

---

### Step 6 — Use Filters to Target Specific Endpoints

**Generate tests only for `GET` and `POST` methods:**
```bash
node src/phase1/cli.js --spec samples/petstore.yaml --methods GET,POST
```

**Generate tests only for endpoints tagged `pets`:**
```bash
node src/phase1/cli.js --spec samples/petstore.yaml --tags pets
```

**Generate tests only for paths matching a pattern:**
```bash
node src/phase1/cli.js --spec samples/petstore.yaml --path-pattern "^/pets"
```

**Combine all filters:**
```bash
node src/phase1/cli.js \
  --spec samples/petstore.yaml \
  --tags pets,store \
  --methods POST,PUT \
  --output ./output/filtered-tests
```

---

### Step 7 — Override AI Model Settings

```bash
node src/phase1/cli.js \
  --spec samples/petstore.yaml \
  --model gpt-4-turbo \
  --max-tokens 2048 \
  --temperature 0.5
```

---

### Step 8 — Run Unit Tests

```bash
npm test
```

This validates the parser, extractor, generator, and writer modules independently.

---

### All CLI Options

| Option | Description | Default |
|--------|-------------|---------|
| `--spec <path>` | Path or URL to OpenAPI spec **(required)** | — |
| `--output <path>` | Directory for generated test files | `./output/test-definitions` |
| `--tags <t1,t2>` | Filter: only process endpoints with these tags | All tags |
| `--methods <M1,M2>` | Filter: only process these HTTP methods | All methods |
| `--path-pattern <regex>` | Filter: only process paths matching this regex | All paths |
| `--model <name>` | OpenAI model to use | `gpt-4o` |
| `--max-tokens <n>` | Max tokens per AI response | `4096` |
| `--temperature <n>` | AI sampling temperature (0.0–1.0) | `0.3` |
| `--help` | Show help message | — |

---

### Phase 2: Execution & Reporting (Next Steps)

After Phase 1 has successfully generated the test definitions, the next step is to execute them against a live API. The Phase 2 Test Executor reads the generated test manifest and runs all JSON test definitions sequentially, verifying assertions and producing detailed execution reports.

**Step 9 — Execute the Generated Test Suite**

To run the tests generated for the sample Petstore API, execute:

```bash
npm run execute:sample
```

Or manually run it against your own API by passing the manifest file:

```bash
node src/phase2/cli.js \
  --manifest output/test-definitions/manifest.json \
  --base-url https://api.yourdomain.com \
  --output output/reports
```

**Step 10 — Review the Execution Reports**

Once execution completes, the results are automatically aggregated. You can find the generated reports in the configured output directory (default is `output/reports/`):

- **`output/reports/report.json`**: A machine-readable JSON file containing test statuses, execution times, request/response payloads, and assertion failures.
- **`output/reports/report.html`**: A human-readable, rich HTML dashboard showing test summary metrics, pass/fail ratios, and a detailed breakdown of each test execution.

---

## 📄 Understanding the Output

After generation, you'll find these files in `output/test-definitions/`:

```
output/test-definitions/
├── manifest.json               ← Index of all generated test files
├── POST_pets.json              ← Test suite for POST /pets
├── GET_pets.json               ← Test suite for GET /pets
├── GET_pets_{petId}.json       ← Test suite for GET /pets/{petId}
├── PUT_pets_{petId}.json       ← ...and so on per endpoint
└── ...
```

### Example Test Case Structure

```json
{
  "id": "createPet_tc_001",
  "operationId": "createPet",
  "name": "Create pet - valid dog with all fields",
  "category": "positive",
  "method": "POST",
  "path": "/pets",
  "headers": {
    "Content-Type": "application/json",
    "Authorization": "Bearer {{authToken}}"
  },
  "body": {
    "name": "Buddy",
    "status": "available",
    "species": "Dog",
    "age": 3
  },
  "expectedStatusCode": 201,
  "assertions": [
    { "type": "status_code", "expected": 201, "operator": "eq" },
    { "type": "response_time", "expected": 5000, "operator": "lte" },
    { "type": "body_field", "field": "$.id", "operator": "exists" },
    { "type": "schema", "description": "Response must conform to Pet schema" }
  ],
  "priority": 1,
  "tags": ["pets", "create", "smoke"]
}
```

---

## 🧪 Test Categories Generated

| Category | Description | Example |
|----------|-------------|---------|
| `positive` | Valid requests that should succeed | Create a pet with all required fields |
| `negative_missing_field` | Omit a required field | POST /pets without `name` → 422 |
| `negative_invalid_type` | Wrong data type or enum value | Set `status: "retired"` → 422 |
| `negative_boundary` | Values just outside allowed range | `name` with 101 chars (max is 100) → 422 |
| `negative_auth` | Missing or invalid auth token | No `Authorization` header → 401 |
| `negative_business_logic` | Logical violations | Order quantity = 0 (min is 1) → 400 |

---

## 🗺️ Roadmap

| Phase | Status | Description |
|-------|--------|-------------|
| **Phase 1** | ✅ Complete | Swagger → JSON Test Generator (this module) |
| **Phase 2** | ✅ Complete | Test Execution Engine (runs JSON tests against live APIs) |
| **Phase 3** | 🔜 Planned | Intelligent Reporter (AI-powered failure analysis and suggestions) |
| **Phase 4** | 🔜 Planned | CI/CD Integration (GitHub Actions, Azure DevOps pipeline templates) |

---

## 🤝 Contributing

1. Fork the repository
2. Create your feature branch: `git checkout -b feature/my-feature`
3. Commit your changes: `git commit -m 'feat: add my feature'`
4. Push to the branch: `git push origin feature/my-feature`
5. Open a Pull Request

---

## 📜 License

This project is licensed under the **ISC License**. See [LICENSE](LICENSE) for details.

---

<p align="center">Built with ❤️ using Node.js + GPT-4o</p>
