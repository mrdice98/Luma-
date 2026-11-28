# Broker Integration & Execution Setup — LUMA

LUMA supports multi-broker connectivity, enabling automated signal dispatching, position monitoring, and trade execution across traditional Forex/CFD brokers and crypto exchanges.

---

## 1. Supported Execution Venues

| Broker / Venue | Connection Protocol | Assets Supported | Execution Mode |
|---|---|---|---|
| **LUMA Paper Trading** | Internal SQLite Ledger | Crypto, Forex, Equities | Simulated Real-Time |
| **MetaTrader 5 (MT5)** | Python MT5 IPC Bridge (`server/connectors/mt5Bridge.py`) | Forex, Indices, Commodities | Staged Manual Approval / Auto |
| **cTrader** | Open API 2.0 (OAuth2 / Protobuf) | Forex, Metals, Cryptos | Staged Manual Approval |
| **Binance** | REST API & WebSocket | Crypto Spot & Futures | Staged Manual Approval |

---

## 2. LUMA Paper Trading Engine

LUMA includes a built-in institutional paper trading simulator that enforces realistic execution semantics:

- **Zero Financial Risk**: Test complex strategies with $100,000 in simulated capital.
- **Position Tracking**: Tracks entry price, current market price, unrealized PnL, leverage, and liquidation thresholds.
- **Order Types**: Market Buy, Market Sell, Stop Loss (SL), and Take Profit (TP).
- **Audit Trails**: Every fill is stored in the `paper_orders` and `paper_positions` tables in SQLite.

To view or reset your paper trading balance, visit the **Trading Dashboard** in the LUMA interface.

---

## 3. MetaTrader 5 (MT5) Setup

LUMA connects to Windows-based MetaTrader 5 terminal instances using a lightweight local Python bridge:

### Step 1: Install MetaTrader 5 Python Library
Ensure Python 3.10+ is installed on your Windows machine:
```bash
pip install MetaTrader5
```

### Step 2: Configure Broker Credentials
In the LUMA UI (**Connect Broker -> MetaTrader 5**), provide:
- **Account Number** (Login ID)
- **Password**
- **Server Name** (e.g. `ICMarketsSC-Demo` or `FTMO-Demo`)
- **MT5 Terminal Path** (e.g. `C:\Program Files\MetaTrader 5\terminal64.exe`)

Credentials are saved using AES-256-GCM encryption in `.luma-data/luma_connect.db`.

### Step 3: Run the MT5 Bridge
The backend launches `server/connectors/mt5Bridge.py` or connects over localhost socket to query terminal status:
```bash
python server/connectors/mt5Bridge.py --account YOUR_LOGIN --server YOUR_SERVER
```

---

## 4. The Guardian Trade Approval Workflow

For any live broker execution (MT5, cTrader, Binance):

1. **Bot / Agent Generates Signal**:
   - FORGE creates strategy; PULSE validates signal; EXECUTOR prepares order payload.
2. **Guardian Risk Evaluation**:
   - Validates that lot size does not exceed max account risk (e.g. 2%).
   - Confirms stop-loss is set and risk-reward ratio is >= 1.5.
   - Checks daily loss limit has not been breached.
3. **Staged Approval Stage**:
   - The trade is placed into state `waiting_approval`.
   - A cryptographic token is generated, and a modal displays on the frontend.
   - If configured, a push alert is dispatched to Telegram/Discord with the approval link.
4. **Execution**:
   - Only when the user clicks **Authorize & Execute** is the order forwarded to the broker terminal.
