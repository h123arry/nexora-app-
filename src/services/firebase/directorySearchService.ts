import { auth } from './config';
import { apiRequestUrl } from '../../lib/apiBaseUrl';

export interface PublicDirectoryResult {
  people: Array<{ id: string; username: string; name: string; avatar: string; bio: string; isVerified: boolean }>;
  pages: Array<{ id: string; username: string; name: string; avatar: string; category: string; description: string }>;
  circles: Array<{ id: string; name: string; description: string; bannerImage: string }>;
  nextCursor: string | null;
}

/**
 * Use the existing authenticated Render API for directory search. This keeps
 * people/Page/Circle discovery available even when Firebase Functions cannot
 * be deployed in the production project.
 */
export async function searchPublicDirectory(query: string, cursor?: string | null): Promise<PublicDirectoryResult> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to search NEXORA.');
  const token = await user.getIdToken();
  const response = await fetch(apiRequestUrl('api/search/directory'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, ...(cursor ? { cursor } : {}) }),
  });
  const result = await response.json().catch(() => ({})) as PublicDirectoryResult & { error?: string };
  if (!response.ok) {
    throw new Error(result.error || 'Directory search is temporarily unavailable. Please retry.');
  }
  if (!result || !Array.isArray(result.people) || !Array.isArray(result.pages)
    || !Array.isArray(result.circles) || !(result.nextCursor === null || typeof result.nextCursor === 'string')) {
    throw new Error('NEXORA could not confirm the directory results. Please retry.');
  }
  return result;
}
