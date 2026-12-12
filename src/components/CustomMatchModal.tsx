import { useState } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  KeyRound,
  ShieldCheck,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { showInGameRewardedAd } from '../lib/adsgram';
import { fetchCustomMatchRoomSecret, registerForCustomMatch } from '../services/userService';
import type {
  CustomMatchEntryItem,
  CustomMatchItem,
  CustomMatchSecret,
  UserProfile,
} from '../types';

interface CustomMatchModalProps {
  profile: UserProfile | null;
  matches: CustomMatchItem[];
  entries: CustomMatchEntryItem[];
  adFree?: boolean;
  adsGramBlockId?: string;
  monetagZoneId?: string;
  onClose: () => void;
  onSignIn: () => void;
  onToast: (msg: string, pts?: number) => void;
  onAdWatched?: (provider: string, source: string) => void;
}

export function CustomMatchModal({
  profile,
  matches,
  entries,
  adFree = false,
  adsGramBlockId,
  monetagZoneId,
  onClose,
  onSignIn,
  onToast,
  onAdWatched,
}: CustomMatchModalProps) {
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [ffUid, setFfUid] = useState('');
  const [ffName, setFfName] = useState('');
  const [squadName, setSquadName] = useState('');
  const [squadMembers, setSquadMembers] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [secretsMap, setSecretsMap] = useState<Record<string, CustomMatchSecret | null>>({});
  const [loadingRoomId, setLoadingRoomId] = useState<string | null>(null);

  const entryByMatch = new Map(entries.map((e) => [e.matchId, e]));

  const handleRegister = async (match: CustomMatchItem) => {
    if (!profile) {
      onSignIn();
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    try {
      await registerForCustomMatch({
        user: profile,
        match,
        ffUid,
        ffName,
        squadName,
        squadMembers,
      });
      setSelectedMatchId(null);
      setFfUid('');
      setFfName('');
      setSquadName('');
      setSquadMembers('');
      onToast(`Registered for ${match.title}!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to register right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevealRoom = async (match: CustomMatchItem) => {
    if (!profile) {
      onSignIn();
      return;
    }
    setLoadingRoomId(match.id);
    try {
      // Optionally show a quick rewarded ad before revealing Room ID (fails open if no fill so players never miss a match)
      if (!adFree) {
        const adRes = await showInGameRewardedAd({
          adsGramBlockId,
          monetagZoneId,
          ymid: profile.telegramId || profile.uid,
          adFree,
        }).catch(() => undefined);
        if (adRes?.ok && adRes.provider && adRes.provider !== 'Admin Ad-Free') {
          onAdWatched?.(adRes.provider, `${match.title} · Room Ad`);
        }
      }
      const secret = await fetchCustomMatchRoomSecret(match.id);
      setSecretsMap((prev) => ({ ...prev, [match.id]: secret }));
      if (!secret || (!secret.roomId && !secret.roomPassword)) {
        onToast('Admin has not posted the Room ID & Password yet. Check 10 mins before match!');
      }
    } finally {
      setLoadingRoomId(null);
    }
  };

  const copyValue = async (label: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      onToast(`${label} copied: ${val}`);
    } catch {
      onToast(`${label}: ${val}`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-amber-400/25 bg-[#091224] sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] bg-gradient-to-r from-amber-500/15 via-[#0B1426] to-emerald-500/10 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/35 bg-amber-500/20">
              <Crosshair className="h-5 w-5 text-amber-300" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Free Fire Weekly Custom
              </h2>
              <p className="text-[11px] text-slate-300">
                Solo &amp; Squad · Manual Room ID &amp; Verified Prizes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Custom Matches"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300"
            >
              {errorMsg}
            </div>
          )}

          {matches.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-6 text-center">
              <Trophy className="mx-auto h-8 w-8 text-amber-400" />
              <h3 className="mt-2 font-display text-sm font-bold text-white">
                No Active Custom Match Yet
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Admin schedules a new Solo or Squad Free Fire room every week. Stay tuned!
              </p>
            </div>
          ) : (
            matches.map((match) => {
              const myEntry = entryByMatch.get(match.id);
              const isFull = match.registeredCount >= match.maxSlots;
              const isRegisteringHere = selectedMatchId === match.id;
              const revealedSecret = secretsMap[match.id];

              return (
                <div
                  key={match.id}
                  className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0D172B]/95 p-3.5"
                >
                  {match.bannerThemeUrl && (
                    <div className="mb-3 h-28 w-full overflow-hidden rounded-xl border border-amber-400/30 bg-black/50">
                      <img
                        src={match.bannerThemeUrl}
                        alt={match.title}
                        className="h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                            match.mode === 'Squad'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-sky-500/20 text-sky-300'
                          }`}
                        >
                          {match.mode}
                        </span>
                        <span className="rounded-md bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                          {match.mapName}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                            match.status === 'open'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : match.status === 'live'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-white/10 text-slate-400'
                          }`}
                        >
                          {match.status === 'live' ? 'Room Live' : match.status}
                        </span>
                      </div>

                      <h3 className="mt-1.5 font-display text-sm font-bold text-white">
                        {match.title}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Schedule: <span className="text-slate-200">{match.scheduledAt}</span>
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="font-mono text-xs font-bold text-amber-400 tabular-nums">
                        {match.prizePoolPts.toLocaleString()} PTS Pool
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {match.entryFeePts > 0 ? `Entry ${match.entryFeePts} PTS` : 'Free Entry'}
                      </p>
                    </div>
                  </div>

                  <p className="mt-2 rounded-xl border border-amber-400/20 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-200">
                    {match.prizeSummary}
                  </p>

                  {match.rulesNote && (
                    <p className="mt-1.5 text-[11px] text-slate-400">{match.rulesNote}</p>
                  )}

                  {match.winnerSummary && (
                    <p className="mt-1.5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300">
                      Winners: {match.winnerSummary}
                    </p>
                  )}

                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-300">
                    <span className="flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-emerald-400" />
                      Slots:{' '}
                      <span className="font-mono font-bold text-white tabular-nums">
                        {match.registeredCount}/{match.maxSlots}
                      </span>
                    </span>
                    {myEntry && (
                      <span className="flex items-center gap-1 font-semibold text-emerald-400">
                        <Check className="h-3.5 w-3.5" />
                        Registered ({myEntry.ffName})
                      </span>
                    )}
                  </div>

                  {/* Registered User: Reveal Room ID & Password */}
                  {myEntry && (
                    <div className="mt-3 rounded-xl border border-emerald-500/25 bg-[#081020] p-3">
                      {revealedSecret && revealedSecret.roomId ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-400">Room ID:</span>
                            <button
                              type="button"
                              onClick={() => void copyValue('Room ID', revealedSecret.roomId)}
                              className="flex items-center gap-1 font-mono font-bold text-emerald-300"
                            >
                              {revealedSecret.roomId}
                              <Copy className="h-3 w-3" />
                            </button>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-400">Password:</span>
                            <button
                              type="button"
                              onClick={() =>
                                void copyValue('Password', revealedSecret.roomPassword)
                              }
                              className="flex items-center gap-1 font-mono font-bold text-amber-300"
                            >
                              {revealedSecret.roomPassword}
                              <Copy className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={loadingRoomId === match.id}
                          onClick={() => void handleRevealRoom(match)}
                          className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500/20 text-xs font-bold text-emerald-300 hover:bg-emerald-500/30"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          {loadingRoomId === match.id
                            ? 'Checking Room...'
                            : 'View Room ID & Password'}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Unregistered User: Join Form or CTA */}
                  {!myEntry && match.status === 'open' && !isFull && (
                    <div className="mt-3">
                      {isRegisteringHere ? (
                        <div className="space-y-2 rounded-xl border border-white/10 bg-[#081020] p-3">
                          <input
                            type="text"
                            value={ffUid}
                            onChange={(e) => setFfUid(e.target.value)}
                            placeholder="Your Free Fire UID (e.g. 2145908732)"
                            className="min-h-[38px] w-full rounded-lg border border-white/10 bg-[#0B1426] px-3 text-xs text-white placeholder:text-slate-500"
                          />
                          <input
                            type="text"
                            value={ffName}
                            onChange={(e) => setFfName(e.target.value)}
                            placeholder="Your Free Fire In-Game Name"
                            className="min-h-[38px] w-full rounded-lg border border-white/10 bg-[#0B1426] px-3 text-xs text-white placeholder:text-slate-500"
                          />
                          {match.mode === 'Squad' && (
                            <>
                              <input
                                type="text"
                                value={squadName}
                                onChange={(e) => setSquadName(e.target.value)}
                                placeholder="Squad / Team Name"
                                className="min-h-[38px] w-full rounded-lg border border-white/10 bg-[#0B1426] px-3 text-xs text-white placeholder:text-slate-500"
                              />
                              <textarea
                                rows={2}
                                value={squadMembers}
                                onChange={(e) => setSquadMembers(e.target.value)}
                                placeholder="Teammates Names & UIDs (optional or up to 3 players)"
                                className="w-full rounded-lg border border-white/10 bg-[#0B1426] p-2.5 text-xs text-white placeholder:text-slate-500"
                              />
                            </>
                          )}
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedMatchId(null)}
                              className="min-h-[38px] flex-1 rounded-lg border border-white/10 bg-white/5 text-xs font-semibold text-slate-300"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => void handleRegister(match)}
                              className="flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-lg bg-amber-400 text-xs font-bold text-slate-950 disabled:opacity-50"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              {submitting
                                ? 'Joining...'
                                : match.entryFeePts > 0
                                  ? `Pay ${match.entryFeePts} & Join`
                                  : 'Confirm Join'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (!profile) {
                              onSignIn();
                              return;
                            }
                            setErrorMsg('');
                            setSelectedMatchId(match.id);
                          }}
                          className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-xs font-bold text-slate-950 active:scale-[0.98]"
                        >
                          <Crosshair className="h-4 w-4" />
                          Join {match.mode} Match (
                          {match.entryFeePts > 0 ? `${match.entryFeePts} PTS` : 'Free'})
                        </button>
                      )}
                    </div>
                  )}

                  {!myEntry && (match.status !== 'open' || isFull) && (
                    <p className="mt-2.5 rounded-xl border border-white/10 bg-white/5 py-2 text-center text-[11px] font-semibold text-slate-400">
                      {isFull
                        ? 'Slots Full'
                        : match.status === 'completed'
                          ? 'Match Completed'
                          : 'Registration Closed'}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
