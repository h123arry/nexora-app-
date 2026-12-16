import { createHash } from 'node:crypto';

export type FollowNotificationInput = {
  eventId: string;
  followerId: string;
  followingId: string;
  username: string;
  actorName: string;
  avatar: string;
  timestamp: string;
};

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.normalize('NFKC')
    .replace(/[\\u0000-\\u001F\\u007F-\\u009F]/g, ' ')
    .replace(/\\s+/g, ' ').trim().slice(0, maxLength) : '';
}

function safeAvatar(value: unknown): string {
  if (typeof value !== 'string' || value.length > 1200) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.username === '' && url.password === '' ? url.toString() : '';
  } catch { return ''; }
}

const validId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 128 && !value.includes('/');

export function buildFollowNotification(input: FollowNotificationInput) {
  if (!input || !validId(input.eventId) || !validId(input.followerId)
    || !validId(input.followingId) || input.followerId === input.followingId) return null;
  const username = cleanText(input.username, 40).replace(/^@+/, '') || 'nexora_member';
  const actorName = cleanText(input.actorName, 80) || username;
  const avatar = safeAvatar(input.avatar);
  const parsedTimestamp = typeof input.timestamp === 'string' ? Date.parse(input.timestamp) : NaN;
  if (!Number.isFinite(parsedTimestamp)) return null;
  const timestamp = new Date(parsedTimestamp).toISOString();
  const id = 'follow_' + createHash('sha256').update(input.eventId).digest('hex').slice(0, 40);
  return {
    id,
    type: 'follow' as const,
    userId: input.followerId,
    username,
    actorName,
    avatar,
    targetId: input.followerId,
    content: 'started following you.',
    timestamp,
    isRead: false,
    priority: 1,
    actionText: 'View Profile',
    actionType: 'view_profile' as const,
    category: 'followers' as const,
  };
}
