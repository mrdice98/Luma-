# LUMA — Autonomous AI Trading Agent & Multi-Agent Platform

LUMA is an institutional-grade, multi-agent autonomous trading intelligence platform and desktop application built with React, Three.js 3D interactive agent avatars, Vite, Express, SQLite, and Electron.

LUMA bridges bleeding-edge LLM orchestration (OpenAI, Anthropic Claude, Google Gemini, xAI Grok, DeepSeek, MiniMax, NVIDIA NIM, and local Ollama/LM Studio) with real financial market connectors, MCP (Model Context Protocol), MetaTrader 5 (MT5), cTrader, Binance, and the Guardian Risk Engine.

---

## Key Features

1. **Autonomous Multi-Agent Swarm**:
   - **LUMA (Orchestrator)**: Deconstructs high-level user trading instructions into executable plans, selects models, dispatches subtasks, and combines findings.
   - **SCOUT (Research)**: Fundamental analysis, macroeconomic indicators, real-time news aggregation, and sentiment scoring.
   - **FORGE (Strategy)**: Technical analysis, quantitative indicator calculations (RSI, MACD, Bollinger Bands, ATR), and backtesting logic.
   - **PULSE (Signals)**: Continuous market quote evaluation, volatility tracking, and signal generation.
   - **GUARDIAN (Risk Management)**: Non-bypassable risk governor enforcing max drawdown, position sizing, daily loss caps, risk-reward ratios, and human-in-the-loop trade authorizations.
   - **EXECUTOR (Execution)**: Broker protocol interfacing (MetaTrader 5, cTrader, paper trading engine) and automated order submission.

2. **Dynamic AI Model Discovery**:
   - Live querying of real provider APIs to discover model catalogs matching connected API keys.
   - Support for 15+ providers with OpenCode-style model selection (filtering by Vision, Reasoning, Tool Calling, and Context Window).
   - Documented fallbacks for providers without discovery endpoints (e.g. MiniMax).
   - AES-256-GCM encrypted credential storage at rest.

3. **Standardized Model Context Protocol (MCP)**:
   - Full JSON-RPC 2.0 client supporting both remote **Streamable HTTP / SSE** and local **Child-Process stdio** transports.
   - Automated tool discovery, input schema inspection, and permission controls.

4. **Multi-Asset Real Market Feeds**:
   - Crypto spot pricing via Binance REST/WebSocket and CoinGecko.
   - Forex, equities, and commodities data connectors (Twelve Data, Finnhub, Polygon.io, Alpha Vantage).
   - Explicit state labeling: `live`, `delayed`, `historical`, or `disconnected` (zero fabricated data).

5. **Institutional Risk Engine & Paper Trading**:
   - Complete internal paper trading account with position tracking, unrealized PnL, leverage limits, and order execution logs.
   - Staged trade approval workflow requiring cryptographic approval tokens before live broker execution.

6. **Desktop Application**:
   - Packaged with Electron, managing background node lifecycle, isolated user profile storage (`LUMA_DATA_DIR`), and single-instance locks.

---

## Architecture Overview

```
                      +---------------------------------------+
                      |       LUMA React Frontend (Vite)      |
                      |  - Three.js 3D Agents (LUMA/SCOUT/...) |
                      |  - TradingView Candlestick Visualizer |
                      |  - OpenCode Model Selector & Chat     |
                      |  - Staged Order Approval Modals       |
                      +-------------------+-------------------+
                                          | HTTP / SSE Stream
                                          v
                      +---------------------------------------+
                      |     Express Platform Server           |
                      |  - Provider Registry & Model Discov.  |
                      |  - Autonomous Agent Orchestrator      |
                      |  - Bot Scheduler & Evaluation Engine  |
                      |  - Guardian Risk Management Engine    |
                      +-------+-----------+-----------+-------+
                              |           |           |
            +-----------------+           |           +-----------------+
            v                             v                             v
  +--------------------+        +--------------------+        +--------------------+
  | SQLite Platform DB |        | MCP Transports     |        | Market Connectors  |
  | - node:sqlite sync |        | - stdio Subprocess |        | - Binance / Gecko  |
  | - AES-256-GCM keys |        | - SSE Remote HTTP  |        | - Twelve Data / Fin|
  +--------------------+        +--------------------+        +--------------------+
```

---

## Quick Start

### 1. Prerequisites
- **Node.js**: v20+ or v24+ (tested on Node v24.22.1)
- **npm**: v10+

### 2. Installation
```bash
git clone https://github.com/your-org/luma.git
cd luma
npm install
```

### 3. Setup Environment
```bash
cp .env.example .env
# Edit .env with your Google Gemini or other provider API keys
```

### 4. Running the Platform
- **Full Web Development Server** (Frontend + Express Backend):
  ```bash
  npm run dev
  ```
  Open `http://localhost:3000` in your browser.

- **Desktop Application (Electron)**:
  ```bash
  npm run electron:dev
  ```

- **Running Tests**:
  ```bash
  npm test
  ```

---

## Documentation Guides

- [INSTALLATION.md](file:///c:/Users/vivia/antigravity/LUMA/INSTALLATION.md) — Complete installation guide for Windows, macOS, and Linux.
- [SETUP.md](file:///c:/Users/vivia/antigravity/LUMA/SETUP.md) — Database initialization, master key configuration, and first-time setup.
- [API_SETUP.md](file:///c:/Users/vivia/antigravity/LUMA/API_SETUP.md) — Step-by-step setup for AI providers and dynamic model discovery.
- [MCP_SETUP.md](file:///c:/Users/vivia/antigravity/LUMA/MCP_SETUP.md) — Configuring Model Context Protocol stdio and SSE servers.
- [BROKER_SETUP.md](file:///c:/Users/vivia/antigravity/LUMA/BROKER_SETUP.md) — Setting up MetaTrader 5, cTrader, and paper trading.
- [DESKTOP_BUILD.md](file:///c:/Users/vivia/antigravity/LUMA/DESKTOP_BUILD.md) — Packaging and distributing the Electron desktop release.
- [TROUBLESHOOTING.md](file:///c:/Users/vivia/antigravity/LUMA/TROUBLESHOOTING.md) — Resolving common connectivity, port, and credential errors.
