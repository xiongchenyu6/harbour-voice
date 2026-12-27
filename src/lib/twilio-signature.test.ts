import { describe, test, expect } from 'bun:test';
import {
  validateTwilioSignature,
  generateRelayToken,
  validateRelayToken,
} from './twilio-signature';

describe('validateTwilioSignature', () => {
  const authToken = 'test_auth_token_12345';
  const url = 'https://example.com/twilio/voice';

  test('validates correct signature for POST with params', async () => {
    const params = {
      CallSid: 'CA123456',
      From: '+15551234567',
      To: '+15559876543',
    };

    // Generate expected signature
    const signatureString =
      url + 'CallSid' + params.CallSid + 'From' + params.From + 'To' + params.To;
    const encoder = new TextEncoder();
    const keyData = encoder.encode(authToken);
    const messageData = encoder.encode(signatureString);
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      keyData,
      { name: 'HMAC', hash: 'SHA-1' },
      false,
      ['sign']
    );
    const signature = await crypto.subtle.sign('HMAC', cryptoKey, messageData);
    const expectedSignature = btoa(String.fromCharCode(...new Uint8Array(signature)));

    const result = await validateTwilioSignature(authToken, expectedSignature, url, params);
    expect(result).toBe(true);
  });

  test('rejects invalid signature', async () => {
    const params = { CallSid: 'CA123456' };
    const result = await validateTwilioSignature(authToken, 'invalid_signature', url, params);
    expect(result).toBe(false);
  });

  test('rejects signature with wrong length', async () => {
    const params = { CallSid: 'CA123456' };
    const result = await validateTwilioSignature(authToken, 'short', url, params);
    expect(result).toBe(false);
  });

  test('validates signature for GET (no params)', async () => {
    const signatureString = url;
    const encoder = new TextEncoder();
    const keyData = encoder.encode(authToken);
    const messageData = encoder.encode(signatureString);
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      keyData,
      { name: 'HMAC', hash: 'SHA-1' },
      false,
      ['sign']
    );
    const signature = await crypto.subtle.sign('HMAC', cryptoKey, messageData);
    const expectedSignature = btoa(String.fromCharCode(...new Uint8Array(signature)));

    const result = await validateTwilioSignature(authToken, expectedSignature, url);
    expect(result).toBe(true);
  });
});

describe('relay token', () => {
  const authToken = 'test_auth_token_relay';
  const callSid = 'CA123456789';

  test('generates and validates token', async () => {
    const token = await generateRelayToken(authToken, callSid, 60);
    expect(typeof token).toBe('string');
    expect(token.includes('.')).toBe(true);

    const payload = await validateRelayToken(authToken, token);
    expect(payload).not.toBeNull();
    expect(payload?.callSid).toBe(callSid);
    expect(payload?.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));
  });

  test('rejects token with wrong auth token', async () => {
    const token = await generateRelayToken(authToken, callSid, 60);
    const payload = await validateRelayToken('wrong_token', token);
    expect(payload).toBeNull();
  });

  test('rejects tampered token', async () => {
    const token = await generateRelayToken(authToken, callSid, 60);
    const tampered = token + 'x';
    const payload = await validateRelayToken(authToken, tampered);
    expect(payload).toBeNull();
  });

  test('rejects expired token', async () => {
    const token = await generateRelayToken(authToken, callSid, -1); // Already expired
    const payload = await validateRelayToken(authToken, token);
    expect(payload).toBeNull();
  });

  test('rejects malformed token', async () => {
    const payload = await validateRelayToken(authToken, 'not.a.valid.token');
    expect(payload).toBeNull();
  });
});
