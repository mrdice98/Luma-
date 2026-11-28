# Model Context Protocol (MCP) Setup & Integration — LUMA

LUMA incorporates a native implementation of the **Model Context Protocol (MCP)** specification (JSON-RPC 2.0). LUMA can act as an MCP Client to discover and execute tools exposed by external MCP servers, expanding the capabilities of the agent swarm.

---

## 1. Supported MCP Transports

LUMA supports both official transport protocols:

1. **Child-Process stdio Transport (`stdio`)**:
   - Launches an MCP server executable locally as a child process.
   - Communicates over standard input (`stdin`) and standard output (`stdout`) via JSON-RPC 2.0.
   - Ideal for local python scripts, CLI utilities, and SQLite or filesystem MCP servers.
2. **Server-Sent Events / Streamable HTTP (`sse`)**:
   - Connects to remote or local HTTP servers supporting the MCP SSE specification.
   - Ideal for cloud-hosted tools, remote database servers, or distributed microservices.

---

## 2. Configuring an MCP Server

MCP servers can be added either via the **Platform Connect** UI or directly registered in SQLite.

### Example A: Local stdio Server (Node or Python)

To connect a local filesystem or custom tools server:

```json
{
  "name": "Local Filesystem Tools",
  "transport": "stdio",
  "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-filesystem", "C:\\Users\\vivia\\antigravity\\LUMA\\data"],
  "cwd": "C:\\Users\\vivia\\antigravity\\LUMA"
}
```

### Example B: Remote SSE Server

To connect a remote financial data server:

```json
{
  "name": "Alpha Vantage Financial MCP",
  "transport": "sse",
  "url": "https://mcp.alphavantage.co/sse",
  "authHeader": "Bearer YOUR_ACCESS_TOKEN"
}
```

---

## 3. Tool Discovery and Execution

Once connected, LUMA sends the JSON-RPC request:
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/list"
}
```
LUMA automatically parses the returned tool schemas:
- Tool name, description, and JSON schema arguments.
- Tools are immediately registered in the `AutonomousEngine` tool registry.
- When the user asks LUMA to execute an operation requiring external capability, the orchestrator invokes the tool:
```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "query_financial_statements",
    "arguments": { "ticker": "AAPL", "period": "annual" }
  }
}
```

---

## 4. MCP Permissions & Audit Log

- **Read-Only Tools**: Tools that fetch information (e.g., balance lookup, sentiment, historical prices) are executed autonomously without interrupting the workflow.
- **Mutating / Financial Tools**: Any tool tagged with transactional or mutation flags triggers the **Guardian Risk Check**.
- Every MCP invocation, input parameter set, and response payload is recorded in the SQLite audit log (`audit_logs` table) for forensic compliance.
