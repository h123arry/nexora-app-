import { auth } from './config';
import { apiRequestUrl } from '../../lib/apiBaseUrl';

export interface MessageRequestResult {
  chatId: string;
  status: 'pending' | 'accepted';
  created: boolean;
  requestMessageId?: string;
  requesterId?: string;
}

async function requestJson<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to manage message requests.');
  const token = await user.getIdToken();
  const response = await fetch(apiRequestUrl(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || 'NEXORA could not complete this message request.');
  return result;
}

export async function createMessageRequest(recipientId: string): Promise<MessageRequestResult> {
  if (!recipientId || recipientId.length > 128) throw new Error('Choose a valid NEXORA member.');
  const result = await requestJson<MessageRequestResult>('api/chat/request', { recipientId });
  if (!result.chatId || !['pending', 'accepted'].includes(result.status)
    || (result.status === 'pending' && (!result.requestMessageId || !result.requesterId))) {
    throw new Error('NEXORA returned an incomplete message request.');
  }
  return result;
}

export async function resolveMessageRequest(chatId: string, action: 'accept' | 'decline' | 'block'): Promise<{ status: string; chatId?: string }> {
  if (!chatId || chatId.length > 180) throw new Error('Choose a valid message request.');
  return requestJson<{ status: string; chatId?: string }>('api/chat/request-action', { chatId, action });
}
