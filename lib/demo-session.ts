export const DEMO_COOKIE = 'reidar_demo_session';
export const DEMO_MAX_AGE = 60 * 60 * 8;
export const DEMO_ROLES = {
  admin: { name: 'Alex Morgan', email: 'admin@demo.reidar.app', role: 'org_owner', label: 'Platform Admin', organisation: 'REIDAR Demo Group' },
  label: { name: 'Jordan Ellis', email: 'label@demo.reidar.app', role: 'org_admin', label: 'Record Label', organisation: 'Northstar Records' },
  artist: { name: 'Nia Sol', email: 'artist@demo.reidar.app', role: 'artist', label: 'Artist', organisation: 'Northstar Records' },
  producer: { name: 'Dami Keys', email: 'producer@demo.reidar.app', role: 'producer', label: 'Producer', organisation: 'Northstar Records' },
  songwriter: { name: 'Tola James', email: 'songwriter@demo.reidar.app', role: 'songwriter', label: 'Songwriter', organisation: 'Northstar Records' },
  accountant: { name: 'Morgan Reed', email: 'finance@demo.reidar.app', role: 'accountant', label: 'Accountant', organisation: 'Northstar Records' },
} as const;
export type DemoRole = keyof typeof DEMO_ROLES;
export type DemoSession = { kind: 'demo'; roleKey: DemoRole; name: string; email: string; role: string; organisation: string; issuedAt: number; expiresAt: number };

function secretKey() {
  const secret = process.env.DEMO_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error('DEMO_SESSION_SECRET must contain at least 32 characters.');
  return new TextEncoder().encode(secret);
}
function toBase64Url(bytes: Uint8Array) {
  let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function fromBase64Url(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  const binary = atob(base64); return Uint8Array.from(binary, c => c.charCodeAt(0));
}
async function signingKey() { return crypto.subtle.importKey('raw', secretKey(), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); }
export async function signDemoSession(session: DemoSession) {
  const payload = toBase64Url(new TextEncoder().encode(JSON.stringify(session)));
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(), new TextEncoder().encode(payload)));
  return `${payload}.${toBase64Url(signature)}`;
}
export async function verifyDemoToken(token?: string | null): Promise<DemoSession | null> {
  if (!token || token.length > 4096) return null;
  try {
    const [payload, signature, extra] = token.split('.'); if (!payload || !signature || extra) return null;
    const valid = await crypto.subtle.verify('HMAC', await signingKey(), fromBase64Url(signature), new TextEncoder().encode(payload));
    if (!valid) return null;
    const session = JSON.parse(new TextDecoder().decode(fromBase64Url(payload))) as DemoSession;
    if (session.kind !== 'demo' || !Object.hasOwn(DEMO_ROLES, session.roleKey) || session.expiresAt <= Date.now() || session.issuedAt > Date.now() + 60_000) return null;
    const profile = DEMO_ROLES[session.roleKey];
    if (session.email !== profile.email || session.role !== profile.role || session.name !== profile.name || session.organisation !== profile.organisation) return null;
    return session;
  } catch { return null; }
}
export function createDemoProfile(roleKey: DemoRole): DemoSession {
  const profile = DEMO_ROLES[roleKey]; const now = Date.now();
  return { kind: 'demo', roleKey, name: profile.name, email: profile.email, role: profile.role, organisation: profile.organisation, issuedAt: now, expiresAt: now + DEMO_MAX_AGE * 1000 };
}
