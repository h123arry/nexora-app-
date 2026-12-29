import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, orderBy, query, startAfter, type DocumentData, type QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '../services/firebase/config';
import { Loader2, Search, ShieldCheck, UserMinus, UserPlus, Users, X, Crown, Pencil, LogOut, Check, ImagePlus, Link2, Copy, QrCode, ChevronLeft, Camera, MoreVertical, Share2, ChevronRight, Bell, BellOff, Download, FileText, Play } from 'lucide-react';
import type { Chat, User } from '../types';
import qrcode from '../vendor/qrcode.js';
import { uploadMediaFile, resolvePrivateChatMedia } from '../services/firebase/storageService';
import { setInboxChatPreference, watchInboxPreferences } from '../services/firebase/inboxPreferencesService';
import {
  addGroupMembers, getGroupChatDetails, leaveGroupChat, removeGroupMember,
  setGroupAdmin, updateGroupChat, getGroupChatMembersPage, searchGroupChatMembers, createGroupInviteLink, getGroupInviteLink, revokeGroupInviteLinks, getGroupChatPermissions, updateGroupChatPermissions, type GroupChatDetails, type GroupChatMembersCursor, type GroupChatPermissions,
} from '../services/firebase/groupChatService';

interface Props {
  chat: Chat;
  currentUserId: string;
  creators: User[];
  onClose: () => void;
  onLeft: () => void;
  onUpdated: (patch: Partial<Chat>) => void;
  onViewProfile?: (userId: string) => void;
}

function safeGroupImageSource(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  const source = value.trim();
  if (source.startsWith('blob:')) return source;
  try {
    const parsed = new URL(source, window.location.origin);
    return parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

async function cropGroupPhoto(file: File, zoom: number, offsetX: number, offsetY: number): Promise<File> {
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.type)) throw new Error('Choose a JPG, PNG, WebP, GIF or AVIF image for your group photo.');
  if (file.size > 12 * 1024 * 1024) throw new Error('Choose an image smaller than 12 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height) / Math.max(1, Math.min(3, zoom));
    const sx = (bitmap.width - side) / 2 + ((bitmap.width - side) / 2) * offsetX;
    const sy = (bitmap.height - side) / 2 + ((bitmap.height - side) / 2) * offsetY;
    const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 640;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The photo editor could not prepare this image.');
    context.drawImage(bitmap, sx, sy, side, side, 0, 0, 640, 640);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('The cropped image could not be created.')), 'image/jpeg', 0.9));
    return new File([blob], 'group-photo.jpg', { type: 'image/jpeg', lastModified: Date.now() });
  } finally { bitmap.close(); }
}

export default function GroupChatDetailsModal({ chat, currentUserId, creators, onClose, onLeft, onUpdated, onViewProfile }: Props) {
  const [details, setDetails] = useState<GroupChatDetails | null>(null);
  const [nextMemberCursor, setNextMemberCursor] = useState<GroupChatMembersCursor | null>(null);
  const [loadingMoreMembers, setLoadingMoreMembers] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [name, setName] = useState(chat.partnerName);
  const [description, setDescription] = useState(chat.partnerBio || '');
  const [search, setSearch] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [remoteMemberResults, setRemoteMemberResults] = useState<GroupChatDetails['members']>([]);
  const [searchingMembers, setSearchingMembers] = useState(false);
  const [showAllMembers, setShowAllMembers] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [groupPhotoFile, setGroupPhotoFile] = useState<File | null>(null);
  const [groupPhotoPreview, setGroupPhotoPreview] = useState('');
  const [cropPreviewUrl, setCropPreviewUrl] = useState('');
  const [photoZoom, setPhotoZoom] = useState(1);
  const [photoOffsetX, setPhotoOffsetX] = useState(0);
  const [photoOffsetY, setPhotoOffsetY] = useState(0);
  const [showPhotoEditor, setShowPhotoEditor] = useState(false);
  const photoInputRef = React.useRef<HTMLInputElement | null>(null);
  const onCloseRef = React.useRef(onClose);
  const navigationStateRef = React.useRef({ showActionsMenu: false, showPhotoEditor: false, showQrCode: false, showPermissions: false, showAllMembers: false });
  const [inviteUrl, setInviteUrl] = useState('');
  const [inviteExpiry, setInviteExpiry] = useState('');
  const [inviteQrDataUrl, setInviteQrDataUrl] = useState('');
  const [scanBusy, setScanBusy] = useState(false);
  const scanInputRef = React.useRef<HTMLInputElement | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const [showQrCode, setShowQrCode] = useState(false);
  const [showPermissions, setShowPermissions] = useState(false);
  const [permissionsBusy, setPermissionsBusy] = useState(false);
  const [groupPermissions, setGroupPermissions] = useState<GroupChatPermissions>({ editInfo: 'admins', addMembers: 'admins', sendMessages: 'all', approveMembers: false });
  const [canEditInfo, setCanEditInfo] = useState(false);
  const [canAddMembers, setCanAddMembers] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [activeTab, setActiveTab] = useState<'members' | 'media' | 'settings'>('members');
  const [mediaItems, setMediaItems] = useState<Array<{ id: string; type: string; url: string; fileName: string; timestamp: string }>>([]);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaLoadingMore, setMediaLoadingMore] = useState(false);
  const [mediaCursor, setMediaCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreMedia, setHasMoreMedia] = useState(false);
  const mediaObjectUrlsRef = React.useRef<string[]>([]);
  const mediaRequestRef = React.useRef(0);
  const [sharedLinks, setSharedLinks] = useState<Array<{ id: string; url: string }>>([]);
  const [linkSearch, setLinkSearch] = useState('');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'photos' | 'videos' | 'audio' | 'files'>('all');
  navigationStateRef.current = { showActionsMenu, showPhotoEditor, showQrCode, showPermissions, showAllMembers };
  const permissionOptions: Array<{ key: 'editInfo' | 'addMembers' | 'sendMessages'; label: string; help: string }> = [
    { key: 'editInfo', label: 'Edit group information', help: 'Who can change the group name, photo and description?' },
    { key: 'addMembers', label: 'Add members', help: 'Who can invite people into this group?' },
    { key: 'sendMessages', label: 'Send messages', help: 'Who can send messages in this group?' },
  ];

  const refresh = async () => {
    setLoading(true);
    setError('');
    try {
      const next = await getGroupChatDetails(chat.id);
      setDetails(next);
      const nextIsAdmin = next.ownerId === currentUserId || next.adminIds.includes(currentUserId);
      try {
        const access = await getGroupChatPermissions(chat.id);
        setGroupPermissions(access.permissions);
        setCanEditInfo(nextIsAdmin || access.permissions.editInfo === 'all');
        setCanAddMembers(nextIsAdmin || access.permissions.addMembers === 'all');
      } catch { setCanEditInfo(nextIsAdmin); setCanAddMembers(nextIsAdmin); }
      try { const invite = await getGroupInviteLink(chat.id); setInviteUrl(invite.inviteUrl); setInviteExpiry(invite.expiresAt); } catch { setInviteUrl(''); setInviteExpiry(''); }
      setNextMemberCursor(next.nextCursor ?? null);
      setName(next.name);
      setDescription(next.description);
      onUpdated({ partnerName: next.name, partnerBio: next.description, groupPhotoUrl: next.groupPhotoUrl, partnerAvatar: next.groupPhotoUrl || chat.partnerAvatar, membersCount: next.membersCount ?? next.members.length, adminsCount: next.adminIds.length });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Group details could not be loaded.');
    } finally { setLoading(false); }
  };

  useEffect(() => {
    if (!inviteUrl) {
      setInviteQrDataUrl('');
      return;
    }
    try {
      const code = qrcode(0, 'M');
      code.addData(inviteUrl, 'Byte');
      code.make();
      setInviteQrDataUrl(code.createDataURL(5, 2));
    } catch {
      setInviteQrDataUrl('');
    }
  }, [inviteUrl]);

  useEffect(() => {
    const unsubscribe = watchInboxPreferences(currentUserId, preferences => {
      setIsMuted(preferences.find(preference => preference.chatId === chat.id)?.muted === true);
    }, () => setIsMuted(false));
    return unsubscribe;
  }, [chat.id, currentUserId]);

  useEffect(() => {
    if (activeTab !== 'media') return;
    let cancelled = false;
    const requestId = ++mediaRequestRef.current;
    mediaObjectUrlsRef.current.forEach(url => URL.revokeObjectURL(url));
    mediaObjectUrlsRef.current = [];
    setMediaLoading(true);
    setMediaLoadingMore(false);
    setMediaItems([]);
    setSharedLinks([]);
    setMediaCursor(null);
    setHasMoreMedia(false);
    const mediaQuery = query(collection(db, 'chats', chat.id, 'messages'), orderBy('timestamp', 'desc'), limit(50));
    void getDocs(mediaQuery).then(async snapshot => {
      const links = snapshot.docs.flatMap(item => {
        const body = item.data().content;
        const matches = typeof body === 'string' ? body.match(/https?:\/\/[^\s<>"']+/g) || [] : [];
        return matches.map((url, index) => ({ id: item.id + '-' + index, url: url.replace(/[),.!?]+$/, '') }));
      });
      if (!cancelled) {
        setSharedLinks(links);
        setMediaCursor(snapshot.docs[snapshot.docs.length - 1] || null);
        setHasMoreMedia(snapshot.docs.length === 50);
      }
      const candidates = snapshot.docs.map(item => {
        const data = item.data();
        return {
          id: item.id,
          mediaStoragePath: data.mediaStoragePath,
          fileName: data.fileName,
          voiceAudioUrl: data.voiceAudioUrl,
          mediaType: data.mediaType,
          customMediaType: data.customMediaType,
          timestamp: data.timestamp,
        };
      }).filter(item => Boolean(item.mediaStoragePath || item.fileName || item.voiceAudioUrl || item.mediaType === 'image' || item.mediaType === 'video'));
      const resolved = await Promise.all(candidates.map(async item => {
        const path = typeof item.mediaStoragePath === 'string' ? item.mediaStoragePath : typeof item.voiceAudioUrl === 'string' ? item.voiceAudioUrl : '';
        let url = '';
        if (path) {
          try {
            url = await resolvePrivateChatMedia(path);
            if (cancelled || mediaRequestRef.current !== requestId) { URL.revokeObjectURL(url); url = ''; }
            else mediaObjectUrlsRef.current.push(url);
          } catch { /* keep the attachment card available without a preview */ }
        }
        const rawTime = item.timestamp;
        const timestamp = rawTime && typeof rawTime === 'object' && 'toDate' in rawTime && typeof (rawTime as { toDate?: unknown }).toDate === 'function'
          ? (rawTime as { toDate: () => Date }).toDate().toISOString()
          : typeof rawTime === 'string' ? rawTime : '';
        return { id: item.id, type: item.customMediaType === 'voice' || item.voiceAudioUrl ? 'voice' : String(item.mediaType || item.customMediaType || 'file'), url, fileName: typeof item.fileName === 'string' ? item.fileName : '', timestamp };
      }));
      if (!cancelled && mediaRequestRef.current === requestId) setMediaItems(resolved);
    }).catch(cause => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : 'Group media could not be loaded.');
    }).finally(() => { if (!cancelled) setMediaLoading(false); });
    return () => {
      cancelled = true;
      if (mediaRequestRef.current === requestId) mediaRequestRef.current += 1;
      mediaObjectUrlsRef.current.forEach(url => URL.revokeObjectURL(url));
      mediaObjectUrlsRef.current = [];
    };
  }, [activeTab, chat.id]);

  const loadOlderGroupMedia = async () => {
    if (!mediaCursor || !hasMoreMedia || mediaLoadingMore) return;
    const requestId = mediaRequestRef.current;
    setMediaLoadingMore(true);
    try {
      const pageQuery = query(collection(db, 'chats', chat.id, 'messages'), orderBy('timestamp', 'desc'), startAfter(mediaCursor), limit(50));
      const snapshot = await getDocs(pageQuery);
      if (mediaRequestRef.current !== requestId) return;
      setMediaCursor(snapshot.docs[snapshot.docs.length - 1] || mediaCursor);
      setHasMoreMedia(snapshot.docs.length === 50);
      const links = snapshot.docs.flatMap(item => {
        const body = item.data().content;
        const matches = typeof body === 'string' ? body.match(/https?:\/\/[^\s<>"']+/g) || [] : [];
        return matches.map((url, index) => ({ id: item.id + '-' + index, url: url.replace(/[),.!?]+$/, '') }));
      });
      setSharedLinks(previous => [...previous, ...links.filter(link => !previous.some(existing => existing.id === link.id))]);
      const candidates = snapshot.docs.map(item => {
        const data = item.data();
        return {
          id: item.id,
          mediaStoragePath: data.mediaStoragePath,
          fileName: data.fileName,
          voiceAudioUrl: data.voiceAudioUrl,
          mediaType: data.mediaType,
          customMediaType: data.customMediaType,
          timestamp: data.timestamp,
        };
      }).filter(item => Boolean(item.mediaStoragePath || item.fileName || item.voiceAudioUrl || item.mediaType === 'image' || item.mediaType === 'video'));
      const resolved = await Promise.all(candidates.map(async item => {
        const path = typeof item.mediaStoragePath === 'string' ? item.mediaStoragePath : typeof item.voiceAudioUrl === 'string' ? item.voiceAudioUrl : '';
        let url = '';
        if (path) {
          try {
            url = await resolvePrivateChatMedia(path);
            if (mediaRequestRef.current !== requestId) { URL.revokeObjectURL(url); url = ''; }
            else mediaObjectUrlsRef.current.push(url);
          } catch { /* keep the attachment card available without a preview */ }
        }
        const rawTime = item.timestamp;
        const timestamp = rawTime && typeof rawTime === 'object' && 'toDate' in rawTime && typeof (rawTime as { toDate?: unknown }).toDate === 'function'
          ? (rawTime as { toDate: () => Date }).toDate().toISOString()
          : typeof rawTime === 'string' ? rawTime : '';
        return { id: item.id, type: item.customMediaType === 'voice' || item.voiceAudioUrl ? 'voice' : String(item.mediaType || item.customMediaType || 'file'), url, fileName: typeof item.fileName === 'string' ? item.fileName : '', timestamp };
      }));
      if (mediaRequestRef.current === requestId) {
        setMediaItems(previous => [...previous, ...resolved.filter(item => !previous.some(existing => existing.id === item.id))]);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Older group media could not be loaded.');
    } finally {
      if (mediaRequestRef.current === requestId) setMediaLoadingMore(false);
    }
  };


  useEffect(() => { void refresh(); }, [chat.id]);

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    const marker = 'nexoraGroupDetails';
    window.history.pushState({ ...(window.history.state || {}), [marker]: chat.id }, '');
    const handlePopState = () => {
      const current = navigationStateRef.current;
      if (current.showActionsMenu) setShowActionsMenu(false);
      else if (current.showPhotoEditor) setShowPhotoEditor(false);
      else if (current.showQrCode) setShowQrCode(false);
      else if (current.showPermissions) setShowPermissions(false);
      else if (current.showAllMembers) setShowAllMembers(false);
      else { onCloseRef.current(); return; }
      window.history.pushState({ ...(window.history.state || {}), [marker]: chat.id }, '');
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      if ((window.history.state as Record<string, unknown> | null)?.[marker] === chat.id) window.history.back();
    };
  }, [chat.id]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (showActionsMenu) setShowActionsMenu(false);
      else if (showPhotoEditor) setShowPhotoEditor(false);
      else if (showQrCode || showPermissions || showAllMembers) { setShowQrCode(false); setShowPermissions(false); setShowAllMembers(false); }
      else onClose();
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [showActionsMenu, showPhotoEditor, showQrCode, showPermissions, showAllMembers, onClose]);

  useEffect(() => {
    if (!groupPhotoFile) { setGroupPhotoPreview(''); return; }
    const preview = URL.createObjectURL(groupPhotoFile);
    setGroupPhotoPreview(preview);
    return () => URL.revokeObjectURL(preview);
  }, [groupPhotoFile]);

  useEffect(() => {
    if (!groupPhotoFile) { setCropPreviewUrl(''); return; }
    setCropPreviewUrl('');
    let cancelled = false;
    let previewUrl = '';
    void cropGroupPhoto(groupPhotoFile, photoZoom, photoOffsetX, photoOffsetY)
      .then(cropped => {
        if (cancelled) return;
        previewUrl = URL.createObjectURL(cropped);
        setCropPreviewUrl(previewUrl);
      })
      .catch(cause => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'The photo preview could not be prepared.');
      });
    return () => {
      cancelled = true;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [groupPhotoFile, photoZoom, photoOffsetX, photoOffsetY]);



  const loadMoreMembers = async () => {
    if (nextMemberCursor === null || loadingMoreMembers) return;
    setLoadingMoreMembers(true);
    try {
      const page = await getGroupChatMembersPage(chat.id, nextMemberCursor);
      setDetails(current => current ? { ...current, members: [...current.members, ...page.members] } : current);
      setNextMemberCursor(page.nextCursor);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'More members could not be loaded.');
    } finally {
      setLoadingMoreMembers(false);
    }
  };

  useEffect(() => {
    const term = memberSearch.trim();
    if (term.length < 2) {
      setRemoteMemberResults([]);
      setSearchingMembers(false);
      return;
    }
    let cancelled = false;
    setSearchingMembers(true);
    const timer = window.setTimeout(() => {
      void searchGroupChatMembers(chat.id, term)
        .then(results => { if (!cancelled) setRemoteMemberResults(results); })
        .catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Member search could not be completed.'); })
        .finally(() => { if (!cancelled) setSearchingMembers(false); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [chat.id, memberSearch]);

  const scanInviteQr = async (file?: File) => {
    if (!file) return;
    setScanBusy(true);
    setError('');
    try {
      const detectorConstructor = (window as Window & { BarcodeDetector?: new (options: { formats: string[] }) => { detect: (source: ImageBitmap) => Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector;
      if (!detectorConstructor) throw new Error('QR scanning is not available on this browser. Open the invite link or use a browser with QR scanning support.');
      const bitmap = await createImageBitmap(file);
      try {
        const detector = new detectorConstructor({ formats: ['qr_code'] });
        const results = await detector.detect(bitmap);
        const rawValue = results.find(result => typeof result.rawValue === 'string')?.rawValue;
        if (!rawValue) throw new Error('No QR code was found in that image. Try a clearer photo.');
        const invite = new URL(rawValue);
        const allowedHost = invite.hostname === 'nexoraapp.com.ng' || invite.hostname === window.location.hostname;
        if (!allowedHost || !invite.searchParams.get('joinGroup') || !invite.searchParams.get('invite')) {
          throw new Error('That QR code is not a valid NEXORA group invitation.');
        }
        window.location.assign(invite.toString());
      } finally {
        bitmap.close();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The QR code could not be scanned.');
    } finally {
      setScanBusy(false);
      if (scanInputRef.current) scanInputRef.current.value = '';
    }
  };

  const isAdmin = Boolean(details?.adminIds.includes(currentUserId) || details?.ownerId === currentUserId);
  const isOwner = details?.ownerId === currentUserId;
  const memberIds = useMemo(() => new Set(details?.members.map(member => member.id) || []), [details]);
  const visibleMembers = useMemo(() => {
    const term = memberSearch.trim().toLowerCase();
    if (term.length >= 2) return remoteMemberResults;
    if (!term) return details?.members || [];
    return (details?.members || []).filter(member => member.name.toLowerCase().includes(term) || member.username.toLowerCase().includes(term));
  }, [details?.members, memberSearch, remoteMemberResults]);
  const candidates = useMemo(() => creators.filter(user =>
    user.id !== currentUserId && !memberIds.has(user.id)
    && (!search.trim() || user.name.toLowerCase().includes(search.toLowerCase()) || user.username.toLowerCase().includes(search.toLowerCase()))
  ).slice(0, 100), [creators, currentUserId, memberIds, search]);

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await action(); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'That group action could not be completed.'); }
    finally { setBusy(false); }
  };

  const openQrCode = async () => {
    setShowActionsMenu(false);
    if (!inviteUrl && canAddMembers) {
      setInviteBusy(true);
      try {
        const invite = await createGroupInviteLink(chat.id);
        setInviteUrl(invite.inviteUrl);
        setInviteExpiry(invite.expiresAt);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'The group QR code could not be prepared.');
        return;
      } finally {
        setInviteBusy(false);
      }
    }
    setShowQrCode(true);
  };

  const openPermissions = async () => {
    setShowActionsMenu(false);
    setPermissionsBusy(true);
    setError('');
    try {
      const result = await getGroupChatPermissions(chat.id);
      setGroupPermissions(result.permissions);
      setCanEditInfo(isAdmin || result.permissions.editInfo === 'all');
      setCanAddMembers(isAdmin || result.permissions.addMembers === 'all');
      setShowPermissions(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Group permissions could not be loaded.');
    } finally {
      setPermissionsBusy(false);
    }
  };

  const savePermissions = async () => {
    setPermissionsBusy(true);
    setError('');
    try {
      const result = await updateGroupChatPermissions(chat.id, groupPermissions);
      setGroupPermissions(result.permissions);
      setCanEditInfo(isAdmin || result.permissions.editInfo === 'all');
      setCanAddMembers(isAdmin || result.permissions.addMembers === 'all');
      setShowPermissions(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Group permissions could not be saved.');
    } finally {
      setPermissionsBusy(false);
    }
  };

  const saveDetails = () => void run(async () => {
    let groupPhotoUrl = '';
    if (groupPhotoFile) {
      const croppedPhoto = await cropGroupPhoto(groupPhotoFile, photoZoom, photoOffsetX, photoOffsetY);
      const uploaded = await uploadMediaFile({ file: croppedPhoto, userId: currentUserId, fileName: `group-${chat.id}-photo.jpg`, metadata: { purpose: 'group-photo' } });
      if (!uploaded.downloadUrl) throw new Error('NEXORA did not return a saved group photo. Please try again.');
      groupPhotoUrl = uploaded.downloadUrl;
    }
    const next = await updateGroupChat(chat.id, name.trim(), description.trim(), groupPhotoUrl);
    setGroupPhotoFile(null);
    setPhotoZoom(1);
    setPhotoOffsetX(0);
    setPhotoOffsetY(0);
    onUpdated({ partnerName: next.name, partnerBio: next.description, groupPhotoUrl: next.groupPhotoUrl, partnerAvatar: next.groupPhotoUrl || chat.partnerAvatar });
    setEditing(false);
  });

  const addSelected = () => void run(async () => {
    await addGroupMembers(chat.id, selected);
    setSelected([]);
    setShowAddMembers(false);
  });

  const exportGroupChat = async () => {
    setShowActionsMenu(false);
    setExporting(true);
    setError('');
    try {
      const messages: Array<Record<string, unknown> & { id: string }> = [];
      let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
      const pageSize = 500;
      const maxMessages = 20000;
      while (messages.length <= maxMessages) {
        // Read one extra record as a sentinel so an archive with exactly 20,000
        // messages succeeds while larger archives fail with a clear limit message.
        const pageLimit = Math.min(pageSize, maxMessages + 1 - messages.length);
        const base = query(collection(db, 'chats', chat.id, 'messages'), orderBy('timestamp', 'asc'), limit(pageLimit));
        const pageQuery = cursor
          ? query(collection(db, 'chats', chat.id, 'messages'), orderBy('timestamp', 'asc'), startAfter(cursor), limit(pageLimit))
          : base;
        const page = await getDocs(pageQuery);
        page.docs.forEach(item => messages.push({ id: item.id, ...item.data() }));
        if (page.size < pageLimit) break;
        cursor = page.docs[page.docs.length - 1] || null;
      }
      if (messages.length > maxMessages) throw new Error('This chat has more than 20,000 messages. Please contact support for a complete archive.');
      
      const lines = messages.map(message => {
        const rawTime = message.timestamp;
        const date = rawTime && typeof rawTime === 'object' && 'toDate' in rawTime && typeof (rawTime as { toDate?: unknown }).toDate === 'function'
          ? (rawTime as { toDate: () => Date }).toDate().toISOString()
          : typeof rawTime === 'string' ? rawTime : '';
        const sender = typeof message.senderName === 'string' ? message.senderName : typeof message.senderId === 'string' ? message.senderId : 'Unknown sender';
        const body = typeof message.content === 'string' ? message.content : '';
        const attachment = message.mediaType === 'image' ? '[Image attachment]' : message.mediaType === 'video' ? '[Video attachment]' : message.voiceAudioUrl ? '[Voice note]' : message.fileName ? '[File: ' + String(message.fileName).slice(0, 160) + ']' : '';
        const safeBody = body.replace(/\r?\n/g, '\n');
        return '[' + date + '] ' + sender + ': ' + [safeBody, attachment].filter(Boolean).join(' ');
      });
      const content = (messages.length ? lines.join('\n') : 'No messages in this conversation.') + '\n';
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = (details?.name || chat.partnerName || 'nexora-group').replace(/[^a-z0-9-_]+/gi, '-').slice(0, 60) + '-chat.txt';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chat export could not be completed.');
    } finally {
      setExporting(false);
    }
  };

  const removeMember = (memberId: string) => {
    if (!window.confirm('Remove this member from the group?')) return;
    void run(() => removeGroupMember(chat.id, memberId));
  };

  const exitGroup = () => {
    if (!window.confirm('Leave this group? You will stop receiving its messages.')) return;
    void run(async () => { await leaveGroupChat(chat.id); onLeft(); onClose(); });
  };

  return <div className="fixed inset-0 z-[95] flex h-[100dvh] w-full flex-col overflow-hidden bg-[#070b14]" role="dialog" aria-modal="true" aria-labelledby="group-details-title">
    <section className="relative flex h-full w-full flex-col overflow-hidden bg-[#070b14]">
      <header className="sticky top-0 z-40 shrink-0 border-b border-white/[0.08] bg-[#090e19] px-4 pb-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        
        <div className="relative flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold text-violet-200">{showAllMembers ? <><button type="button" onClick={() => setShowAllMembers(false)} className="mr-1 rounded-full p-2 hover:bg-white/10" aria-label="Back to group details"><ChevronLeft className="h-5 w-5" /></button><Users className="h-4 w-4" /> All members</> : <><Users className="h-4 w-4" /> Group details</>}</span>
          <div className="relative flex items-center gap-2">
            {!showAllMembers && (inviteUrl || canAddMembers) && <button type="button" onClick={() => void openQrCode()} className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-200 hover:bg-white/10" aria-label="Open group QR code"><QrCode className="h-4 w-4" /></button>}
            {!showAllMembers && <button type="button" onClick={() => setShowActionsMenu(value => !value)} className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-200 hover:bg-white/10" aria-label="Group actions" aria-expanded={showActionsMenu}><MoreVertical className="h-4 w-4" /></button>}
            {showActionsMenu && <><button type="button" aria-label="Close group actions menu" onClick={() => setShowActionsMenu(false)} className="fixed inset-0 z-[100] cursor-default bg-transparent" /><div className="absolute right-0 top-12 z-[110] max-h-[min(70dvh,28rem)] w-[min(18rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-[#111827] p-1.5 shadow-2xl">
              {canEditInfo && <button type="button" onClick={() => { setEditing(true); setActiveTab('members'); setShowActionsMenu(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-white hover:bg-white/[0.06]"><Pencil className="h-4 w-4 text-violet-300" /> Edit group information</button>}
              {canAddMembers && <button type="button" onClick={() => { setShowAddMembers(true); setActiveTab('members'); setShowActionsMenu(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-white hover:bg-white/[0.06]"><UserPlus className="h-4 w-4 text-violet-300" /> Add members</button>}
              {isAdmin && <button type="button" onClick={() => void openPermissions()} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-white hover:bg-white/[0.06]"><ShieldCheck className="h-4 w-4 text-violet-300" /> Group permissions</button>}
              <button type="button" onClick={() => void exportGroupChat()} disabled={exporting} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-white hover:bg-white/[0.06] disabled:opacity-50"><Download className="h-4 w-4 text-violet-300" /> {exporting ? 'Preparing export…' : 'Export chat'}</button>
              {(inviteUrl || canAddMembers) && <button type="button" onClick={() => void openQrCode()} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-white hover:bg-white/[0.06]"><QrCode className="h-4 w-4 text-violet-300" /> Group invite QR</button>}
              {!isOwner && <button type="button" onClick={() => { setShowActionsMenu(false); exitGroup(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-rose-300 hover:bg-rose-500/10"><LogOut className="h-4 w-4" /> Leave group</button>}
            </div></>}
          </div>
        </div>
        {!showAllMembers && !showQrCode && <div className="relative mt-5 flex flex-col items-center gap-2 text-center">
          <button type="button" onClick={() => canEditInfo && setEditing(true)} aria-label="Change group photo" className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-violet-500/10 text-xl font-black text-violet-100">
            {(details?.groupPhotoUrl || chat.groupPhotoUrl || chat.partnerAvatar || chat.groupBanner) ? <img src={safeGroupImageSource(details?.groupPhotoUrl || chat.groupPhotoUrl || chat.partnerAvatar || chat.groupBanner)} alt="Group photo" className="h-full w-full object-cover" /> : (details?.name || chat.partnerName).trim().split(/\s+/).slice(0,2).map(part => part[0]).join('').toUpperCase()}
          </button>
          <div className="min-w-0 w-full">
            <h2 id="group-details-title" className="truncate text-xl font-black text-white">{details?.name || chat.partnerName}</h2>
            <p className="mt-1 text-xs text-zinc-400">{details?.membersCount ?? chat.membersCount ?? details?.members.length ?? 0} members · {details?.adminIds.length ?? chat.adminsCount ?? 1} admins</p>
          </div>

        </div>}
        {editing && !showAllMembers && !showQrCode && <div className="relative mt-4 space-y-2">
          <input value={name} onChange={event => setName(event.target.value)} maxLength={80} aria-label="Group name" className="nx-field w-full px-3 py-2 text-sm" placeholder="Group name" />
          <textarea value={description} onChange={event => setDescription(event.target.value)} maxLength={500} rows={2} aria-label="Group description" className="nx-field w-full px-3 py-2 text-xs" placeholder="Group description" />
          <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" className="sr-only" onChange={event => { const file = event.target.files?.[0]; if (file) { setGroupPhotoFile(file); setPhotoZoom(1); setPhotoOffsetX(0); setPhotoOffsetY(0); setShowPhotoEditor(true); } event.currentTarget.value = ''; }} /><button type="button" onClick={() => photoInputRef.current?.click()} className="flex w-full items-center gap-3 border-y border-white/[0.08] py-3 text-left text-xs text-zinc-200"><ImagePlus className="h-4 w-4 text-violet-300" /><span className="flex-1">Choose group photo</span><ChevronRight className="h-4 w-4 text-zinc-500" /></button>{groupPhotoPreview && <div className="flex items-center gap-3 py-2"><img src={safeGroupImageSource(cropPreviewUrl || groupPhotoPreview)} alt="Selected group photo" className="h-12 w-12 rounded-full object-cover" /><span className="flex-1 text-[11px] text-zinc-400">Photo preview ready</span><button type="button" onClick={() => { setGroupPhotoFile(null); setPhotoZoom(1); }} className="text-[11px] text-zinc-400">Remove</button></div>}
          <button type="button" disabled={busy || name.trim().length < 2} onClick={saveDetails} className="rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save changes'}</button>
        </div>}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-3">
        {showPermissions ? <section className="space-y-4">
          <div className="flex items-center gap-3"><button type="button" onClick={() => { setShowPermissions(false); setActiveTab('members'); }} className="rounded-xl p-2 text-zinc-300 hover:bg-white/10" aria-label="Back to group information"><ChevronLeft className="h-4 w-4" /></button><div><h3 className="text-base font-bold text-white">Group permissions</h3><p className="text-xs text-zinc-500">Choose what members can do.</p></div></div>
          <div className="space-y-3">
            {permissionOptions.map(({ key, label, help }) => <div key={key} className="rounded-2xl border border-white/10 bg-white/[0.025] p-3"><p className="text-sm font-semibold text-white">{label}</p><p className="mt-1 text-[11px] text-zinc-500">{help}</p><div className="mt-3 grid grid-cols-2 gap-2"><button type="button" onClick={() => setGroupPermissions(current => ({ ...current, [key]: 'all' }))} className={groupPermissions[key] === 'all' ? 'rounded-xl bg-violet-600 px-3 py-2 text-xs font-semibold text-white' : 'rounded-xl border border-white/10 px-3 py-2 text-xs text-zinc-300'}>All members</button><button type="button" onClick={() => setGroupPermissions(current => ({ ...current, [key]: 'admins' }))} className={groupPermissions[key] === 'admins' ? 'rounded-xl bg-violet-600 px-3 py-2 text-xs font-semibold text-white' : 'rounded-xl border border-white/10 px-3 py-2 text-xs text-zinc-300'}>Admins only</button></div></div>)}
          </div>
          <button type="button" onClick={() => void savePermissions()} disabled={permissionsBusy} className="w-full rounded-xl bg-violet-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{permissionsBusy ? 'Saving…' : 'Save permissions'}</button>
        </section> : <>
        {activeTab === 'members' && !showAllMembers && !showQrCode && <section className="mb-4 border-b border-white/[0.08] px-1 pb-4 pt-2" aria-labelledby="group-about-heading">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 id="group-about-heading" className="text-xs font-semibold tracking-wide text-zinc-200">About</h3>
            {canEditInfo && <button type="button" onClick={() => setEditing(true)} className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-violet-300 hover:bg-violet-500/10">{details?.description ? 'Edit' : 'Add description'}</button>}
          </div>
          <p className={descriptionExpanded ? 'whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-300' : 'line-clamp-3 whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-300'}>{details?.description || 'No group description yet.'}</p>
          {Boolean(details?.description && details.description.trim().length > 150) && <button type="button" aria-expanded={descriptionExpanded} onClick={() => setDescriptionExpanded(value => !value)} className="mt-2 text-xs font-semibold text-violet-300 hover:text-violet-200">{descriptionExpanded ? 'Show less' : 'Show more'}</button>}
        </section>}

        {activeTab === 'members' && !showAllMembers && !showQrCode && <section className="mb-3 grid grid-cols-3 gap-1.5">
          <button type="button" onClick={() => { const target = document.querySelector('[data-group-member-search]') as HTMLInputElement | null; target?.focus(); }} className="flex flex-col items-center gap-1.5 rounded-xl bg-white/[0.035] px-2 py-2.5 text-[11px] font-semibold text-zinc-200 hover:bg-white/[0.07]"><Search className="h-5 w-5" />Search</button>
          <button type="button" onClick={() => { if (inviteUrl && typeof navigator.share === 'function') void navigator.share({ title: details?.name || chat.partnerName, url: inviteUrl }).catch(() => undefined); else if (inviteUrl) void navigator.clipboard.writeText(inviteUrl); }} disabled={!inviteUrl} className="flex flex-col items-center gap-1.5 rounded-xl bg-white/[0.035] px-2 py-2.5 text-[11px] font-semibold text-zinc-200 hover:bg-white/[0.07] disabled:opacity-40"><Share2 className="h-5 w-5" />Share</button>
          <button type="button" onClick={() => void setInboxChatPreference(currentUserId, chat.id, { muted: !isMuted }).then(() => setIsMuted(!isMuted)).catch(cause => setError(cause instanceof Error ? cause.message : 'Mute setting could not be updated.'))} className="flex flex-col items-center gap-1.5 rounded-xl bg-white/[0.035] px-2 py-2.5 text-[11px] font-semibold text-zinc-200 hover:bg-white/[0.07]">{isMuted ? <BellOff className="h-5 w-5" /> : <Bell className="h-5 w-5" />}{isMuted ? 'Unmute' : 'Mute'}</button>
        </section>}
        {!showAllMembers && !showQrCode && <nav className="mb-3 grid grid-cols-3 border-b border-white/10" aria-label="Group information sections">
          {(['members', 'media', 'settings'] as const).map(tab => <button key={tab} type="button" onClick={() => { setActiveTab(tab); if (tab === 'settings' && isAdmin) void openPermissions(); }} className={activeTab === tab ? 'border-b-2 border-white px-2 py-3 text-xs font-bold capitalize text-white' : 'border-b-2 border-transparent px-2 py-3 text-xs font-semibold capitalize text-zinc-500 hover:text-zinc-200'}>{tab}</button>)}
        </nav>}
        {activeTab === 'media' && !showAllMembers && !showQrCode && <section className="space-y-4">
          <div className="flex items-center justify-between"><h3 className="text-sm font-bold text-white">Shared media and files</h3><span className="text-[10px] text-zinc-500">Paginated history</span></div>
          <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter shared group media">
            {([{ id: 'all', label: 'All' }, { id: 'photos', label: 'Photos' }, { id: 'videos', label: 'Videos' }, { id: 'audio', label: 'Audio' }, { id: 'files', label: 'Files' }] as const).map(filter => <button key={filter.id} type="button" onClick={() => setMediaFilter(filter.id)} aria-pressed={mediaFilter === filter.id} className={mediaFilter === filter.id ? 'shrink-0 rounded-full bg-white px-3 py-1.5 text-[10px] font-bold text-[#080b14]' : 'shrink-0 rounded-full border border-white/10 px-3 py-1.5 text-[10px] font-semibold text-zinc-300 hover:bg-white/5'}>{filter.label}</button>)}
          </div>
          <div className="space-y-2 border-b border-white/[0.08] pb-4"><div className="flex items-center justify-between"><h4 className="text-xs font-semibold text-zinc-200">Shared links</h4><span className="text-[10px] text-zinc-500">{sharedLinks.length}</span></div><input value={linkSearch} onChange={event => setLinkSearch(event.target.value)} placeholder="Search shared links" aria-label="Search shared links" className="nx-field w-full px-3 py-2 text-xs" />{sharedLinks.filter(link => link.url.toLowerCase().includes(linkSearch.trim().toLowerCase())).length ? <div className="space-y-1">{sharedLinks.filter(link => link.url.toLowerCase().includes(linkSearch.trim().toLowerCase())).map(link => <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer" className="block truncate border-b border-white/[0.045] px-1 py-2 text-[11px] text-violet-200 hover:text-white">{link.url}</a>)}</div> : <p className="py-3 text-center text-[11px] text-zinc-500">{linkSearch ? 'No matching links.' : 'No links shared in recent messages.'}</p>}</div>
          {mediaLoading ? <div className="py-10 text-center text-xs text-zinc-400"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />Loading shared media…</div> : mediaItems.filter(item => mediaFilter === 'all' || (mediaFilter === 'photos' && item.type === 'image') || (mediaFilter === 'videos' && item.type === 'video') || (mediaFilter === 'audio' && (item.type === 'voice' || item.type === 'audio')) || (mediaFilter === 'files' && !['image', 'video', 'voice', 'audio'].includes(item.type))).length ? <div className="grid grid-cols-3 gap-2">
            {mediaItems.filter(item => mediaFilter === 'all' || (mediaFilter === 'photos' && item.type === 'image') || (mediaFilter === 'videos' && item.type === 'video') || (mediaFilter === 'audio' && (item.type === 'voice' || item.type === 'audio')) || (mediaFilter === 'files' && !['image', 'video', 'voice', 'audio'].includes(item.type))).map(item => <div key={item.id} className="relative aspect-square overflow-hidden rounded-xl border border-white/10 bg-white/[0.04]">
              {item.url && item.type === 'image' ? <img src={safeGroupImageSource(item.url)} alt={item.fileName || 'Shared group image'} loading="lazy" className="h-full w-full object-cover" /> : item.url && item.type === 'video' ? <video src={safeGroupImageSource(item.url)} muted playsInline preload="metadata" className="h-full w-full object-cover" /> : item.url && (item.type === 'voice' || item.type === 'audio') ? <div className="flex h-full flex-col items-center justify-center gap-2 p-2"><div className="text-[10px] font-semibold text-zinc-300">{item.fileName || 'Voice note'}</div><audio controls preload="none" src={safeGroupImageSource(item.url)} className="w-full max-w-full" aria-label={item.fileName || 'Shared audio'} /></div> : <div className="flex h-full flex-col items-center justify-center gap-2 p-2 text-center text-zinc-400">{item.type === 'video' ? <Play className="h-6 w-6" /> : <FileText className="h-6 w-6" />}<span className="line-clamp-2 text-[10px]">{item.fileName || (item.type === 'voice' ? 'Voice note' : 'Shared file')}</span></div>}
            </div>)}
          </div> : <p className="rounded-xl border border-white/10 px-4 py-8 text-center text-xs text-zinc-500">{mediaItems.length ? `No ${mediaFilter} shared yet.` : 'No shared media yet.'}</p>}
          {hasMoreMedia && <button type="button" onClick={() => void loadOlderGroupMedia()} disabled={mediaLoadingMore || mediaLoading} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] text-xs font-semibold text-zinc-200 hover:bg-white/[0.07] disabled:opacity-50">{mediaLoadingMore ? <><Loader2 className="h-4 w-4 animate-spin" />Loading older media…</> : 'Load older shared media'}</button>}
        </section>}
        {activeTab === 'settings' && !isAdmin && !showAllMembers && !showQrCode && !showPermissions && <section className="space-y-3">
          <h3 className="text-sm font-bold text-white">Your group settings</h3>
          <button type="button" onClick={() => void setInboxChatPreference(currentUserId, chat.id, { muted: !isMuted }).then(() => setIsMuted(!isMuted)).catch(cause => setError(cause instanceof Error ? cause.message : 'Mute setting could not be updated.'))} className="flex w-full items-center justify-between rounded-xl border border-white/10 px-3 py-3 text-sm text-zinc-200">{isMuted ? 'Unmute notifications' : 'Mute notifications'}<span className="text-xs text-violet-300">{isMuted ? 'Muted' : 'On'}</span></button>
          <button type="button" onClick={exitGroup} className="flex w-full items-center justify-between rounded-xl border border-rose-400/15 px-3 py-3 text-sm text-rose-300">Leave group<LogOut className="h-4 w-4" /></button>
        </section>}
        {showQrCode && <section className="flex min-h-[55vh] flex-col items-center justify-center gap-4 text-center">
          <button type="button" onClick={() => setShowQrCode(false)} className="self-start inline-flex items-center gap-2 rounded-xl px-2 py-2 text-sm font-semibold text-zinc-300 hover:bg-white/[0.06]"><ChevronLeft className="h-4 w-4" /> Back to group information</button>
          <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-white/5">{(details?.groupPhotoUrl || chat.groupPhotoUrl || chat.partnerAvatar) ? <img src={safeGroupImageSource(details?.groupPhotoUrl || chat.groupPhotoUrl || chat.partnerAvatar)} alt="" className="h-full w-full object-cover" /> : <Users className="h-7 w-7 text-violet-200" />}</div>
          <h3 className="text-lg font-bold text-white">{details?.name || chat.partnerName}</h3>
          <p className="text-xs text-zinc-400">Scan this code to join the group</p>
          {inviteExpiry && <p className="text-[10px] text-zinc-500">Invite expires {new Date(inviteExpiry).toLocaleDateString()}</p>}
          {inviteUrl ? <div className="rounded-2xl bg-white p-4">{inviteQrDataUrl ? <img src={inviteQrDataUrl} alt="Group invitation QR code" className="h-56 w-56 max-w-full object-contain" /> : <div className="flex h-56 w-56 items-center justify-center text-xs text-zinc-500">Preparing QR code…</div>}</div> : <p className="rounded-xl border border-white/10 px-4 py-6 text-xs text-zinc-400">There is no active group invitation link yet.</p>}
          {inviteUrl && <div className="flex flex-wrap items-center justify-center gap-2"><button type="button" onClick={() => void navigator.clipboard.writeText(inviteUrl)} className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-bold text-white"><Copy className="h-4 w-4" /> Copy group link</button><button type="button" onClick={() => scanInputRef.current?.click()} disabled={scanBusy} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-xs font-semibold text-zinc-200"><Camera className="h-4 w-4" /> {scanBusy ? "Scanning…" : "Scan QR"}</button></div>}
          {inviteUrl && <input ref={scanInputRef} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Choose a group invitation QR code" onChange={event => void scanInviteQr(event.target.files?.[0])} />}
          {!inviteUrl && canAddMembers && <button type="button" disabled={inviteBusy} onClick={() => void openQrCode()} className="rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-bold text-white">{inviteBusy ? "Preparing…" : "Create invite link"}</button>}
          {isAdmin && <button type="button" disabled={inviteBusy} onClick={async () => { setInviteBusy(true); try { await revokeGroupInviteLinks(chat.id); setInviteUrl(''); setInviteExpiry(''); setShowQrCode(false); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not revoke invite link.'); } finally { setInviteBusy(false); } }} className="text-xs font-semibold text-rose-300">Reset invite link</button>}
        </section>}
        {activeTab === 'members' && !showAllMembers && !showQrCode && !inviteUrl && canAddMembers && <button type="button" disabled={inviteBusy} onClick={async () => { setInviteBusy(true); try { const invite = await createGroupInviteLink(chat.id); setInviteUrl(invite.inviteUrl); setInviteExpiry(invite.expiresAt); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create invite link.'); } finally { setInviteBusy(false); } }} className="mb-4 flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 text-sm font-semibold text-zinc-200"><span className="flex items-center gap-3"><Link2 className="h-4 w-4 text-violet-300" /> Create group invite link</span><ChevronRight className="h-4 w-4 text-zinc-500" /></button>}

        {activeTab === 'members' && !showQrCode && <div className="mb-3 flex items-center justify-between gap-3">
          <div><h3 className="text-sm font-bold text-white">{showAllMembers ? "All members" : "Members"}</h3><p className="text-[10px] text-zinc-500">Showing {details?.members.length || 0} of {details?.membersCount ?? details?.members.length ?? 0} members</p></div>
          {!showAllMembers && canAddMembers && <button type="button" onClick={() => setShowAddMembers(value => !value)} className="inline-flex items-center gap-1.5 rounded-xl border border-violet-300/20 bg-violet-500/10 px-3 py-2 text-[11px] font-semibold text-violet-200"><UserPlus className="h-3.5 w-3.5" /> Add people</button>}
        </div>}
        {activeTab === 'members' && !showAllMembers && showAddMembers && canAddMembers && <div className="mb-4 rounded-2xl border border-violet-300/15 bg-violet-500/[0.05] p-3">
          <div className="relative mb-2"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" /><input value={search} onChange={event => setSearch(event.target.value)} className="nx-field w-full py-2 pl-9 pr-3 text-xs" placeholder="Find people to add" /></div>
          <div className="max-h-36 space-y-1 overflow-y-auto">
            {candidates.map(user => <button type="button" key={user.id} onClick={() => setSelected(old => old.includes(user.id) ? old.filter(id => id !== user.id) : old.length < 100 ? [...old, user.id] : old)} className="flex w-full items-center gap-2 rounded-lg p-2 text-left hover:bg-white/5">
              <img src={safeGroupImageSource(user.avatar)} alt="" className="h-8 w-8 rounded-full bg-white/10 object-cover" />
              <span className="min-w-0 flex-1"><span className="block truncate text-xs text-white">{user.name}</span><span className="block truncate text-[10px] text-zinc-500">@{user.username}</span></span>
              <span className={selected.includes(user.id) ? 'text-violet-300' : 'text-zinc-600'}><Check className="h-4 w-4" /></span>
            </button>)}
            {candidates.length === 0 && <p className="py-3 text-center text-xs text-zinc-500">No other people found.</p>}
          </div>
          <div className="mt-2 flex items-center justify-between"><span className="text-[10px] text-zinc-400">{selected.length}/100 selected</span><button type="button" disabled={busy || !selected.length} onClick={addSelected} className="rounded-lg bg-violet-600 px-3 py-2 text-[11px] font-bold text-white disabled:opacity-40">Add to group</button></div>
        </div>}
        {activeTab === 'members' && !showQrCode && !loading && (details?.members.length || 0) > 0 && <div className="relative mb-2"><Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" /><input value={memberSearch} onChange={event => setMemberSearch(event.target.value)} data-group-member-search className="nx-field w-full py-2 pl-9 pr-3 text-xs" placeholder="Search all group members" aria-label="Search all group members" /></div>}
        {activeTab === 'members' && !showQrCode && searchingMembers && <p className="py-2 text-center text-[10px] text-violet-200">Searching all members…</p>}
        {activeTab === 'members' && !showQrCode && (loading ? <div className="flex items-center justify-center gap-2 py-10 text-xs text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" /> Loading members…</div> : <div className="space-y-1">
          {visibleMembers.map(member => <div key={member.id} className="flex items-center gap-3 border-b border-white/[0.045] px-1 py-2.5 hover:bg-white/[0.025]">
            <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full border border-white/10 bg-gradient-to-br from-violet-500/25 to-slate-700/60 text-[11px] font-bold text-white"><span className="flex h-full w-full items-center justify-center">{member.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "N"}</span>{member.avatar && <img src={safeGroupImageSource(member.avatar)} alt={member.name + " profile picture"} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={event => { event.currentTarget.style.display = "none"; }} className="absolute inset-0 h-full w-full object-cover" />}</div>
            <div className="min-w-0 flex-1"><div className="flex items-center gap-1.5"><button type="button" onClick={() => { onClose(); onViewProfile?.(member.id); }} className="truncate text-left text-xs font-semibold text-white hover:text-violet-200 focus-visible:outline-none focus-visible:underline">{member.name}</button>{member.isOwner && <Crown className="h-3 w-3 text-amber-300" />}{member.isAdmin && !member.isOwner && <ShieldCheck className="h-3 w-3 text-violet-300" />}{member.id === currentUserId && <span className="text-[9px] text-zinc-500">(you)</span>}</div><span className="text-[10px] text-zinc-500">@{member.username}</span></div>
            {isAdmin && member.id !== currentUserId && !member.isOwner && <div className="flex items-center gap-1">
              {isOwner && <button type="button" disabled={busy} onClick={() => void run(() => setGroupAdmin(chat.id, member.id, !member.isAdmin))} className="rounded-lg p-2 text-zinc-400 hover:bg-violet-500/10 hover:text-violet-200" title={member.isAdmin ? 'Remove admin' : 'Make admin'} aria-label={member.isAdmin ? 'Remove group admin' : 'Make group admin'}><ShieldCheck className="h-4 w-4" /></button>}
              {(!member.isAdmin || isOwner) && <button type="button" disabled={busy} onClick={() => removeMember(member.id)} className="rounded-lg p-2 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-300" title="Remove member" aria-label="Remove group member"><UserMinus className="h-4 w-4" /></button>}
            </div>}
          </div>)}
        </div>)}
        {activeTab === 'members' && !showQrCode && !showAllMembers && (details?.membersCount || 0) > (details?.members.length || 0) && <button type="button" onClick={() => setShowAllMembers(true)} className="mt-3 w-full rounded-xl border border-violet-300/15 bg-violet-500/[0.07] px-3 py-3 text-xs font-semibold text-violet-100 hover:bg-violet-500/[0.12]">View all {details?.membersCount || ''} members <span className="ml-1 text-violet-300">→</span></button>}
        {activeTab === 'members' && !showQrCode && showAllMembers && nextMemberCursor !== null && <button type="button" onClick={loadMoreMembers} disabled={loadingMoreMembers} className="mt-3 w-full rounded-xl border border-violet-300/15 bg-violet-500/[0.07] px-3 py-3 text-xs font-semibold text-violet-100 disabled:opacity-50">{loadingMoreMembers ? 'Loading…' : `Load next 15 · ${Math.max(0, (details?.membersCount || 0) - (details?.members.length || 0))} remaining`}</button>}
        </>}
        {error && <p role="alert" className="mt-3 rounded-xl border border-rose-400/15 bg-rose-500/[0.06] p-3 text-xs text-rose-200">{error}</p>}
      </div>
      {!showAllMembers && !showQrCode && <footer className="flex shrink-0 items-center justify-between border-t border-white/10 bg-[#090e19] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <span className="text-[10px] text-zinc-500">{isOwner ? 'You own this group' : isAdmin ? 'Group administrator' : 'Group member'}</span>
        {!isOwner && <button type="button" disabled={busy} onClick={exitGroup} className="inline-flex items-center gap-2 rounded-xl border border-rose-400/15 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/10 disabled:opacity-50"><LogOut className="h-3.5 w-3.5" /> Leave group</button>}
      </footer>}
    </section>
    {showPhotoEditor && groupPhotoPreview && <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/85 p-5" role="dialog" aria-modal="true" aria-label="Crop group photo"><div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#101725] p-4 shadow-2xl"><div className="mb-4 flex items-center justify-between"><div><h3 className="text-sm font-bold text-white">Adjust group photo</h3><p className="mt-1 text-[11px] text-zinc-400">Preview your square crop before saving.</p></div><button type="button" onClick={() => setShowPhotoEditor(false)} className="rounded-full p-2 text-zinc-400 hover:bg-white/10" aria-label="Close photo editor"><X className="h-4 w-4" /></button></div><div className="mx-auto aspect-square w-full max-w-[260px] overflow-hidden rounded-2xl border border-white/15 bg-black"><img src={safeGroupImageSource(cropPreviewUrl || groupPhotoPreview)} alt="Group photo crop preview" className="h-full w-full object-cover" /></div><div className="mt-4 space-y-3 text-xs text-zinc-300"><label className="block">Zoom<input type="range" min="1" max="3" step="0.05" value={photoZoom} onChange={event => setPhotoZoom(Number(event.target.value))} className="mt-2 w-full accent-violet-500" /></label><label className="block">Horizontal position<input type="range" min="-1" max="1" step="0.05" value={photoOffsetX} onChange={event => setPhotoOffsetX(Number(event.target.value))} className="mt-2 w-full accent-violet-500" /></label><label className="block">Vertical position<input type="range" min="-1" max="1" step="0.05" value={photoOffsetY} onChange={event => setPhotoOffsetY(Number(event.target.value))} className="mt-2 w-full accent-violet-500" /></label></div><div className="mt-4 flex gap-2"><button type="button" onClick={() => { setShowPhotoEditor(false); setGroupPhotoFile(null); setPhotoZoom(1); }} className="flex-1 rounded-xl border border-white/10 px-3 py-2.5 text-xs font-semibold text-zinc-300">Cancel</button><button type="button" onClick={() => setShowPhotoEditor(false)} className="flex-1 rounded-xl bg-violet-600 px-3 py-2.5 text-xs font-bold text-white">Use photo</button></div></div></div>}
  </div>;
}
