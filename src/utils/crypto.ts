/**
 * Signs a check-in payload using SHA-256 via Web Crypto API.
 * Includes timestamp, coordinates (if present), habitId, and ownerId
 * so partners can verify the check-in integrity.
 */
export async function signCheckIn(params: {
  timestamp: number;
  lat: number | null;
  lng: number | null;
  habitId: string;
  ownerId: string;
}): Promise<string> {
  const latStr = params.lat !== null ? params.lat.toFixed(6) : 'none';
  const lngStr = params.lng !== null ? params.lng.toFixed(6) : 'none';
  const payload = `pact-v1|${params.timestamp}|${latStr}|${lngStr}|${params.habitId}|${params.ownerId}`;

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(payload);
    const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Deterministic fallback for non-secure HTTP local testing
  let h1 = 0xdeadbeef ^ payload.length;
  let h2 = 0x41c6ce57 ^ payload.length;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const partA = (h1 >>> 0).toString(16).padStart(8, '0');
  const partB = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${partA}${partB}${partA}${partB}${partA}${partB}${partA}${partB}`;
}

export function shortSignature(sig: string): string {
  if (!sig) return 'unverified';
  return `${sig.slice(0, 6)}…${sig.slice(-4)}`;
}

export function generateId(prefix = ''): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return prefix ? `${prefix}-${rand}` : rand;
}
