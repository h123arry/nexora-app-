export interface User {
  id: string;
  username: string;
  name: string;
  avatar: string;
  bio: string;
  location: string;
  website: string;
  pronouns?: string;
  profileCategory?: string;
  creatorType?: string;
  socialTwitter?: string;
  socialInstagram?: string;
  followers: number;
  following: number;
  sparks?: number;
  isVerified: boolean;
  /** Founder/reviewer-awarded real-world identity badge, distinct from email/phone verification. */
  identityVerified?: boolean;
  /** Server-awarded early community recognition; never editable by profile owners. */
  earlyCommunityMember?: boolean;
  hasStory?: boolean;
  coverImage: string;
  profileFrameId?: string;
  profileBadgeId?: string;
  joinedDate: string;
  email?: string;
  phone?: string;
  /** Private date of birth used only for age eligibility and account safety. */
  dateOfBirth?: string;
  role?: 'founder' | 'admin' | 'user';
  isBanned?: boolean;
  isSuspended?: boolean;
  isSeedProfile?: boolean;
  preferredLanguage?: string;
  savedCollections?: { [folderName: string]: string[] };
  // Innovative Living Reputation & Nexora Contributions Algorithm System
  contributions?: number;
  reputationPoints: number;
  reputationBreakdown: {
    contributions: number;
    helpfulness: number;
    missionsCompleted: number;
    skillsVerified: number;
    categories?: {
      contentCreation: number;
      communityEngagement: number;
      helpfulResponses: number;
      discoveryImpact: number;
      trustBuilding: number;
      platformParticipation: number;
    };
    trustMultiplier?: number;
    antiGamingStatus?: {
      isFarmingShieldActive: boolean;
      diminishingFactor: number;
      uniqueEngagerRatio: number;
      qualityBonus: number;
    };
  };
  // Interest DNA matrix
  interestDNA: {
    [key: string]: number; // e.g. 'Football': 95, 'AI': 88
  };
  skills: string[];
  // Creator & Monetization Systems
  nexBalance?: number;
  totalEarnedNex?: number;
  pendingNex?: number;
  thisWeekEarnedNex?: number;
  thisMonthEarnedNex?: number;
  thisYearEarnedNex?: number;
  creatorModeEnabled?: boolean;
  statusText?: string;
  statusEmoji?: string;
  pinnedMusicSong?: string;
  pinnedMusicArtist?: string;
  pinnedMusicUrl?: string;
  pinnedPosts?: string[];
  achievements?: { id: string; title: string; description: string; icon: string; date: string }[];
  lastUsernameChangeTime?: string;
  usernameGraceUsedAt?: string;
  lastDisplayNameChangeTime?: string;
  displayNameGraceUsedAt?: string;
}

export interface SocialMission {
  id: string;
  title: string;
  description: string;
  targetCount: number;
  currentCount: number;
  unit: string;
  category: string;
  status: 'active' | 'completed';
  joinedUserIds: string[];
  contributions: {
    userId: string;
    username: string;
    avatar: string;
    amount: number;
    timestamp: string;
  }[];
}

export interface Circle {
  id: string;
  name: string;
  description: string;
  bannerImage: string;
  creatorId: string;
  rules: string[];
  tags: string[];
  // Optional legacy fields; current UI must not synthesize values when absent.
  membersCount?: number;
  onlineCount?: number;
  isJoinedByMe?: boolean;
  avatarImage?: string;
  moderators?: string[];
  admins?: string[];
  ownerId?: string;
  type?: 'public' | 'private' | 'invite-only' | 'unknown';
  bannedUsers?: string[];
  mutedUsers?: string[];
  pendingMembers?: string[];
  pinnedPosts?: string[];
  reports?: Array<{ id: string; targetType: string; targetId: string; targetContent: string; reason: string; status: 'pending' | 'resolved' }>;
  activityLog?: string[];
  events?: Array<{ id: string; title: string; date: string; time: string; location: string; rsvpedUsers: string[] }>;
  mediaLibrary?: Array<{ id: string; name: string; type: 'photo' | 'video' | 'doc' | 'link'; url: string; size?: string; uploadedBy: string; timestamp: string }>;
}

export interface PulseEvent {
  id: string;
  title: string;
  description: string;
  locationName: string;
  coordinates: { x: number; y: number }; // Percentage coordinate for modern CSS visual positioning
  intensity: 'critical' | 'spawning' | 'stable';
  timestamp: string;
  attendeesCount: number;
}

export interface Comment {
  id: string;
  postId: string;
  userId: string;
  username: string;
  name: string;
  avatar: string;
  content: string;
  timestamp: string;
  likes: number;
  isLikedByUser?: boolean;
  replies?: Array<{
    id: string;
    userId: string;
    username: string;
    name: string;
    avatar: string;
    content: string;
    timestamp: string;
  }>;
}

export interface Post {
  id: string;
  userId: string;
  username: string;
  name: string;
  avatar: string;
  isVerified: boolean;
  /** Admin-awarded identity verification; distinct from email verification. */
  identityVerified?: boolean;
  content: string;
  image?: string;
  imageFilter?: string;
  images?: string[];
  imageFilters?: string[];
  videoUrl?: string;
  videoThumbnailUrl?: string;
  videoThumbnailMediaAssetId?: string;
  /** Owner-scoped mediaAssets document created for this uploaded source. */
  mediaAssetId?: string;
  /** All uploaded source asset IDs for a multi-media post, used for exact Origin source binding. */
  mediaAssetIds?: string[];
  voiceTranscript?: string;
  voiceAudioUrl?: string;
  audience?: 'public' | 'circle' | 'community' | 'followers' | 'onlyme';
  communityName?: string;
  tags: string[];
  likes: number;
  commentsCount: number;
  shares: number;
  quoteCount?: number;
  views?: number;
  saves?: number;
  bookmarksCount?: number;
  likeCount?: number;
  commentsDisabled?: boolean;
  searchSuggestion?: string;
  timestamp: string;
  isLikedByUser?: boolean;
  isBookmarkedByUser?: boolean;
  location?: string;
  taggedUsernames?: string[];
  imageAltText?: string;
  comments: Comment[];
  isVoice?: boolean;
  voiceDuration?: number;
  videoDuration?: string;
  soundTitle?: string;
  soundId?: string;
  soundCreatorId?: string;
  soundCreatorUsername?: string;
  soundCreatorName?: string;
  soundCreatorAvatar?: string;
  media?: string;
  mediaType?: string;
  opportunityType?: string;
  isRepost?: boolean;
  isQuoteRepost?: boolean;
  quoteText?: string;
  sourcePostId?: string;
  repostedBy?: string;
  sourcePostContent?: string;
  sourceAuthorId?: string;
  sourceAuthorUsername?: string;
  sourceAuthorName?: string;
  sourceAuthorAvatar?: string;
  repostedAt?: unknown;
  // Collaboration Post extension
  coAuthors?: {
    id: string;
    name: string;
    username: string;
    avatar: string;
  }[];
  // Interactive poll or mini-tool option
  interactivePoll?: {
    question: string;
    options: {
      id: string;
      text: string;
      votes: number;
    }[];
    votedOptionId?: string;
  };
  editHistory?: { content: string; timestamp: string }[];
  scheduledTime?: string;
  isDraft?: boolean;
  isArchived?: boolean;
  isBroadcastPost?: boolean;
  broadcastReactions?: { [emoji: string]: number };
  discussionModeEnabled?: boolean;
  discussionSideA?: string;
  discussionSideB?: string;
  discussionVotesA?: string[];
  discussionVotesB?: string[];
}

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  content: string;
  timestamp: string;
  status: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
  recipientReceipts?: Record<string, { status: 'delivered' | 'read'; updatedAt?: unknown }>;
}

export interface ExtendedMessage extends Message {
  voiceDuration?: string;
  voiceAudioUrl?: string;
  mediaStoragePath?: string;
  mediaType?: 'image' | 'video' | 'audio' | 'document';
  mediaContentType?: string;

  isVoicePlaying?: boolean;
  videoUrl?: string;
  fileName?: string;
  fileSize?: string;
  replyToQuote?: string;
  replyToMessageId?: string;
  isPinned?: boolean;
  isStarred?: boolean;
  starredBy?: string[];
  reactions?: { emoji: string, userIds: string[] }[];
  reactionUsers?: Record<string, string[]>;
  isEdited?: boolean;
  translation?: string;
  isTranslating?: boolean;
  isOfflineUnsent?: boolean;
  customMediaType?: string;
  customMediaData?: any;
}

export interface Chat {
  id: string;
  partnerId: string;
  partnerName: string;
  partnerAvatar: string;
  partnerBio: string;
  isPartnerOnline: boolean;
  lastMessage?: string;
  lastTimestamp?: string;
  unreadCount: number;
  // Upgraded Groups System properties
  isGroup?: boolean;
  /** Participant and administrator IDs are supplied by the trusted group directory. */
  participants?: string[];
  admins?: string[];
  ownerId?: string;
  groupDescription?: string;
  groupBanner?: string;
  groupPhotoUrl?: string;
  groupCategory?: string;
  groupPrivacy?: 'public' | 'private' | 'invite';
  groupTheme?: string; // Hex or tailwind class
  groupRules?: string[];
  welcomeMessage?: string;
  creatorId?: string;
  creationDate?: string;
  membersCount?: number;
  adminsCount?: number;
  onlineCount?: number;
  username?: string;
  inviteLink?: string;
  isVerified?: boolean;
  /** Direct-message request lifecycle. Missing status denotes a legacy accepted conversation. */
  requestStatus?: 'pending' | 'accepted' | 'declined' | 'blocked';
  requesterId?: string;
  requestMessageId?: string;
}

export interface Notification {
  id: string;
  type: 'like' | 'spark' | 'comment' | 'comment_reply' | 'follow' | 'repost' | 'quote' | 'gift' | 'mention' | 'system' | 'security' | 'mission_milestone' | 'pulse_alert' | 'message' | 'community' | 'ai_recommendation' | 'reputation_milestone' | 'profile_view' | 'origin_attribution' | 'message_request';
  userId: string;
  username: string;
  avatar: string;
  targetId?: string; // e.g. postId, chatId, circleId, communityId, etc.
  content: string;
  timestamp: string;
  isRead: boolean;
  priority?: number; // 1 to 8 priority for sorting
  actionText?: string; // e.g. 'Follow Back', 'Reply', 'Join'
  actionType?: 'follow_back' | 'reply' | 'join_community' | 'join_live' | 'view_post' | 'save' | 'open_chat' | 'view_profile';
  title?: string;
  eventType?: string;
  category?: 'account' | 'creator' | 'messages' | 'mentions' | 'followers' | 'communities' | 'world_pulse' | 'live' | 'voh_ai' | 'comments' | 'sparks' | 'profile_views';
  actorName?: string;
  targetPostPreview?: string;
  targetPostImage?: string;
  location?: string;
  matchPercentage?: number;
}

export type ThemeMood = 'neon-cyber' | 'stealth-dark' | 'platinum-light' | 'emerald-glass';

export interface AppState {
  currentUser: User;
  posts: Post[];
  chats: Chat[];
  messages: { [chatId: string]: Message[] };
  notifications: Notification[];
  activeTab: 'feed' | 'explore' | 'inbox' | 'pulse' | 'matrix' | 'activity' | 'profile' | 'admin' | 'worldweave';
  theme: ThemeMood;
  searchQuery: string;
  selectedTag: string | null;
}

export interface PrivacySettings {
  userId: string;
  isPrivate: boolean;
  commentPermission: 'everyone' | 'followers' | 'none';
}

export interface Report {
  id: string;
  reporterUsername: string;
  targetType: 'post' | 'comment' | 'user' | 'community';
  targetId: string;
  targetContent: string;
  reason: 'Spam' | 'Harassment' | 'Violence' | 'Hate Speech' | 'Sexual Content' | 'Misinformation' | 'Other';
  comment: string;
  timestamp: string;
  status: 'pending' | 'resolved';
}

export interface CrashLog {
  id: string;
  timestamp: string;
  errorName: string;
  errorMessage: string;
  stack?: string;
  url: string;
  status: 'logged' | 'investigated' | 'resolved';
  severity: 'low' | 'medium' | 'high';
}

export interface Page {
  id: string;
  name: string;
  username: string;
  avatar: string;
  coverImage: string;
  category: 'Creator' | 'Business' | 'Brand' | 'Organization' | 'School' | 'Sports Club' | 'Entertainment' | 'Music Artist' | 'Public Figure' | 'Community' | 'News & Media' | 'Non-Profit' | 'Other';
  description: string;
  website: string;
  contactInfo: string;
  isVerified?: boolean;
  followersCount?: number;
  postsCount?: number;
  videosCount?: number;
  sparksReceived?: number;
  joinedDate?: string;
  ownerId: string;
}

export interface LiveStream {
  id: string;
  creatorId: string;
  creatorName: string;
  creatorAvatar: string;
  title: string;
  description: string;
  category: string;
  thumbnail: string;
  streamUrl: string;
  viewers: number;
  duration: number; // in seconds
  timestamp: string;
  status: 'live' | 'ended';
  isFollowersOnly: boolean;
  isCommunityLive: boolean;
  communityId?: string;
}

export interface LiveEvent {
  id: string;
  title: string;
  description: string;
  date: string; // ISO string
  hostId: string;
  hostName: string;
  hostAvatar: string;
  rsvpedUserIds: string[];
  isRemindEnabled: boolean;
}

export type ActivityEventType =
  | 'post_create'
  | 'media_upload'
  | 'video_publish'
  | 'pulse_create'
  | 'voice_publish'
  | 'comment_create'
  | 'comment_received'
  | 'repost_create'
  | 'share_received'
  | 'circle_join'
  | 'community_join'
  | 'poll_vote'
  | 'mission_complete'
  | 'mission_progress'
  | 'spark_received'
  | 'profile_completed'
  | 'profile_verified';

export interface ActivityEvent {
  id: string; // Deterministic idempotent key
  userId: string;
  type: ActivityEventType;
  targetId: string;
  fromUserId?: string;
  contributionDelta: number;
  reputationDelta: number;
  timestamp: string;
  metadata?: Record<string, any>;
}
