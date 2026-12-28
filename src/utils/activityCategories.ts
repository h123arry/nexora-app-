export type ActivityCategory = 'Account' | 'Creator' | 'Live' | 'Messages' | 'Comments' | 'Mentions' | 'Sparks' | 'Reposts' | 'Followers' | 'Circles';

const CATEGORY_ALIASES: Record<string, ActivityCategory> = {
  account: 'Account', accounts: 'Account', security: 'Account', system: 'Account', verification: 'Account',
  message: 'Messages', messages: 'Messages', chat: 'Messages', chats: 'Messages',
  comment: 'Comments', comments: 'Comments', reply: 'Comments', replies: 'Comments',
  mention: 'Mentions', mentions: 'Mentions',
  spark: 'Sparks', sparks: 'Sparks', like: 'Sparks', likes: 'Sparks',
  repost: 'Reposts', reposts: 'Reposts', quote: 'Reposts', quotes: 'Reposts',
  follower: 'Followers', followers: 'Followers', follow: 'Followers', follows: 'Followers',
  circle: 'Circles', circles: 'Circles', community: 'Circles', communities: 'Circles',
  creator: 'Creator', world_pulse: 'Live', 'world pulse': 'Live', live: 'Live',
  voh_ai: 'Creator', 'voh ai': 'Creator', profile_views: 'Followers', 'profile views': 'Followers',
};

const TYPE_CATEGORIES: Record<string, ActivityCategory> = {
  system: 'Account', security: 'Account', verification: 'Account', account: 'Account',
  password_reset: 'Account', email_verification: 'Account', mission_milestone: 'Account',
  reputation_milestone: 'Creator', account_security: 'Account',
  message: 'Messages', chat: 'Messages', new_message: 'Messages', message_request: 'Messages',
  comment: 'Comments', comment_like: 'Comments', comment_reply: 'Comments', reply: 'Comments',
  mention: 'Mentions',
  like: 'Sparks', spark: 'Sparks', post_spark: 'Sparks', spark_received: 'Sparks',
  repost: 'Reposts', quote: 'Reposts',
  follow: 'Followers', new_follower: 'Followers', profile_view: 'Followers',
  circle_join: 'Circles', community_join: 'Circles', circle_invite: 'Circles', community: 'Circles',
  community_invite: 'Circles', circle_announcement: 'Circles', community_announcement: 'Circles',
  gift: 'Sparks', pulse_alert: 'Live', ai_recommendation: 'Creator', origin_attribution: 'Account',
};

export function getActivityCategory(notification: { type?: unknown; category?: unknown }): ActivityCategory | null {
  const explicit = typeof notification.category === 'string'
    ? CATEGORY_ALIASES[notification.category.trim().toLowerCase().replace(/[_-]+/g, ' ')]
      ?? CATEGORY_ALIASES[notification.category.trim().toLowerCase()]
    : undefined;
  if (explicit) return explicit;
  const type = typeof notification.type === 'string' ? notification.type.trim().toLowerCase() : '';
  return TYPE_CATEGORIES[type] ?? null;
}

export function matchesActivityCategory(
  notification: { type?: unknown; category?: unknown },
  tab: 'All' | ActivityCategory,
): boolean {
  return tab === 'All' || getActivityCategory(notification) === tab;
}
