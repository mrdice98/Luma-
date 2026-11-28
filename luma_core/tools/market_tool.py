"""Market and paper-account data from LUMA's shared backend."""

from typing import Any, Dict
from luma_core.api.client import BackendError, LumaBackendClient
from luma_core.tools.base import BaseTool, ToolParameter, ToolSpec


class MarketDataTool(BaseTool):
    def __init__(self, backend_url: str = "http://localhost:3000"):
        self.client = LumaBackendClient(backend_url)
        spec = ToolSpec(
            name="market_data",
            description="Fetches live or paper market quotes, order status, and risk checks via LUMA backend.",
            parameters=[
                ToolParameter(
                    name="symbol",
                    type="string",
                    description="Asset ticker symbol, e.g. BTCUSDT, EURUSD, AAPL.",
                    required=True,
                ),
                ToolParameter(
                    name="action",
                    type="string",
                    description="Action: 'quote', 'candles', or 'account'. Defaults to 'quote'.",
                    required=False,
                    default="quote",
                ),
            ],
            permission_level="read_only",
            category="market",
            timeout_seconds=15,
        )
        super().__init__(spec)

    def execute(self, **kwargs) -> Dict[str, Any]:
        symbol = kwargs.get("symbol", "BTCUSDT")
        action = kwargs.get("action", "quote")

        try:
            if action == "quote":
                data = self.client.get("/api/platform/market/quote", params={"symbol": symbol})
                return {"ok": data.get("status") != "disconnected", "data": data}
            elif action == "account":
                return {"ok": True, "data": self.client.get("/api/platform/paper")}
            return {"ok": False, "error": f"Unsupported action: {action}"}
        except BackendError as e:
            return {"ok": False, "error": str(e)}
