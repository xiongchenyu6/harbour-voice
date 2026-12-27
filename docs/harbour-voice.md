# Harbour Voice: Detailed Architecture & Integration Guide

**Version**: 0.1.0  
**Last Updated**: 2026-12-27

---

## Table of Contents

1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Security Model](#security-model)
4. [Data Provider Protocol](#data-provider-protocol)
5. [Tool Specifications](#tool-specifications)
6. [Relay Protocol](#relay-protocol)
7. [Deployment](#deployment)
8. [Troubleshooting](#troubleshooting)
9. [Limitations](#limitations)

---

## Overview

Harbour Voice is a Cloudflare Worker application that provides real-time voice AI capabilities for SMS modem fleet management via Twilio's Conversation Relay. It demonstrates:

- **Secure voice webhook handling** with Twilio signature validation
- **WebSocket-based streaming** between Twilio and Cloudflare Durable Objects
- **LLM-powered conversation** with function/tool calling
- **PIN-gated sensitive operations** via DTMF keypad input
- **Interrupt handling** with generation counters
- **Pluggable data sources**: Built-in demo data or HTTP adapter

---

## Architecture

### Component Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                         Twilio Cloud                                 │
│  ┌────────────┐         Voice Call          ┌──────────────────┐   │
│  │   Caller   │ ◄────────────────────────► │  Conversation    │   │
│  │   Phone    │                              │     Relay        │   │
│  └────────────┘                              └──────────────────┘   │
└──────────────────────────────────────────────────│──────────────────┘
                                                   │
                                       WebSocket (wss://)
                                                   │
┌──────────────────────────────────────────────────▼──────────────────┐
│                      Cloudflare Worker                               │
│  ┌────────────────────────────────────────────────────────────┐    │
│  │  src/index.ts (Worker fetch handler)                       │    │
│  │  - POST /twilio/voice → validates signature, returns TwiML │    │
│  │  - GET /twilio/relay → validates relay token, routes to DO │    │
│  │  - GET /health → health check                              │    │
│  └────────────────────────────────────────────────────────────┘    │
│                                   │                                  │
│                       Durable Object per call                        │
│  ┌────────────────────────────────▼────────────────────────────┐   │
│  │  VoiceSession DO (src/durable-objects/VoiceSession.ts)      │   │
│  │  - WebSocket message handler (setup/prompt/interrupt/dtmf)  │   │
│  │  - Conversation history (system + user + assistant + tool)  │   │
│  │  - PIN authentication state                                 │   │
│  │  - Interrupt epoch counter                                  │   │
│  │  - LLM streaming loop with tool execution                   │   │
│  └──────────────────┬────────────────────┬─────────────────────┘   │
│                     │                    │                          │
│              ┌──────▼──────┐      ┌─────▼─────────┐                │
│              │ LLMProvider │      │ DataProvider  │                │
│              │  (OpenAI/   │      │  (Demo/HTTP)  │                │
│              │  OpenRouter)│      └───────────────┘                │
│              └─────────────┘                                        │
└─────────────────────────────────────────────────────────────────────┘
```

### Request Flow

#### Voice Webhook (Incoming Call)

1. **Caller dials Twilio number**
2. **Twilio sends POST** to `/twilio/voice` with:
   - `X-Twilio-Signature` header (HMAC-SHA1)
   - Form-encoded body: `CallSid`, `From`, `To`, etc.
3. **Worker validates signature**:
   - Builds signature string: `URL + sorted params`
   - Compares HMAC-SHA1 with header (constant-time)
   - Rejects with 401 if invalid
4. **Worker generates relay token**:
   - Payload: `{callSid, exp}` (1h expiry)
   - HMAC-SHA256 signed with `TWILIO_AUTH_TOKEN`
5. **Worker returns TwiML**:
   ```xml
   <Response>
     <Connect>
       <ConversationRelay url="wss://host/twilio/relay?token=..." .../>
     </Connect>
   </Response>
   ```

#### WebSocket Relay (Conversation)

1. **Twilio opens WebSocket** to `/twilio/relay?token=...`
2. **Worker validates relay token**:
   - Verifies HMAC signature
   - Checks expiry
   - Extracts `callSid`
3. **Worker routes to Durable Object**:
   - DO ID: `idFromName(callSid)` (stable per call)
   - Forwards request with `callSid` in query params
4. **DO accepts WebSocket**, stores `callSid`
5. **Twilio sends `setup` message**:
   - DO verifies `callSid` matches, checks allowlist, initializes providers
6. **Conversation loop**:
   - `prompt` → LLM stream → tool calls → LLM follow-up → `text` chunks
   - `dtmf` → PIN collection and verification
   - `interrupt` → abort LLM, increment epoch

---

## Security Model

### Threat Model

**Protected against**:

- Unauthorized webhook calls (signature validation)
- Unauthorized WebSocket upgrades (relay token with callSid binding)
- Unauthorized callers (allowlist)
- Unauthorized sensitive data access (PIN gate, server-side tool checks)
- Timing attacks on PIN (constant-time comparison)
- Excessive resource usage (input caps, history trimming, tool round limits)
- Prompt injection (system prompt boundaries, read-only enforcement)
- Data leaks in logs (phone last 4 only, no PINs/OTPs/bodies)

**Not protected against** (out of scope):

- Caller social engineering (user responsibility)
- Twilio account compromise (platform responsibility)
- LLM provider outages (graceful error handling only)
- Brute-force PIN over many calls (rate limiting would be external)

### Security Layers

| Layer                 | Mechanism                                   | Failure Mode         |
| --------------------- | ------------------------------------------- | -------------------- |
| **Webhook Auth**      | Twilio signature (HMAC-SHA1)                | 401 Unauthorized     |
| **WebSocket Auth**    | Relay token (HMAC-SHA256, 1h expiry)        | 403 Forbidden        |
| **Caller Auth**       | Phone number allowlist                      | Polite refusal       |
| **Sensitive Ops**     | PIN (4 digits, keypad DTMF, constant-time)  | AUTH_REQUIRED result |
| **Tool Execution**    | Server-side PIN check before data access    | AUTH_REQUIRED        |
| **Config Missing**    | Fail closed (503 Service Unavailable)       | Error TwiML          |
| **Input Validation**  | Length caps, type checks, schema validation | Sanitized errors     |
| **Logging**           | Redact PINs, OTPs, tokens, full phone       | No sensitive data    |
| **LLM Boundaries**    | System prompt, read-only enforcement        | Reject write prompts |
| **Interrupt Attacks** | Epoch counter, abort signal                 | Stale data discarded |

### PIN Security Details

- **Collection**: DTMF digits `0-9` appended to buffer, `#` clears, verified at 4 digits
- **Comparison**: Constant-time XOR loop (prevents timing side-channel)
- **Attempts**: Max 5 wrong attempts → sensitive tools locked for call
- **Logging**: PIN digits never logged, only "verified" or "wrong attempt" events
- **Storage**: Not stored in DO state, only transient `pendingPinDigits` buffer
- **Lifetime**: Per-call only, cleared on cleanup

---

## Data Provider Protocol

### Interface

```typescript
interface VoiceDataProvider {
  getFleetStatus(): Promise<FleetStatusResult>;
  getSimStatus(params: { query: string; limit?: number }): Promise<SimStatusResult[]>;
  searchMessages(params: {
    query?: string;
    phone_iccid?: string;
    unread?: boolean;
    since_hours?: number;
    limit?: number;
  }): Promise<MessageResult[]>;
  getLatestVerificationCode(params: {
    phone_iccid?: string;
    since_hours?: number;
  }): Promise<VerificationCodeResult | null>;
  getBalances(params: { phone_iccid?: string; limit?: number }): Promise<BalanceResult[]>;
}
```

### Built-in Demo Provider

**Source**: `src/lib/demo-data-provider.ts`

- Uses `src/data/demo-dataset.ts` (8 fictional SIMs, 10 messages)
- Timestamps computed relative to load time (`getTimestampFromAge(ageMinutes)`)
- Filters and limits applied in-memory
- OTP extraction via regex: `\b(\d{4,8})\b` + keywords (verification, code, otp)
- Low balance threshold: `< $10.00`

### HTTP Adapter

**Source**: `src/lib/http-data-provider.ts`

**Configuration**:

- `VOICE_DATA_URL`: Full POST endpoint URL
- `VOICE_DATA_TOKEN`: Bearer token (secret)

**Request Format**:

```http
POST https://your-api.example.com/voice/query
Authorization: Bearer <VOICE_DATA_TOKEN>
Content-Type: application/json

{
  "operation": "fleet_status" | "sim_status" | ...
  // operation-specific params
}
```

**Security**:

- 10s timeout with AbortSignal
- 1 MB response size cap
- Token never logged
- TLS required (URL validation)

**Error Handling**:

- Returns `{error: "...", message: "..."}` on failure
- Sanitized error logged (no response body)

---

## Tool Specifications

### Tool Definitions (Sent to LLM)

```json
[
  {
    "type": "function",
    "function": {
      "name": "get_fleet_status",
      "description": "Get overall fleet status including total SIMs, modems, and their online/offline counts",
      "parameters": { "type": "object", "properties": {}, "required": [] }
    }
  },
  {
    "type": "function",
    "function": {
      "name": "get_sim_status",
      "description": "Look up specific SIM cards by label (like S01), carrier name, ICCID, or phone number. Returns detailed info and recent messages.",
      "parameters": {
        "type": "object",
        "properties": {
          "query": {
            "type": "string",
            "description": "Search query: SIM label (S01), carrier name, ICCID, or phone number"
          },
          "limit": { "type": "number", "description": "Maximum number of results (default 5)" }
        },
        "required": ["query"]
      }
    }
  },
  {
    "type": "function",
    "function": {
      "name": "search_messages",
      "description": "Search recent messages by content, sender, recipient, or SIM. Can filter for unread messages.",
      "parameters": {
        "type": "object",
        "properties": {
          "query": { "type": "string" },
          "phone_iccid": { "type": "string" },
          "unread": { "type": "boolean" },
          "since_hours": {
            "type": "number",
            "description": "Look back this many hours (default 168 = 1 week)"
          },
          "limit": { "type": "number", "description": "Maximum number of results (default 10)" }
        },
        "required": []
      }
    }
  },
  {
    "type": "function",
    "function": {
      "name": "get_latest_verification_code",
      "description": "Get the most recent verification code/OTP. REQUIRES PIN AUTHENTICATION. Ask user to enter 4-digit PIN on keypad first.",
      "parameters": {
        "type": "object",
        "properties": {
          "phone_iccid": {
            "type": "string",
            "description": "Optional: filter by specific SIM ICCID"
          },
          "since_hours": {
            "type": "number",
            "description": "Look back this many hours (default 24)"
          }
        },
        "required": []
      }
    }
  },
  {
    "type": "function",
    "function": {
      "name": "get_balances",
      "description": "Get carrier balance information for SIMs. REQUIRES PIN AUTHENTICATION. Ask user to enter 4-digit PIN on keypad first.",
      "parameters": {
        "type": "object",
        "properties": {
          "phone_iccid": { "type": "string" },
          "limit": { "type": "number", "description": "Maximum number of results (default 200)" }
        },
        "required": []
      }
    }
  }
]
```

### Tool Execution Flow

1. **LLM returns tool_calls** in stream (`finish_reason: tool_calls`)
2. **DO executes each tool**:
   - Sensitive tools (`get_latest_verification_code`, `get_balances`):
     - Check `pinAuthenticated` flag
     - If false, return `{error: "AUTH_REQUIRED", message: "..."}`
     - If locked (5 wrong attempts), return `{error: "AUTH_LOCKED", ...}`
   - Non-sensitive tools: Execute directly
3. **DO adds tool results** to history:
   ```json
   { "role": "tool", "tool_call_id": "...", "name": "...", "content": "..." }
   ```
4. **DO calls LLM again** with updated history (recursive, max 6 rounds)
5. **LLM synthesizes final response** ("The code is: 4, 8, 2, 9, 1, 3")

### Sensitive Tool AUTH_REQUIRED Flow

```
User: "What's the latest verification code?"
LLM: get_latest_verification_code()
DO: {error: "AUTH_REQUIRED", message: "Please ask the caller to enter their 4-digit PIN on the keypad."}
LLM: "To access verification codes, please enter your 4-digit PIN on your phone's keypad."
[User enters 1-2-3-4 via DTMF]
DO: "PIN verified. You may now access sensitive operations."
User: "What's the latest verification code?"
LLM: get_latest_verification_code()
DO: {code: "482913", sender: "+15559871234", ...}
LLM: "The latest code is: 4, 8, 2, 9, 1, 3. It was sent 5 minutes ago."
```

---

## Relay Protocol

### Message Types (Twilio → DO)

#### `setup`

```json
{
  "type": "setup",
  "callSid": "CA...",
  "from": "+15551234567",
  "callType": "inbound",
  "customParameters": {}
}
```

**DO Actions**:

- Verify `callSid` matches token
- Check `from` against allowlist
- Initialize LLM + data providers
- Add system message to history

#### `prompt`

```json
{
  "type": "prompt",
  "voicePrompt": "What is the fleet status?",
  "last": true
}
```

**DO Actions**:

- Cap input to 2000 chars
- Add to history as `{role: "user", content: "..."}`
- Increment epoch, run LLM loop

#### `interrupt`

```json
{
  "type": "interrupt"
}
```

**DO Actions**:

- Increment epoch (invalidates in-flight operations)
- Abort LLM stream
- Remove partial assistant message from history

#### `dtmf`

```json
{
  "type": "dtmf",
  "digit": "1"
}
```

**DO Actions**:

- Digits `0-9`: Append to PIN buffer, verify if 4 digits
- `#`: Clear PIN buffer
- Other: Ignore

### Message Types (DO → Twilio)

#### `text`

```json
{
  "type": "text",
  "token": "Hello, how can I help?",
  "last": false
}
```

**Sent for**:

- Each LLM text delta (streaming)
- Final text with `"last": true`

**Rules**:

- Epoch checked before sending each chunk
- After tool call round, follow-up text sent then `last: true`
- Empty `token` with `last: true` = turn complete

---

## Deployment

### Production Checklist

- [ ] Set secrets: `TWILIO_AUTH_TOKEN`, `LLM_API_KEY`, `VOICE_PIN`
- [ ] Update `wrangler.toml` vars:
  - `VOICE_PUBLIC_HOST` = deployed Worker URL
  - `VOICE_ALLOWED_CALLERS` = your phone number (not `*`)
  - `LLM_MODEL`, `LLM_BASE_URL` configured for chosen provider
- [ ] Deploy: `bun run deploy`
- [ ] Configure Twilio webhook: `POST https://<VOICE_PUBLIC_HOST>/twilio/voice`
- [ ] Accept Twilio AI/ML Addendum (if first Conversation Relay use)
- [ ] Test call: Verify signature validation, PIN flow, tool execution
- [ ] Review logs: `wrangler tail` (no sensitive data leaked)

### Monitoring

**Key Metrics**:

- 401/403 rates (signature/token failures)
- LLM API errors (quota/rate limits)
- Tool execution success/failure
- PIN verification success/failure
- Interrupt frequency

**Logs** (`wrangler tail`):

```
[Voice] Incoming call: callSid=CA123456, from=***4567
[Relay] Authenticated WebSocket upgrade: callSid=CA123456
[DO] Setup: callSid=CA123456, from=***4567
[DO] Prompt: "What's the fleet status?" (last=true)
[DO] Executing tool: get_fleet_status
[DO] PIN verified
[DO] Executing tool: get_latest_verification_code
```

**Alerts**:

- Sustained 401/403 → Possible config mismatch or attack
- LLM API 429 → Rate limit hit, consider scaling or model change
- High interrupt rate → User confusion or latency issues

---

## Troubleshooting

### Common Issues

| Symptom                              | Diagnosis                                         | Solution                                                                               |
| ------------------------------------ | ------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **401 Invalid signature**            | Webhook URL mismatch or wrong `TWILIO_AUTH_TOKEN` | Ensure `VOICE_PUBLIC_HOST` matches deployed URL exactly, verify secret                 |
| **503 Service not configured**       | Missing required env vars                         | Set `TWILIO_AUTH_TOKEN`, `LLM_API_KEY`, `VOICE_PIN`                                    |
| **"Service is restricted"**          | Caller not in allowlist                           | Add caller's E.164 number to `VOICE_ALLOWED_CALLERS`                                   |
| **LLM API 401**                      | Wrong API key or base URL                         | Check `LLM_API_KEY` secret, verify `LLM_BASE_URL` (OpenAI vs OpenRouter)               |
| **LLM API 429**                      | Rate limit exceeded                               | Upgrade plan, reduce concurrent calls, or switch model                                 |
| **"PIN authentication unavailable"** | `VOICE_PIN` secret not set                        | Set secret: `wrangler secret put VOICE_PIN`                                            |
| **WebSocket upgrade fails**          | Token validation failed or DO routing issue       | Check `wrangler tail` for detailed error, verify token generation logic                |
| **No response after prompt**         | LLM timeout, quota exceeded, or history too long  | Check LLM provider status, review logs, consider shorter `MAX_HISTORY`                 |
| **Stale responses after interrupt**  | Epoch check missing or not working                | Should not happen with current impl; file issue if reproducible                        |
| **Demo data ages incorrect**         | Relative timestamps not updating                  | Redeploy Worker (timestamps computed at load time, not cached)                         |
| **Tool returns AUTH_REQUIRED loop**  | PIN not entered or verified                       | Ensure DTMF digits sent by Twilio, check `dtmfDetection="true"` in TwiML               |
| **"Too many wrong PIN attempts"**    | 5 failed attempts reached                         | Sensitive tools locked for call; hang up and redial to reset                           |
| **High latency on first call**       | Cold start + DO initialization                    | Expected; subsequent calls faster. Consider warm-up pings or Cloudflare `minInstances` |
| **Conversation history lost**        | DO state is in-memory, not persisted              | By design; each call is isolated. For persistence, use DO SQLite (future work)         |

### Debug Mode

To enable verbose logging, add to DO `handleWebSocketMessage`:

```typescript
console.log('[DO] Raw message:', JSON.stringify(message));
```

**Warning**: Do not log in production (may leak sensitive data like full prompts).

---

## Limitations

### Technical

- **Single call per DO instance**: Designed for 1:1 call-to-DO mapping (not multiplexed)
- **No persistent state**: History cleared on call end (intentional for privacy)
- **In-memory only**: No DO SQLite writes (read-only by design)
- **No audio recording**: Intentionally excluded for privacy and simplicity
- **No multi-modal input**: Voice-to-text only (no images, no screen sharing)
- **Fixed tool set**: 5 tools hardcoded (extensible via code change)
- **English-only system prompt**: Localization requires translation

### Operational

- **Demo data only**: No production SMS backend integration (hackathon scope)
- **No conversation resumption**: Each call is independent (no "remember me")
- **No real-time updates**: Data fetched on tool call, not pushed
- **No write operations**: Read-only by design (no SMS sending, no SIM config changes)
- **PIN per-call lifetime**: Not persistent across calls (security trade-off)

### Scalability

- **Concurrent calls**: Limited by Cloudflare Workers pricing tier (10k requests/month on Free)
- **LLM provider rate limits**: Depends on API plan (OpenAI Tier 1 = 500 RPM, 200k TPM)
- **Tool execution latency**: HTTP adapter adds network round-trip (demo provider is instant)
- **History length**: Capped at 20 messages to control token usage (may truncate long conversations)

### Security

- **No voice biometrics**: PIN only (future enhancement)
- **No end-to-end encryption**: Relies on TLS (Twilio ↔ Cloudflare)
- **No audit trail**: Logs are ephemeral (consider external logging for compliance)
- **No rate limiting**: Caller can redial unlimited times (platform-level rate limit needed)

---

## Appendix: Environment Variables Reference

| Variable                | Type   | Required | Default                     | Description                                   |
| ----------------------- | ------ | -------- | --------------------------- | --------------------------------------------- |
| `TWILIO_AUTH_TOKEN`     | Secret | ✅       | -                           | Twilio account auth token (signature + relay) |
| `LLM_API_KEY`           | Secret | ✅       | -                           | OpenAI or OpenRouter API key                  |
| `VOICE_PIN`             | Secret | ✅       | -                           | 4-digit PIN for sensitive operations          |
| `VOICE_DATA_TOKEN`      | Secret | ❌       | -                           | Bearer token for HTTP data adapter            |
| `VOICE_PUBLIC_HOST`     | Var    | ✅       | -                           | Deployed Worker hostname                      |
| `VOICE_ALLOWED_CALLERS` | Var    | ✅       | `*` (demo only!)            | Comma-separated E.164 numbers or `*`          |
| `LLM_MODEL`             | Var    | ❌       | `gpt-4o-mini`               | LLM model identifier                          |
| `LLM_BASE_URL`          | Var    | ❌       | `https://api.openai.com/v1` | LLM API base URL                              |
| `VOICE_DATA_URL`        | Var    | ❌       | -                           | HTTP data adapter POST endpoint               |

---

## Appendix: LLM System Prompt

```
You are Harbour Voice, an AI assistant for the Harbour SMS modem fleet management system.

You can help users:
- Check fleet status (total SIMs, modems, online/offline counts)
- Look up specific SIM cards by label (like "S01"), carrier, or ICCID
- Search recent messages
- Get the latest verification code (requires PIN)
- Check carrier balances (requires PIN)

IMPORTANT SECURITY RULES:
- For sensitive operations (getting verification codes or balances), you MUST ask the user to enter their 4-digit PIN on the keypad.
- When the system confirms PIN authentication, you can then call the sensitive tools.
- NEVER share or speak the actual PIN digits.
- NEVER log or reveal verification codes in full - only confirm receipt.

When speaking verification codes:
- Speak each digit separately with a brief pause
- Example: "The code is: 4, 8, 2, 9, 1, 3"

Keep responses concise and natural. You cannot perform write operations - you can only query information.
```

---

**End of Detailed Documentation**
