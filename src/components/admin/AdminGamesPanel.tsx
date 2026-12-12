import { useState, type FormEvent } from 'react';
import {
  Check,
  Edit3,
  Eye,
  EyeOff,
  Play,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { ARTWORK_PRESETS, BUILDER_TEMPLATES } from '../../data/defaultTemplates';
import {
  deleteGameAsAdmin,
  publishNewLevelUpGamesIfNeeded,
  saveGameAsAdmin,
  setAllGamesDailyLimitAsAdmin,
  toggleGameFieldAsAdmin,
} from '../../services/adminService';
import type {
  GameCategoryItem,
  GameItem,
  GameSourceType,
  GameTemplateType,
} from '../../types';

interface AdminGamesPanelProps {
  games: GameItem[];
  categories: GameCategoryItem[];
  adminUser: FirebaseUser;
  onRefresh: () => Promise<void>;
  onPreviewGame: (game: GameItem) => void;
  onToast: (msg: string) => void;
}

const TEMPLATE_OPTIONS: Array<{ value: GameTemplateType; label: string }> = [
  { value: 'emerald_striker', label: 'Emerald Striker (Arcade)' },
  { value: 'vault_cracker', label: 'Vault Cracker (Timing)' },
  { value: 'aegis_mines', label: 'Aegis Mines (Strategy)' },
  { value: 'royal_dice', label: 'Royal Dice Duel' },
  { value: 'quiz', label: 'Quiz Game' },
  { value: 'memory', label: 'Memory Match' },
  { value: 'number_puzzle', label: 'Number Puzzle' },
  { value: 'tap_challenge', label: 'Tap Challenge' },
  { value: 'spin_wheel', label: 'Spin Wheel' },
  { value: 'word_puzzle', label: 'Word Puzzle' },
  { value: 'mini_farm_life', label: 'Mini Farm Life (Level + Ads)' },
  { value: 'mining_tycoon', label: 'Mining Tycoon (Idle + Ads)' },
  { value: 'fish_catcher', label: 'Fish Catcher (Deep Sea + Ads)' },
  { value: 'tower_builder', label: 'Tower Builder (Skyscraper + Ads)' },
];

export function AdminGamesPanel({
  games,
  categories,
  adminUser,
  onRefresh,
  onPreviewGame,
  onToast,
}: AdminGamesPanelProps) {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<GameItem | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<GameItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [publishingPack, setPublishingPack] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Form fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(categories[0]?.name || 'Arcade');
  const [thumbnailUrl, setThumbnailUrl] = useState(ARTWORK_PRESETS[0].url);
  const [coverUrl, setCoverUrl] = useState(ARTWORK_PRESETS[0].url);
  const [sourceType, setSourceType] = useState<GameSourceType>('template');
  const [templateType, setTemplateType] = useState<GameTemplateType>('tap_challenge');
  const [gameUrl, setGameUrl] = useState('');
  const [sandboxHtml, setSandboxHtml] = useState('');
  const [instructions, setInstructions] = useState('');
  const [rewardPoints, setRewardPoints] = useState('45');
  const [minScore, setMinScore] = useState('1');
  const [maxRewardLimit, setMaxRewardLimit] = useState('65');
  const [dailyPlayLimit, setDailyPlayLimit] = useState('3');
  const [durationLabel, setDurationLabel] = useState('15s');
  const [featured, setFeatured] = useState(false);
  const [enabled, setEnabled] = useState(true);

  const openNew = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setCategory(categories[0]?.name || 'Arcade');
    setThumbnailUrl(ARTWORK_PRESETS[0].url);
    setCoverUrl(ARTWORK_PRESETS[0].url);
    setSourceType('template');
    setTemplateType('tap_challenge');
    setGameUrl('');
    setSandboxHtml('');
    setInstructions('Complete the round and watch the Monetag claim ad to collect points.');
    setRewardPoints('45');
    setMinScore('1');
    setMaxRewardLimit('65');
    setDailyPlayLimit('3');
    setDurationLabel('15s');
    setFeatured(false);
    setEnabled(true);
    setErrorMsg('');
    setShowForm(true);
  };

  const openEdit = (g: GameItem) => {
    setEditing(g);
    setTitle(g.title);
    setDescription(g.description);
    setCategory(g.category);
    setThumbnailUrl(g.thumbnailUrl || ARTWORK_PRESETS[0].url);
    setCoverUrl(g.coverUrl || g.thumbnailUrl || ARTWORK_PRESETS[0].url);
    setSourceType(g.sourceType);
    setTemplateType(g.templateType || 'tap_challenge');
    setGameUrl(g.gameUrl || '');
    setSandboxHtml(g.sandboxHtml || '');
    setInstructions(g.instructions || '');
    setRewardPoints(String(g.rewardPoints));
    setMinScore(String(g.minScore));
    setMaxRewardLimit(String(g.maxRewardLimit));
    setDailyPlayLimit(String(g.dailyPlayLimit));
    setDurationLabel(g.durationLabel || '15s');
    setFeatured(g.featured);
    setEnabled(g.enabled);
    setErrorMsg('');
    setShowForm(true);
  };

  const handleHtmlFileUpload = (file: File | undefined) => {
    if (!file) return;
    setErrorMsg('');
    if (file.size > 32000) {
      setErrorMsg(
        `HTML5 package "${file.name}" is ${Math.round(file.size / 1024)}KB (max 32KB).`
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (reader.result.length > 32000) {
          setErrorMsg('HTML5 package content exceeds 32,000 characters.');
          return;
        }
        setSandboxHtml(reader.result);
      }
    };
    reader.onerror = () => {
      setErrorMsg('Failed to read HTML5 package file.');
    };
    reader.readAsText(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!title.trim() || !description.trim()) {
      setErrorMsg('Game title and description are required.');
      return;
    }
    const rewPts = Math.max(0, Number(rewardPoints) || 0);
    const maxRew = Math.max(0, Number(maxRewardLimit) || 0);
    if (rewPts > 1000 || maxRew > 1000) {
      setErrorMsg('Reward points and Max Reward limit cannot exceed 1,000 PTS.');
      return;
    }

    setSaving(true);
    try {
      await saveGameAsAdmin(
        {
          id: editing?.id,
          playCount: editing?.playCount ?? 0,
          verifiedRevenue: editing?.verifiedRevenue ?? 0,
          title: title.trim(),
          description: description.trim(),
          category,
          thumbnailUrl: thumbnailUrl.trim(),
          coverUrl: coverUrl.trim() || thumbnailUrl.trim(),
          sourceType,
          templateType: sourceType === 'template' ? templateType : undefined,
          gameUrl: sourceType === 'html5_url' ? gameUrl.trim() : undefined,
          sandboxHtml: sourceType === 'sandbox_bundle' ? sandboxHtml.trim() : undefined,
          templateConfig: editing?.templateConfig,
          instructions: instructions.trim(),
          rewardPoints: rewPts,
          minScore: Math.max(0, Number(minScore) || 0),
          maxRewardLimit: maxRew,
          dailyPlayLimit: Math.max(1, Number(dailyPlayLimit) || 10),
          durationLabel: durationLabel.trim(),
          featured,
          enabled,
        },
        !editing,
        adminUser
      );
      setShowForm(false);
      await onRefresh();
      onToast(editing ? `Updated "${title.trim()}"` : `Published "${title.trim()}"`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save game.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = games.filter(
    (g) =>
      g.title.toLowerCase().includes(search.toLowerCase()) ||
      g.category.toLowerCase().includes(search.toLowerCase())
  );

  const [updatingLimits, setUpdatingLimits] = useState(false);

  const handleSetAllDailyLimit = async () => {
    setUpdatingLimits(true);
    try {
      const updated = await setAllGamesDailyLimitAsAdmin(3, adminUser);
      await onRefresh();
      onToast(
        updated > 0
          ? `Set 3 plays/day limit across ${updated} game(s)!`
          : 'All games are already limited to 3 plays/day!'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update game limits.');
    } finally {
      setUpdatingLimits(false);
    }
  };

  const handlePublishLevelUpPack = async () => {
    setPublishingPack(true);
    try {
      const added = await publishNewLevelUpGamesIfNeeded(adminUser, true);
      await onRefresh();
      onToast(
        added > 0
          ? `Published ${added} new level-up games to Game Center!`
          : 'All 4 level-up games are already published!'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to publish level-up games.');
    } finally {
      setPublishingPack(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-bold text-white">
            Game Registry
          </h2>
          <p className="text-xs text-slate-400">
            Changes sync immediately to the User Game Center
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={updatingLimits}
            onClick={() => void handleSetAllDailyLimit()}
            className="flex min-h-[38px] items-center gap-1 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-300 active:scale-95 disabled:opacity-50"
          >
            {updatingLimits ? 'Updating...' : 'All Games 3/Day'}
          </button>
          <button
            type="button"
            disabled={publishingPack}
            onClick={() => void handlePublishLevelUpPack()}
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3 text-xs font-bold text-amber-300 active:scale-95 disabled:opacity-50"
          >
            {publishingPack ? 'Publishing...' : 'Publish 4 Level-Up Games'}
          </button>
          <button
            type="button"
            onClick={openNew}
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 active:scale-95"
          >
            <Plus className="h-4 w-4" />
            Add Game
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search games or categories..."
          className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#0B1426] pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
        />
      </div>

      {/* Games List */}
      <div className="space-y-2.5">
        {filtered.map((game) => (
          <div
            key={game.id}
            className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3"
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="truncate font-display text-sm font-bold text-white">
                    {game.title}
                  </h3>
                  <span
                    className={`shrink-0 text-[11px] font-semibold ${
                      game.enabled ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {game.enabled ? 'Live' : 'Disabled'}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {game.category} · {game.sourceType} · Reward +{game.rewardPoints} (Max{' '}
                  {game.maxRewardLimit}) · {game.dailyPlayLimit}/day
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-amber-400 tabular-nums">
                  Plays: {game.playCount || 0} · Revenue: $
                  {(game.verifiedRevenue || 0).toFixed(2)}
                </p>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onPreviewGame(game)}
                className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-slate-200"
              >
                <Play className="h-3 w-3" />
                Play
              </button>
              <button
                type="button"
                onClick={() => openEdit(game)}
                className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-slate-200"
              >
                <Edit3 className="h-3 w-3" />
                Edit
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await toggleGameFieldAsAdmin(game, 'enabled', !game.enabled, adminUser);
                    await onRefresh();
                    onToast(`${game.title} ${!game.enabled ? 'enabled' : 'disabled'}`);
                  } catch (err) {
                    onToast(err instanceof Error ? err.message : 'Unable to update game status');
                  }
                }}
                className={`flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold ${
                  game.enabled
                    ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                    : 'border-white/10 bg-white/5 text-slate-400'
                }`}
              >
                {game.enabled ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                {game.enabled ? 'Enabled' : 'Enable'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await toggleGameFieldAsAdmin(game, 'featured', !game.featured, adminUser);
                    await onRefresh();
                    onToast(
                      `${game.title} ${!game.featured ? 'featured on Home' : 'removed from Home'}`
                    );
                  } catch (err) {
                    onToast(err instanceof Error ? err.message : 'Unable to update feature flag');
                  }
                }}
                className={`flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold ${
                  game.featured
                    ? 'border-amber-400/40 bg-amber-500/15 text-amber-300'
                    : 'border-white/10 bg-white/5 text-slate-400'
                }`}
              >
                <Star className="h-3 w-3" />
                {game.featured ? 'Featured' : 'Feature'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(game)}
                className="flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 text-[11px] font-semibold text-rose-300"
              >
                <Trash2 className="h-3 w-3" />
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Add / Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0A1324] p-4 sm:rounded-3xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">
                {editing ? `Edit ${editing.title}` : 'Add New Game'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Game Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Short Description
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                  className="w-full rounded-xl border border-white/10 bg-[#081020] p-2.5 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Source Type
                  </label>
                  <select
                    value={sourceType}
                    onChange={(e) => setSourceType(e.target.value as GameSourceType)}
                    className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                  >
                    <option value="template">Built-in Template</option>
                    <option value="html5_url">HTTPS Game URL</option>
                    <option value="sandbox_bundle">HTML5 Package</option>
                  </select>
                </div>
              </div>

              {sourceType === 'template' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Game Template
                  </label>
                  <select
                    value={templateType}
                    onChange={(e) => {
                      const nextTpl = e.target.value as GameTemplateType;
                      setTemplateType(nextTpl);
                      if (!editing) {
                        const preset = BUILDER_TEMPLATES.find((t) => t.type === nextTpl);
                        if (preset) {
                          setTitle(preset.name);
                          setDescription(preset.summary);
                          setCategory(preset.category);
                          setInstructions(preset.defaultInstructions);
                          setRewardPoints(String(preset.defaultReward));
                          setMinScore(String(preset.defaultMinScore));
                          setMaxRewardLimit(String(preset.defaultMaxReward));
                          setDurationLabel(preset.defaultDurationLabel);
                          setThumbnailUrl(preset.defaultThumbnail);
                          setCoverUrl(preset.defaultThumbnail);
                        }
                      }
                    }}
                    className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                  >
                    {TEMPLATE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {sourceType === 'html5_url' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Trusted HTTPS Game URL (runs sandboxed)
                  </label>
                  <input
                    type="url"
                    value={gameUrl}
                    onChange={(e) => setGameUrl(e.target.value)}
                    placeholder="https://cdn.example.com/my-game/index.html"
                    className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                  />
                </div>
              )}

              {sourceType === 'sandbox_bundle' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Upload HTML5 Package (.html, max 32KB) or Paste Markup
                  </label>
                  <input
                    type="file"
                    accept=".html,.htm"
                    onChange={(e) => handleHtmlFileUpload(e.target.files?.[0])}
                    className="block w-full text-xs text-slate-300"
                  />
                  <textarea
                    rows={3}
                    value={sandboxHtml}
                    onChange={(e) => setSandboxHtml(e.target.value)}
                    placeholder="<!doctype html><html>...</html>"
                    className="w-full rounded-xl border border-white/10 bg-[#081020] p-2.5 font-mono text-[11px] text-white"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Artwork Preset or Thumbnail URL
                </label>
                <div className="mb-1.5 flex flex-wrap gap-1.5">
                  {ARTWORK_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setThumbnailUrl(preset.url);
                        setCoverUrl(preset.url);
                      }}
                      className={`rounded-lg border px-2 py-1 text-[11px] ${
                        thumbnailUrl === preset.url
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                          : 'border-white/10 bg-white/5 text-slate-300'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={thumbnailUrl}
                  onChange={(e) => setThumbnailUrl(e.target.value)}
                  placeholder="Thumbnail URL"
                  className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Game Instructions
                </label>
                <input
                  type="text"
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Reward (max 1000)</label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={rewardPoints}
                    onChange={(e) => setRewardPoints(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Min Score</label>
                  <input
                    type="number"
                    min={0}
                    value={minScore}
                    onChange={(e) => setMinScore(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Max Reward (≤1000)</label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={maxRewardLimit}
                    onChange={(e) => setMaxRewardLimit(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">Daily Limit</label>
                  <input
                    type="number"
                    min={1}
                    value={dailyPlayLimit}
                    onChange={(e) => setDailyPlayLimit(e.target.value)}
                    className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-2.5 font-mono text-xs text-white"
                  />
                </div>
              </div>

              <div className="flex items-center gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  Enabled in Game Center
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={featured}
                    onChange={(e) => setFeatured(e.target.checked)}
                    className="accent-amber-400"
                  />
                  Feature on Home
                </label>
              </div>

              {errorMsg && (
                <p className="text-xs font-medium text-rose-400" role="alert">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={saving}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-slate-950"
              >
                <Check className="h-4 w-4" />
                {saving ? 'Saving to Registry...' : editing ? 'Save Changes' : 'Publish Game'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-rose-500/30 bg-[#0D172B] p-5">
            <h3 className="font-display text-base font-bold text-white">
              Delete "{confirmDelete.title}"?
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              This removes the game from the live Game Center immediately.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="min-h-[42px] flex-1 rounded-xl border border-white/10 bg-white/5 text-xs font-semibold text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const targetTitle = confirmDelete.title;
                    await deleteGameAsAdmin(confirmDelete, adminUser);
                    setConfirmDelete(null);
                    await onRefresh();
                    onToast(`Deleted "${targetTitle}"`);
                  } catch (err) {
                    setConfirmDelete(null);
                    onToast(err instanceof Error ? err.message : 'Unable to delete game');
                  }
                }}
                className="min-h-[42px] flex-1 rounded-xl bg-rose-500 text-xs font-bold text-white"
              >
                Delete Game
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
