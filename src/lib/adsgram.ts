import { getGlobalAdCooldownRemainingSec, isGlobalAdFree, isWithinAdCooldown } from './adGuard';
import { showMonetagRewardedAd } from './monetag';

export async function showInGameRewardedAd(params: {
  adsGramBlockId?: string | null;
  monetagZoneId?: string | null;
  ymid?: string | null;
  adFree?: boolean;
}): Promise<{
  ok: boolean;
  provider?: 'Monetag' | 'Admin Ad-Free';
  reason?: 'skipped' | 'cooldown' | 'busy' | 'unavailable';
  message?: string;
}> {
  if (params.adFree || isGlobalAdFree()) {
    return { ok: true, provider: 'Admin Ad-Free' };
  }

  // Anti-ban spacing across placements so Monetag never receives rapid duplicate triggers
  if (isWithinAdCooldown(12_000)) {
    const rem = getGlobalAdCooldownRemainingSec(12_000);
    return {
      ok: false,
      reason: 'cooldown',
      message: `Please wait ${rem || 'a few'}s before claiming another ad.`,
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
    reason:
      monetag.reason === 'skipped'
        ? 'skipped'
        : monetag.reason === 'busy'
          ? 'busy'
          : 'unavailable',
    message: monetag.message || 'No ad available right now. Please try again shortly.',
  };
}
