/**
 * Rewarded ad slot abstraction.
 * In preview mode, renders a simulated countdown player.
 * To integrate a real SDK later (e.g. Google AdMob, AdSense, Unity Ads),
 * replace the slot playback hook in AdGateModal with your SDK's rewarded-ad callback.
 */

export interface RewardedAdSlot {
  id: string;
  stepNumber: 1 | 2;
  sponsorName: string;
  headline: string;
  tagline: string;
  ctaLabel: string;
  durationSeconds: number;
  accent: 'emerald' | 'violet';
}

export const PREVIEW_AD_SLOTS: RewardedAdSlot[] = [
  {
    id: 'slot-1-momentum',
    stepNumber: 1,
    sponsorName: 'Sponsor Preview · 1 of 2',
    headline: 'Focus Timer Pro — Deep Work Sessions',
    tagline: 'Block distractions and finish your afternoon study block without breaking flow.',
    ctaLabel: 'Reward unlocks after countdown',
    durationSeconds: 5,
    accent: 'emerald',
  },
  {
    id: 'slot-2-recovery',
    stepNumber: 2,
    sponsorName: 'Sponsor Preview · 2 of 2',
    headline: 'Hydrate+ Smart Reminder',
    tagline: 'Simple hydration nudges built for busy mornings and late-night wind-downs.',
    ctaLabel: 'Day 6 unlocks after this ad',
    durationSeconds: 5,
    accent: 'violet',
  },
];
