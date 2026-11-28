# Initial Setup & System Configuration — LUMA

This document explains the runtime architecture, database initialization, credential encryption system, and configuration options of the LUMA platform.

---

## 1. Directory Structure

```
LUMA/
├── electron/                  # Electron desktop shell
│   ├── main.ts                # Main Electron process
│   └── preload.cjs            # Preload context bridge
├── server/                    # Backend Express service
│   ├── ai/                    # AI Provider registry & dynamic model discovery
│   │   ├── providerRegistry.ts
│   │   └── chatAdapter.ts
│   ├── connectors/            # External market data & notifications
│   │   ├── marketData.ts
│   │   └── notifications.ts
│   ├── db/                    # Persistent storage (node:sqlite)
│   │   ├── database.ts        # Database connection & AES-256-GCM cipher
│   │   ├── migrations.ts      # Automated schema versioning
│   │   └── platformStore.ts   # Platform entities CRUD & memory
│   ├── engine/                # Autonomous agent & trading execution
│   │   ├── autonomousEngine.ts
│   │   ├── botRunner.ts
│   │   └── riskEngine.ts
│   ├── mcp/                   # Model Context Protocol client (stdio & SSE)
│   │   └── client.ts
│   ├── routes/                # REST & SSE API endpoints
│   │   ├── platformRoutes.ts
│   │   └── connectRoutes.ts
│   └── server.ts              # Express initialization
├── src/                       # Frontend React application
│   ├── components/            # UI components (PromptBar, Chart, Modals, 3D Canvas)
│   ├── context/               # Global state (LumaContext)
│   └── types/                 # TypeScript interfaces
├── tests/                     # Automated verification test suite
└── .env.example               # Template environment configuration
```

---

## 2. Master Key & Credential Encryption

LUMA guarantees that API keys, webhook URLs, and broker passwords are **never stored in plaintext** and **never exposed to the frontend or browser console**:

1. **Storage Location**:
   - Standalone/Web: `.luma-data/luma_connect.db` and `.luma-data/.master.key`
   - Desktop (Electron): `%APPDATA%/luma/data/` (Windows), `~/Library/Application Support/luma/data/` (macOS), or `~/.config/luma/data/` (Linux).
2. **Encryption Standard**:
   - Algorithm: **AES-256-GCM** with 96-bit initialization vectors (IV) and 128-bit authentication tags.
   - Master Key: 256-bit cryptographically secure pseudorandom key (`crypto.randomBytes(32)`).
3. **Database Tables**:
   - `encrypted_credentials`: Stores ciphertext, auth tags, and IVs.
   - `ai_providers`: References encrypted credentials via `credential_id`.
   - `trading_bots`, `paper_accounts`, `agent_memory`: Store operational states.

---

## 3. Database Migrations

The database migration manager in [server/db/migrations.ts](file:///c:/Users/vivia/antigravity/LUMA/server/db/migrations.ts) executes automatically on server startup:
- **Version 1**: Core platform credentials, broker accounts, webhooks, risk parameters, and audit events.
- **Version 2**: Multi-agent team definitions, AI provider records, conversation histories, vector/text agent memories, autonomous tasks, trading bot configurations, and paper trading accounts.

To reset the database during local development:
```bash
# Windows
Remove-Item -Recurse -Force .luma-data

# macOS / Linux
rm -rf .luma-data
```
The database and tables will be re-created on the next server start.

---

## 4. Guardian Risk Defaults

The Guardian Risk Engine enforces the following default safety limits across all automated bots:
- **Max Daily Drawdown**: 5.0%
- **Max Account Risk Per Trade**: 2.0%
- **Max Leverage**: 10x
- **Min Risk-to-Reward Ratio**: 1.5:1
- **Live Trading Execution Mode**: Requires explicit human cryptographic approval token.
