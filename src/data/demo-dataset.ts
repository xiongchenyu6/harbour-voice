/**
 * Synthetic demo dataset for Harbour Voice.
 *
 * This data is ENTIRELY FICTIONAL and contains no real customer information,
 * phone numbers, or account data. It is designed for demonstration purposes only.
 *
 * All phone numbers use the +1555 prefix (reserved for fictional use).
 * All ICCIDs and identifiers are synthetic.
 */

export interface DemoSIM {
  label: string;
  carrier: string;
  iccid: string;
  phone: string;
  status: 'online' | 'offline';
  signalStrength: number | null;
  lastSeenAgeMinutes: number | null;
  balanceCents: number;
  balanceLastCheckedAgeMinutes: number;
}

export interface DemoMessage {
  id: string;
  simLabel: string;
  iccid: string;
  phone: string;
  direction: 'inbound' | 'outbound';
  from: string;
  to: string;
  body: string;
  ageMinutes: number;
  unread: boolean;
}

/**
 * Demo SIM cards representing a fictional SMS modem fleet.
 * Mix of online/offline, different carriers, and varying balances.
 */
export const DEMO_SIMS: DemoSIM[] = [
  {
    label: 'S01',
    carrier: 'Aurora Mobile',
    iccid: '89012034567890123456',
    phone: '+15550101234',
    status: 'online',
    signalStrength: 85,
    lastSeenAgeMinutes: 2,
    balanceCents: 2450,
    balanceLastCheckedAgeMinutes: 15,
  },
  {
    label: 'S02',
    carrier: 'Meridian Cellular',
    iccid: '89012034567890234567',
    phone: '+15550102345',
    status: 'online',
    signalStrength: 92,
    lastSeenAgeMinutes: 1,
    balanceCents: 1875,
    balanceLastCheckedAgeMinutes: 20,
  },
  {
    label: 'S03',
    carrier: 'Pacific Link',
    iccid: '89012034567890345678',
    phone: '+15550103456',
    status: 'offline',
    signalStrength: null,
    lastSeenAgeMinutes: 125,
    balanceCents: 450,
    balanceLastCheckedAgeMinutes: 180,
  },
  {
    label: 'S04',
    carrier: 'Aurora Mobile',
    iccid: '89012034567890456789',
    phone: '+15550104567',
    status: 'online',
    signalStrength: 78,
    lastSeenAgeMinutes: 5,
    balanceCents: 3200,
    balanceLastCheckedAgeMinutes: 10,
  },
  {
    label: 'S05',
    carrier: 'Horizon Wireless',
    iccid: '89012034567890567890',
    phone: '+15550105678',
    status: 'online',
    signalStrength: 88,
    lastSeenAgeMinutes: 3,
    balanceCents: 1620,
    balanceLastCheckedAgeMinutes: 25,
  },
  {
    label: 'S06',
    carrier: 'Meridian Cellular',
    iccid: '89012034567890678901',
    phone: '+15550106789',
    status: 'online',
    signalStrength: 95,
    lastSeenAgeMinutes: 1,
    balanceCents: 2890,
    balanceLastCheckedAgeMinutes: 12,
  },
  {
    label: 'S07',
    carrier: 'Pacific Link',
    iccid: '89012034567890789012',
    phone: '+15550107890',
    status: 'offline',
    signalStrength: null,
    lastSeenAgeMinutes: 450,
    balanceCents: 980,
    balanceLastCheckedAgeMinutes: 480,
  },
  {
    label: 'S08',
    carrier: 'Horizon Wireless',
    iccid: '89012034567890890123',
    phone: '+15550108901',
    status: 'online',
    signalStrength: 81,
    lastSeenAgeMinutes: 4,
    balanceCents: 2150,
    balanceLastCheckedAgeMinutes: 18,
  },
];

/**
 * Demo messages including verification codes/OTPs.
 * Ages are in minutes from "now" (when the worker loads).
 */
export const DEMO_MESSAGES: DemoMessage[] = [
  // Recent verification codes
  {
    id: 'msg_001',
    simLabel: 'S01',
    iccid: '89012034567890123456',
    phone: '+15550101234',
    direction: 'inbound',
    from: '+15559871234',
    to: '+15550101234',
    body: 'Your verification code is 482913. Do not share this code.',
    ageMinutes: 5,
    unread: true,
  },
  {
    id: 'msg_002',
    simLabel: 'S02',
    iccid: '89012034567890234567',
    phone: '+15550102345',
    direction: 'inbound',
    from: '+15559872345',
    to: '+15550102345',
    body: 'Your OTP is 736421. Valid for 10 minutes.',
    ageMinutes: 15,
    unread: false,
  },
  {
    id: 'msg_003',
    simLabel: 'S05',
    iccid: '89012034567890567890',
    phone: '+15550105678',
    direction: 'inbound',
    from: '+15559875678',
    to: '+15550105678',
    body: 'Code: 194582. Enter this to verify your account.',
    ageMinutes: 45,
    unread: false,
  },

  // Regular messages
  {
    id: 'msg_004',
    simLabel: 'S01',
    iccid: '89012034567890123456',
    phone: '+15550101234',
    direction: 'inbound',
    from: '+15558881234',
    to: '+15550101234',
    body: 'Your package has been delivered.',
    ageMinutes: 120,
    unread: false,
  },
  {
    id: 'msg_005',
    simLabel: 'S04',
    iccid: '89012034567890456789',
    phone: '+15550104567',
    direction: 'inbound',
    from: '+15558884567',
    to: '+15550104567',
    body: 'Meeting reminder: Tomorrow at 2pm.',
    ageMinutes: 180,
    unread: true,
  },
  {
    id: 'msg_006',
    simLabel: 'S06',
    iccid: '89012034567890678901',
    phone: '+15550106789',
    direction: 'inbound',
    from: '+15558886789',
    to: '+15550106789',
    body: 'Thank you for your purchase!',
    ageMinutes: 240,
    unread: false,
  },
  {
    id: 'msg_007',
    simLabel: 'S02',
    iccid: '89012034567890234567',
    phone: '+15550102345',
    direction: 'outbound',
    from: '+15550102345',
    to: '+15557772345',
    body: 'Status update sent',
    ageMinutes: 300,
    unread: false,
  },
  {
    id: 'msg_008',
    simLabel: 'S08',
    iccid: '89012034567890890123',
    phone: '+15550108901',
    direction: 'inbound',
    from: '+15558888901',
    to: '+15550108901',
    body: 'Service notification: Maintenance scheduled.',
    ageMinutes: 360,
    unread: true,
  },
  {
    id: 'msg_009',
    simLabel: 'S03',
    iccid: '89012034567890345678',
    phone: '+15550103456',
    direction: 'inbound',
    from: '+15558883456',
    to: '+15550103456',
    body: 'Reminder: Your subscription renews next week.',
    ageMinutes: 1440,
    unread: false,
  },
  {
    id: 'msg_010',
    simLabel: 'S01',
    iccid: '89012034567890123456',
    phone: '+15550101234',
    direction: 'inbound',
    from: '+15559871234',
    to: '+15550101234',
    body: 'Welcome! Your account is now active.',
    ageMinutes: 2880,
    unread: false,
  },
];

/**
 * Get the current timestamp based on age offset.
 */
export function getTimestampFromAge(ageMinutes: number): string {
  const now = Date.now();
  const timestamp = new Date(now - ageMinutes * 60 * 1000);
  return timestamp.toISOString();
}
