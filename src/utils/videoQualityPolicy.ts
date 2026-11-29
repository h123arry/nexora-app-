export type VideoQualityPreference = 'low' | 'balanced' | 'high';
export type VideoNetworkProfile = { dataSaver?: boolean; saveData?: boolean; effectiveType?: string; downlink?: number; isWifi?: boolean };
/** Select an efficient source rendition without unnecessarily lowering quality on capable networks. */
export function getVideoQualityPreference(profile: VideoNetworkProfile): VideoQualityPreference {
  const effectiveType = String(profile.effectiveType || '').toLowerCase();
  const downlink = Number(profile.downlink || 0);
  if (profile.dataSaver || profile.saveData || ['slow-2g', '2g', '3g'].includes(effectiveType) || (downlink > 0 && downlink < 1.5)) return 'low';
  if (profile.isWifi || downlink >= 8) return 'high';
  return 'balanced';
}
