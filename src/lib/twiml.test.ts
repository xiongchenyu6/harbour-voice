import { describe, test, expect } from 'bun:test';
import { generateConversationRelayTwiML, generateErrorTwiML } from './twiml';

describe('generateConversationRelayTwiML', () => {
  test('generates valid TwiML with defaults', () => {
    const twiml = generateConversationRelayTwiML({
      relayUrl: 'wss://example.com/relay',
      actionUrl: 'https://example.com/action',
    });

    expect(twiml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(twiml).toContain('<Response>');
    expect(twiml).toContain('<Connect action="https://example.com/action">');
    expect(twiml).toContain('<ConversationRelay');
    expect(twiml).toContain('url="wss://example.com/relay"');
    expect(twiml).toContain('voice="Polly.Joanna-Neural"');
    expect(twiml).toContain('language="en-US"');
    expect(twiml).toContain('dtmfDetection="true"');
    expect(twiml).toContain('interruptible="true"');
    expect(twiml).toContain('</Response>');
  });

  test('generates TwiML with custom config', () => {
    const twiml = generateConversationRelayTwiML({
      relayUrl: 'wss://custom.com/ws',
      actionUrl: 'https://custom.com/done',
      welcomeGreeting: 'Welcome to custom service',
      voice: 'Polly.Matthew-Neural',
      language: 'en-GB',
    });

    expect(twiml).toContain('url="wss://custom.com/ws"');
    expect(twiml).toContain('action="https://custom.com/done"');
    expect(twiml).toContain('welcomeGreeting="Welcome to custom service"');
    expect(twiml).toContain('voice="Polly.Matthew-Neural"');
    expect(twiml).toContain('language="en-GB"');
  });

  test('escapes XML special characters', () => {
    const twiml = generateConversationRelayTwiML({
      relayUrl: 'wss://example.com/relay?foo=bar&baz=qux',
      actionUrl: 'https://example.com/action?x=y',
      welcomeGreeting: 'Hello <user> & "friend"',
    });

    expect(twiml).toContain('url="wss://example.com/relay?foo=bar&amp;baz=qux"');
    expect(twiml).toContain('action="https://example.com/action?x=y"');
    expect(twiml).toContain('welcomeGreeting="Hello &lt;user&gt; &amp; &quot;friend&quot;"');
  });
});

describe('generateErrorTwiML', () => {
  test('generates error TwiML with message', () => {
    const twiml = generateErrorTwiML('Service unavailable');

    expect(twiml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(twiml).toContain('<Response>');
    expect(twiml).toContain('<Say voice="Polly.Joanna-Neural">Service unavailable</Say>');
    expect(twiml).toContain('<Hangup/>');
    expect(twiml).toContain('</Response>');
  });

  test('escapes XML in error message', () => {
    const twiml = generateErrorTwiML('Error: <critical> & urgent');

    expect(twiml).toContain(
      '<Say voice="Polly.Joanna-Neural">Error: &lt;critical&gt; &amp; urgent</Say>'
    );
  });
});
