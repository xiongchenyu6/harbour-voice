/**
 * Harbour Voice - Twilio Voice AI integration for SMS modem fleet management.
 * Twilio Voice AI Hackathon - Team Harbour Agents
 */

import { VoiceSession } from './durable-objects/VoiceSession.js';
import { generateConversationRelayTwiML, generateErrorTwiML } from './lib/twiml.js';
import {
  validateTwilioSignature,
  generateRelayToken,
  validateRelayToken,
} from './lib/twilio-signature.js';

export { VoiceSession };

interface Env {
  VOICE_SESSION: DurableObjectNamespace;
  TWILIO_AUTH_TOKEN: string;
  VOICE_PUBLIC_HOST: string;
  VOICE_ALLOWED_CALLERS: string;
  LLM_API_KEY?: string;
  OPENAI_API_KEY?: string;
  LLM_BASE_URL?: string;
  OPENAI_BASE_URL?: string;
  LLM_MODEL: string;
  VOICE_PIN: string;
  VOICE_DATA_URL?: string;
  VOICE_DATA_TOKEN?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Health check
    if (url.pathname === '/health' && request.method === 'GET') {
      return Response.json({ status: 'ok', service: 'harbour-voice' });
    }

    // Twilio voice webhook
    if (url.pathname === '/twilio/voice' && request.method === 'POST') {
      return handleVoiceWebhook(request, env);
    }

    // Twilio action callback (called after conversation ends)
    if (url.pathname === '/twilio/action' && request.method === 'POST') {
      // No special action needed; just acknowledge
      return new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', {
        headers: { 'Content-Type': 'text/xml' },
      });
    }

    // WebSocket relay endpoint
    if (url.pathname === '/twilio/relay' && request.method === 'GET') {
      return handleRelayWebSocket(request, env);
    }

    return new Response('Not found', { status: 404 });
  },
};

async function handleVoiceWebhook(request: Request, env: Env): Promise<Response> {
  // Validate Twilio signature
  const authToken = env.TWILIO_AUTH_TOKEN;
  if (!authToken) {
    console.error('[Voice] TWILIO_AUTH_TOKEN not configured');
    return new Response(generateErrorTwiML('Service is not configured.'), {
      status: 503,
      headers: { 'Content-Type': 'text/xml' },
    });
  }

  const signature = request.headers.get('X-Twilio-Signature');
  if (!signature) {
    console.error('[Voice] Missing X-Twilio-Signature header');
    return new Response(generateErrorTwiML('Invalid request.'), {
      status: 401,
      headers: { 'Content-Type': 'text/xml' },
    });
  }

  // Parse form body
  const contentType = request.headers.get('Content-Type') ?? '';
  if (!contentType.includes('application/x-www-form-urlencoded')) {
    console.error('[Voice] Invalid Content-Type');
    return new Response(generateErrorTwiML('Invalid request format.'), {
      status: 400,
      headers: { 'Content-Type': 'text/xml' },
    });
  }

  const formData = await request.formData();
  const params: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === 'string') {
      params[key] = value;
    }
  }

  const url = new URL(request.url);
  const fullUrl = `${url.protocol}//${url.host}${url.pathname}`;

  const isValid = await validateTwilioSignature(authToken, signature, fullUrl, params);
  if (!isValid) {
    console.error('[Voice] Invalid Twilio signature');
    return new Response(generateErrorTwiML('Invalid signature.'), {
      status: 401,
      headers: { 'Content-Type': 'text/xml' },
    });
  }

  // Log call info (last 4 digits only)
  const from = params['From'] ?? 'unknown';
  const callSid = params['CallSid'] ?? 'unknown';
  const last4 = from.slice(-4);
  console.log(`[Voice] Incoming call: callSid=${callSid}, from=***${last4}`);

  // Generate relay token
  const relayToken = await generateRelayToken(authToken, callSid);

  // Build relay WebSocket URL
  const publicHost = env.VOICE_PUBLIC_HOST;
  if (!publicHost) {
    console.error('[Voice] VOICE_PUBLIC_HOST not configured');
    return new Response(generateErrorTwiML('Service is not configured.'), {
      status: 503,
      headers: { 'Content-Type': 'text/xml' },
    });
  }

  const relayUrl = `wss://${publicHost}/twilio/relay?token=${encodeURIComponent(relayToken)}`;
  const actionUrl = `https://${publicHost}/twilio/action`;

  const twiml = generateConversationRelayTwiML({
    relayUrl,
    actionUrl,
    welcomeGreeting: 'Hello, I am Harbour Voice assistant. How can I help you today?',
    voice: 'Polly.Joanna-Neural',
    language: 'en-US',
  });

  return new Response(twiml, {
    headers: { 'Content-Type': 'text/xml' },
  });
}

async function handleRelayWebSocket(request: Request, env: Env): Promise<Response> {
  // Validate relay token from query params
  const url = new URL(request.url);
  const token = url.searchParams.get('token');

  if (!token) {
    console.error('[Relay] Missing token parameter');
    return new Response('Unauthorized', { status: 401 });
  }

  const authToken = env.TWILIO_AUTH_TOKEN;
  if (!authToken) {
    console.error('[Relay] TWILIO_AUTH_TOKEN not configured');
    return new Response('Service not configured', { status: 503 });
  }

  const payload = await validateRelayToken(authToken, token);
  if (!payload) {
    console.error('[Relay] Invalid or expired token');
    return new Response('Forbidden', { status: 403 });
  }

  console.log(`[Relay] Authenticated WebSocket upgrade: callSid=${payload.callSid}`);

  // Get a stable Durable Object ID for this call
  // Use callSid as the name to ensure the same DO handles reconnections
  const id = env.VOICE_SESSION.idFromName(payload.callSid);
  const stub = env.VOICE_SESSION.get(id);

  // Forward the request to the Durable Object with the validated callSid
  const doUrl = new URL(request.url);
  doUrl.searchParams.set('callSid', payload.callSid);
  const doRequest = new Request(doUrl.toString(), request);

  return stub.fetch(doRequest);
}
