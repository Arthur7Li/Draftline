import { SQUADRON_COLORS, type CoopPlayerIdentity } from '../schemas/coop';

const COOP_IDENTITY_KEY = 'draftline:coopIdentity:v1';

export interface StoredCoopIdentity {
  readonly playerToken: string;
  readonly callsign: string;
  readonly colorHex: number;
  readonly serverUrl: string;
}

function generateToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

export function getDefaultCoopServerUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost:8787/ws';
  const { protocol, host, port } = window.location;
  if (port === '5173') return `ws://${window.location.hostname || 'localhost'}:8787/ws`;
  const wsProto = protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProto}//${host}/ws`;
}

export function loadCoopIdentity(): StoredCoopIdentity {
  const defaultHex = SQUADRON_COLORS[0]?.hex ?? 0x38bdf8;
  const fallback: StoredCoopIdentity = {
    playerToken: generateToken(),
    callsign: 'Commander',
    colorHex: defaultHex,
    serverUrl: getDefaultCoopServerUrl(),
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(COOP_IDENTITY_KEY);
    if (raw === null) return fallback;
    const obj = JSON.parse(raw) as Partial<StoredCoopIdentity>;
    return {
      playerToken: typeof obj.playerToken === 'string' && obj.playerToken.length >= 8 ? obj.playerToken : fallback.playerToken,
      callsign: typeof obj.callsign === 'string' && obj.callsign.trim().length > 0 ? obj.callsign.slice(0, 16) : fallback.callsign,
      colorHex: typeof obj.colorHex === 'number' ? obj.colorHex : defaultHex,
      serverUrl: typeof obj.serverUrl === 'string' && obj.serverUrl.trim().length > 0 ? obj.serverUrl : fallback.serverUrl,
    };
  } catch {
    return fallback;
  }
}

export function saveCoopIdentity(next: StoredCoopIdentity): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COOP_IDENTITY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues.
  }
}

export function toNetworkIdentity(stored: StoredCoopIdentity, passcode?: string): CoopPlayerIdentity {
  const trimmedPass = passcode?.trim();
  return {
    playerToken: stored.playerToken,
    callsign: stored.callsign.trim().slice(0, 16) || 'Commander',
    colorHex: stored.colorHex,
    passcode: trimmedPass !== undefined && trimmedPass.length > 0 ? trimmedPass : undefined,
  };
}
