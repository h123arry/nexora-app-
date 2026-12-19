import { auth } from './config';
import { apiRequestUrl } from '../../lib/apiBaseUrl';

export async function addPostCommentReply(
  postId: string, commentId: string, content: string, replyId: string,
): Promise<{ id: string; userId: string; username: string; name: string; avatar: string; content: string; timestamp: string; likes: number }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to reply.');
  const token = await user.getIdToken();
  const response = await fetch(apiRequestUrl('api/social/post-comment-reply'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ postId, commentId, content, replyId }),
  });
  const result = await response.json().catch(() => ({})) as { reply?: any; error?: string };
  if (!response.ok) throw new Error(result.error || 'NEXORA could not save your reply. Please retry.');
  if (!result.reply || result.reply.id !== replyId) throw new Error('NEXORA returned an incomplete reply confirmation.');
  return result.reply;
}
