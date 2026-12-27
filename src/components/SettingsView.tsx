import React, { lazy, Suspense, useEffect, useState } from 'react';
import type { ConfirmationResult } from 'firebase/auth';
import { motion } from 'motion/react';
import { User, Lock, Bell, Palette, ShieldCheck, Link2, Info, Bug, Scale, ChevronRight, ArrowLeft, Signal, Search, X, SlidersHorizontal, Activity, MessageCircle, Accessibility, HelpCircle } from 'lucide-react';
import { User as UserType, ThemeMood } from '../types';
import { SettingsService } from '../services/firebase/settingsService';
import { ActivityService } from '../services/activityService';
import { SecurityNotificationService } from '../services/firebase/securityNotificationService';
import { AuthService } from '../services/firebase/authService';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';
import { isNativeRuntime } from '../lib/nativeRuntime';
import { readSoundPreferences, saveSoundPreferences, readGiftSoundVolume, saveGiftSoundVolume, playNexoraSound, playGiftArrivalSound, type SoundPreferences } from '../services/soundExperience';
import type { PersistedFeedTab } from '../services/discovery/feedPreferences';

const PrivacySettingsModal = lazy(() => import('./PrivacySettingsModal'));
const OriginAttributionInbox = lazy(() => import('./OriginAttributionInbox'));

interface SettingsViewProps {
  currentUser: UserType;
  theme: ThemeMood;
  setTheme: (theme: ThemeMood) => void;
  onUpdateProfile?: (updatedData: Partial<UserType>) => void;
  onOpenProfile?: () => void;
  initialSection?: 'home' | 'account' | 'privacy' | 'notifications' | 'appearance' | 'data' | 'feed' | 'security' | 'connected' | 'about' | 'beta' | 'origin' | 'activity' | 'messaging' | 'accessibility' | 'help';
}

export default function SettingsView({
  currentUser,
  theme,
  setTheme,
  onUpdateProfile,
  onOpenProfile,
  initialSection = 'home'
}: SettingsViewProps) {
  const [activeSection, setActiveSection] = useState<'home' | 'account' | 'privacy' | 'notifications' | 'appearance' | 'data' | 'feed' | 'security' | 'connected' | 'about' | 'beta' | 'origin' | 'activity' | 'messaging' | 'accessibility' | 'help'>(initialSection);
  const [settingsSearch, setSettingsSearch] = useState('');
  const [feedTab, setFeedTab] = useState<PersistedFeedTab>('posts');
  const [sensitiveContentFilter, setSensitiveContentFilter] = useState(true);
  const [recommendationsPersonalization, setRecommendationsPersonalization] = useState(true);
  const [fontSize, setFontSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [showPrivacyDetails, setShowPrivacyDetails] = useState(false);
  const [isPrivateAccount, setIsPrivateAccount] = useState(false);
  const [allowDms, setAllowDms] = useState(true);
  const [pushNotifications, setPushNotifications] = useState(true);
  const [emailDigests, setEmailDigests] = useState(false);
  const [sparksAlerts, setSparksAlerts] = useState(true);
  const [commentsAlerts, setCommentsAlerts] = useState(true);
  const [followsAlerts, setFollowsAlerts] = useState(true);
  const [securityAlerts, setSecurityAlerts] = useState(true);
  const [mutedChatIds, setMutedChatIds] = useState<string[]>([]);
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);
  const [activityEvents, setActivityEvents] = useState<ReturnType<typeof ActivityService.getUserActivityEvents>>([]);
  const [activityMetrics, setActivityMetrics] = useState<ReturnType<typeof ActivityService.getUserMetrics> | null>(null);
  const [savingSetting, setSavingSetting] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState('');
  const [settingsReady, setSettingsReady] = useState(false);
  const [settingsRetryKey, setSettingsRetryKey] = useState(0);
  const [soundPreferences, setSoundPreferences] = useState<SoundPreferences>(() => readSoundPreferences());
  const [giftSoundVolume, setGiftSoundVolume] = useState(() => readGiftSoundVolume());
  const [dataSaver, setDataSaver] = useState(() => {
    try { return window.localStorage.getItem('nexora-data-saver') === 'true'; }
    catch { return false; }
  });
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [sessionRevokeError, setSessionRevokeError] = useState('');
  const [linkedProviders, setLinkedProviders] = useState<string[]>(() => AuthService.getLinkedProviders());
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [linkedAccountMessage, setLinkedAccountMessage] = useState('');
  const [linkedAccountError, setLinkedAccountError] = useState('');
  const [securityEmail, setSecurityEmail] = useState('');
  const [securityPassword, setSecurityPassword] = useState('');
  const [securityPhone, setSecurityPhone] = useState('');
  const [securityOtp, setSecurityOtp] = useState('');
  const [phoneLinkConfirmation, setPhoneLinkConfirmation] = useState<ConfirmationResult | null>(null);
  const [linkingEmail, setLinkingEmail] = useState(false);
  const [sendingPhoneCode, setSendingPhoneCode] = useState(false);
  const [confirmingPhone, setConfirmingPhone] = useState(false);
  const [canIssueBetaInvite, setCanIssueBetaInvite] = useState(false);
  const [creatingBetaInvite, setCreatingBetaInvite] = useState(false);
  const [betaInviteLink, setBetaInviteLink] = useState('');
  const [betaInviteError, setBetaInviteError] = useState('');

  // Keep deep-linked settings sections in sync when the parent changes the requested section.
  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    const handleOpenSettingsSection = (event: Event) => {
      const section = (event as CustomEvent<{ section?: string }>).detail?.section;
      if (section && ['home', 'account', 'privacy', 'notifications', 'appearance', 'data', 'feed', 'security', 'connected', 'about', 'beta', 'origin', 'activity', 'messaging', 'accessibility', 'help'].includes(section)) {
        setActiveSection(section as typeof activeSection);
      }
    };
    window.addEventListener('nexora-open-settings', handleOpenSettingsSection);
    return () => window.removeEventListener('nexora-open-settings', handleOpenSettingsSection);
  }, []);

  useEffect(() => {
    if (activeSection !== 'activity') return;
    setActivityEvents(ActivityService.getUserActivityEvents(currentUser.id));
    setActivityMetrics(ActivityService.getUserMetrics(currentUser.id));
  }, [activeSection, currentUser.id]);

  useEffect(() => {
    let active = true;
    setSettingsReady(false);
    setSettingsError('');
    SettingsService.getSettings(currentUser.id).then(settings => {
      if (!active) return;
      setIsPrivateAccount(settings.privacy.isPrivateAccount);
      setAllowDms(settings.privacy.allowDms);
      setPushNotifications(settings.notifications.pushEnabled);
      setEmailDigests(settings.notifications.emailDigests);
      setSparksAlerts(settings.notifications.sparksAlerts);
      setCommentsAlerts(settings.notifications.commentsAlerts);
      setFollowsAlerts(settings.notifications.followsAlerts);
      setSecurityAlerts(settings.notifications.securityAlerts);
      setFeedTab(settings.feed.tab);
      setSensitiveContentFilter(settings.content.sensitiveContentFilter);
      setRecommendationsPersonalization(settings.privacy.recommendationsPersonalization);
      setFontSize(settings.appearance.fontSize as 'sm' | 'md' | 'lg');
      setReducedMotion(settings.appearance.reducedMotion);
      setMutedChatIds(settings.messaging.mutedChatIds);
      setBlockedUserIds(settings.messaging.blockedUserIds);
      setSettingsReady(true);
    }).catch(() => {
      if (active) {
        setSettingsError('Could not restore your saved settings. Your existing preferences have not been changed. Reconnect and retry to load them.');
        // Do not allow edits against defaults when the canonical settings and
        // last confirmed local snapshot are both unavailable.
        setSettingsReady(false);
      }
    });
    setLinkedProviders(AuthService.getLinkedProviders());
    return () => { active = false; };
  }, [currentUser.id, settingsRetryKey]);

  useEffect(() => {
    let active = true;
    const firebaseUser = AuthService.getCurrentUser();
    if (!firebaseUser) {
      setCanIssueBetaInvite(false);
      return () => { active = false; };
    }
    firebaseUser.getIdTokenResult(true).then(token => {
      const role = token.claims.role;
      if (active) setCanIssueBetaInvite(token.claims.admin === true || token.claims.founder === true || role === 'admin' || role === 'founder');
    }).catch(() => { if (active) setCanIssueBetaInvite(false); });
    return () => { active = false; };
  }, [currentUser.id]);

  const generateBetaInviteLink = async () => {
    if (creatingBetaInvite || !canIssueBetaInvite) return;
    setCreatingBetaInvite(true);
    setBetaInviteError('');
    setBetaInviteLink('');
    try {
      const createInvite = httpsCallable<{}, { inviteUrl: string; maxClaims: number }>(functions, 'createBetaInviteLink');
      const result = await createInvite({});
      setBetaInviteLink(result.data.inviteUrl);
    } catch (error) {
      setBetaInviteError(error instanceof Error ? error.message : 'The beta invitation link could not be created.');
    } finally {
      setCreatingBetaInvite(false);
    }
  };

  const copyBetaInviteLink = async () => {
    if (!betaInviteLink) return;
    try {
      await navigator.clipboard.writeText(betaInviteLink);
      setLinkedAccountMessage('The 300-person beta invitation link has been copied.');
    } catch {
      setBetaInviteError('Copy was blocked by this browser. Select and copy the link manually.');
    }
  };

  const saveSetting = async (key: string, save: () => Promise<void>) => {
    if (!settingsReady || savingSetting) return;
    setSavingSetting(key);
    setSettingsError('');
    try { await save(); }
    catch {
      setSettingsError('Could not save this change. Check your connection and try again.');
      try {
        const latest = await SettingsService.getSettings(currentUser.id);
        setIsPrivateAccount(latest.privacy.isPrivateAccount);
        setAllowDms(latest.privacy.allowDms);
        setPushNotifications(latest.notifications.pushEnabled);
        setEmailDigests(latest.notifications.emailDigests);
        setSparksAlerts(latest.notifications.sparksAlerts);
        setCommentsAlerts(latest.notifications.commentsAlerts);
        setFollowsAlerts(latest.notifications.followsAlerts);
        setSecurityAlerts(latest.notifications.securityAlerts);
        setFeedTab(latest.feed.tab);
        setSensitiveContentFilter(latest.content.sensitiveContentFilter);
        setRecommendationsPersonalization(latest.privacy.recommendationsPersonalization);
        setFontSize(latest.appearance.fontSize as 'sm' | 'md' | 'lg');
        setReducedMotion(latest.appearance.reducedMotion);
        setMutedChatIds(latest.messaging.mutedChatIds);
        setBlockedUserIds(latest.messaging.blockedUserIds);
      } catch { /* Keep the last known values and show the save error. */ }
    } finally { setSavingSetting(null); }
  };

  const togglePrivacy = (key: 'isPrivateAccount' | 'allowDms', value: boolean) => {
    if (key === 'isPrivateAccount') setIsPrivateAccount(value); else setAllowDms(value);
    void saveSetting(key, () => SettingsService.updatePrivacy(currentUser.id, { [key]: value }));
  };

  const revokeAllSessions = async () => {
    if (revokingSessions) return;
    const confirmed = typeof window !== 'undefined'
      && window.confirm('Sign out of all devices? This device will also sign out, and you’ll need to sign in again everywhere.');
    if (!confirmed) return;
    setRevokingSessions(true);
    setSessionRevokeError('');
    try {
      await AuthService.revokeAllSessions();
    } catch (error) {
      setSessionRevokeError(error instanceof Error ? error.message : 'Couldn’t sign out of your other devices. Please try again.');
      setRevokingSessions(false);
    }
  };

  const connectGoogleAccount = async () => {
    if (linkingGoogle) return;
    setLinkingGoogle(true);
    setLinkedAccountError('');
    setLinkedAccountMessage('');
    try {
      const providers = await AuthService.linkGoogleAccount();
      setLinkedProviders(providers);
      setLinkedAccountMessage('Google is now connected to this NEXORA account.');
    } catch (error) {
      setLinkedAccountError(error instanceof Error ? error.message : 'Google could not be connected. Try again.');
    } finally {
      setLinkingGoogle(false);
    }
  };

  const connectEmailAccount = async () => {
    if (linkingEmail) return;
    setLinkingEmail(true);
    setLinkedAccountError('');
    setLinkedAccountMessage('');
    try {
      await AuthService.linkEmailAccount(securityEmail, securityPassword);
      try { await SecurityNotificationService.notifySecurityEvent(currentUser.id, currentUser.email || securityEmail, currentUser.name || currentUser.username, 'EMAIL_LINKED'); }
      catch { console.warn('Email connection succeeded; its account notification could not be delivered.'); }
      setLinkedProviders(AuthService.getLinkedProviders());
      setSecurityEmail('');
      setSecurityPassword('');
      setLinkedAccountMessage('Email connected to this account. Check your inbox to verify it.');
    } catch (error) {
      setLinkedAccountError(error instanceof Error ? error.message : 'Email could not be connected. Please try again.');
    } finally {
      setLinkingEmail(false);
    }
  };

  const sendPhoneLinkCode = async () => {
    if (sendingPhoneCode) return;
    setSendingPhoneCode(true);
    setLinkedAccountError('');
    setLinkedAccountMessage('');
    try {
      const verifier = AuthService.initRecaptchaVerifier('nexora-phone-link-recaptcha');
      const confirmation = await AuthService.sendPhoneLinkCode(securityPhone, verifier);
      setPhoneLinkConfirmation(confirmation);
      setLinkedAccountMessage('Verification code sent. Enter the code to connect this phone to your current account.');
    } catch (error) {
      setLinkedAccountError(error instanceof Error ? error.message : 'A verification code could not be sent.');
    } finally {
      setSendingPhoneCode(false);
    }
  };

  const confirmPhoneLinkCode = async () => {
    if (!phoneLinkConfirmation || confirmingPhone) return;
    setConfirmingPhone(true);
    setLinkedAccountError('');
    setLinkedAccountMessage('');
    try {
      await AuthService.confirmPhoneLink(phoneLinkConfirmation, securityOtp);
      try { await SecurityNotificationService.notifySecurityEvent(currentUser.id, currentUser.email || '', currentUser.name || currentUser.username, 'PHONE_LINKED'); }
      catch { console.warn('Phone verification succeeded; its account notification could not be delivered.'); }
      setLinkedProviders(AuthService.getLinkedProviders());
      setPhoneLinkConfirmation(null);
      setSecurityOtp('');
      setSecurityPhone('');
      setLinkedAccountMessage('Your phone number is now verified and connected to this same NEXORA account.');
    } catch (error) {
      setLinkedAccountError(error instanceof Error ? error.message : 'Phone verification could not be completed.');
    } finally {
      setConfirmingPhone(false);
    }
  };

  const updateSoundPreference = (key: keyof SoundPreferences, value: boolean) => {
    setSoundPreferences(previous => {
      const next = { ...previous, [key]: value };
      saveSoundPreferences(next);
      return next;
    });
  };

  const toggleNotification = async (key: 'pushEnabled' | 'emailDigests', value: boolean) => {
    if (key === 'pushEnabled' && value) {
      if (isNativeRuntime()) {
        setSettingsError('Push alerts are not available in this installed app build yet. Native Android push setup is still required.');
        return;
      }
      if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
        setSettingsError('This browser does not support NEXORA push notifications.');
        return;
      }
      let permission = window.Notification.permission;
      if (permission !== 'granted') {
        try {
          permission = await window.Notification.requestPermission();
        } catch {
          setSettingsError('NEXORA could not request notification permission. Check your browser settings and try again.');
          return;
        }
      }
      if (permission !== 'granted') {
        setSettingsError('Allow NEXORA notifications in your browser settings, then try again.');
        return;
      }
      try {
        const { PushNotificationService } = await import('../services/firebase/pushNotificationService');
        const token = await PushNotificationService.init();
        if (!token) {
          setSettingsError('Push registration could not finish on this device. Check the NEXORA push configuration and try again.');
          return;
        }
      } catch {
        setSettingsError('Push registration could not finish on this device. Please try again.');
        return;
      }
    }
    if (key === 'pushEnabled' && !value) {
      try {
        const { PushNotificationService } = await import('../services/firebase/pushNotificationService');
        await PushNotificationService.unregister();
      } catch {
        setSettingsError('This device could not be removed from push delivery. Please retry.');
        return;
      }
    }
    if (key === 'pushEnabled') setPushNotifications(value); else setEmailDigests(value);
    void saveSetting(key, () => SettingsService.updateNotifications(currentUser.id, { [key]: value }));
  };

  const sections = [
    { id: 'account', label: 'Account', icon: User, desc: 'Profile details & account identity' },
    { id: 'activity', label: 'Your activity', icon: Activity, desc: 'Your contributions and recent activity' },
    { id: 'messaging', label: 'Messaging', icon: MessageCircle, desc: 'Muted conversations and blocked accounts' },
    { id: 'accessibility', label: 'Accessibility', icon: Accessibility, desc: 'Reading comfort and motion preferences' },
    { id: 'help', label: 'Help & support', icon: HelpCircle, desc: 'Get help, report a problem and stay safe' },
    { id: 'privacy', label: 'Privacy', icon: Lock, desc: 'Public visibility & permissions' },
    { id: 'notifications', label: 'Notifications', icon: Bell, desc: 'Push alerts & email summaries' },
    { id: 'appearance', label: 'Appearance', icon: Palette, desc: 'Theme, contrast & font sizing' },
    { id: 'data', label: 'Data & media', icon: Signal, desc: 'Video quality and data usage' },
    { id: 'feed', label: 'Feed & content', icon: SlidersHorizontal, desc: 'Your feed, recommendations and content filters' },
    { id: 'security', label: 'Security', icon: ShieldCheck, desc: 'Sign-in checks and devices' },
    { id: 'connected', label: 'Connected Accounts', icon: Link2, desc: 'Connected apps' },
    { id: 'about', label: 'About Nexora', icon: Info, desc: 'Platform version & legal info' },
    { id: 'beta', label: 'Beta feedback', icon: Bug, desc: 'Report issues with useful context' },
    { id: 'origin', label: 'NEXORA Origin', icon: Scale, desc: 'Attribution, corrections & disputes' }
  ];

  const settingsGroups = [
    { title: 'Account & connections', ids: ['account', 'connected'] },
    { title: 'Your activity & conversations', ids: ['activity', 'messaging'] },
    { title: 'Accessibility & support', ids: ['accessibility', 'help'] },
    { title: 'Privacy & safety', ids: ['privacy', 'security'] },
    { title: 'Your NEXORA experience', ids: ['notifications', 'appearance', 'feed', 'data'] },
    { title: 'Creator & platform', ids: ['origin', 'beta', 'about'] },
  ];
  const normalizedSettingsSearch = settingsSearch.trim().toLowerCase();
  const visibleSettingsGroups = settingsGroups.map(group => ({
    ...group,
    sections: sections.filter(section => group.ids.includes(section.id)
      && (!normalizedSettingsSearch || `${section.label} ${section.desc} ${group.title}`.toLowerCase().includes(normalizedSettingsSearch))),
  })).filter(group => group.sections.length > 0);

  return (
    <div className="nx-settings-shell w-full max-w-none mx-0 px-0 pb-28 sm:pb-12 text-left">
      <header className="mb-5 px-4 pt-2 sm:px-6">
        {activeSection === 'home' ? (
          <>
            <p className="text-[10px] font-semibold tracking-[0.24em] text-violet-300/75 uppercase">NEXORA</p>
            <h1 className="mt-1 text-[26px] font-semibold tracking-tight text-white">Settings</h1>
            <p className="mt-1 text-sm text-zinc-400">Make NEXORA feel right for you.</p>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setActiveSection('home')} className="mb-4 inline-flex items-center gap-2 text-xs font-medium text-zinc-400 transition hover:text-white">
              <ArrowLeft className="h-4 w-4" /> All settings
            </button>
            <h1 className="text-2xl font-semibold tracking-tight text-white">{sections.find(section => section.id === activeSection)?.label || 'Settings'}</h1>
            <p className="mt-1 text-sm text-zinc-400">{sections.find(section => section.id === activeSection)?.desc}</p>
          </>
        )}
      </header>

      {activeSection === 'home' ? (
        <div className="space-y-6">
          <button type="button" onClick={() => onOpenProfile?.()} className="group flex w-full items-center gap-4 border-y border-white/[0.07] bg-white/[0.015] px-4 py-4 text-left transition hover:bg-white/[0.035] sm:px-6">
            <img src={currentUser.avatar || '/nexora-mark.png'} alt="" className="h-12 w-12 rounded-full object-cover ring-1 ring-white/10" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-white">{currentUser.name}</span>
              <span className="mt-0.5 block truncate text-xs text-zinc-400">@{currentUser.username}</span>
              <span className="mt-2 block text-[11px] font-medium text-violet-300">Edit profile</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-violet-300" />
          </button>

          <label className="mx-4 flex items-center gap-3 border-b border-white/[0.10] bg-transparent px-1 py-3.5 transition focus-within:border-violet-400/35 sm:mx-6">
            <Search className="h-4 w-4 shrink-0 text-zinc-500" />
            <input
              type="search"
              value={settingsSearch}
              onChange={event => setSettingsSearch(event.target.value)}
              placeholder="Search settings"
              aria-label="Search settings"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-white outline-none placeholder:text-zinc-600"
            />
            {settingsSearch && (
              <button type="button" onClick={() => setSettingsSearch('')} aria-label="Clear settings search" className="rounded-full p-1 text-zinc-500 transition hover:bg-white/5 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            )}
          </label>

          {visibleSettingsGroups.length > 0 ? visibleSettingsGroups.map(group => (
            <section key={group.title} className="space-y-0">
              <h2 className="px-4 pb-2 pt-5 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500 sm:px-6">{group.title}</h2>
              <div className="w-full divide-y divide-white/[0.07] border-y border-white/[0.07] bg-transparent">
                {group.sections.map(section => {
                  const Icon = section.icon;
                  return (
                    <button key={section.id} type="button" onClick={() => { setActiveSection(section.id as typeof activeSection); setSettingsSearch(''); }} className="group flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition hover:bg-white/[0.035] active:bg-white/[0.06] sm:px-6">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition group-hover:text-violet-200">
                        <Icon className="h-[17px] w-[17px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-medium text-zinc-100">{section.label}</span>
                        <span className="mt-0.5 block text-[11px] text-zinc-500">{section.desc}</span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-600 transition group-hover:translate-x-0.5 group-hover:text-violet-300" />
                    </button>
                  );
                })}
              </div>
            </section>
          )) : (
            <div className="mx-4 border-y border-white/[0.07] px-5 py-8 text-center sm:mx-6">
              <Search className="mx-auto h-5 w-5 text-zinc-600" />
              <p className="mt-3 text-sm font-medium text-zinc-200">No settings found</p>
              <p className="mt-1 text-xs text-zinc-500">Try another word or browse all settings.</p>
              <button type="button" onClick={() => setSettingsSearch('')} className="mt-4 text-xs font-semibold text-violet-300 hover:text-violet-200">Show all settings</button>
            </div>
          )}
          <p className="px-4 pt-5 text-center text-[10px] tracking-wide text-zinc-600 sm:px-6">NEXORA · Your space, your choices</p>
        </div>
      ) : (
        <motion.div initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="w-full space-y-6">
          {activeSection === 'activity' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-white">Your NEXORA activity</h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">A view of contribution and reputation events recorded by this device. This local history may not include activity from other devices.</p>
              </div>
              <div className="grid grid-cols-2 gap-px overflow-hidden border-y border-white/[0.08] bg-white/[0.08]">
                <div className="bg-[#080D17] px-4 py-4">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-500">Contributions</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums text-white">{activityMetrics?.contributions ?? currentUser.contributions ?? 0}</p>
                </div>
                <div className="bg-[#080D17] px-4 py-4">
                  <p className="text-[10px] uppercase tracking-wider text-zinc-500">Reputation</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums text-white">{activityMetrics?.reputationPoints ?? currentUser.reputationPoints ?? 0}</p>
                </div>
              </div>
              <div className="border-y border-white/[0.08]">
                <div className="px-4 py-3 sm:px-6">
                  <p className="text-xs font-semibold text-white">Recent activity</p>
                </div>
                {activityEvents.length ? activityEvents.slice().sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 30).map(event => (
                  <div key={event.id} className="flex items-center justify-between gap-4 border-t border-white/[0.06] px-4 py-3 sm:px-6">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-zinc-200">{event.type.replace(/_/g, ' ').replace(/^./, value => value.toUpperCase())}</p>
                      <p className="mt-1 text-[10px] text-zinc-500">{new Date(event.timestamp).toLocaleString()}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      {event.contributionDelta !== 0 && <p className="text-[10px] font-medium text-violet-200">+{event.contributionDelta} contributions</p>}
                      {event.reputationDelta !== 0 && <p className="mt-0.5 text-[10px] font-medium text-emerald-300">+{event.reputationDelta} reputation</p>}
                      {event.contributionDelta === 0 && event.reputationDelta === 0 && <p className="text-[10px] text-zinc-500">Recorded</p>}
                    </div>
                  </div>
                )) : (
                  <p className="border-t border-white/[0.06] px-4 py-6 text-center text-xs text-zinc-500">No local activity events are available yet.</p>
                )}
              </div>
            </div>
          )}

          {activeSection === 'messaging' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-white">Messaging preferences</h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">Manage conversations you have muted and accounts you have blocked. Changes are saved to your NEXORA account.</p>
              </div>
              <div className="border-y border-white/[0.08]">
                <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
                  <div>
                    <p className="text-xs font-semibold text-white">Muted conversations</p>
                    <p className="mt-1 text-[10px] text-zinc-500">{mutedChatIds.length} muted</p>
                  </div>
                  {mutedChatIds.length > 0 && (
                    <button type="button" disabled={!settingsReady || savingSetting !== null} onClick={() => {
                      const previous = mutedChatIds;
                      setMutedChatIds([]);
                      void saveSetting('muted conversations', async () => {
                        try { await SettingsService.updateMessagingPreferences(currentUser.id, { mutedChatIds: [] }); }
                        catch (error) { setMutedChatIds(previous); throw error; }
                      });
                    }} className="text-[11px] font-semibold text-violet-300 disabled:opacity-40">Unmute all</button>
                  )}
                </div>
                {mutedChatIds.length ? mutedChatIds.map(chatId => (
                  <div key={chatId} className="flex items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-3 sm:px-6">
                    <div className="min-w-0"><p className="text-xs text-zinc-200">Conversation</p><p className="mt-1 truncate text-[10px] text-zinc-500">{chatId}</p></div>
                    <button type="button" disabled={!settingsReady || savingSetting !== null} onClick={() => {
                      const next = mutedChatIds.filter(id => id !== chatId);
                      const previous = mutedChatIds;
                      setMutedChatIds(next);
                      void saveSetting('conversation mute', async () => {
                        try { await SettingsService.updateMessagingPreferences(currentUser.id, { mutedChatIds: next }); }
                        catch (error) { setMutedChatIds(previous); throw error; }
                      });
                    }} className="shrink-0 text-[11px] font-semibold text-violet-300 disabled:opacity-40">Unmute</button>
                  </div>
                )) : <p className="border-t border-white/[0.06] px-4 py-4 text-xs text-zinc-500">No muted conversations.</p>}
              </div>
              <div className="border-y border-white/[0.08]">
                <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
                  <div>
                    <p className="text-xs font-semibold text-white">Blocked accounts</p>
                    <p className="mt-1 text-[10px] text-zinc-500">{blockedUserIds.length} blocked</p>
                  </div>
                </div>
                {blockedUserIds.length ? blockedUserIds.map(userId => (
                  <div key={userId} className="flex items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-3 sm:px-6">
                    <div className="min-w-0"><p className="text-xs text-zinc-200">Blocked account</p><p className="mt-1 truncate text-[10px] text-zinc-500">{userId}</p></div>
                    <button type="button" disabled={!settingsReady || savingSetting !== null} onClick={() => {
                      const previous = blockedUserIds;
                      setBlockedUserIds(previous.filter(id => id !== userId));
                      void saveSetting('unblock account', async () => {
                        try { await SettingsService.setBlockedUser(currentUser.id, userId, false); }
                        catch (error) { setBlockedUserIds(previous); throw error; }
                      });
                    }} className="shrink-0 text-[11px] font-semibold text-violet-300 disabled:opacity-40">Unblock</button>
                  </div>
                )) : <p className="border-t border-white/[0.06] px-4 py-4 text-xs text-zinc-500">No blocked accounts.</p>}
              </div>
              <p className="px-4 text-[10px] leading-relaxed text-zinc-500">Account IDs are shown because the saved preferences currently store IDs rather than display names. Unblocking also updates NEXORA’s feed block list so the two controls stay in sync.</p>
            </div>
          )}

          {activeSection === 'accessibility' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-white">Accessibility</h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">Adjust reading comfort and reduce decorative motion where supported. Preferences are saved to your account.</p>
              </div>
              <div className="space-y-3 border-t border-white/[0.07] pt-4">
                <div><p className="text-[13px] font-medium text-white">Reading size</p><p className="mt-1 text-xs text-zinc-400">Choose a comfortable text size where supported.</p></div>
                <div className="grid grid-cols-3 gap-2">
                  {([{ id: 'sm', label: 'Small' }, { id: 'md', label: 'Default' }, { id: 'lg', label: 'Large' }] as const).map(option => (
                    <button key={option.id} type="button" disabled={!settingsReady || savingSetting !== null} aria-pressed={fontSize === option.id}
                      onClick={() => { const previous = fontSize; setFontSize(option.id); void saveSetting('reading size', async () => { try { await SettingsService.updateAppearance(currentUser.id, { fontSize: option.id }); } catch (error) { setFontSize(previous); throw error; } }); }}
                      className={'rounded-xl border px-3 py-2.5 text-xs transition disabled:opacity-50 ' + (fontSize === option.id ? 'border-violet-400/40 bg-violet-500/15 text-violet-100' : 'border-white/[0.07] bg-white/[0.025] text-zinc-400')}>
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-4 rounded-xl border border-white/[0.07] bg-white/[0.025] p-4">
                <div><p className="text-[13px] font-medium text-white">Reduce motion</p><p className="mt-1 text-xs text-zinc-400">Reduce decorative movement where supported.</p></div>
                <button type="button" disabled={!settingsReady || savingSetting !== null} aria-label="Reduce motion" aria-pressed={reducedMotion}
                  onClick={() => { const previous = reducedMotion; const next = !previous; setReducedMotion(next); void saveSetting('reduced motion', async () => { try { await SettingsService.updateAppearance(currentUser.id, { reducedMotion: next }); } catch (error) { setReducedMotion(previous); throw error; } }); }}
                  className={'h-6 w-11 shrink-0 rounded-full p-1 transition-colors disabled:opacity-50 ' + (reducedMotion ? 'bg-violet-600' : 'bg-zinc-700')}>
                  <span className={'block h-4 w-4 rounded-full bg-white transition-transform ' + (reducedMotion ? 'translate-x-5' : 'translate-x-0')} />
                </button>
              </div>

            </div>
          )}

          {activeSection === 'help' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-white">How can we help?</h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">Find the right place to get support without leaving your NEXORA settings.</p>
              </div>
              <div className="divide-y divide-white/[0.07] border-y border-white/[0.08]">
                <button type="button" onClick={() => setActiveSection('beta')} className="flex w-full items-center gap-3 px-4 py-4 text-left transition hover:bg-white/[0.035] sm:px-6">
                  <Bug className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-white">Report a problem</span><span className="mt-1 block text-[10px] text-zinc-500">Send a useful bug report with steps and device context</span></span>
                  <ChevronRight className="h-4 w-4 text-zinc-500" />
                </button>
                <button type="button" onClick={() => setActiveSection('privacy')} className="flex w-full items-center gap-3 px-4 py-4 text-left transition hover:bg-white/[0.035] sm:px-6">
                  <Lock className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-white">Privacy and safety</span><span className="mt-1 block text-[10px] text-zinc-500">Review who can reach you and how your profile is seen</span></span>
                  <ChevronRight className="h-4 w-4 text-zinc-500" />
                </button>
                <button type="button" onClick={() => setActiveSection('security')} className="flex w-full items-center gap-3 px-4 py-4 text-left transition hover:bg-white/[0.035] sm:px-6">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-zinc-400" />
                  <span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-white">Account security</span><span className="mt-1 block text-[10px] text-zinc-500">Protect your sign-in and review session controls</span></span>
                  <ChevronRight className="h-4 w-4 text-zinc-500" />
                </button>
              </div>
              <p className="px-4 text-[10px] leading-relaxed text-zinc-500">For impersonation, harmful content or account abuse, use the Report and Block actions on the relevant profile or post. NEXORA does not display a support response-time promise here.</p>
            </div>
          )}

          {activeSection === 'origin' && (
            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-bold text-white">NEXORA Origin</h3>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">Review recorded remix attribution, request corrections, respond to creator requests, and follow disputes. Staff review access is enforced by the server.</p>
              </div>
              <Suspense fallback={<p role="status" className="text-xs text-zinc-500">Loading Origin attribution tools…</p>}>
                <OriginAttributionInbox />
              </Suspense>
            </div>
          )}

          {activeSection === 'account' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-bold text-white">Your account</h3>
                <p className="mt-1 text-xs text-zinc-400">Your profile details and the information people see on NEXORA.</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex items-center gap-3">
                  <img src={currentUser.avatar || '/nexora-mark.png'} alt="" className="h-12 w-12 rounded-full object-cover" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{currentUser.name}</p>
                    <p className="truncate text-xs text-violet-300">@{currentUser.username}</p>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div><p className="text-zinc-500">Email</p><p className="mt-1 break-all text-zinc-200">{currentUser.email || 'Not added'}</p></div>
                  <div><p className="text-zinc-500">Profile</p><p className="mt-1 text-zinc-200">Name, photo, bio and links</p></div>
                </div>
              </div>
              <button type="button" onClick={() => onOpenProfile?.()}
                className="w-full rounded-xl bg-violet-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-violet-500">
                Edit profile
              </button>
              <p className="text-[11px] leading-relaxed text-zinc-500">To change your email, password or sign-in methods, use the Security section.</p>
            </div>
          )}

          {activeSection === 'privacy' && (
                <div className="space-y-4">
                  <h3 className="text-sm font-bold text-white pb-3 border-b border-white/5">Privacy & Safety</h3>
                  <div className="rounded-2xl border border-violet-400/20 bg-violet-500/10 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h4 className="text-xs font-bold text-white">Full privacy controls</h4>
                        <p className="text-[10px] text-violet-100/70">Presence, profile visibility, messaging, calls, discovery, and safety.</p>
                      </div>
                      <button type="button" onClick={() => setShowPrivacyDetails(true)} className="shrink-0 rounded-xl bg-violet-600 px-3 py-2 text-[10px] font-bold uppercase text-white hover:bg-violet-500">Open</button>
                    </div>
                  </div>
                  <div className="space-y-4">
                <div className="flex items-center justify-between p-3.5 rounded-2xl bg-white/5 border border-white/5">
                  <div>
                    <h4 className="text-xs font-bold text-white">Private account preference</h4>
                    <p className="text-[10px] text-zinc-400">Saved to your account. Posts remain public until private-audience access is implemented.</p>
                  </div>
                  <button
                    disabled={!settingsReady || savingSetting !== null}
                    aria-label="Toggle private account"
                    aria-pressed={isPrivateAccount}
                    onClick={() => togglePrivacy('isPrivateAccount', !isPrivateAccount)}
                    className={`w-11 h-6 rounded-full transition-colors p-1 cursor-pointer ${isPrivateAccount ? 'bg-violet-600' : 'bg-zinc-700'}`}
                  >
                    <div className={`w-4 h-4 rounded-full bg-white transition-transform ${isPrivateAccount ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>

                <div className="flex items-center justify-between p-3.5 rounded-2xl bg-white/5 border border-white/5">
                  <div>
                    <h4 className="text-xs font-bold text-white">Direct Messaging</h4>
                    <p className="text-[10px] text-zinc-400">Allow incoming direct chats from community members</p>
                  </div>
                  <button
                    disabled={!settingsReady || savingSetting !== null}
                    aria-label="Toggle direct messaging"
                    aria-pressed={allowDms}
                    onClick={() => togglePrivacy('allowDms', !allowDms)}
                    className={`w-11 h-6 rounded-full transition-colors p-1 cursor-pointer ${allowDms ? 'bg-violet-600' : 'bg-zinc-700'}`}
                  >
                    <div className={`w-4 h-4 rounded-full bg-white transition-transform ${allowDms ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'appearance' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-white">Make NEXORA feel like yours</h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">Choose a visual style for NEXORA. Your choice is saved to your account.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { id: 'neon-cyber', label: 'Violet', color: 'bg-violet-600' },
                  { id: 'stealth-dark', label: 'Stealth Slate', color: 'bg-zinc-800' },
                  { id: 'emerald-glass', label: 'Emerald', color: 'bg-emerald-600' },
                  { id: 'platinum-light', label: 'Ivory Platinum', color: 'bg-slate-200' }
                ].map(t => (
                  <button key={t.id} type="button" disabled={!settingsReady || savingSetting !== null}
                    onClick={() => {
                      const previous = theme;
                      setTheme(t.id as ThemeMood);
                      void saveSetting('theme', async () => {
                        try { await SettingsService.updateAppearance(currentUser.id, { theme: t.id }); }
                        catch (error) { setTheme(previous); throw error; }
                      });
                    }}
                    aria-pressed={theme === t.id}
                    className={'rounded-2xl border p-3 text-left transition disabled:opacity-50 ' + (theme === t.id ? 'border-violet-400/40 bg-violet-500/15 text-white' : 'border-white/[0.07] bg-white/[0.025] text-zinc-400 hover:bg-white/[0.05]')}>
                    <span className="flex items-center gap-3"><span className={'h-4 w-4 rounded-full ' + t.color} /><span className="text-xs font-medium">{t.label}</span></span>
                    {theme === t.id && <span className="mt-2 block text-[10px] text-violet-200">Currently selected</span>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeSection === 'feed' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-white">Your feed, your way</h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">Choose where you land and how NEXORA personalizes what you discover. These preferences are saved to your account.</p>
              </div>
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Default feed</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {[
                    { id: 'posts', label: 'For You' },
                    { id: 'videos', label: 'Videos' },
                    { id: 'following', label: 'Following' },
                    { id: 'friends', label: 'Friends' },
                    { id: 'trending', label: 'Trending' },
                    { id: 'reels', label: 'Reels' },
                  ].map(option => (
                    <button key={option.id} type="button" disabled={!settingsReady || savingSetting !== null}
                      onClick={() => {
                        const previous = feedTab;
                        const next = option.id as typeof feedTab;
                        setFeedTab(next);
                        void saveSetting('default feed', async () => {
                          try { await SettingsService.updateFeed(currentUser.id, { tab: next }); }
                          catch (error) { setFeedTab(previous); throw error; }
                        });
                      }}
                      aria-pressed={feedTab === option.id}
                      className={'rounded-xl border px-3 py-3 text-xs font-medium transition disabled:opacity-50 ' + (feedTab === option.id ? 'border-violet-400/40 bg-violet-500/15 text-violet-100' : 'border-white/[0.07] bg-white/[0.025] text-zinc-400 hover:bg-white/[0.05]')}>
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-4 rounded-xl border border-white/[0.07] bg-white/[0.025] p-4">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-white">Personalized recommendations</p>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">Allow your activity to help shape suggested posts and creators.</p>
                </div>
                <button type="button" disabled={!settingsReady || savingSetting !== null} aria-label="Personalized recommendations" aria-pressed={recommendationsPersonalization}
                  onClick={() => {
                    const previous = recommendationsPersonalization;
                    const next = !previous;
                    setRecommendationsPersonalization(next);
                    void saveSetting('recommendations', async () => {
                      try { await SettingsService.updatePrivacy(currentUser.id, { recommendationsPersonalization: next }); }
                      catch (error) { setRecommendationsPersonalization(previous); throw error; }
                    });
                  }}
                  className={'h-6 w-11 shrink-0 rounded-full p-1 transition-colors disabled:opacity-50 ' + (recommendationsPersonalization ? 'bg-violet-600' : 'bg-zinc-700')}>
                  <span className={'block h-4 w-4 rounded-full bg-white transition-transform ' + (recommendationsPersonalization ? 'translate-x-5' : 'translate-x-0')} />
                </button>
              </div>
              <div className="flex items-center justify-between gap-4 rounded-xl border border-white/[0.07] bg-white/[0.025] p-4">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-white">Sensitive content filter</p>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">Keep potentially sensitive content out of your discovery experience where supported.</p>
                </div>
                <button type="button" disabled={!settingsReady || savingSetting !== null} aria-label="Sensitive content filter" aria-pressed={sensitiveContentFilter}
                  onClick={() => {
                    const previous = sensitiveContentFilter;
                    const next = !previous;
                    setSensitiveContentFilter(next);
                    void saveSetting('content filter', async () => {
                      try { await SettingsService.updateContent(currentUser.id, { sensitiveContentFilter: next }); }
                      catch (error) { setSensitiveContentFilter(previous); throw error; }
                    });
                  }}
                  className={'h-6 w-11 shrink-0 rounded-full p-1 transition-colors disabled:opacity-50 ' + (sensitiveContentFilter ? 'bg-violet-600' : 'bg-zinc-700')}>
                  <span className={'block h-4 w-4 rounded-full bg-white transition-transform ' + (sensitiveContentFilter ? 'translate-x-5' : 'translate-x-0')} />
                </button>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4">
                <p className="text-[13px] font-medium text-white">Tune what you see</p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">Use Not interested, Mute and Block on posts or profiles to refine your feed. Your existing choices are respected across feed loading.</p>
              </div>
            </div>
          )}

          {activeSection === 'data' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-white">Data & media</h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">Keep videos clear while making mobile data go further.</p>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4">
                <p className="text-[13px] font-medium text-white">Automatic video quality</p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">NEXORA selects 360p, 720p or 1080p based on your connection. Higher quality stays available on fast networks.</p>
              </div>
              <div className="flex items-center justify-between gap-4 rounded-xl border border-white/[0.07] bg-white/[0.025] p-4">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-white">Data Saver</p>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">Prefer lower video quality and prepare fewer videos ahead. Your current playback will not be interrupted.</p>
                </div>
                <button type="button" aria-label="Data Saver" aria-pressed={dataSaver} onClick={() => {
                  const next = !dataSaver;
                  setDataSaver(next);
                  try { window.localStorage.setItem('nexora-data-saver', String(next)); } catch { /* Keep this device preference in memory for this session. */ }
                  window.dispatchEvent(new Event('nexora-data-saver-change'));
                }} className={'h-6 w-11 shrink-0 rounded-full p-1 transition-colors ' + (dataSaver ? 'bg-violet-600' : 'bg-zinc-700')}>
                  <span className={'block h-4 w-4 rounded-full bg-white transition-transform ' + (dataSaver ? 'translate-x-5' : 'translate-x-0')} />
                </button>
              </div>
            </div>
          )}

          {activeSection === 'about' && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-white pb-3 border-b border-white/5">About Nexora Platform</h3>
              <div className="space-y-3 text-xs text-zinc-300">
                <p><strong className="text-white">Environment:</strong> Beta preparation; staging activation is still owner-controlled.</p>
                <p><strong className="text-white">Service status:</strong> Individual features show their own verified or unavailable state. This screen does not claim that unverified backends are live.</p>
              </div>
            </div>
          )}

          {activeSection === 'beta' && (
            <div className="space-y-4">
              {canIssueBetaInvite && (
                <div className="rounded-2xl border border-violet-400/25 bg-violet-500/10 p-4 space-y-3">
                  <div>
                    <p className="text-xs font-bold text-white">Founding 300 invitation link</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-violet-100/80">Create one reusable private link for the first 300 eligible beta members. The server enforces the cap across all invitation claims and administrator-created founding accounts.</p>
                  </div>
                  <button type="button" disabled={creatingBetaInvite} onClick={() => void generateBetaInviteLink()} className="rounded-xl bg-violet-600 px-4 py-2.5 text-[11px] font-bold text-white disabled:opacity-50">{creatingBetaInvite ? 'Creating secure link…' : 'Generate 300-person invitation link'}</button>
                  {betaInviteLink && (
                    <div className="space-y-2">
                      <input readOnly value={betaInviteLink} onFocus={event => event.currentTarget.select()} className="w-full nx-field px-3 py-2.5 text-[11px]" aria-label="Founding beta invitation link" />
                      <button type="button" onClick={() => void copyBetaInviteLink()} className="rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-[10px] font-semibold text-violet-200">Copy invitation link</button>
                    </div>
                  )}
                  {betaInviteError && <p role="alert" className="text-[11px] text-rose-300">{betaInviteError}</p>}
                </div>
              )}

              <h3 className="text-sm font-bold text-white pb-3 border-b border-white/5">Beta feedback</h3>
              <div className="rounded-2xl border border-violet-400/20 bg-violet-500/10 p-4 space-y-2">
                <p className="text-xs font-semibold text-white">Help us reproduce the problem</p>
                <p className="text-[11px] leading-relaxed text-violet-100/80">For a bug report, include the screen, exact steps, what you expected, what happened, your browser/device, viewport width, and whether the network was offline. Never include passwords, tokens, or private messages.</p>
              </div>
              <div className="space-y-2 text-xs text-zinc-300">
                <p><strong className="text-white">Content or account safety:</strong> Use the in-product Report or Block controls on the relevant content or profile.</p>
                <p><strong className="text-white">Unavailable service:</strong> Record the exact message and time; do not treat a placeholder, simulation, or unavailable card as a successful operation.</p>
                <p><strong className="text-white">Owner triage:</strong> Keep the report linked to the beta build/commit and mark it as reproduction-ready only after another tester can follow the same steps.</p>
              </div>
            </div>
          )}

          {activeSection === 'notifications' && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-white pb-3 border-b border-white/5">Notification Preferences</h3>
              <p className="text-xs text-zinc-400">These preferences are saved to your Nexora account. Actual delivery still depends on the relevant provider being configured.</p>
              {[
                { label: 'Push notifications', value: pushNotifications, description: 'Allow NEXORA to send alerts on this device', change: (value: boolean) => toggleNotification('pushEnabled', value) },
                { label: 'Email digests', value: emailDigests, description: 'A summary of important activity by email', change: (value: boolean) => toggleNotification('emailDigests', value) },
                { label: 'Sparks & gifts', value: sparksAlerts, description: 'When someone sparks your content or sends a gift', change: (value: boolean) => { setSparksAlerts(value); void saveSetting('sparks alerts', () => SettingsService.updateNotifications(currentUser.id, { sparksAlerts: value })); } },
                { label: 'Comments & replies', value: commentsAlerts, description: 'New comments and replies on your content', change: (value: boolean) => { setCommentsAlerts(value); void saveSetting('comments alerts', () => SettingsService.updateNotifications(currentUser.id, { commentsAlerts: value })); } },
                { label: 'New followers', value: followsAlerts, description: 'When someone follows your profile', change: (value: boolean) => { setFollowsAlerts(value); void saveSetting('follows alerts', () => SettingsService.updateNotifications(currentUser.id, { followsAlerts: value })); } },
                { label: 'Security alerts', value: securityAlerts, description: 'Important sign-in and account security activity', change: (value: boolean) => { setSecurityAlerts(value); void saveSetting('security alerts', () => SettingsService.updateNotifications(currentUser.id, { securityAlerts: value })); } },
              ].map(item => (
                <div key={item.label} className="flex items-center justify-between gap-4 border-b border-white/[0.07] py-3">
                  <div className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-white">{item.label}</span>
                    {item.description && <span className="mt-1 block text-[10px] leading-relaxed text-zinc-400">{item.description}</span>}
                  </div>
                  <button type="button" disabled={!settingsReady || savingSetting !== null} aria-pressed={item.value} onClick={() => item.change(!item.value)} className={'h-6 w-11 shrink-0 rounded-full p-1 transition-colors disabled:opacity-40 ' + (item.value ? 'bg-violet-600' : 'bg-zinc-700')}>
                    <span className={'block h-4 w-4 rounded-full bg-white transition-transform ' + (item.value ? 'translate-x-5' : 'translate-x-0')} />
                  </button>
                </div>
              ))}
              <div className="mt-5 border-t border-white/[0.08] pt-5 space-y-3">
                <div>
                  <h4 className="text-xs font-semibold text-white">Sound experience</h4>
                  <p className="mt-1 text-[10px] leading-relaxed text-zinc-400">Saved on this device. Previews play only when audio is allowed by your browser or app.</p>
                </div>
                {[
                  { key: 'notifications' as const, label: 'Notification sounds', description: 'Messages, replies and social activity' },
                  { key: 'interface' as const, label: 'Interface sounds', description: 'Subtle confirmation and interaction cues' },
                  { key: 'gifts' as const, label: 'Gift sounds', description: 'Gift arrivals and creator celebrations' },
                  { key: 'live' as const, label: 'Live sounds', description: 'Live room joins and reactions' },
                ].map(item => (
                  <div key={item.key} className="flex items-center justify-between gap-4 border-b border-white/[0.07] py-3">
                    <div className="min-w-0">
                      <span className="block text-xs font-medium text-zinc-100">{item.label}</span>
                      <span className="mt-1 block text-[10px] text-zinc-500">{item.description}</span>
                    </div>
                    <button type="button" aria-label={item.label} aria-pressed={soundPreferences[item.key]} onClick={() => updateSoundPreference(item.key, !soundPreferences[item.key])} className={'h-6 w-11 shrink-0 rounded-full p-1 transition-colors ' + (soundPreferences[item.key] ? 'bg-violet-600' : 'bg-zinc-700')}>
                      <span className={'block h-4 w-4 rounded-full bg-white transition-transform ' + (soundPreferences[item.key] ? 'translate-x-5' : 'translate-x-0')} />
                    </button>
                  </div>
                ))}
                <div className="space-y-2 border-b border-white/[0.07] py-3">
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="nexora-gift-sound-volume" className="text-xs font-medium text-zinc-100">Gift sound volume</label>
                    <span className="text-[11px] tabular-nums text-zinc-400">{Math.round(giftSoundVolume * 100)}%</span>
                  </div>
                  <input id="nexora-gift-sound-volume" type="range" min="0" max="1" step="0.01" value={giftSoundVolume} disabled={!soundPreferences.gifts} onChange={event => { const value = Number(event.target.value); setGiftSoundVolume(value); saveGiftSoundVolume(value); }} className="w-full accent-violet-500 disabled:opacity-40" />
                  <p className="text-[10px] text-zinc-500">Controls gift arrival audio independently of your device volume.</p>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button type="button" onClick={() => playNexoraSound('interface.confirmation')} className="rounded-full border border-white/10 px-3.5 py-2 text-[10px] font-medium text-zinc-200 transition hover:border-violet-400/40 hover:text-white">Preview interface</button>
                  <button type="button" onClick={() => playNexoraSound('notification.default')} className="rounded-full border border-white/10 px-3.5 py-2 text-[10px] font-medium text-zinc-200 transition hover:border-violet-400/40 hover:text-white">Preview notification</button>
                  <button type="button" onClick={() => playGiftArrivalSound('royal-crown', 'legendary')} className="rounded-full border border-white/10 px-3.5 py-2 text-[10px] font-medium text-zinc-200 transition hover:border-violet-400/40 hover:text-white">Preview gift</button>
                  <button type="button" onClick={() => playNexoraSound('live.join')} className="rounded-full border border-white/10 px-3.5 py-2 text-[10px] font-medium text-zinc-200 transition hover:border-violet-400/40 hover:text-white">Preview live</button>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'security' && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-white pb-3 border-b border-white/5">Security</h3>
              <p className="text-xs text-zinc-400">Two-factor authentication is not enabled in NEXORA yet. You can revoke refresh-token sessions below. This device signs out immediately; other devices must reauthenticate when their current ID token expires.</p>
              <div className="rounded-2xl border border-white/5 bg-white/5 p-4">
                <p className="text-xs font-bold text-white">Session control</p>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">Use this if a device is lost or you suspect someone else has access. Recent authentication is required.</p>
                <button type="button" disabled={revokingSessions} onClick={() => void revokeAllSessions()} className="mt-3 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-2.5 text-[11px] font-semibold text-rose-200 disabled:opacity-50">
                  {revokingSessions ? 'Signing out…' : 'Sign out of all devices'}
                </button>
                {sessionRevokeError && <p role="alert" className="mt-2 text-[11px] text-rose-300">{sessionRevokeError}</p>}
              </div>
            </div>
          )}

          {activeSection === 'connected' && (
            <div className="space-y-4">
              <h3 className="text-sm font-bold text-white pb-3 border-b border-white/5">Connected Accounts</h3>
              <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/5 bg-white/5 p-4">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white">Google</p>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    {linkedProviders.includes('google.com') ? 'Connected to this NEXORA account' : 'Link Google as another sign-in method'}
                  </p>
                </div>
                {linkedProviders.includes('google.com') ? (
                  <span className="shrink-0 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1.5 text-[10px] font-semibold text-emerald-300">Connected</span>
                ) : isNativeRuntime() ? (
                  <span className="shrink-0 text-[10px] text-zinc-500">Web linking only</span>
                ) : (
                  <button type="button" disabled={linkingGoogle} onClick={() => void connectGoogleAccount()} className="shrink-0 rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-[10px] font-semibold text-violet-200 disabled:opacity-50">
                    {linkingGoogle ? 'Connecting…' : 'Connect Google'}
                  </button>
                )}
              </div>
              <p className="text-[10px] leading-relaxed text-zinc-500">Connecting a provider adds another sign-in method to this same account. It does not merge separate NEXORA accounts. Sign in again first if your current session is older than five minutes.</p>
              <div className="rounded-2xl border border-violet-400/20 bg-violet-500/10 p-4 space-y-3">
                <div>
                  <p className="text-xs font-bold text-white">Secure this NEXORA account</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-violet-100/80">Add and verify an email address and phone number. These credentials are linked to your existing account, so your profile, posts, messages and uploads stay with the same UID.</p>
                </div>
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold text-white">Email and password</p>
                  {linkedProviders.includes('password') ? (
                    <p className="text-[11px] text-emerald-300">Email sign-in is connected. Check your inbox if email verification is still pending.</p>
                  ) : (
                    <>
                      <input type="email" value={securityEmail} onChange={event => setSecurityEmail(event.target.value)} placeholder="Email address" autoComplete="email" className="w-full nx-field px-3 py-2.5 text-xs" />
                      <input type="password" value={securityPassword} onChange={event => setSecurityPassword(event.target.value)} placeholder="Create a password (8+ characters)" autoComplete="new-password" className="w-full nx-field px-3 py-2.5 text-xs" />
                      <button type="button" disabled={linkingEmail || !securityEmail.trim() || securityPassword.length < 8} onClick={() => void connectEmailAccount()} className="rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-[10px] font-semibold text-violet-200 disabled:opacity-40">{linkingEmail ? 'Connecting email…' : 'Connect email'}</button>
                    </>
                  )}
                </div>
                <div className="border-t border-white/10 pt-3 space-y-2">
                  <p className="text-[11px] font-semibold text-white">Phone number</p>
                  {linkedProviders.includes('phone') ? (
                    <p className="text-[11px] text-emerald-300">A verified phone number is connected to this account.</p>
                  ) : (
                    <>
                      <input type="tel" value={securityPhone} onChange={event => setSecurityPhone(event.target.value)} placeholder="Phone number, e.g. +2348012345678" autoComplete="tel" className="w-full nx-field px-3 py-2.5 text-xs" />
                      <div id="nexora-phone-link-recaptcha" />
                      {!phoneLinkConfirmation ? (
                        <button type="button" disabled={sendingPhoneCode || !securityPhone.trim()} onClick={() => void sendPhoneLinkCode()} className="rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-[10px] font-semibold text-violet-200 disabled:opacity-40">{sendingPhoneCode ? 'Sending code…' : 'Send phone verification code'}</button>
                      ) : (
                        <div className="space-y-2">
                          <input inputMode="numeric" value={securityOtp} onChange={event => setSecurityOtp(event.target.value)} placeholder="6-digit verification code" className="w-full nx-field px-3 py-2.5 text-xs" />
                          <button type="button" disabled={confirmingPhone || securityOtp.trim().length < 4} onClick={() => void confirmPhoneLinkCode()} className="rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-2 text-[10px] font-semibold text-violet-200 disabled:opacity-40">{confirmingPhone ? 'Verifying…' : 'Verify and connect phone'}</button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
              {linkedAccountMessage && <p role="status" className="text-xs text-emerald-300">{linkedAccountMessage}</p>}
              {linkedAccountError && <p role="alert" className="text-xs text-rose-300">{linkedAccountError}</p>}
            </div>
          )}

          {settingsError && (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/20 bg-rose-500/10 p-3">
              <p className="min-w-0 text-xs text-rose-200">{settingsError}</p>
              <button type="button" onClick={() => setSettingsRetryKey(value => value + 1)} className="shrink-0 rounded-lg border border-rose-300/20 px-3 py-2 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/10">Retry</button>
            </div>
          )}
          {!settingsReady && <p role="status" className="text-[10px] text-zinc-500">{settingsError ? 'Settings are temporarily locked until your saved preferences can be restored.' : 'Loading your saved account settings…'}</p>}
          {savingSetting && <p role="status" className="text-[10px] text-violet-300">Saving {savingSetting.replace(/([A-Z])/g, ' $1').toLowerCase()}…</p>}

        </motion.div>
      )}
      <Suspense fallback={null}>
        <PrivacySettingsModal
          isOpen={showPrivacyDetails}
          onClose={() => setShowPrivacyDetails(false)}
          userId={currentUser.id}
          profilePreview={{ name: currentUser.name, username: currentUser.username, avatar: currentUser.avatar, bio: currentUser.bio, location: currentUser.location, coverImage: currentUser.coverImage }}
        />
      </Suspense>
    </div>
  );
}
