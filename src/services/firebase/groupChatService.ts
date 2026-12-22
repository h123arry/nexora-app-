import { auth } from './config';
import { apiRequestUrl } from '../../lib/apiBaseUrl';

export interface GroupChatMember {
  id: string;
  name: string;
  username: string;
  avatar: string;
  isAdmin: boolean;
  isOwner: boolean;
}
export interface GroupChatDetails {
  id: string;
  name: string;
  description: string;
  groupPhotoUrl?: string;
  ownerId: string;
  adminIds: string[];
  members: GroupChatMember[];
  nextCursor?: GroupChatMembersCursor | null;
  membersCount?: number;
}
export interface GroupInviteLink { inviteUrl: string; expiresAt: string; }
export interface GroupChatPermissions { editInfo: 'all' | 'admins'; addMembers: 'all' | 'admins'; sendMessages: 'all' | 'admins'; approveMembers: boolean; }
export interface GroupChatMembersCursor { sortKey: number; id: string; }
export interface GroupChatMembersPage {
  members: GroupChatMember[];
  nextCursor: GroupChatMembersCursor | null;
}

async function groupRequest<T>(body: Record<string, unknown>): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to manage group conversations.');
  const token = await user.getIdToken();
  const response = await fetch(apiRequestUrl('api/chat/group-action'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || 'NEXORA could not complete this group action. Please retry.');
  return result;
}

export async function createGroupChat(name: string, description: string, participantIds: string[], groupPhotoUrl = ''): Promise<{ chatId: string; participantCount: number }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to create a group conversation.');
  const token = await user.getIdToken();
  const response = await fetch(apiRequestUrl('api/chat/create-group'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name, description, participantIds, groupPhotoUrl }),
  });
  const result = await response.json().catch(() => ({})) as { chatId?: string; participantCount?: number; error?: string };
  if (!response.ok) throw new Error(result.error || 'NEXORA could not create this group. Please retry.');
  if (!result.chatId || !Number.isSafeInteger(result.participantCount)) {
    throw new Error('NEXORA returned an incomplete group confirmation.');
  }
  return { chatId: result.chatId, participantCount: result.participantCount as number };
}

export async function getGroupChatPermissions(chatId: string): Promise<{ permissions: GroupChatPermissions; canManage: boolean }> {
  return groupRequest({ chatId, action: 'permissions' });
}
export async function updateGroupChatPermissions(chatId: string, permissions: GroupChatPermissions): Promise<{ permissions: GroupChatPermissions }> {
  return groupRequest({ chatId, action: 'update-permissions', permissions });
}

export async function getGroupChatDetails(chatId: string): Promise<GroupChatDetails> {
  return groupRequest<GroupChatDetails>({ chatId, action: 'details' });
}
export async function getGroupChatMembersPage(chatId: string, cursor: GroupChatMembersCursor): Promise<GroupChatMembersPage> {
  return groupRequest<GroupChatMembersPage>({ chatId, action: 'members-page', cursor });
}
export async function searchGroupChatMembers(chatId: string, query: string): Promise<GroupChatMember[]> {
  const term = query.trim();
  if (term.length < 2) return [];
  const result = await groupRequest<{ members: GroupChatMember[] }>({ chatId, action: 'members-search', query: term });
  return Array.isArray(result.members) ? result.members : [];
}

export async function updateGroupChat(chatId: string, name: string, description: string, groupPhotoUrl = ''): Promise<{ name: string; description: string; groupPhotoUrl: string }> {
  return groupRequest({ chatId, action: 'update', name, description, groupPhotoUrl });
}
export async function addGroupMembers(chatId: string, memberIds: string[]): Promise<{ membersCount: number }> {
  return groupRequest({ chatId, action: 'add-members', memberIds });
}
export async function removeGroupMember(chatId: string, memberId: string): Promise<{ membersCount: number }> {
  return groupRequest({ chatId, action: 'remove-member', memberId });
}
export async function setGroupAdmin(chatId: string, memberId: string, isAdmin: boolean): Promise<{ adminIds: string[] }> {
  return groupRequest({ chatId, action: 'set-admin', memberId, isAdmin });
}
export async function leaveGroupChat(chatId: string): Promise<{ left: boolean }> {
  return groupRequest({ chatId, action: 'leave' });
}

export async function createGroupInviteLink(chatId: string): Promise<GroupInviteLink> {
  return groupRequest<GroupInviteLink>({ chatId, action: 'create-invite' });
}
export async function revokeGroupInviteLinks(chatId: string): Promise<{ revoked: boolean }> {
  return groupRequest({ chatId, action: 'revoke-invite' });
}
export async function joinGroupByInvite(chatId: string, token: string): Promise<{ chatId: string; alreadyMember: boolean; membersCount: number }> {
  return groupRequest({ chatId, action: 'join-by-invite', token });
}

export async function getGroupInviteLink(chatId: string): Promise<GroupInviteLink> {
  return groupRequest<GroupInviteLink>({ chatId, action: 'get-invite' });
}
