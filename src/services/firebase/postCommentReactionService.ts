import { auth } from './config';
import { apiRequestUrl } from '../../lib/apiBaseUrl';

interface CommentLikeResult { liked: boolean; likes: number; changed: boolean; }

export async function setPostCommentLike(postId: string, commentId: string, liked: boolean): Promise<CommentLikeResult> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to react to comments.');
  const token = await user.getIdToken();
  const response = await fetch(apiRequestUrl('api/social/comment-spark-state'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ postId, commentId, liked }),
  });
  const result = await response.json().catch(() => ({})) as CommentLikeResult & { error?: string };
  if (!response.ok) throw new Error(result.error || 'NEXORA could not save this reaction. Please retry.');
  if (result.liked !== liked || !Number.isSafeInteger(result.likes) || result.likes < 0) {
    throw new Error('NEXORA returned an invalid reaction confirmation.');
  }
  return result;
}
