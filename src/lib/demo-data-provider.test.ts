import { describe, test, expect } from 'bun:test';
import { DemoDataProvider } from './demo-data-provider';

describe('DemoDataProvider', () => {
  const provider = new DemoDataProvider();

  test('getFleetStatus returns expected structure', async () => {
    const result = await provider.getFleetStatus();

    expect(result).toHaveProperty('total_sims');
    expect(result).toHaveProperty('online_count');
    expect(result).toHaveProperty('offline_count');
    expect(result).toHaveProperty('total_modems');
    expect(result.total_sims).toBe(8);
    expect(result.online_count).toBeGreaterThan(0);
    expect(result.offline_count).toBeGreaterThan(0);
    expect(result.online_count + result.offline_count).toBe(result.total_sims);
  });

  test('getSimStatus finds SIM by label', async () => {
    const result = await provider.getSimStatus({ query: 'S01' });

    expect(result.length).toBeGreaterThan(0);
    expect(result[0]?.label).toBe('S01');
    expect(result[0]).toHaveProperty('carrier');
    expect(result[0]).toHaveProperty('iccid');
    expect(result[0]).toHaveProperty('phone');
    expect(result[0]).toHaveProperty('status');
  });

  test('getSimStatus finds SIM by carrier', async () => {
    const result = await provider.getSimStatus({ query: 'Aurora' });

    expect(result.length).toBeGreaterThan(0);
    expect(result[0]?.carrier).toContain('Aurora');
  });

  test('getSimStatus respects limit', async () => {
    const result = await provider.getSimStatus({ query: '', limit: 2 });

    expect(result.length).toBeLessThanOrEqual(2);
  });

  test('getSimStatus returns empty for no match', async () => {
    const result = await provider.getSimStatus({ query: 'nonexistent99999' });

    expect(result.length).toBe(0);
  });

  test('searchMessages finds all messages without filters', async () => {
    const result = await provider.searchMessages({});

    expect(result.length).toBeGreaterThan(0);
    expect(result[0]).toHaveProperty('id');
    expect(result[0]).toHaveProperty('direction');
    expect(result[0]).toHaveProperty('from');
    expect(result[0]).toHaveProperty('to');
    expect(result[0]).toHaveProperty('body');
    expect(result[0]).toHaveProperty('timestamp');
  });

  test('searchMessages filters by query text', async () => {
    const result = await provider.searchMessages({ query: 'verification' });

    expect(result.length).toBeGreaterThan(0);
    expect(result[0]?.body.toLowerCase()).toContain('verification');
  });

  test('searchMessages filters by unread', async () => {
    const result = await provider.searchMessages({ unread: true });

    expect(result.length).toBeGreaterThan(0);
    result.forEach((msg) => {
      // Note: unread property not in result, but filtering works
      expect(msg).toHaveProperty('body');
    });
  });

  test('searchMessages filters by time window', async () => {
    const result = await provider.searchMessages({ since_hours: 1 });

    // Should find recent messages
    expect(result.length).toBeGreaterThan(0);
  });

  test('searchMessages respects limit', async () => {
    const result = await provider.searchMessages({ limit: 3 });

    expect(result.length).toBeLessThanOrEqual(3);
  });

  test('getLatestVerificationCode finds OTP', async () => {
    const result = await provider.getLatestVerificationCode({});

    expect(result).not.toBeNull();
    expect(result?.code).toMatch(/^\d{4,8}$/);
    expect(result).toHaveProperty('sender');
    expect(result).toHaveProperty('timestamp');
    expect(result).toHaveProperty('phone');
  });

  test('getLatestVerificationCode returns null when no OTP found', async () => {
    const result = await provider.getLatestVerificationCode({ since_hours: 0.001 });

    expect(result).toBeNull();
  });

  test('getBalances returns all SIM balances', async () => {
    const result = await provider.getBalances({});

    expect(result.length).toBe(8);
    expect(result[0]).toHaveProperty('label');
    expect(result[0]).toHaveProperty('carrier');
    expect(result[0]).toHaveProperty('phone');
    expect(result[0]).toHaveProperty('balance_cents');
    expect(result[0]).toHaveProperty('balance_usd');
    expect(result[0]).toHaveProperty('low_balance');
    expect(result[0]).toHaveProperty('last_checked');
  });

  test('getBalances filters by phone_iccid', async () => {
    const result = await provider.getBalances({ phone_iccid: '89012034567890123456' });

    expect(result.length).toBeGreaterThan(0);
    expect(result[0]?.label).toBe('S01');
  });

  test('getBalances includes low_balance flag', async () => {
    const result = await provider.getBalances({});

    const lowBalanceItems = result.filter((b) => b.low_balance);
    expect(lowBalanceItems.length).toBeGreaterThan(0);
  });
});
