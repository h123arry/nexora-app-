import { auth } from './config';
import { apiRequestUrl } from '../../lib/apiBaseUrl';
import type { Post } from '../../types';

interface RepostResponse {
  reposted: boolean;
  repostPostId: string;
  shares: number;
  quoteCount: number;
  post: Post;
}

export async function createPostRepost(postId: string, quoteText?: string): Promise<{ post: Post; shares: number; quoteCount: number }> {
  if (!postId || postId.length > 150 || postId.includes('/')) throw new Error('A valid post is required.');
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to repost.');
  const token = await user.getIdToken();
  const response = await fetch(apiRequestUrl('api/social/post-repost'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ postId, ...(quoteText !== undefined ? { quoteText } : {}) }),
  });
  const result = await response.json().catch(() => ({})) as RepostResponse & { error?: string };
  if (!response.ok) throw new Error(result.error || 'NEXORA could not repost this post. Please retry.');
  if (!result?.post || result.post.id !== result.repostPostId || !Number.isSafeInteger(result.shares) || result.shares < 0 || !Number.isSafeInteger(result.quoteCount) || result.quoteCount < 0) {
    throw new Error('NEXORA could not confirm the saved post. Refresh your feed before trying again.');
  }
  return { post: result.post, shares: result.shares, quoteCount: result.quoteCount };
}
