# Harbour Voice - Devpost Submission Draft

**Twilio Voice AI Hackathon**  
**Team**: Harbour Agents  
**Submission Date**: [TBD - Before 2027-01-25]

---

## Project Title

**Harbour Voice**

---

## Tagline

Real-time voice AI for SMS fleet operations—call in, ask naturally, and get instant insights about your modem fleet, messages, and verification codes.

---

## Inspiration

Managing a fleet of SMS modems (SIM cards sending/receiving messages) involves constant monitoring: Are SIMs online? Did that OTP arrive? Is carrier balance running low? Existing dashboards require opening a laptop and navigating menus. We wanted to make this instant and natural—just call a phone number and ask.

Harbour Voice was inspired by real-world SMS fleet operations where fast access to data can mean the difference between catching a critical issue or missing it entirely.

---

## What It Does

Harbour Voice is a voice AI agent powered by Twilio Conversation Relay and Cloudflare Workers. Users call a phone number and can:

- **Check fleet status**: "What's the status of my fleet?" → "You have 8 SIMs. 6 are online, 2 are offline."
- **Look up SIM cards**: "Tell me about SIM S03" → Carrier, phone number, signal strength, recent messages
- **Search messages**: "Any unread messages?" → Lists recent unread SMS
- **Get verification codes**: "What's the latest OTP?" → (after PIN) "The code is: 4, 8, 2, 9, 1, 3"
- **Check balances**: "Show me carrier balances" → (after PIN) Balance for each SIM, low-balance warnings

**Key Security Features**:

- **4-digit PIN gate**: Sensitive operations (OTPs, balances) require keypad PIN entry
- **Caller allowlist**: Restrict access to specific phone numbers
- **Twilio signature validation**: Prevents spoofed webhooks
- **Read-only by design**: Agent can query but never modify data

---

## How We Built It

### Tech Stack

- **Twilio Conversation Relay**: WebSocket-based real-time voice AI platform
- **Cloudflare Workers**: Serverless edge compute for webhook handling
- **Cloudflare Durable Objects**: Stateful per-call WebSocket management
- **OpenAI / OpenRouter**: LLM streaming with tool calling (gpt-4o-mini, Claude, etc.)
- **TypeScript + Bun**: Type-safe development with fast testing

### Architecture

```
Caller ──► Twilio Voice ──► Conversation Relay (WebSocket) ──► Cloudflare Worker
                                                                       │
                                                           ┌───────────▼───────────┐
                                                           │  VoiceSession DO      │
                                                           │  (per call state)     │
                                                           │  - LLM streaming       │
                                                           │  - Tool execution      │
                                                           │  - PIN auth           │
                                                           │  - Interrupt handling │
                                                           └───────────────────────┘
```

**Key Components**:

1. **Worker** (`src/index.ts`): Validates Twilio signatures, generates relay tokens, routes WebSockets to Durable Objects
2. **VoiceSession DO** (`src/durable-objects/VoiceSession.ts`): Handles per-call state, LLM streaming with tool calls, PIN collection via DTMF
3. **Data Provider**: Built-in demo data (8 fictional SIMs) or optional HTTP adapter for real backends
4. **LLM Provider**: OpenAI-compatible streaming client with SSE parsing and tool call delta accumulation
5. **Tools**: 5 read-only operations exposed as function calls to the LLM

### Challenges We Overcame

- **Interrupt handling**: Ensuring stale LLM responses don't send after user interrupts required a generation counter (epoch) pattern
- **PIN security**: Constant-time comparison to prevent timing attacks, server-side tool checks (don't trust LLM)
- **WebSocket authentication**: Twilio Relay WebSocket doesn't send `X-Twilio-Signature`, so we implemented short-lived HMAC relay tokens
- **Streaming correctness**: LLM tool call deltas can split across SSE chunks; had to assemble properly and flush on `finish_reason`
- **Privacy & logging**: Redacting PINs, OTPs, full phone numbers from logs while preserving debug utility

---

## Accomplishments

- ✅ **Fully functional end-to-end**: Call a number, talk naturally, get real data back
- ✅ **Production-ready security**: Signature validation, relay tokens, PIN gate, constant-time comparisons
- ✅ **Interrupt support**: Proper stream cancellation with epoch counters (no stale responses)
- ✅ **Standalone demo**: Works without any external backend (built-in synthetic dataset)
- ✅ **Extensible architecture**: Pluggable data providers (demo → HTTP → future integrations)
- ✅ **Comprehensive tests**: 29 unit tests covering signature validation, TwiML generation, data operations
- ✅ **Documentation**: Detailed README, architecture guide, Devpost draft, demo script

---

## What We Learned

- **Twilio Conversation Relay is powerful but requires careful auth**: The WebSocket path needs its own security layer since the standard webhook signature isn't present on upgrades.
- **LLM tool calling has nuances**: Streaming tool call deltas, handling partial chunks, and knowing when to flush all require robust SSE parsing.
- **Voice UX is different from chat**: Responses must be concise, verification codes need to be spoken digit-by-digit, and interrupts happen frequently.
- **Security must be defense-in-depth**: LLM boundaries are soft; actual access control must be server-side (PIN checks in tool execution, not trusting LLM to gate).
- **Cloudflare Durable Objects are great for per-call state**: Stable IDs from callSid, WebSocket hibernation, isolated context per connection.

---

## What's Next for Harbour Voice

### Near-term Enhancements

- **Multi-language support**: Localized system prompts and voice selection (Spanish, Chinese, etc.)
- **Voice biometrics**: Replace PIN with voiceprint authentication for seamless security
- **Persistent conversation**: Store history in DO SQLite for follow-up calls ("remember our last conversation")
- **Write operations**: Send SMS, change SIM settings (with multi-factor auth and audit logging)

### Long-term Vision

- **Custom wake words**: "Hey Harbour" for hands-free interaction
- **Advanced analytics**: Call duration, tool usage stats, error rates, user satisfaction
- **Webhook callbacks**: Notify external systems when verification codes are accessed or balances are low
- **Multi-modal input**: Support for sending images, screenshots, or documents via SMS during calls
- **Integration marketplace**: Pre-built connectors for common SMS platforms (Twilio SMS, Vonage, etc.)

---

## Built With

- Twilio Conversation Relay
- Cloudflare Workers
- Cloudflare Durable Objects
- OpenAI API
- OpenRouter
- TypeScript
- Bun
- WebCrypto (HMAC signatures)

---

## Links

- **GitHub Repository**: https://github.com/xiongchenyu6/harbour-voice
- **Demo Video**: [YouTube link TBD - <3 minutes]
- **Live Demo**: [Not publicly deployed - requires personal Twilio number setup]

---

## Try It Yourself

1. Clone the repo: `git clone https://github.com/xiongchenyu6/harbour-voice.git`
2. Install dependencies: `bun install`
3. Set up `.dev.vars` with your Twilio auth token, OpenAI key, and a 4-digit PIN
4. Run tests: `bun test`
5. Deploy: `bun run deploy` (requires Cloudflare account)
6. Configure Twilio webhook and call your number!

**Demo Data Included**: Works immediately with 8 fictional SIMs—no real backend needed.

---

## Team

**Harbour Agents**

- [Your Name / GitHub Profile]

---

## License

MIT License - Open source and free to use/modify.

---

## Acknowledgments

- **Twilio** for the amazing Conversation Relay platform
- **Cloudflare** for Workers and Durable Objects
- **OpenAI / OpenRouter** for powerful LLM APIs
- Inspired by real-world SMS fleet operations and the need for instant access to critical data

---

**Thank you for considering Harbour Voice for the Twilio Voice AI Hackathon!** 🎙️🚀
