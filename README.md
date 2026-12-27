# Harbour Voice

**Real-time Twilio Voice AI agent for SMS fleet operations**

Built for the **Twilio Voice AI Hackathon** by **Team Harbour Agents**

---

## Overview

Harbour Voice is a production-ready Cloudflare Worker that provides a voice interface to SMS modem fleet operations via Twilio's Conversation Relay. Users can call a phone number and naturally ask about fleet status, SIM cards, messages, verification codes, and carrier balances—all powered by OpenAI-compatible LLMs with built-in security controls.

**This is a standalone hackathon demo with synthetic data.** It requires no production backend and works out-of-the-box with built-in demo data representing a fictional 8-SIM fleet.

### Key Features

- 🎙️ **Real-time voice AI** using Twilio Conversation Relay (WebSocket-based streaming)
- 🔐 **Security-first design**: Twilio signature validation, relay token auth, caller allowlist, 4-digit PIN for sensitive ops
- 📊 **Built-in demo data**: Realistic synthetic dataset (no external API required)
- 🔧 **5 read-only tools**: Fleet status, SIM lookup, message search, verification codes, balances
- 🌐 **LLM flexibility**: Works with OpenAI or OpenRouter (gpt-4o-mini, Claude, etc.)
- 🚫 **Read-only by design**: No write operations, no SMS sending
- 🔇 **Privacy controls**: Input caps, history trimming, redacted logging, constant-time PIN comparison
- ⚡ **Interrupt handling**: Proper stream cancellation with generation counters

---

## Demo Flow

**Sample conversation** (with demo data):

> **Caller**: _"What's the status of my fleet?"_  
> **Agent**: "You have 8 SIMs total. 6 are online and 2 are offline."
>
> **Caller**: _"Tell me about SIM S03."_  
> **Agent**: "S03 is on Pacific Link, phone +15550103456, currently offline. Last seen 2 hours ago."
>
> **Caller**: _"Are there any unread messages?"_  
> **Agent**: "Yes, I found 3 unread messages. The most recent is from +15558881234..."
>
> **Caller**: _"What's the latest verification code?"_  
> **Agent**: "To access verification codes, please enter your 4-digit PIN on your phone's keypad."  
> **Caller**: _[enters PIN: 1-2-3-4]_  
> **Agent**: "PIN verified. The latest code is: 4, 8, 2, 9, 1, 3. It was sent 5 minutes ago."
>
> **Caller**: _"Show me the balances."_  
> **Agent**: "S01 has $24.50. S02 has $18.75. S03 has $4.50 and is running low..."

---

## Architecture

```
┌─────────┐      Twilio      ┌──────────────┐    ConversationRelay   ┌─────────────────────┐
│ Caller  │ ───► Cloud       │  Cloudflare  │  ◄─────WebSocket────► │  VoiceSession DO    │
│ (Phone) │      (Voice)     │   Worker     │                        │  (per call)         │
└─────────┘                  └──────────────┘                        └─────────────────────┘
                                     │                                        │
                                     │                                        ├─► LLM Provider
                                     │                                        │   (OpenAI/OR)
                                     │                                        │
                                     │                                        └─► Data Provider
                                     │                                            (Demo/HTTP)
                             Webhook validates
                            Twilio signature &
                           generates relay token
```

**Components:**

1. **Worker (`src/index.ts`)**: Handles Twilio voice webhook, validates signature, generates relay token, and routes WebSocket upgrades to Durable Objects.
2. **VoiceSession DO (`src/durable-objects/VoiceSession.ts`)**: Manages per-call state, WebSocket relay, LLM streaming with tool calls, PIN authentication, interrupt handling.
3. **Data Provider**: Built-in demo data (default) or optional HTTP adapter for external read-only API.
4. **LLM Provider**: OpenAI-compatible streaming client supporting tool calls (SSE parsing with delta accumulation).
5. **Tools**: 5 read-only operations exposed to LLM as function-calling tools.

---

## Security Model

| Layer                     | Control                                                                  |
| ------------------------- | ------------------------------------------------------------------------ |
| **Webhook**               | Twilio signature validation (HMAC-SHA1), fail-closed if token missing    |
| **WebSocket**             | Short-lived relay token (HMAC-SHA256, 1h expiry, callSid binding)        |
| **Caller**                | Allowlist (`VOICE_ALLOWED_CALLERS`), `*` for demo only                   |
| **PIN Gate**              | 4-digit keypad PIN for sensitive tools (constant-time comparison, 5 max) |
| **Tools**                 | Read-only operations, sensitive tools check auth server-side             |
| **Logging**               | Phone last 4 digits only, no PINs/OTPs/tokens/bodies in logs             |
| **LLM**                   | System prompt enforces read-only boundary, no prompt injection           |
| **Input**                 | Capped at 2000 chars, history trimmed to 20 messages, 6 tool rounds max  |
| **Data**                  | Built-in demo (fictional), optional HTTP adapter with timeout/size caps  |
| **Response Sanitization** | Sanitized error messages, no stack traces or provider details to caller  |

---

## Prerequisites

- **Cloudflare account** with Workers enabled
- **Twilio account** with:
  - A phone number (can be trial)
  - "Predictive/Generative AI/ML Features Addendum" accepted (Conversation Relay requirement)
- **LLM API key**:
  - OpenAI (`sk-...`) or
  - OpenRouter (`sk-or-v1-...`)
- **Bun** runtime (for local dev/test)

---

## Local Development

```bash
# Clone and install
git clone https://github.com/xiongchenyu6/harbour-voice.git
cd harbour-voice
bun install

# Copy example vars to .dev.vars (DO NOT COMMIT THIS FILE)
cp .dev.vars.example .dev.vars

# Edit .dev.vars with your secrets:
# - TWILIO_AUTH_TOKEN (from Twilio Console -> Account)
# - LLM_API_KEY (OpenAI or OpenRouter)
# - VOICE_PIN (4-digit PIN for testing, e.g., 1234)

# Run tests
bun test

# Type check
bun run typecheck

# Format code
bun run format

# Start local dev server (requires wrangler auth)
bun run dev
# Note: Twilio cannot reach localhost; use cloudflared/ngrok tunnel or deploy to test live calls
```

**Testing with a tunnel (optional):**

```bash
# Start local dev server
bun run dev

# In another terminal, create a tunnel (example with cloudflared)
cloudflared tunnel --url http://localhost:8787

# Update VOICE_PUBLIC_HOST in .dev.vars to the tunnel URL
# Configure Twilio webhook to https://<tunnel-url>/twilio/voice
# Call your Twilio number to test
```

---

## Deployment

### 1. Authenticate with Cloudflare

```bash
bun install -g wrangler  # or use bunx wrangler
wrangler login
```

### 2. Deploy the Worker

```bash
# First deployment creates the Worker and DO
bun run deploy
```

**Note the deployed URL**, e.g., `https://harbour-voice.<subdomain>.workers.dev`

### 3. Set Secrets

```bash
wrangler secret put TWILIO_AUTH_TOKEN
# Paste your Twilio Auth Token from Console -> Account

wrangler secret put LLM_API_KEY
# Paste your OpenAI or OpenRouter API key

wrangler secret put VOICE_PIN
# Enter a 4-digit PIN (e.g., 1234 for demo, use secure PIN for production)
```

### 4. Configure Environment Variables

Edit `wrangler.toml` and set:

```toml
[vars]
VOICE_PUBLIC_HOST = "harbour-voice.<your-subdomain>.workers.dev"
VOICE_ALLOWED_CALLERS = "+15551234567"  # YOUR phone number (remove * for security!)
LLM_MODEL = "gpt-4o-mini"  # or "anthropic/claude-3.5-sonnet" for OpenRouter
LLM_BASE_URL = "https://api.openai.com/v1"  # or "https://openrouter.ai/api/v1"
```

**Security Note**: Change `VOICE_ALLOWED_CALLERS` from `*` to your actual phone number!

### 5. Redeploy with Updated Config

```bash
bun run deploy
```

### 6. Configure Twilio Console

1. Log in to [Twilio Console](https://console.twilio.com)
2. **Accept Addendum** (if first Conversation Relay use):
   - Settings → Compliance → AI/ML Features → Accept Addendum
3. **Buy/Select a Phone Number**:
   - Phone Numbers → Active Numbers → Buy or select existing
4. **Configure Voice Webhook**:
   - Click the number → Voice Configuration
   - **When a call comes in**: Webhook, `POST`, `https://harbour-voice.<your-subdomain>.workers.dev/twilio/voice`
   - Save
5. **Test**: Call the number and interact with the voice agent!

---

## OpenRouter Configuration

To use OpenRouter (Claude, Llama, etc.):

```bash
# Set secrets
wrangler secret put LLM_API_KEY
# Enter: sk-or-v1-<your-openrouter-key>

# Edit wrangler.toml [vars]
LLM_BASE_URL = "https://openrouter.ai/api/v1"
LLM_MODEL = "anthropic/claude-3.5-sonnet"

# Redeploy
bun run deploy
```

**Recommended models**: `gpt-4o-mini` (OpenAI), `anthropic/claude-3.5-sonnet` (OpenRouter), `meta-llama/llama-3.3-70b-instruct` (OpenRouter)

---

## HTTP Data Adapter (Optional)

By default, Harbour Voice uses **built-in demo data** (8 fictional SIMs). To connect to an external read-only API:

1. Set environment variables:

```toml
[vars]
VOICE_DATA_URL = "https://your-api.example.com/voice/query"
```

```bash
wrangler secret put VOICE_DATA_TOKEN
# Enter: your_bearer_token_here
```

2. The API must accept `POST` requests with JSON body:

```json
{
  "operation": "fleet_status" | "sim_status" | "search_messages" | "latest_verification_code" | "balances",
  "query": "...",  // for sim_status
  "limit": 10,     // optional
  // ... other operation-specific params
}
```

3. Response formats documented in `docs/harbour-voice.md`.

---

## Project Structure

```
harbour-voice/
├── src/
│   ├── index.ts                          # Worker entry point
│   ├── durable-objects/
│   │   └── VoiceSession.ts               # DO handling WebSocket relay, LLM, tools
│   ├── data/
│   │   └── demo-dataset.ts               # Synthetic demo data (fictional)
│   └── lib/
│       ├── data-provider.ts              # Data provider interface
│       ├── demo-data-provider.ts         # Built-in demo data implementation
│       ├── http-data-provider.ts         # Optional HTTP adapter
│       ├── create-data-provider.ts       # Factory
│       ├── llm-provider.ts               # OpenAI-compatible streaming client
│       ├── twilio-signature.ts           # Signature validation, relay tokens
│       ├── twiml.ts                      # TwiML generation
│       └── *.test.ts                     # Unit tests
├── docs/
│   ├── harbour-voice.md                  # Detailed architecture/protocol
│   ├── devpost-submission.md             # Devpost draft content
│   └── demo-script.md                    # <3min demo walkthrough
├── wrangler.toml                         # Cloudflare Worker config
├── package.json
├── tsconfig.json
├── .gitignore
├── .dev.vars.example                     # Template (copy to .dev.vars)
├── LICENSE                               # MIT License
└── README.md                             # This file
```

---

## Demo Data

The built-in demo dataset (`src/data/demo-dataset.ts`) contains:

- **8 fictional SIMs** (S01–S08)
- **Carriers**: Aurora Mobile, Meridian Cellular, Pacific Link, Horizon Wireless
- **Phone numbers**: +1555010xxxx range (reserved for fictional use)
- **Messages**: Including sample verification codes (482913, 736421, 194582)
- **Balances**: Mix of healthy and low balances ($4.50–$32.00)
- **Status**: 6 online, 2 offline

**All data is entirely fictional and contains no real customer information.**

---

## Commands Reference

```bash
bun install              # Install dependencies
bun test                 # Run tests
bun run typecheck        # TypeScript type checking
bun run format           # Format code with Prettier
bun run format:check     # Check formatting
bun run dev              # Start local dev server
bun run deploy           # Deploy to Cloudflare
wrangler secret put X    # Set secret X
wrangler tail            # Stream live logs
```

---

## Troubleshooting

| Issue                                    | Solution                                                                                |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| **401 Invalid signature**                | Check `TWILIO_AUTH_TOKEN`, ensure webhook URL matches `VOICE_PUBLIC_HOST` exactly       |
| **503 Service not configured**           | Set required secrets: `TWILIO_AUTH_TOKEN`, `LLM_API_KEY`, `VOICE_PIN`                   |
| **"This service is restricted"**         | Add your phone number to `VOICE_ALLOWED_CALLERS` in `wrangler.toml`                     |
| **LLM API error 401**                    | Check `LLM_API_KEY` secret and `LLM_BASE_URL` (OpenAI vs OpenRouter)                    |
| **"PIN authentication not available"**   | Set `VOICE_PIN` secret                                                                  |
| **WebSocket upgrade fails**              | Ensure Twilio webhook returns TwiML, check logs with `wrangler tail`                    |
| **Caller hears welcome but no response** | Check LLM config, review DO logs (may need to increase request timeout or change model) |
| **Interrupt not working**                | Expected behavior; epoch system ensures stale responses don't send                      |
| **Demo data not updating**               | Demo data ages are relative to load time; redeploy or restart dev server                |

---

## Limitations & Future Work

### Current Limitations

- **Demo data only**: No real SMS modem integration (by design for hackathon)
- **Single-turn interrupts**: Complex multi-interrupt scenarios may need refinement
- **No audio recording**: Intentionally excluded for privacy
- **No conversation persistence**: Each call is isolated (Durable Object state is in-memory)
- **English only**: System prompt and responses are English-focused

### Potential Enhancements

- **Multi-language support**: Localized prompts and voice selection
- **Custom wake words**: "Hey Harbour" for hands-free interaction
- **Webhook callbacks**: Notify external systems of tool execution results
- **Advanced analytics**: Call duration, tool usage stats, error rates
- **SIM write operations**: Send SMS, change settings (would require additional auth layers)
- **Voice biometrics**: Replace PIN with voiceprint authentication
- **Persistent conversation**: Store history in DO SQLite for follow-up calls

---

## Contributing

This is a hackathon project for educational purposes. Issues and PRs welcome!

1. Fork the repo
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

**Please ensure**:

- Tests pass (`bun test`)
- TypeScript compiles (`bun run typecheck`)
- Code is formatted (`bun run format`)

---

## License

MIT License - see [LICENSE](LICENSE) file.

Copyright (c) 2026 Harbour Agents

---

## Hackathon Submission

- **Hackathon**: Twilio Voice AI Hackathon (Deadline: 2027-01-25)
- **Team**: Harbour Agents
- **Demo**: [YouTube link TBD]
- **Devpost**: [Draft content in docs/devpost-submission.md]

---

## Acknowledgments

- **Twilio**: Conversation Relay platform
- **Cloudflare**: Workers and Durable Objects
- **OpenAI / OpenRouter**: LLM providers
- Inspired by real-world SMS modem fleet operations

---

**Happy Voice AI Building! 🎙️🚀**
