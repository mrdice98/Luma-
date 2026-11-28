# Troubleshooting & Common Issues — LUMA

This guide covers common issues, error messages, and resolutions when running LUMA.

---

## 1. Port Conflicts (EADDRINUSE: 3000)

**Problem**: The backend fails to start with `Error: listen EADDRINUSE: address already in use :::3000`.

**Resolution**:
Another instance of LUMA or another web service is using port 3000.
- On Windows:
  ```powershell
  Get-Process -Id (Get-NetTCPConnection -LocalPort 3000).OwningProcess | Stop-Process -Force
  ```
- Or change the port in `.env`:
  ```env
  PORT=3005
  ```

---

## 2. API Key Validation & Provider Errors

**Problem**: Adding an API key shows `Provider connection test failed` or `401 Unauthorized`.

**Resolution**:
1. Check that you are using an official **API key**, not consumer subscription credentials (e.g. ChatGPT Plus does not grant API access).
2. For Anthropic: verify that the workspace associated with your API key has active credits.
3. For Google Gemini: verify that Generative Language API is enabled in your Google Cloud Console.
4. For DeepSeek: ensure you have funded your DeepSeek API platform balance.
5. Review the backend terminal logs for the exact HTTP status returned by the provider.

---

## 3. Market Data Status: "Disconnected" or "Delayed"

**Problem**: Crypto or Forex pairs show `Disconnected` with null prices.

**Resolution**:
LUMA **never displays fabricated prices**. If an external market data source is unreachable:
1. **Crypto Pairs**: Verify your internet connectivity to `api.binance.com` or `api.coingecko.com`.
2. **Forex / Equities**: Connect a free API key for Twelve Data, Finnhub, or Polygon in `.env`:
   ```env
   TWELVEDATA_API_KEY=your_key_here
   FINNHUB_API_KEY=your_key_here
   ```
3. Once an API key is connected, the UI badge will automatically update from `Disconnected` to `Live`.

---

## 4. MetaTrader 5 Bridge Connection Failures

**Problem**: MT5 status shows `Disconnected` or `IPC Bridge Not Found`.

**Resolution**:
1. Confirm that MetaTrader 5 is installed and running on the same Windows host.
2. Ensure you have installed the Python package:
   ```bash
   pip install MetaTrader5
   ```
3. Enable "Allow automated trading" and "Allow WebRequest for listed URL" in MT5 under **Tools -> Options -> Expert Advisors**.

---

## 5. Corrupted Database or Master Key

**Problem**: Startup error: `CipherError: Bad decrypt` or `DatabaseSync schema mismatch`.

**Resolution**:
This occurs if the `.master.key` file was deleted while encrypted records remained in `luma_connect.db`.
To reset:
```powershell
Remove-Item -Recurse -Force .luma-data
npm run dev
```
The database and master key will be regenerated with clean initial tables.
