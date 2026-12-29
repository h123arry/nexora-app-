import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('group management endpoints are authenticated and participant-scoped', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const start = server.indexOf("app.post('/api/chat/group-action'");
  const end = server.indexOf('const chatNotificationHttpLimiter', start);
  const route = server.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(server, /app\.use\('\/api\/chat\/group-action', requireFirebaseUser, groupActionHttpLimiter\)/);
  assert.match(route, /chatSnap\.get\('isGroup'\) !== true/);
  assert.match(route, /isChatMember\(chatId, uid/);
  assert.match(route, /if \(!isAdmin && action !== 'leave' &&/);
  assert.match(route, /ownerId !== uid/);
});

test('group administration protects ownership and validates member invitations', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const route = server.slice(server.indexOf("app.post('/api/chat/group-action'"), server.indexOf('const chatNotificationHttpLimiter'));
  assert.match(route, /action === 'add-members'/);
  assert.match(route, /group_member_restricted/);
  assert.match(route, /group_member_privacy/);
  assert.match(route, /membershipSchemaVersion: 2/);
  assert.match(route, /collection\('members'\)/);
  assert.match(route, /targetId === ownerId/);
  assert.match(route, /if \(ownerId !== uid\).*group_owner_required/s);
  assert.match(route, /rawIds.length > 100/);
  assert.match(server, /ownerId: ownerUid, creatorId: ownerUid, admins: \[ownerUid\]/);
});

test('invite joins enforce account eligibility and both sides of group privacy', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const route = server.slice(server.indexOf("app.post('/api/chat/group-action'"), server.indexOf('const chatNotificationHttpLimiter'));
  const join = route.slice(route.indexOf("if (action === 'join-by-invite')"), route.indexOf("if (!Array.isArray(participants)"));
  assert.match(join, /joiningUser\.get\('isBanned'\)/);
  assert.match(join, /joiningUser\.get\('isSuspended'\)/);
  assert.match(join, /joiningUser\.get\('isSeedProfile'\)/);
  assert.match(join, /joiningBlocked\.includes\(inviteOwnerId\)/);
  assert.match(join, /ownerBlocked\.includes\(uid\)/);
  assert.match(join, /allowDms/);
});

test('group administrator changes remain owner-controlled and protect owner membership', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const route = server.slice(server.indexOf("app.post('/api/chat/group-action'"), server.indexOf('const chatNotificationHttpLimiter'));
  assert.match(route, /if \(ownerId !== uid\) return res\.status\(403\).*group_owner_required/s);
  assert.match(route, /targetId === ownerId/);
  assert.match(route, /latestAdmins\.includes\(targetId\) && latestOwner !== uid/);
  assert.match(route, /if \(!isAdmin && action !== 'leave' &&/);
});

test('group details modal exposes member, role, group information and leave controls', async () => {
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /getGroupChatDetails/);
  assert.match(modal, /addGroupMembers/);
  assert.match(modal, /removeGroupMember/);
  assert.match(modal, /setGroupAdmin/);
  assert.match(modal, /updateGroupChat/);
  assert.match(modal, /leaveGroupChat/);
  assert.match(modal, /Group details/);
  assert.match(modal, /groupPhotoFile/);
  assert.match(modal, /onViewProfile/);
  assert.match(modal, /old.length < 100/);
});

test('inbox prioritizes pinned and unread conversations and opens group details', async () => {
  const inbox = await readFile(new URL('../src/components/NewInboxView.tsx', import.meta.url), 'utf8');
  assert.match(inbox, /const aUnread = a\.unreadCount > 0/);
  assert.match(inbox, /GroupChatDetailsModal/);
  assert.match(inbox, /setShowGroupDetails\(true\)/);
});

test('incoming messages progress through delivered and read receipts, including group receipts', async () => {
  const inbox = await readFile(new URL('../src/components/NewInboxView.tsx', import.meta.url), 'utf8');
  const bubble = await readFile(new URL('../src/components/MessageBubble.tsx', import.meta.url), 'utf8');
  assert.match(inbox, /updateMessageReadReceipt\(activeChatId, message\.id, 'delivered'/);
  assert.match(inbox, /updateMessageReadReceipt\(activeChatId, message\.id, 'read'/);
  assert.match(inbox, /groupDeliveredCount=/);
  assert.match(bubble, /groupDeliveredCount/);
  assert.match(bubble, /delivered/);
});

test('voice note uploads report progress and keep retryable recorded audio', async () => {
  const inbox = await readFile(new URL('../src/components/NewInboxView.tsx', import.meta.url), 'utf8');
  const recorder = await readFile(new URL('../src/components/VoiceRecorder.tsx', import.meta.url), 'utf8');
  assert.match(inbox, /onProgress: progress => setLocalMessages/);
  assert.match(inbox, /uploadProgress: progress/);
  assert.match(recorder, /recordedBlob/);
  assert.match(recorder, /sendError \? 'Retry' : 'Send'/);
});

test('group membership directory supports bounded cursor pages', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  assert.match(server, /chatRef\.collection\('members'\)/);
  assert.match(server, /action === 'details' \|\| action === 'members-page'/);
  assert.match(server, /\.limit\(pageSize \+ 1\)/);
  assert.match(server, /nextCursor/);
  const service = await readFile(new URL('../src/services/firebase/groupChatService.ts', import.meta.url), 'utf8');
  assert.match(service, /getGroupChatMembersPage/);
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /Load next 15/);
  assert.match(modal, /loadingMoreMembers/);
});

test('group invitations generate QR codes locally and validate scanned NEXORA invite links', async () => {
  const qrLibrary = await readFile(new URL('../src/vendor/qrcode.js', import.meta.url), 'utf8');
  assert.match(qrLibrary, /Licensed under the MIT license/);
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /qrcode\(0, 'M'\)/);
  assert.match(modal, /createDataURL\(5, 2\)/);
  assert.match(modal, /BarcodeDetector/);
  assert.match(modal, /joinGroup/);
  assert.match(modal, /invite\.hostname === 'nexoraapp\.com\.ng'/);
});

test('group member search is authenticated and searches the complete server-side membership', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  assert.match(server, /'members-search'/);
  assert.match(server, /action === 'members-search'/);
  assert.match(server, /chatRef\.collection\('members'\)\.orderBy\('sortKey'\)/);
  assert.match(server, /serverDb\.getAll\(\.\.\.ids\.map/);
  const service = await readFile(new URL('../src/services/firebase/groupChatService.ts', import.meta.url), 'utf8');
  assert.match(service, /searchGroupChatMembers/);
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /searchGroupChatMembers\(chat\.id, term\)/);
  assert.match(modal, /Search all group members/);
});

test('conversation mute preferences sync across devices and suppress matching push alerts', async () => {
  const preferences = await readFile(new URL('../src/services/firebase/inboxPreferencesService.ts', import.meta.url), 'utf8');
  assert.match(preferences, /muted: boolean/);
  assert.match(preferences, /muted: item\.data\(\)\.muted === true/);
  assert.match(preferences, /item\.pinned \|\| item\.archived \|\| item\.muted \|\| item\.favorite/);
  assert.match(preferences, /muted: typeof patch\.muted === 'boolean'/);
  assert.match(preferences, /favorite: typeof patch\.favorite === 'boolean'/);
  assert.match(preferences, /favorite: item\.data\(\)\.favorite === true/);
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /'chatId', 'pinned', 'archived', 'muted', 'favorite', 'updatedAt'/);
  assert.match(rules, /request\.resource\.data\.muted is bool/);
  const push = await readFile(new URL('../functions/src/pushDelivery.ts', import.meta.url), 'utf8');
  assert.match(push, /collection\('inboxPreferences'\)\.doc\(targetId\)/);
  assert.match(push, /shouldSendChatNotificationPush/);
});

test('HTTP message activity retries do not duplicate unread counts or exceed batch limits', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const start = server.indexOf("app.post('/api/chat/message-notification'");
  const end = server.indexOf("app.use('/api/social/post-view'", start);
  const route = server.slice(start, end);
  assert.match(route, /for \(let offset = 0; offset < unreadRecipients\.length; offset \+= 400\)/);
  assert.match(route, /serverDb\.runTransaction\(async transaction/);
  assert.match(route, /if \(snapshot\.exists\) return/);
  assert.match(route, /transaction\.create\(notificationRef/);
  assert.match(route, /FieldValue\.increment\(1\)/);
  assert.match(route, /return res\.status\(200\)\.json\(\{ delivered \}\)/);
});

test('group message notification fan-out is retryable, idempotent and stays below Firestore batch limits', async () => {
  const delivery = await readFile(new URL('../functions/src/messageNotificationDelivery.ts', import.meta.url), 'utf8');
  assert.match(delivery, /retry: true/);
  assert.match(delivery, /offset \+= 400/);
  assert.match(delivery, /db\.getAll\(\.\.\.refs\)/);
  assert.match(delivery, /batch\.create\(snapshot\.ref/);
  assert.match(delivery, /message_\$\{messageId\}/);
});

test('group invite links are hashed, expire, can be revoked, and accept members', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  assert.match(server, /action === 'create-invite'/);
  assert.match(server, /createHash\('sha256'\)\.update\(token\)/);
  assert.match(server, /7 \* 24 \* 60 \* 60_000/);
  assert.match(server, /action === 'revoke-invite'/);
  assert.match(server, /action === 'join-by-invite'/);
  assert.match(server, /invite_unavailable/);
  const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /joinGroupByInvite/);
  assert.match(app, /params\.get\('joinGroup'\)/);
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /invite link/i);
  assert.match(modal, /revokeGroupInviteLinks/);
});

test('ordinary group members can retrieve active invite links while creation follows group permissions', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const getInvite = server.indexOf("if (action === 'get-invite')");
  const createInvite = server.indexOf("if (action === 'create-invite')");
  const adminGate = server.indexOf("if (!isAdmin && action !== 'leave' &&");
  assert.ok(getInvite >= 0 && createInvite > getInvite && adminGate > createInvite);
  assert.match(server, /action === 'get-invite'[\s\S]*?activeInvite\.get\('token'\)/);
  assert.match(server, /if \(!isAdmin && permissions\.addMembers !== 'all'\)[\s\S]*?Only group admins can create invite links/);
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /getGroupInviteLink\(chat\.id\)/);
  assert.match(modal, /!inviteUrl && canAddMembers && <button/);
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /match \/groupInvites\/{inviteId}/);
});

test('group details starts with a compact 15-member preview and progressively reveals more', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  assert.match(server, /const pageSize = 15/);
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /Showing \\{details\\?\\.members\\.length \\|\\| 0\\} of/);
  assert.match(modal, /View all \{details\?\.membersCount/);
  assert.match(modal, /Search all group members/);
  assert.match(modal, /const visibleMembers = useMemo/);
});

test('view all members opens a dedicated full-screen directory with incremental loading', async () => {
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /showAllMembers/);
  assert.match(modal, /fixed inset-0 z-\[95\]/);
  assert.match(modal, /View all \{details\?\.membersCount/);
  assert.match(modal, /Load next 15/);
  assert.match(modal, /Back to group details/);
});

test('group member pagination uses a stable composite cursor when sort keys collide', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  assert.match(server, /orderBy\('sortKey'\)\.orderBy\(FieldPath\.documentId\(\)\)/);
  assert.match(server, /startAfter\(cursor\.sortKey, cursor\.id\)/);
  const service = await readFile(new URL('../src/services/firebase/groupChatService.ts', import.meta.url), 'utf8');
  assert.match(service, /interface GroupChatMembersCursor \{ sortKey: number; id: string; \}/);
  assert.match(service, /getGroupChatMembersPage\(chatId: string, cursor: GroupChatMembersCursor\)/);
});

test('group photo editor preview is generated from the same crop used for upload', async () => {
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /cropGroupPhoto\(groupPhotoFile, photoZoom, photoOffsetX, photoOffsetY\)/);
  assert.match(modal, /src=\{safeGroupImageSource\(cropPreviewUrl \|\| groupPhotoPreview\)\}/);
  assert.match(modal, /image\/jpeg,image\/png,image\/webp,image\/gif,image\/avif/);
});

test('group member directory uses real profile photos and a graceful initials fallback', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  for (const field of ['avatarUrl', 'photoURL', 'photoUrl', 'profilePicture', 'profileImage', 'profilePhoto']) {
    assert.ok(server.includes(field), 'supports profile photo field ' + field);
  }
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /member\.avatar && <img/);
  assert.match(modal, /function safeGroupImageSource\(value: unknown\)/);
  assert.match(modal, /parsed\.protocol === 'https:'/);
  assert.match(modal, /profile picture/);
  assert.match(modal, /onError=\{event => \{ event\.currentTarget\.style\.display = "none"/);
});
test('group permissions are server-managed and admin-only message restrictions are enforced by Firestore', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const route = server.slice(server.indexOf("app.post('/api/chat/group-action'"), server.indexOf('const chatNotificationHttpLimiter'));
  assert.match(route, /action === 'permissions'/);
  assert.match(route, /action === 'update-permissions'/);
  assert.match(route, /permissions\.editInfo === 'all'/);
  assert.match(route, /permissions\.addMembers === 'all'/);
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /function groupAllowsMessage\(\)/);
  assert.match(rules, /groupAllowsMessage\(\)/);
  const service = await readFile(new URL('../src/services/firebase/groupChatService.ts', import.meta.url), 'utf8');
  assert.match(service, /getGroupChatPermissions/);
  assert.match(service, /updateGroupChatPermissions/);
});

test('group information uses progressive actions, a dedicated QR view and a real paginated text export', async () => {
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /MoreVertical/);
  assert.match(modal, /openQrCode/);
  assert.match(modal, /showQrCode/);
  assert.match(modal, /Group permissions/);
  assert.match(modal, /exportGroupChat/);
  assert.match(modal, /startAfter\(cursor\)/);
  assert.match(modal, /anchor\.download/);
  assert.match(modal, /watchInboxPreferences/);
  assert.match(modal, /setInboxChatPreference/);
});
test('large group membership uses per-member records and a per-user inbox index instead of the participants array', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  assert.match(server, /async function ensureGroupMembershipDirectory/);
  assert.match(server, /membershipSchemaVersion: 2/);
  assert.match(server, /collection\('groupMemberships'\)/);
  assert.match(server, /participants: ownerId \? \[ownerId\] : \[\]/);
  const directory = await readFile(new URL('../src/services/firebase/chatDirectoryService.ts', import.meta.url), 'utf8');
  assert.match(directory, /collection\(db, 'users', uid, 'groupMemberships'\)/);
  assert.match(directory, /mapInboxChatRecord\(chatSnapshot\.id,[\s\S]*?true\)/);
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /match \/groupMemberships\/{chatId}/);
  assert.match(rules, /exists\(memberPath\)/);
  const delivery = await readFile(new URL('../functions/src/messageNotificationDelivery.ts', import.meta.url), 'utf8');
  assert.match(delivery, /chatRef\.collection\('members'\)/);
});


test('legacy group migration preserves owner and administrator roles and creates every member index idempotently', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const migration = server.slice(server.indexOf('async function ensureGroupMembershipDirectory'), server.indexOf('// Public, crawler-readable post previews'));
  assert.match(migration, /adminIds\.has\(memberId\) \? 'admin' : 'member'/);
  assert.match(migration, /batch\.set\(snapshot\.ref,[\s\S]*?\{ merge: true \}\)/);
  assert.match(migration, /users'\)\.doc\(memberId\)\.collection\('groupMemberships'\)/);
  assert.match(migration, /participants: ownerId \? \[ownerId\] : \[\]/);
});

test('joining a legacy group migrates existing members before enabling schema version two', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const route = server.slice(server.indexOf("app.post('/api/chat/group-action'"), server.indexOf('const chatNotificationHttpLimiter'));
  const migration = route.indexOf('await ensureGroupMembershipDirectory(chatRef, chatSnap.data() as Record<string, unknown>);');
  const join = route.indexOf("if (action === 'join-by-invite')");
  const joinTransaction = route.indexOf('const joined = await serverDb.runTransaction', join);
  assert.ok(join >= 0 && migration > join && joinTransaction > migration);
});


test('group chat export paginates with an extra sentinel and permits exactly 20,000 messages', async () => {
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /while \(messages\.length <= maxMessages\)/);
  assert.match(modal, /maxMessages \+ 1 - messages\.length/);
  assert.match(modal, /messages\.length > maxMessages/);
  assert.match(modal, /window\.setTimeout\(\(\) => URL\.revokeObjectURL\(url\), 1000\)/);
});

test('group removal and leaving delete both membership records and user inbox indexes', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const removal = server.slice(server.indexOf("if (action === 'remove-member' || action === 'leave')"), server.indexOf("if (action === 'set-admin')"));
  assert.match(removal, /transaction\.delete\(targetRef\)/);
  assert.match(removal, /collection\('groupMemberships'\)\.doc\(chatId\)/);
  assert.match(removal, /action === 'leave'/);
});


test('large-group message notifications stream membership pages instead of loading the entire group', async () => {
  const delivery = await readFile(new URL('../functions/src/messageNotificationDelivery.ts', import.meta.url), 'utf8');
  assert.match(delivery, /while \(true\)[\s\S]*?orderBy\('sortKey'\)\.limit\(400\)/);
  assert.match(delivery, /await deliverRecipients\(page\.docs\.map\(member => member\.id\)\)/);
  assert.match(delivery, /for \(let offset = 0; offset < recipients\.length; offset \+= 400\)/);
});


test('private group attachment downloads authorize members through the membership directory', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const mediaRoute = server.slice(server.indexOf("privateChatMediaRouter.get('/chat/:chatId/media/"), server.indexOf("privateChatMediaRouter.post('/chat/:chatId/audio'"));
  assert.match(mediaRoute, /isChatMember\(chatId, uid/);
  assert.doesNotMatch(mediaRoute, /chat\.get\('participants'\).*includes\(uid\)/);
});


test('manual message activity delivery streams schema-v2 group members in bounded pages', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const route = server.slice(server.indexOf("app.post('/api/chat/message-notification'"), server.indexOf('app.use(\'/api/social/post-view\''));
  assert.match(route, /if \(isGroup && chatData\.membershipSchemaVersion === 2\)/);
  assert.match(route, /while \(true\)[\s\S]*?orderBy\('sortKey'\)\.limit\(400\)/);
  assert.match(route, /await deliverChunk\(memberPage\.docs\.map\(member => member\.id\)\)/);
  assert.match(route, /await deliverChunk\(recipients\)/);
});


test('callable group creation matches the 100-member initial invite batch limit', async () => {
  const callable = await readFile(new URL('../functions/src/groupChats.ts', import.meta.url), 'utf8');
  assert.match(callable, /const MAX_INITIAL_INVITES = 100/);
  assert.match(callable, /rawParticipantIds\.length > MAX_INITIAL_INVITES/);
  assert.match(callable, /rawParticipantIds\.length < 1/);
  assert.match(callable, /between 1 and 100 invited members/);
});


test('notification-trigger delivery increments unread counts atomically with notification creation', async () => {
  const delivery = await readFile(new URL('../functions/src/messageNotificationDelivery.ts', import.meta.url), 'utf8');
  assert.match(delivery, /FieldValue\.increment\(1\)/);
  assert.match(delivery, /batch\.update\(chatRef, unreadUpdates\)/);
  assert.match(delivery, /if \(writes\) \{[\s\S]*?batch\.update\(chatRef, unreadUpdates\)[\s\S]*?await batch\.commit\(\)/);
});


test('removing or leaving a group clears the member unread counter', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const removal = server.slice(server.indexOf("if (action === 'remove-member' || action === 'leave')"), server.indexOf("if (action === 'set-admin')"));
  assert.match(removal, /unreadCounts\.\$\{targetId\}.*FieldValue\.delete\(\)/);
});

test('group settings keep member preferences available while admin permissions remain protected', async () => {
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /\(\['members', 'media', 'settings'\] as const\)/);
  assert.match(modal, /if \(tab === 'settings' && isAdmin\) void openPermissions\(\)/);
  assert.match(modal, /activeTab === 'settings' && !isAdmin/);
  assert.match(modal, /Your group settings/);
  assert.match(modal, /activeTab === 'settings' && !isAdmin[\s\S]*?Mute notifications/);
});

test('legacy group member pagination returns the same composite cursor shape as schema-v2 pages', async () => {
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const legacyFallback = server.slice(server.indexOf('const legacyIds = participants;'), server.indexOf('const hasMore = memberRows.length > pageSize;'));
  assert.match(legacyFallback, /nextCursor: hasMore \? \{ sortKey: legacyOffset \+ pageRows\.length, id: pageRows\[pageRows\.length - 1\]\?\.id \|\| '' \} : null/);
  assert.doesNotMatch(legacyFallback, /nextCursor: hasMore \? pageRows\[pageRows\.length - 1\]\?\.sortKey/);
});


test('group creation is a guided two-step flow with an uploaded group profile photo', async () => {
  const modal = await readFile(new URL('../src/components/CreateGroupChatModal.tsx', import.meta.url), 'utf8');
  const service = await readFile(new URL('../src/services/firebase/groupChatService.ts', import.meta.url), 'utf8');
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  assert.match(modal, /Group details/);
  assert.match(modal, /Add members/);
  assert.match(modal, /selected\.length < 1/);
  assert.match(modal, /Choose group profile picture/);
  assert.match(modal, /uploadMediaFile/);
  assert.match(modal, /onCreate: \(name: string, description: string, participantIds: string\[\], groupPhotoUrl\?: string\)/);
  assert.match(service, /groupPhotoUrl/);
  assert.match(server, /invalid_group_photo/);
  assert.match(server, /partnerAvatar: groupPhotoUrl, groupBanner: '', groupPhotoUrl/);
  assert.match(server, /rawIds\.length < 1/);
});

test('group information truncates long descriptions and reveals the complete text on demand', async () => {
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /descriptionExpanded/);
  assert.match(modal, /line-clamp-3/);
  assert.match(modal, /Show more/);
  assert.match(modal, /Show less/);
  assert.match(modal, /aria-expanded=\{descriptionExpanded\}/);
  assert.ok(modal.indexOf('aria-labelledby="group-about-heading"') < modal.indexOf('>Search</button>'));
});


test('group photos use owner-owned R2 assets and only serve referenced group avatars', async () => {
  const create = await readFile(new URL('../src/components/CreateGroupChatModal.tsx', import.meta.url), 'utf8');
  const details = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  const server = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  assert.match(create, /uploadMediaFile/);
  assert.match(create, /createImageBitmap\(photoFile\)/);
  assert.match(create, /drawImage\(photoPreviewBitmap/);
  assert.doesNotMatch(create, /URL\.createObjectURL\(photoFile\)/);
  assert.match(details, /uploadMediaFile/);
  assert.match(create, /metadata: \{ purpose: 'group-photo' \}/);
  assert.match(details, /metadata: \{ purpose: 'group-photo' \}/);
  assert.match(server, /invalid_group_photo/);
  assert.match(server, /r2MediaGatewayUrl\(mediaId\)/);
  assert.match(server, /asset\?\.storageProvider !== 'r2'/);
  assert.match(server, /asset\?\.purpose !== 'group-photo'/);
  assert.match(server, /where\('id', '==', mediaId\)/);
  assert.match(server, /asset\?\.ownerId !== ownerUid/);
  assert.match(server, /asset\?\.storagePath !== 'users\/' \+ ownerUid/);
  assert.match(server, /where\('groupPhotoUrl', '==', groupPhotoUrl\)/);
  assert.match(server, /linkedGroupPhoto/);
  assert.match(server, /group\.get\('isGroup'\) === true/);
});

test('group details follows the phone back gesture and closes nested panels before exiting', async () => {
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  const navigation = modal.slice(modal.indexOf("const marker = 'nexoraGroupDetails'"), modal.indexOf("useEffect(() => {\n    const handleEscape"));
  assert.match(navigation, /window\.addEventListener\('popstate', handlePopState\)/);
  assert.match(navigation, /current\.showActionsMenu\) setShowActionsMenu\(false\)/);
  assert.match(navigation, /current\.showPhotoEditor\) setShowPhotoEditor\(false\)/);
  assert.match(navigation, /current\.showQrCode\) setShowQrCode\(false\)/);
  assert.match(navigation, /current\.showPermissions\) setShowPermissions\(false\)/);
  assert.match(navigation, /current\.showAllMembers\) setShowAllMembers\(false\)/);
  assert.match(navigation, /else \{ onCloseRef\.current\(\); return; \}/);
  assert.match(navigation, /window\.history\.pushState/);
  assert.match(modal, /aria-label="Back to group details"/);
  assert.doesNotMatch(modal.slice(modal.indexOf('<header'), modal.indexOf('</header>')), /aria-label="Close group details"/);
});

test('inbox exposes an unread filter across direct and group conversations', async () => {
  const inbox = await readFile(new URL('../src/components/NewInboxView.tsx', import.meta.url), 'utf8');
  assert.match(inbox, /'archived' \| 'unread'/);
  assert.match(inbox, /id: 'unread', label: 'Unread', count: tabCounts\.unread/);
  assert.match(inbox, /chat\.unreadCount <= 0 \|\| chat\.requestStatus === 'pending'/);
  assert.match(inbox, /unread: chats\.filter\(chat => !archivedChats\.includes\(chat\.id\) && chat\.requestStatus !== 'pending' && chat\.unreadCount > 0\)\.length/);
});

test('favorite chat filters and toggles sync through account-owned preferences', async () => {
  const inbox = await readFile(new URL('../src/components/NewInboxView.tsx', import.meta.url), 'utf8');
  const preferences = await readFile(new URL('../src/services/firebase/inboxPreferencesService.ts', import.meta.url), 'utf8');
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(inbox, /id: 'favorites', label: 'Favorites', count: tabCounts\.favorites/);
  assert.match(inbox, /setInboxChatPreference\(currentUser\.id, activeChat\.id, \{ favorite \}\)/);
  assert.match(inbox, /favoriteChats\.includes\(chat\.id\)/);
  assert.match(preferences, /favorite: item\.data\(\)\.favorite === true/);
  assert.ok(preferences.includes("Pick<InboxChatPreference, 'pinned' | 'archived' | 'muted' | 'favorite'>"));
  assert.match(rules, /'chatId', 'pinned', 'archived', 'muted', 'favorite', 'updatedAt'/);
  assert.match(rules, /request\.resource\.data\.favorite is bool/);
});

test('conversation search reports its loaded-history scope and can page older messages', async () => {
  const inbox = await readFile(new URL('../src/components/NewInboxView.tsx', import.meta.url), 'utf8');
  assert.match(inbox, /title="Matches in loaded history"/);
  assert.match(inbox, /onClick=\{\(\) => void loadOlderMessages\(\)\}/);
  assert.match(inbox, /Search older/);
  assert.match(inbox, /hasOlderMessages\[activeChatId \|\| ''\] \? 'Older' : 'End'/);
});


test('group shared media uses bounded cursor pagination and cleans up private previews', async () => {
  const modal = await readFile(new URL('../src/components/GroupChatDetailsModal.tsx', import.meta.url), 'utf8');
  assert.match(modal, /orderBy\('timestamp', 'desc'\), limit\(50\)/);
  assert.match(modal, /startAfter\(mediaCursor\), limit\(50\)/);
  assert.match(modal, /Load older shared media/);
  assert.match(modal, /URL\.revokeObjectURL\(url\)/);
  assert.match(modal, /setSharedLinks\(previous => \[\.\.\.previous/);
  assert.match(modal, /item\.customMediaType === 'voice'/);
  assert.match(modal, /Filter shared group media/);
  assert.match(modal, /aria-pressed=\{mediaFilter === filter\.id\}/);
});

test('voice notes support speed controls and only one voice note plays at a time', async () => {
  const bubble = await readFile(new URL('../src/components/MessageBubble.tsx', import.meta.url), 'utf8');
  assert.match(bubble, /setVoicePlaybackRate/);
  assert.match(bubble, /voicePlaybackRate === 1 \? 1\.5 : voicePlaybackRate === 1\.5 \? 2 : 1/);
  assert.match(bubble, /nexora-voice-playback-start/);
  assert.match(bubble, /audio\.playbackRate = voicePlaybackRate/);
});


test('direct chat search supports next and previous result navigation', async () => {
  const inbox = await readFile(new URL('../src/components/NewInboxView.tsx', import.meta.url), 'utf8');
  const bubble = await readFile(new URL('../src/components/MessageBubble.tsx', import.meta.url), 'utf8');
  assert.match(inbox, /jumpToMessageSearchMatch/);
  assert.match(inbox, /Previous search result/);
  assert.match(inbox, /Next search result/);
  assert.match(inbox, /event\.shiftKey \? -1 : 1/);
  assert.match(inbox, /scrollIntoView\(\{ behavior: 'smooth', block: 'center' \}\)/);
  assert.match(inbox, /isSearchMatchActive=/);
  assert.match(bubble, /ring-amber-300\/70/);
});


test('message selection uses the existing action menu and tap-to-select mode without browser text selection', async () => {
  const bubble = await readFile(new URL('../src/components/MessageBubble.tsx', import.meta.url), 'utf8');
  const inbox = await readFile(new URL('../src/components/NewInboxView.tsx', import.meta.url), 'utf8');
  const styles = await readFile(new URL('../src/index.css', import.meta.url), 'utf8');

  // Keep the established long-press popup and its Select action; do not add a parallel menu.
  assert.match(bubble, /onContextMenu=\{\(e\) => \{/);
  assert.match(bubble, /aria-label="Message actions"/);
  assert.match(bubble, /<span className="text-\[10px\]">Select<\/span>/);
  assert.match(bubble, /onSelectMessage\?\.\(message\)/);

  // Once selection begins, tapping additional message bubbles toggles whole messages.
  assert.match(inbox, /isSelectionMode=\{selectedMessageIds\.length > 0\}/);
  assert.match(inbox, /isSelected=\{selectedMessageIds\.includes\(msg\.id\)\}/);
  assert.match(bubble, /if \(!isSelectionMode\) return;/);
  assert.match(bubble, /onSelectMessage\?\.\(message\)/);
  assert.match(inbox, /Selected messages copied\./);

  // Selection suppression is scoped to message surfaces, not composer inputs.
  assert.match(styles, /\.nx-message-item\s*\{[^}]*user-select:\s*none;[^}]*-webkit-touch-callout:\s*none;/s);
  assert.doesNotMatch(styles, /(?:^|\n)\*\s*\{[^}]*user-select:\s*none/s);
});
