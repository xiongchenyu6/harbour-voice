# Harbour Voice: Demo Script (<3 Minutes)

**Purpose**: Demonstrate all key features in a natural, compelling <3 minute call

**Setup**: Deployed Worker with demo data, Twilio number configured, PIN = `1234`

---

## Script Flow

### Opening (0:00–0:15)

**[Call the Twilio number]**

> **Agent**: _"Hello, I am Harbour Voice assistant. How can I help you today?"_

**You**: _"Hi! What is the status of my fleet?"_

> **Agent**: _"You have 8 SIMs total. 6 are online and 2 are offline. Your fleet has 8 modems."_

---

### SIM Lookup (0:15–0:40)

**You**: _"Tell me about SIM S03."_

> **Agent**: _"S03 is on Pacific Link, phone +1-555-010-3456, currently offline. It was last seen about 2 hours ago. Signal strength is unavailable. I found 1 recent message: from +1-555-888-3456, 1 day ago, saying 'Reminder: Your subscription renews next week.'"_

**You**: _"Great. What about S01?"_

> **Agent**: _"S01 is on Aurora Mobile, phone +1-555-010-1234, currently online with signal strength 85. It was last seen 2 minutes ago. I found 3 recent messages. The most recent is from +1-555-987-1234, 5 minutes ago, saying 'Your verification code is 482913. Do not share this code.'"_

---

### Message Search (0:40–1:00)

**You**: _"Are there any unread messages?"_

> **Agent**: _"Yes, I found 3 unread messages. The first is from +1-555-888-1234 to +1-555-010-1234, 2 hours ago, saying 'Your package has been delivered.' The second is from +1-555-888-4567 to +1-555-010-4567, 3 hours ago, saying 'Meeting reminder: Tomorrow at 2pm.' And the third is from +1-555-888-8901 to +1-555-010-8901, 6 hours ago, saying 'Service notification: Maintenance scheduled.'"_

---

### PIN-Gated Verification Code (1:00–1:35)

**You**: _"What's the latest verification code?"_

> **Agent**: _"To access verification codes, please enter your 4-digit PIN on your phone's keypad."_

**You**: _[Press keys: 1-2-3-4]_

> **Agent**: _"PIN verified. You may now access sensitive operations. The latest verification code is: 4, 8, 2, 9, 1, 3. It was sent from +1-555-987-1234, 5 minutes ago, to +1-555-010-1234."_

**You**: _"Perfect, thank you!"_

---

### Balances (1:35–2:10)

**You**: _"Show me the carrier balances."_

> **Agent**: _"S01 on Aurora Mobile has a balance of $24.50. S02 on Meridian Cellular has $18.75. S03 on Pacific Link has $4.50 and is running low. S04 on Aurora Mobile has $32.00. S05 on Horizon Wireless has $16.20. S06 on Meridian Cellular has $28.90. S07 on Pacific Link has $9.80. And S08 on Horizon Wireless has $21.50."_

**You**: _"Which ones are low?"_

> **Agent**: _"S03 has $4.50, which is below the low balance threshold."_

---

### Interrupt Demonstration (2:10–2:30)

**You**: _"Can you list all the—"_ **[Interrupt by speaking over the agent]**

> **Agent**: _"You have 8 SIMs—"_

**You**: _"Actually, never mind. What's the uptime for S01?"_

> **Agent**: _[Stops mid-sentence]_ _"I don't have direct uptime data, but S01 was last seen 2 minutes ago and is currently online with strong signal strength."_

---

### Closing (2:30–3:00)

**You**: _"That's everything I needed. Thank you!"_

> **Agent**: _"You're welcome! If you have more questions, feel free to call again. Have a great day!"_

**[Hang up]**

---

## Key Takeaways

✅ **Natural conversation**: No menu trees, just ask what you need  
✅ **Multi-tool execution**: Fleet status, SIM lookup, messages, OTP, balances—all in one call  
✅ **PIN security**: Sensitive ops gated behind keypad authentication  
✅ **Interrupt handling**: Agent stops mid-response when interrupted  
✅ **Read-only safety**: No write operations, no SMS sending  
✅ **Demo data works out-of-the-box**: 8 fictional SIMs, realistic scenarios

---

## Demo Tips

### For Recording

- **Clear audio**: Use headphones + good mic or speakerphone in quiet room
- **Natural pacing**: Pause 1-2 seconds between agent response end and your next question
- **Enunciate digits**: When entering PIN, press keys deliberately (you'll hear DTMF tones)
- **Show screen**: Split-screen with Twilio Console logs or `wrangler tail` output showing real-time processing

### For Live Demo

- **Have backup**: If call drops, redial immediately (DO state is per-call, so fresh start)
- **Mention PIN security**: Emphasize constant-time comparison and server-side checks
- **Show code**: Pull up `src/durable-objects/VoiceSession.ts` to highlight interrupt epoch logic
- **Mention extensibility**: Demo data → HTTP adapter → real backend integration

### Common Hiccups

| Issue                      | Fix                                                     |
| -------------------------- | ------------------------------------------------------- |
| Agent slow to respond      | LLM latency (expected on first call cold start)         |
| PIN not recognized         | Ensure DTMF tones audible (try different phone/app)     |
| "Service is restricted"    | Caller number not in allowlist (update `wrangler.toml`) |
| Interrupt doesn't work     | Epoch system is working; agent stops within 1-2s        |
| Balances sound unrealistic | Demo data is fictional (mention this in narration)      |

---

## Alternative Demo Flows

### Technical Deep-Dive (for judges/developers)

1. **Show webhook validation**: `curl` with wrong signature → 401
2. **Show relay token expiry**: Tamper with token → 403
3. **Show PIN timing**: Wrong PIN multiple times → locked
4. **Show logs**: `wrangler tail` during call (redacted phone/PIN)
5. **Show tests**: `bun test` → 29 passing

### Business Use Case (for stakeholders)

1. **Scenario**: "You're on the road, customer needs OTP from your SMS fleet"
2. **Traditional flow**: Open laptop → VPN → SSH → grep logs → 5+ minutes
3. **Harbour Voice flow**: Call number → ask for OTP → 30 seconds
4. **Value prop**: 10x faster access to critical data, hands-free, secure

---

## Demo Video Checklist

- [ ] Title card: "Harbour Voice – Voice AI for SMS Fleet Operations"
- [ ] Quick overview: "Call a number, ask naturally, get instant insights"
- [ ] Live call demo (all 5 tools + PIN + interrupt)
- [ ] Code walkthrough (optional): Show VoiceSession DO interrupt handling
- [ ] Security callouts: Signature validation, relay token, PIN, read-only
- [ ] Closing: GitHub repo, Devpost link, thank you
- [ ] Length: <3 minutes total

---

**Ready to record? Just follow this script and you'll showcase all features clearly!** 🎙️🎬
