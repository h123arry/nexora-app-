export type R2AccountDeletionRequest = {
  requestId: string;
  userId: string;
  leaseId: string;
};

export type R2AccountDeletionResult = {
  deletedObjects: number;
};

type Fetcher = typeof fetch;

export async function getGoogleServiceIdentityToken(
  audience: string,
  fetcher: Fetcher = fetch,
): Promise<string> {
  if (!audience) throw new Error('The internal API audience is not configured.');
  const metadataUrl = new URL('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity');
  metadataUrl.searchParams.set('audience', audience);
  metadataUrl.searchParams.set('format', 'full');
  const response = await fetcher(metadataUrl, {
    headers: { 'Metadata-Flavor': 'Google' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Google service identity token request failed with HTTP ${response.status}.`);
  const token = (await response.text()).trim();
  if (token.split('.').length !== 3) throw new Error('Google metadata server returned an invalid identity token.');
  return token;
}

export function resolveR2AccountDeletionEndpoint(env: NodeJS.ProcessEnv = process.env): {
  endpoint: string;
  audience: string;
} {
  const configuredEndpoint = env.NEXORA_INTERNAL_API_URL?.trim();
  let firebaseProjectId = '';
  try { firebaseProjectId = JSON.parse(env.FIREBASE_CONFIG || '{}')?.projectId || ''; } catch { /* Use explicit project environment variables below. */ }
  const projectId = env.GCLOUD_PROJECT || env.GCP_PROJECT || firebaseProjectId;
  const endpoint = configuredEndpoint
    || (projectId === 'nexora-prod-voiceharrison'
      ? 'https://nexoraapp.com.ng/api/internal/account-deletion/r2-cleanup'
      : '');
  if (!endpoint) throw new Error('The internal R2 account-deletion endpoint is not configured for this Firebase project.');
  const parsed = new URL(endpoint);
  if (parsed.protocol !== 'https:') throw new Error('The internal R2 account-deletion endpoint must use HTTPS.');
  const audience = env.NEXORA_INTERNAL_API_AUDIENCE?.trim() || parsed.origin;
  return { endpoint: parsed.toString(), audience };
}

export async function cleanupR2AccountMediaViaRender(
  request: R2AccountDeletionRequest,
  options: {
    endpoint: string;
    audience: string;
    fetcher?: Fetcher;
  },
): Promise<R2AccountDeletionResult> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(request.userId)
    || !/^[A-Za-z0-9_-]{1,128}$/.test(request.requestId)
    || !/^[A-Za-z0-9-]{16,64}$/.test(request.leaseId)) {
    throw new Error('Invalid R2 account-deletion request.');
  }
  const fetcher = options.fetcher || fetch;
  const token = await getGoogleServiceIdentityToken(options.audience, fetcher);
  const response = await fetcher(options.endpoint, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(480_000),
  });
  if (!response.ok) throw new Error(`R2 account media cleanup failed with HTTP ${response.status}.`);
  const result = await response.json() as Partial<R2AccountDeletionResult>;
  if (!Number.isSafeInteger(result.deletedObjects) || (result.deletedObjects ?? -1) < 0) {
    throw new Error('R2 account media cleanup returned an invalid result.');
  }
  return { deletedObjects: result.deletedObjects! };
}
