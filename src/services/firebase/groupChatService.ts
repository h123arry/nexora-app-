import { auth } from './config';
import { apiRequestUrl } from '../../lib/apiBaseUrl';

export async function createGroupChat(name: string, description: string, participantIds: string[]): Promise<{ chatId: string; participantCount: number }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to create a group conversation.');
  const token = await user.getIdToken();
  const response = await fetch(apiRequestUrl('api/chat/create-group'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name, description, participantIds }),
  });
  const result = await response.json().catch(() => ({})) as { chatId?: string; participantCount?: number; error?: string };
  if (!response.ok) throw new Error(result.error || 'NEXORA could not create this group. Please retry.');
  if (!result.chatId || !Number.isSafeInteger(result.participantCount)) {
    throw new Error('NEXORA returned an incomplete group confirmation.');
  }
  return { chatId: result.chatId, participantCount: result.participantCount as number };
}
