# Installation Guide — LUMA

This guide details how to install and run LUMA across Windows, macOS, and Linux in both web development mode and as an Electron desktop application.

---

## System Requirements

| Component | Minimum | Recommended |
|---|---|---|
| **Operating System** | Windows 10/11 (64-bit), macOS 12+, Ubuntu 22.04+ | Windows 11, macOS 14+ |
| **Node.js** | Node.js v20.0.0+ | Node.js v22 or v24 LTS |
| **npm** | v9.0.0+ | v10+ |
| **RAM** | 8 GB | 16 GB+ |
| **Storage** | 2 GB free disk space | 5 GB SSD |

---

## 1. Clone the Repository

```bash
git clone https://github.com/your-org/luma.git
cd luma
```

---

## 2. Install Dependencies

Install all project dependencies using npm:

```bash
npm install
```

> **Note on Windows**: Node 24 and modern Windows installations do not require external build tools (like `node-gyp` or Visual Studio C++ build tools) because LUMA leverages Node.js's built-in `node:sqlite` (`DatabaseSync`), requiring zero native C++ compilation.

---

## 3. Configure Environment

Copy the example environment file:

```bash
# On Windows PowerShell:
Copy-Item .env.example .env

# On macOS/Linux:
cp .env.example .env
```

Open `.env` and configure your initial settings:
- Provide at least one AI API key (e.g. `GEMINI_API_KEY`) to test autonomous chat.
- Set `LUMA_DATA_DIR=.luma-data` (default directory for encrypted SQLite DB and master key).

---

## 4. Launching LUMA

### Mode A: Web Browser Development Mode
Runs Vite dev server with Hot Module Replacement (HMR) and the Express backend simultaneously:

```bash
npm run dev
```
Navigate to: `http://127.0.0.1:3000`

### Mode B: Electron Desktop Application
Launches the standalone desktop client:

```bash
npm run electron:dev
```

### Mode C: Python CLI

The CLI uses the same local Express agent backend as the dashboard; start the backend first:

```powershell
npm run dev
```

In a second PowerShell window, install the CLI into an isolated Python environment:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
py -m pip install --editable .
luma doctor
luma
```

`luma setup` can save a backend URL in the current user's application-data directory. Provider credentials remain in LUMA's backend credential store; the CLI setup does not write secrets to `.env`. The backend binds to `127.0.0.1` and is not exposed to the local network by default.

The Python and terminal slash commands require explicit confirmation and are restricted to the configured workspace. Python and terminal tools require explicit approval and a working local Docker Linux engine with the pinned `python:3.12-slim` image already present. They stage a filtered workspace copy, mount it read-only, disable networking, apply CPU/memory/process/time/output limits, and do not persist workspace changes. `.env*`, `.luma-data`, `.git`, virtual environments, dependency trees, and credential-like files are excluded. If Docker or the image is unavailable, execution fails closed. The Windows computer-control PowerShell endpoint is disabled because no Windows-native sandbox is configured.

The optional Python worker uses the existing Express task runtime as its parent task source of truth; worker job records are child execution records only. Configure the same random `LUMA_AGENT_SERVICE_TOKEN` for Express and the worker, and optionally set `LUMA_AGENT_SERVICE_URL` (loopback HTTP only). Start it separately with:

```powershell
luma-agent-service
```

The service binds only to `127.0.0.1:8765`. Its health endpoint is read-only; job APIs require the shared token and per-job approval. Browser automation and Windows UI Automation are not provided by this worker.

### Mode D: Production Web Server
Compiles the optimized React frontend and launches the production Express server:

```bash
npm run build
npm start
```

---

## 5. Verifying the Installation

Run the automated platform test suite to verify database migrations, cryptographic key storage, market data APIs, and risk safeguards:

```bash
npm test
```

Expected output:
```
✔ Platform Store - Migrations, Agents, Providers, Bots (passed)
✔ AI Provider Registry - Dynamic Discovery & Credential Encryption (passed)
✔ Market Data Feed - Live Spot & Historical Candles (passed)
✔ Guardian Risk Engine - Safeguard Rejection & Staged Approvals (passed)
✔ Autonomous Bot Runner - Background Strategy Execution (passed)
ℹ tests 5
ℹ pass 5
ℹ fail 0
```
