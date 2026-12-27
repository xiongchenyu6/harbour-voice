/**
 * Demo data provider using built-in synthetic dataset.
 */

import { DEMO_SIMS, DEMO_MESSAGES, getTimestampFromAge } from '../data/demo-dataset.js';
import type {
  VoiceDataProvider,
  FleetStatusResult,
  SimStatusResult,
  MessageResult,
  VerificationCodeResult,
  BalanceResult,
} from './data-provider.js';

const LOW_BALANCE_THRESHOLD_CENTS = 1000; // $10.00

export class DemoDataProvider implements VoiceDataProvider {
  async getFleetStatus(): Promise<FleetStatusResult> {
    const onlineCount = DEMO_SIMS.filter((s) => s.status === 'online').length;
    const offlineCount = DEMO_SIMS.filter((s) => s.status === 'offline').length;

    return {
      total_sims: DEMO_SIMS.length,
      online_count: onlineCount,
      offline_count: offlineCount,
      total_modems: DEMO_SIMS.length, // In this demo, 1 SIM = 1 modem
    };
  }

  async getSimStatus(params: { query: string; limit?: number }): Promise<SimStatusResult[]> {
    const { query, limit = 5 } = params;
    const queryLower = query.toLowerCase();

    // Search by label, carrier, ICCID, or phone (partial match)
    const matches = DEMO_SIMS.filter(
      (sim) =>
        sim.label.toLowerCase().includes(queryLower) ||
        sim.carrier.toLowerCase().includes(queryLower) ||
        sim.iccid.includes(query) ||
        sim.phone.includes(query)
    );

    const results: SimStatusResult[] = matches.slice(0, limit).map((sim) => ({
      label: sim.label,
      carrier: sim.carrier,
      iccid: sim.iccid,
      phone: sim.phone,
      status: sim.status,
      signal_strength: sim.signalStrength,
      last_seen:
        sim.lastSeenAgeMinutes !== null ? getTimestampFromAge(sim.lastSeenAgeMinutes) : null,
      recent_messages: this.getRecentMessagesForSim(sim.iccid, 3),
    }));

    return results;
  }

  async searchMessages(params: {
    query?: string;
    phone_iccid?: string;
    unread?: boolean;
    since_hours?: number;
    limit?: number;
  }): Promise<MessageResult[]> {
    const { query, phone_iccid, unread, since_hours = 168, limit = 10 } = params;

    let matches = DEMO_MESSAGES.filter((msg) => {
      // Filter by time window
      if (msg.ageMinutes > since_hours * 60) {
        return false;
      }

      // Filter by phone/ICCID
      if (phone_iccid && !msg.iccid.includes(phone_iccid) && !msg.phone.includes(phone_iccid)) {
        return false;
      }

      // Filter by unread status
      if (unread !== undefined && msg.unread !== unread) {
        return false;
      }

      // Filter by query (body, from, to, label)
      if (query) {
        const queryLower = query.toLowerCase();
        const matchesContent =
          msg.body.toLowerCase().includes(queryLower) ||
          msg.from.includes(query) ||
          msg.to.includes(query) ||
          msg.simLabel.toLowerCase().includes(queryLower);
        if (!matchesContent) {
          return false;
        }
      }

      return true;
    });

    // Sort by age (newest first)
    matches = matches.sort((a, b) => a.ageMinutes - b.ageMinutes);

    const results: MessageResult[] = matches.slice(0, limit).map((msg) => ({
      id: msg.id,
      direction: msg.direction,
      from: msg.from,
      to: msg.to,
      body: msg.body,
      timestamp: getTimestampFromAge(msg.ageMinutes),
      phone: msg.phone,
      iccid: msg.iccid,
    }));

    return results;
  }

  async getLatestVerificationCode(params: {
    phone_iccid?: string;
    since_hours?: number;
  }): Promise<VerificationCodeResult | null> {
    const { phone_iccid, since_hours = 24 } = params;

    // Find messages that look like OTPs (contain 4-8 digit codes)
    const otpRegex = /\b(\d{4,8})\b/;

    let candidates = DEMO_MESSAGES.filter((msg) => {
      // Must be within time window
      if (msg.ageMinutes > since_hours * 60) {
        return false;
      }

      // Filter by phone/ICCID if specified
      if (phone_iccid && !msg.iccid.includes(phone_iccid) && !msg.phone.includes(phone_iccid)) {
        return false;
      }

      // Must be inbound
      if (msg.direction !== 'inbound') {
        return false;
      }

      // Must contain a numeric code and verification-related keywords
      const bodyLower = msg.body.toLowerCase();
      const hasCode = otpRegex.test(msg.body);
      const hasKeywords =
        bodyLower.includes('verification') ||
        bodyLower.includes('code') ||
        bodyLower.includes('otp');

      return hasCode && hasKeywords;
    });

    // Sort by age (newest first)
    candidates = candidates.sort((a, b) => a.ageMinutes - b.ageMinutes);

    if (candidates.length === 0) {
      return null;
    }

    const latest = candidates[0];
    const codeMatch = latest.body.match(otpRegex);
    const code = codeMatch ? codeMatch[1] : '';

    return {
      code,
      sender: latest.from,
      timestamp: getTimestampFromAge(latest.ageMinutes),
      phone: latest.phone,
    };
  }

  async getBalances(params: { phone_iccid?: string; limit?: number }): Promise<BalanceResult[]> {
    const { phone_iccid, limit = 200 } = params;

    let matches = DEMO_SIMS;

    // Filter by phone/ICCID if specified
    if (phone_iccid) {
      matches = matches.filter(
        (sim) => sim.iccid.includes(phone_iccid) || sim.phone.includes(phone_iccid)
      );
    }

    const results: BalanceResult[] = matches.slice(0, limit).map((sim) => ({
      label: sim.label,
      carrier: sim.carrier,
      phone: sim.phone,
      balance_cents: sim.balanceCents,
      balance_usd: (sim.balanceCents / 100).toFixed(2),
      low_balance: sim.balanceCents < LOW_BALANCE_THRESHOLD_CENTS,
      last_checked: getTimestampFromAge(sim.balanceLastCheckedAgeMinutes),
    }));

    return results;
  }

  /**
   * Helper to get recent messages for a SIM (for SimStatus details).
   */
  private getRecentMessagesForSim(iccid: string, limit: number) {
    const messages = DEMO_MESSAGES.filter((msg) => msg.iccid === iccid)
      .sort((a, b) => a.ageMinutes - b.ageMinutes)
      .slice(0, limit);

    return messages.map((msg) => ({
      direction: msg.direction,
      from: msg.from,
      to: msg.to,
      body: msg.body,
      timestamp: getTimestampFromAge(msg.ageMinutes),
    }));
  }
}
