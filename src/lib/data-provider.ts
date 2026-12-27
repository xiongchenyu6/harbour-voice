/**
 * Data provider interface for voice agent operations.
 * Supports both built-in demo data and optional HTTP adapter.
 */

export interface FleetStatusResult {
  total_sims: number;
  online_count: number;
  offline_count: number;
  total_modems: number;
}

export interface SimStatusResult {
  label: string;
  carrier: string;
  iccid: string;
  phone: string;
  status: 'online' | 'offline';
  signal_strength: number | null;
  last_seen: string | null;
  recent_messages?: Array<{
    direction: 'inbound' | 'outbound';
    from: string;
    to: string;
    body: string;
    timestamp: string;
  }>;
}

export interface MessageResult {
  id: string;
  direction: 'inbound' | 'outbound';
  from: string;
  to: string;
  body: string;
  timestamp: string;
  phone: string;
  iccid: string;
}

export interface VerificationCodeResult {
  code: string;
  sender: string;
  timestamp: string;
  phone: string;
}

export interface BalanceResult {
  label: string;
  carrier: string;
  phone: string;
  balance_cents: number;
  balance_usd: string;
  low_balance: boolean;
  last_checked: string;
}

/**
 * Voice data provider operations.
 */
export interface VoiceDataProvider {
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

/**
 * Configuration for creating a data provider.
 */
export interface DataProviderConfig {
  /**
   * Optional HTTP adapter URL. If not provided, uses built-in demo data.
   */
  httpUrl?: string;

  /**
   * Optional bearer token for HTTP adapter authentication.
   */
  httpToken?: string;
}
