/**
 * VoiceSession Durable Object handles Twilio Conversation Relay WebSocket connections.
 */

import { createDataProvider } from '../lib/create-data-provider.js';
import type { VoiceDataProvider } from '../lib/data-provider.js';
import { LLMProvider, type LLMMessage, type Tool, type ToolCall } from '../lib/llm-provider.js';

interface Env {
  TWILIO_AUTH_TOKEN: string;
  LLM_API_KEY?: string;
  OPENAI_API_KEY?: string;
  LLM_MODEL: string;
  LLM_BASE_URL?: string;
  OPENAI_BASE_URL?: string;
  VOICE_PUBLIC_HOST: string;
  VOICE_ALLOWED_CALLERS: string;
  VOICE_PIN: string;
  VOICE_DATA_URL?: string;
  VOICE_DATA_TOKEN?: string;
}

interface ConversationMessage {
  type: string;
  [key: string]: unknown;
}

interface SetupMessage extends ConversationMessage {
  type: 'setup';
  callSid: string;
  from: string;
  callType: string;
  customParameters?: Record<string, unknown>;
}

interface PromptMessage extends ConversationMessage {
  type: 'prompt';
  voicePrompt: string;
  last: boolean;
}

interface InterruptMessage extends ConversationMessage {
  type: 'interrupt';
}

interface DtmfMessage extends ConversationMessage {
  type: 'dtmf';
  digit: string;
}

const SYSTEM_PROMPT = `You are Harbour Voice, an AI assistant for the Harbour SMS modem fleet management system.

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

Keep responses concise and natural. You cannot perform write operations - you can only query information.`;

const TOOLS: Tool[] = [
  {
    type: 'function',
    function: {
      name: 'get_fleet_status',
      description:
        'Get overall fleet status including total SIMs, modems, and their online/offline counts',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_sim_status',
      description:
        'Look up specific SIM cards by label (like S01), carrier name, ICCID, or phone number. Returns detailed info and recent messages.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Search query: SIM label (S01), carrier name, ICCID, or phone number',
          },
          limit: {
            type: 'number',
            description: 'Maximum number of results (default 5)',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_messages',
      description:
        'Search recent messages by content, sender, recipient, or SIM. Can filter for unread messages.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Search query for message content, phone number, or SIM label',
          },
          phone_iccid: {
            type: 'string',
            description: 'Filter by specific SIM ICCID',
          },
          unread: {
            type: 'boolean',
            description: 'Show only unread messages',
          },
          since_hours: {
            type: 'number',
            description: 'Look back this many hours (default 168 = 1 week)',
          },
          limit: {
            type: 'number',
            description: 'Maximum number of results (default 10)',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_latest_verification_code',
      description:
        'Get the most recent verification code/OTP. REQUIRES PIN AUTHENTICATION. Ask user to enter 4-digit PIN on keypad first.',
      parameters: {
        type: 'object',
        properties: {
          phone_iccid: {
            type: 'string',
            description: 'Optional: filter by specific SIM ICCID',
          },
          since_hours: {
            type: 'number',
            description: 'Look back this many hours (default 24)',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_balances',
      description:
        'Get carrier balance information for SIMs. REQUIRES PIN AUTHENTICATION. Ask user to enter 4-digit PIN on keypad first.',
      parameters: {
        type: 'object',
        properties: {
          phone_iccid: {
            type: 'string',
            description: 'Optional: filter by specific SIM ICCID',
          },
          limit: {
            type: 'number',
            description: 'Maximum number of results (default 200)',
          },
        },
        required: [],
      },
    },
  },
];

const MAX_HISTORY = 20; // Keep last N messages to control token usage
const MAX_TOOL_ROUNDS = 6; // Maximum recursive tool/LLM rounds per turn
const MAX_USER_INPUT_LENGTH = 2000; // Cap user input length
const MAX_PIN_ATTEMPTS = 5; // Maximum wrong PIN attempts before locking

const SENSITIVE_TOOLS = new Set(['get_latest_verification_code', 'get_balances']);

export class VoiceSession {
  private state: DurableObjectState;
  private env: Env;
  private websocket: WebSocket | null = null;
  private callSid: string | null = null;
  private callerNumber: string | null = null;
  private pinAuthenticated = false;
  private pendingPinDigits = '';
  private wrongPinAttempts = 0;
  private conversationHistory: LLMMessage[] = [];
  private llmProvider: LLMProvider | null = null;
  private dataProvider: VoiceDataProvider | null = null;
  private currentEpoch = 0; // Generation counter for interrupt handling
  private processingPrompt = false;

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // WebSocket upgrade
    if (request.headers.get('Upgrade') === 'websocket') {
      return this.handleWebSocketUpgrade(request);
    }

    return new Response('Expected WebSocket upgrade', { status: 426 });
  }

  private async handleWebSocketUpgrade(request: Request): Promise<Response> {
    // Extract callSid from query params (set by main worker after token validation)
    const url = new URL(request.url);
    const callSid = url.searchParams.get('callSid');

    if (!callSid) {
      console.error('[DO] Missing callSid in request');
      return new Response('Bad Request', { status: 400 });
    }

    // Create WebSocket pair
    const [client, server] = Object.values(new WebSocketPair());

    // Accept the connection
    server.accept();

    this.websocket = server;
    this.callSid = callSid;

    console.log(`[DO] WebSocket connected: callSid=${callSid}`);

    // Set up message handler
    server.addEventListener('message', async (event) => {
      try {
        await this.handleWebSocketMessage(event.data as string);
      } catch (error) {
        console.error('[DO] Error handling message:', error);
        this.sendError('An error occurred processing your request.');
      }
    });

    server.addEventListener('close', () => {
      console.log(`[DO] WebSocket closed: callSid=${this.callSid}`);
      this.cleanup();
    });

    server.addEventListener('error', (event) => {
      console.error('[DO] WebSocket error:', event);
      this.cleanup();
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  private async handleWebSocketMessage(data: string): Promise<void> {
    let message: ConversationMessage;
    try {
      message = JSON.parse(data) as ConversationMessage;
    } catch {
      console.error('[DO] Invalid JSON message');
      return;
    }

    const { type } = message;

    if (type === 'setup') {
      await this.handleSetup(message as SetupMessage);
    } else if (type === 'prompt') {
      await this.handlePrompt(message as PromptMessage);
    } else if (type === 'interrupt') {
      await this.handleInterrupt(message as InterruptMessage);
    } else if (type === 'dtmf') {
      await this.handleDtmf(message as DtmfMessage);
    } else {
      console.log(`[DO] Ignoring unknown message type: ${type}`);
    }
  }

  private async handleSetup(message: SetupMessage): Promise<void> {
    const { callSid, from } = message;

    // Verify callSid matches (defense in depth)
    if (this.callSid && callSid !== this.callSid) {
      console.error(`[DO] CallSid mismatch: expected=${this.callSid}, got=${callSid}`);
      this.sendError('Invalid call session.');
      return;
    }

    this.callerNumber = from;
    const last4 = from.slice(-4);
    console.log(`[DO] Setup: callSid=${callSid}, from=***${last4}`);

    // Check caller allowlist
    const allowedCallers = this.env.VOICE_ALLOWED_CALLERS || '';
    if (allowedCallers !== '*') {
      const allowed = allowedCallers.split(',').map((n) => n.trim());
      if (!allowed.includes(from)) {
        console.warn(`[DO] Unauthorized caller: ***${last4}`);
        this.sendText(
          'I am sorry, but this service is restricted to authorized phone numbers only.',
          true
        );
        return;
      }
    }

    // Initialize providers
    try {
      this.initializeProviders();
    } catch (error) {
      console.error('[DO] Failed to initialize providers:', error);
      this.sendError('Service configuration error.');
      return;
    }

    // Add system message to conversation
    this.conversationHistory = [
      {
        role: 'system',
        content: SYSTEM_PROMPT,
      },
    ];

    console.log('[DO] Setup complete, ready for prompts');
  }

  private async handlePrompt(message: PromptMessage): Promise<void> {
    if (this.processingPrompt) {
      console.log('[DO] Ignoring prompt while already processing');
      return;
    }

    const { voicePrompt, last } = message;

    // Cap input length
    const sanitizedPrompt = voicePrompt.slice(0, MAX_USER_INPUT_LENGTH);

    console.log(`[DO] Prompt: "${sanitizedPrompt}" (last=${last})`);

    // Add user message to history
    this.conversationHistory.push({
      role: 'user',
      content: sanitizedPrompt,
    });

    // Trim history if too long
    this.trimHistory();

    // Run LLM loop
    this.processingPrompt = true;
    this.currentEpoch++;
    const epoch = this.currentEpoch;

    try {
      await this.runLLMLoop(epoch);
    } finally {
      if (this.currentEpoch === epoch) {
        this.processingPrompt = false;
      }
    }
  }

  private async handleInterrupt(_message: InterruptMessage): Promise<void> {
    console.log('[DO] Interrupt received');

    // Increment epoch to invalidate any in-flight operations
    this.currentEpoch++;
    this.processingPrompt = false;

    // Abort LLM stream
    this.llmProvider?.abort();

    // Clear any partial assistant message from history
    if (
      this.conversationHistory.length > 0 &&
      this.conversationHistory[this.conversationHistory.length - 1]?.role === 'assistant'
    ) {
      const lastMsg = this.conversationHistory[this.conversationHistory.length - 1];
      if (!lastMsg?.content && !lastMsg?.tool_calls) {
        // Partial message with no content/tools, remove it
        this.conversationHistory.pop();
      }
    }
  }

  private async handleDtmf(message: DtmfMessage): Promise<void> {
    const { digit } = message;
    console.log(`[DO] DTMF digit: ${digit}`);

    // Handle PIN collection
    if (digit >= '0' && digit <= '9') {
      this.pendingPinDigits += digit;

      // Check if we have 4 digits
      if (this.pendingPinDigits.length === 4) {
        await this.verifyPin(this.pendingPinDigits);
        this.pendingPinDigits = '';
      }
    } else if (digit === '#') {
      // Clear pending digits
      this.pendingPinDigits = '';
      console.log('[DO] PIN digits cleared');
    }
    // Ignore other digits (*, etc.)
  }

  private async verifyPin(pin: string): Promise<void> {
    const configuredPin = this.env.VOICE_PIN;

    if (!configuredPin) {
      console.error('[DO] VOICE_PIN not configured');
      this.sendText('PIN authentication is not available.', true);
      return;
    }

    // Constant-time comparison
    let result = 0;
    for (let i = 0; i < 4; i++) {
      const a = configuredPin.charCodeAt(i) ?? 0;
      const b = pin.charCodeAt(i) ?? 0;
      result |= a ^ b;
    }

    const isValid = result === 0 && configuredPin.length === 4;

    if (isValid) {
      this.pinAuthenticated = true;
      this.wrongPinAttempts = 0;
      console.log('[DO] PIN verified');
      this.sendText('PIN verified. You may now access sensitive operations.', true);
    } else {
      this.wrongPinAttempts++;
      console.warn(`[DO] Wrong PIN attempt (${this.wrongPinAttempts}/${MAX_PIN_ATTEMPTS})`);

      if (this.wrongPinAttempts >= MAX_PIN_ATTEMPTS) {
        console.warn('[DO] Max PIN attempts reached, locking sensitive tools');
        this.sendText(
          'Too many incorrect PIN attempts. Sensitive operations are locked for this call.',
          true
        );
      } else {
        this.sendText('Incorrect PIN. Please try again.', true);
      }
    }
  }

  private async runLLMLoop(epoch: number, round: number = 0): Promise<void> {
    // Check if this epoch is still current
    if (this.currentEpoch !== epoch) {
      console.log(`[DO] Epoch ${epoch} cancelled`);
      return;
    }

    // Check round limit
    if (round >= MAX_TOOL_ROUNDS) {
      console.warn('[DO] Max tool rounds reached');
      this.sendText('I apologize, but I need to stop here to avoid excessive processing.', true);
      return;
    }

    if (!this.llmProvider) {
      this.sendError('Service not initialized.');
      return;
    }

    let assistantMessage: LLMMessage = {
      role: 'assistant',
      content: '',
      tool_calls: [],
    };
    let hasText = false;
    let hasToolCalls = false;

    try {
      for await (const chunk of this.llmProvider.stream(this.conversationHistory, TOOLS)) {
        // Check epoch again
        if (this.currentEpoch !== epoch) {
          console.log(`[DO] Stream cancelled at epoch ${epoch}`);
          return;
        }

        if (chunk.type === 'text' && chunk.text) {
          assistantMessage.content = (assistantMessage.content ?? '') + chunk.text;
          hasText = true;
          this.sendText(chunk.text, false);
        } else if (chunk.type === 'tool_call' && chunk.tool_calls) {
          assistantMessage.tool_calls = chunk.tool_calls;
          hasToolCalls = true;
        } else if (chunk.type === 'done') {
          // Stream complete
          break;
        }
      }
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        console.log('[DO] LLM stream aborted');
        return;
      }
      console.error('[DO] LLM stream error:', error);
      this.sendError('An error occurred while processing your request.');
      return;
    }

    // Check epoch one more time before continuing
    if (this.currentEpoch !== epoch) {
      console.log(`[DO] Post-stream cancelled at epoch ${epoch}`);
      return;
    }

    // Handle tool calls
    if (hasToolCalls && assistantMessage.tool_calls && assistantMessage.tool_calls.length > 0) {
      // Normalize assistant message for tool call round
      if (!assistantMessage.content) {
        assistantMessage.content = null;
      }

      this.conversationHistory.push(assistantMessage);

      // Execute tools
      for (const toolCall of assistantMessage.tool_calls) {
        if (this.currentEpoch !== epoch) {
          console.log(`[DO] Tool execution cancelled at epoch ${epoch}`);
          return;
        }

        const result = await this.executeTool(toolCall);
        this.conversationHistory.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          name: toolCall.function.name,
          content: JSON.stringify(result),
        });
      }

      // Trim history after tool round
      this.trimHistory();

      // Recurse for next round
      await this.runLLMLoop(epoch, round + 1);
    } else if (hasText) {
      // Text response complete
      this.conversationHistory.push(assistantMessage);
      this.sendText('', true); // Send final marker
    } else {
      // No text or tools - just end
      this.sendText('', true);
    }
  }

  private async executeTool(toolCall: ToolCall): Promise<unknown> {
    const { name, arguments: argsJson } = toolCall.function;

    console.log(`[DO] Executing tool: ${name}`);

    // Check PIN authentication for sensitive tools
    if (SENSITIVE_TOOLS.has(name)) {
      if (!this.pinAuthenticated) {
        console.warn(`[DO] Tool ${name} requires PIN authentication`);
        return {
          error: 'AUTH_REQUIRED',
          message: 'Please ask the caller to enter their 4-digit PIN on the keypad.',
        };
      }

      if (this.wrongPinAttempts >= MAX_PIN_ATTEMPTS) {
        console.warn(`[DO] Tool ${name} locked due to wrong PIN attempts`);
        return {
          error: 'AUTH_LOCKED',
          message: 'Too many wrong PIN attempts. Sensitive operations are locked.',
        };
      }
    }

    // Parse arguments
    let args: Record<string, unknown>;
    try {
      args = JSON.parse(argsJson) as Record<string, unknown>;
    } catch (error) {
      console.error(`[DO] Invalid tool arguments for ${name}:`, error);
      return { error: 'Invalid arguments' };
    }

    if (!this.dataProvider) {
      return { error: 'Data provider not initialized' };
    }

    try {
      switch (name) {
        case 'get_fleet_status':
          return await this.dataProvider.getFleetStatus();

        case 'get_sim_status': {
          const query = args['query'] as string;
          const limit = args['limit'] as number | undefined;
          return await this.dataProvider.getSimStatus({ query, limit });
        }

        case 'search_messages': {
          const query = args['query'] as string | undefined;
          const phone_iccid = args['phone_iccid'] as string | undefined;
          const unread = args['unread'] as boolean | undefined;
          const since_hours = args['since_hours'] as number | undefined;
          const limit = args['limit'] as number | undefined;
          return await this.dataProvider.searchMessages({
            query,
            phone_iccid,
            unread,
            since_hours,
            limit,
          });
        }

        case 'get_latest_verification_code': {
          const phone_iccid = args['phone_iccid'] as string | undefined;
          const since_hours = args['since_hours'] as number | undefined;
          const result = await this.dataProvider.getLatestVerificationCode({
            phone_iccid,
            since_hours,
          });
          if (!result) {
            return { message: 'No verification codes found in the specified time range.' };
          }
          // Redact code from logs (already handled by not logging full result)
          return result;
        }

        case 'get_balances': {
          const phone_iccid = args['phone_iccid'] as string | undefined;
          const limit = args['limit'] as number | undefined;
          return await this.dataProvider.getBalances({ phone_iccid, limit });
        }

        default:
          console.error(`[DO] Unknown tool: ${name}`);
          return { error: 'Unknown tool' };
      }
    } catch (error) {
      console.error(`[DO] Tool execution error for ${name}:`, error);
      return { error: 'Tool execution failed', details: String(error) };
    }
  }

  private initializeProviders(): void {
    // Initialize LLM provider
    const apiKey = this.env.LLM_API_KEY || this.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error('LLM_API_KEY or OPENAI_API_KEY required');
    }

    const model = this.env.LLM_MODEL || 'gpt-4o-mini';
    const baseUrl = this.env.LLM_BASE_URL || this.env.OPENAI_BASE_URL;

    this.llmProvider = new LLMProvider({ apiKey, model, baseUrl });

    // Initialize data provider
    this.dataProvider = createDataProvider({
      httpUrl: this.env.VOICE_DATA_URL,
      httpToken: this.env.VOICE_DATA_TOKEN,
    });
  }

  private sendText(text: string, last: boolean): void {
    if (!this.websocket) return;

    this.websocket.send(
      JSON.stringify({
        type: 'text',
        token: text,
        last,
      })
    );
  }

  private sendError(message: string): void {
    if (!this.websocket) return;

    // Send sanitized error message
    this.sendText(`I apologize, but ${message}`, true);
  }

  private trimHistory(): void {
    // Keep system message + last MAX_HISTORY messages
    if (this.conversationHistory.length > MAX_HISTORY + 1) {
      const systemMsg = this.conversationHistory[0];
      const recentMessages = this.conversationHistory.slice(-MAX_HISTORY);
      this.conversationHistory = systemMsg ? [systemMsg, ...recentMessages] : recentMessages;
      console.log(`[DO] Trimmed history to ${this.conversationHistory.length} messages`);
    }
  }

  private cleanup(): void {
    this.websocket = null;
    this.llmProvider?.abort();
    this.llmProvider = null;
    this.dataProvider = null;
    this.conversationHistory = [];
    this.pinAuthenticated = false;
    this.pendingPinDigits = '';
    this.wrongPinAttempts = 0;
    this.currentEpoch++;
    this.processingPrompt = false;
  }
}
