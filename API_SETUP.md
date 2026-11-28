# AI Providers & Dynamic Model Discovery Setup

LUMA features an enterprise-grade AI Provider Registry that dynamically discovers models from official provider APIs, validates API keys, parses model capabilities (Vision, Reasoning, Tool Calling, Context Window), and avoids hardcoded or fabricated model lists.

---

## 1. Supported AI Providers

| Provider | Discovery Mechanism | API Endpoint | Capabilities Detected |
|---|---|---|---|
| **Google Gemini** | Dynamic API | `https://generativelanguage.googleapis.com/v1beta/models` | Vision, Reasoning, Tools, Context Window |
| **OpenAI** | Dynamic API | `https://api.openai.com/v1/models` | Vision, Reasoning (o1/o3), Tools, Context |
| **Anthropic Claude** | Dynamic API | `https://api.anthropic.com/v1/models` | Vision, Tools, Context Window (200k) |
| **xAI Grok** | Dynamic API | `https://api.x.ai/v1/models` | Vision, Tools, Context Window (128k) |
| **DeepSeek** | Dynamic API | `https://api.deepseek.com/models` | Reasoning (R1), Tools, Context Window (64k) |
| **MiniMax** | Documented Fallback | `https://api.minimax.chat/v1` | Explicitly labeled curated official models |
| **NVIDIA NIM** | Dynamic API | `https://integrate.api.nvidia.com/v1/models` | Vision, Tools, Context Window |
| **OpenRouter** | Dynamic API | `https://openrouter.ai/api/v1/models` | All aggregate capabilities & context windows |
| **Groq** | Dynamic API | `https://api.groq.com/openai/v1/models` | Vision, Tools, Context Window |
| **Mistral AI** | Dynamic API | `https://api.mistral.ai/v1/models` | Tools, Context Window |
| **Together AI** | Dynamic API | `https://api.together.xyz/v1/models` | Vision, Tools, Context Window |
| **Fireworks AI** | Dynamic API | `https://api.fireworks.ai/inference/v1/models` | Vision, Tools, Context Window |
| **Cerebras** | Dynamic API | `https://api.cerebras.ai/v1/models` | High-speed inference models |
| **Ollama (Local)** | Dynamic API | `http://localhost:11434/api/tags` | Locality, context windows, size |
| **LM Studio (Local)** | Dynamic API | `http://localhost:1234/v1/models` | Local models |
| **Custom OpenAI-Compatible** | Dynamic API | User-configured `baseUrl + /models` | Configurable |

---

## 2. Connecting a Provider via the UI

1. Open the LUMA application and click the **AI Providers** tab or open the **Agent Prompt Bar** model selector.
2. Select your provider (e.g. `Anthropic`, `OpenAI`, or `Gemini`).
3. Enter your official API key.
4. Click **Test & Discover Models**:
   - LUMA securely sends the API key to the backend Express server.
   - The backend validates the credentials against the provider's official model catalog endpoint.
   - Upon successful HTTP response, the provider status transitions to `Connected`.
   - All models authorized for your account are extracted, normalized, and saved to the database.
   - The model selector instantly populates with the dynamic model catalog.

---

## 3. Configuring Providers via Environment Variables

You can also pre-seed credentials in your `.env` file. LUMA will automatically recognize them at startup:

```env
# Google Gemini
GEMINI_API_KEY=AIzaSy...

# OpenAI
OPENAI_API_KEY=sk-...

# Anthropic Claude
ANTHROPIC_API_KEY=sk-ant-...

# xAI Grok
GROK_API_KEY=xai-...

# DeepSeek
DEEPSEEK_API_KEY=sk-...

# OpenRouter
OPENROUTER_API_KEY=sk-or-...

# Local Ollama
OLLAMA_BASE_URL=http://localhost:11434
```

---

## 4. Multi-Agent Model Assignment

Each agent in the LUMA 3D swarm can be assigned a specialized model:

- **LUMA (Orchestrator)**: Best with high-reasoning orchestration models like `claude-3-7-sonnet` or `gemini-2.5-pro`.
- **SCOUT (Research)**: Best with high-context models like `gemini-2.5-flash` or `gpt-4o`.
- **FORGE (Strategy)**: Best with deep quantitative reasoning models like `deepseek-reasoner` (R1) or `o3-mini`.
- **PULSE (Signals)**: Fast, low-latency models like `groq/llama-3.3-70b` or `gemini-2.5-flash`.
- **GUARDIAN (Risk Management)**: High-reliability deterministic models like `claude-3-5-sonnet` or `gpt-4o`.
- **EXECUTOR (Execution)**: Fast tool-calling models like `gpt-4o-mini` or `gemini-2.5-flash`.

You can modify these assignments directly in the **Multi-Agent 3D Swarm** settings pane.
