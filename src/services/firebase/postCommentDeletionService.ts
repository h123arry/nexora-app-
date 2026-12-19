import { auth } from './config';
import { apiRequestUrl } from '../../lib/apiBaseUrl';

interface DeleteCommentResult { deleted: true; commentsCount: number; }

export async function deletePostComment(postId: string, commentId: string): Promise<DeleteCommentResult> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to delete comments.');
  const token = await user.getIdToken();
  const response = await fetch(apiRequestUrl('api/social/post-comment-delete'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ postId, commentId }),
  });
  const result = await response.json().catch(() => ({})) as DeleteCommentResult & { error?: string };
  if (!response.ok) throw new Error(result.error || 'NEXORA could not delete this comment. Please retry.');
  if (result.deleted !== true || !Number.isSafeInteger(result.commentsCount) || result.commentsCount < 0) {
    throw new Error('NEXORA returned an incomplete comment deletion confirmation.');
  }
  return result;
}
