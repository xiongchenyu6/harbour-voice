/**
 * HTTP data adapter for external read-only voice data API.
 */

import type {
  VoiceDataProvider,
  FleetStatusResult,
  SimStatusResult,
  MessageResult,
  VerificationCodeResult,
  BalanceResult,
} from './data-provider.js';

const REQUEST_TIMEOUT_MS = 10000; // 10 seconds
const MAX_RESPONSE_SIZE_BYTES = 1024 * 1024; // 1 MB

export interface HttpDataProviderConfig {
  baseUrl: string;
  token: string;
}

type OperationRequest =
  | { operation: 'fleet_status' }
  | { operation: 'sim_status'; query: string; limit?: number }
  | {
      operation: 'search_messages';
      query?: string;
      phone_iccid?: string;
      unread?: boolean;
      since_hours?: number;
      limit?: number;
    }
  | { operation: 'latest_verification_code'; phone_iccid?: string; since_hours?: number }
  | { operation: 'balances'; phone_iccid?: string; limit?: number };

export class HttpDataProvider implements VoiceDataProvider {
  constructor(private config: HttpDataProviderConfig) {
    // Validate URL
    try {
      const url = new URL(this.config.baseUrl);
      if (!url.protocol.startsWith('http')) {
        throw new Error('Invalid protocol');
      }
    } catch (error) {
      throw new Error(`Invalid VOICE_DATA_URL: ${error}`);
    }
  }

  async getFleetStatus(): Promise<FleetStatusResult> {
    return await this.query({ operation: 'fleet_status' });
  }

  async getSimStatus(params: { query: string; limit?: number }): Promise<SimStatusResult[]> {
    return await this.query({ operation: 'sim_status', ...params });
  }

  async searchMessages(params: {
    query?: string;
    phone_iccid?: string;
    unread?: boolean;
    since_hours?: number;
    limit?: number;
  }): Promise<MessageResult[]> {
    return await this.query({ operation: 'search_messages', ...params });
  }

  async getLatestVerificationCode(params: {
    phone_iccid?: string;
    since_hours?: number;
  }): Promise<VerificationCodeResult | null> {
    return await this.query({ operation: 'latest_verification_code', ...params });
  }

  async getBalances(params: { phone_iccid?: string; limit?: number }): Promise<BalanceResult[]> {
    return await this.query({ operation: 'balances', ...params });
  }

  private async query<T>(body: OperationRequest): Promise<T> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(this.config.baseUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        // Don't log the full response body (may contain sensitive data)
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }

      // Check content length before reading
      const contentLength = response.headers.get('content-length');
      if (contentLength && parseInt(contentLength, 10) > MAX_RESPONSE_SIZE_BYTES) {
        throw new Error('Response too large');
      }

      // Read response with size limit
      const text = await response.text();
      if (text.length > MAX_RESPONSE_SIZE_BYTES) {
        throw new Error('Response too large');
      }

      return JSON.parse(text) as T;
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        throw new Error('Request timeout');
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
