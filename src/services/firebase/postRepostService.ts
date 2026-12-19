import { httpsCallable } from 'firebase/functions';
import { functions } from '../../lib/firebase';
import type { Post } from '../../types';

interface RepostResponse {
  reposted: boolean;
  repostPostId: string;
  shares: number;
  post: Post;
}

export async function createPostRepost(postId: string, quoteText?: string): Promise<{ post: Post; shares: number }> {
  if (!postId || postId.length > 150 || postId.includes('/')) throw new Error('A valid post is required.');
  const callable = httpsCallable<{ postId: string; quoteText?: string }, RepostResponse>(functions, 'repostPublicPost');
  const response = await callable({ postId, ...(quoteText ? { quoteText } : {}) });
  if (!response.data?.post || response.data.post.id !== response.data.repostPostId) {
    throw new Error('NEXORA could not confirm the saved post. Refresh your feed before trying again.');
  }
  return {
    post: response.data.post,
    shares: response.data.shares,
  };
}
