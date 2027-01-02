import { OAuth2Client, type TokenPayload } from 'google-auth-library';

const googleAuthClient = new OAuth2Client();

export function assertAccountDeletionServiceIdentity(
  payload: TokenPayload | undefined,
  audience: string,
): { email: string; subject: string } {
  const audiences = Array.isArray(payload?.aud) ? payload?.aud : [payload?.aud];
  const issuer = payload?.iss;
  const email = payload?.email?.trim().toLowerCase() || '';
  const subject = payload?.sub?.trim() || '';
  if (!payload
    || !audiences.includes(audience)
    || (issuer !== 'https://accounts.google.com' && issuer !== 'accounts.google.com')
    || !/^[^@\\s]+@(?:[A-Za-z0-9-]+\\.)*gserviceaccount\\.com$/i.test(email)
    || !subject) {
    throw new Error('The account deletion caller identity is not trusted.');
  }
  return { email, subject };
}

export async function verifyAccountDeletionServiceIdentityToken(
  idToken: string,
  audience: string,
): Promise<{ email: string; subject: string }> {
  if (!idToken || !audience) throw new Error('A Google service identity token and audience are required.');
  const ticket = await googleAuthClient.verifyIdToken({ idToken, audience });
  return assertAccountDeletionServiceIdentity(ticket.getPayload(), audience);
}
