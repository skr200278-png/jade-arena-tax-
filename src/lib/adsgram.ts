import { isGlobalAdFree, isWithinAdCooldown } from './adGuard';
import { showMonetagRewardedAd } from './monetag';

export async function showInGameRewardedAd(params: {
  adsGramBlockId?: string | null;
  monetagZoneId?: string | null;
  ymid?: string | null;
  adFree?: boolean;
}): Promise<{
  ok: boolean;
  provider?: 'Monetag' | 'Admin Ad-Free';
  reason?: 'skipped' | 'unavailable';
  message?: string;
}> {
  if (params.adFree || isGlobalAdFree()) {
    return { ok: true, provider: 'Admin Ad-Free' };
  }

  // Anti-ban spacing across placements so Monetag never receives rapid duplicate triggers
  if (isWithinAdCooldown(12_000)) {
    return {
      ok: false,
      reason: 'unavailable',
      message: 'Please wait a few seconds before claiming another ad.',
    };
  }

  const monetag = await showMonetagRewardedAd({
    zoneId: params.monetagZoneId,
    ymid: params.ymid,
  });
  if (monetag.ok) {
    return { ok: true, provider: 'Monetag' };
  }
  return {
    ok: false,
    reason: monetag.reason === 'skipped' ? 'skipped' : 'unavailable',
    message: monetag.message || 'No ad available right now. Please try again shortly.',
  };
}
