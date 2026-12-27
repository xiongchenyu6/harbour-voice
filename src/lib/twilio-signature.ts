/**
 * Validates Twilio request signatures using HMAC-SHA1.
 * https://www.twilio.com/docs/usage/security#validating-requests
 */

async function hmacSha1(key: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(key);
  const messageData = encoder.encode(message);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', cryptoKey, messageData);
  return btoa(String.fromCharCode(...new Uint8Array(signature)));
}

/**
 * Builds the signature string from URL and body parameters.
 * For GET/WebSocket: just the URL.
 * For POST: URL + sorted body parameters concatenated.
 */
function buildSignatureString(url: string, params: Record<string, string>): string {
  const sortedKeys = Object.keys(params).sort();
  let result = url;
  for (const key of sortedKeys) {
    result += key + (params[key] ?? '');
  }
  return result;
}

/**
 * Validates a Twilio request signature.
 *
 * @param authToken - Twilio auth token
 * @param signature - X-Twilio-Signature header value
 * @param url - Full request URL (must be exact, including scheme and query params)
 * @param params - POST body parameters (empty for GET/WebSocket)
 * @returns true if signature is valid
 */
export async function validateTwilioSignature(
  authToken: string,
  signature: string,
  url: string,
  params: Record<string, string> = {}
): Promise<boolean> {
  const expected = await hmacSha1(authToken, buildSignatureString(url, params));

  // Constant-time comparison
  if (expected.length !== signature.length) {
    return false;
  }

  let result = 0;
  for (let i = 0; i < expected.length; i++) {
    result |= (expected.charCodeAt(i) ?? 0) ^ (signature.charCodeAt(i) ?? 0);
  }

  return result === 0;
}

/**
 * Generate a short-lived relay token for WebSocket authentication.
 * Uses HMAC-SHA256 with the Twilio auth token as the key.
 */
export async function generateRelayToken(
  authToken: string,
  callSid: string,
  expiryMinutes: number = 60
): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + expiryMinutes * 60;
  const payload = JSON.stringify({ callSid, exp });
  const payloadB64 = btoa(payload);

  const encoder = new TextEncoder();
  const keyData = encoder.encode(authToken);
  const messageData = encoder.encode(payloadB64);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', cryptoKey, messageData);
  const signatureB64 = btoa(String.fromCharCode(...new Uint8Array(signature)));

  return `${payloadB64}.${signatureB64}`;
}

/**
 * Validate a relay token and return the payload if valid.
 */
export async function validateRelayToken(
  authToken: string,
  token: string
): Promise<{ callSid: string; exp: number } | null> {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }

  const [payloadB64, signatureB64] = parts;
  if (!payloadB64 || !signatureB64) {
    return null;
  }

  // Verify signature
  const encoder = new TextEncoder();
  const keyData = encoder.encode(authToken);
  const messageData = encoder.encode(payloadB64);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );

  let signatureBytes: Uint8Array;
  try {
    signatureBytes = Uint8Array.from(atob(signatureB64), (c) => c.charCodeAt(0));
  } catch {
    return null; // Invalid base64
  }

  const isValid = await crypto.subtle.verify('HMAC', cryptoKey, signatureBytes, messageData);

  if (!isValid) {
    return null;
  }

  // Parse and verify expiry
  try {
    const payload = JSON.parse(atob(payloadB64)) as { callSid: string; exp: number };
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp < now) {
      return null; // Expired
    }
    return payload;
  } catch {
    return null;
  }
}
