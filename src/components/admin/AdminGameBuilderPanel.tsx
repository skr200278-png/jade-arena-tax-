import { useState } from 'react';
import { Eye, Plus, Rocket, Wand2 } from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  ARTWORK_PRESETS,
  BUILDER_TEMPLATES,
  type BuilderTemplateDefinition,
} from '../../data/defaultTemplates';
import { saveGameAsAdmin } from '../../services/adminService';
import type { GameItem, QuizQuestionConfig, TemplateConfig } from '../../types';

interface AdminGameBuilderPanelProps {
  adminUser: FirebaseUser;
  onPreviewGame: (game: GameItem) => void;
  onPublished: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function AdminGameBuilderPanel({
  adminUser,
  onPreviewGame,
  onPublished,
  onToast,
}: AdminGameBuilderPanelProps) {
  const [selected, setSelected] = useState<BuilderTemplateDefinition>(
    BUILDER_TEMPLATES[0]
  );
  const [title, setTitle] = useState(`${BUILDER_TEMPLATES[0].name} Pro`);
  const [description, setDescription] = useState(BUILDER_TEMPLATES[0].summary);
  const [instructions, setInstructions] = useState(
    BUILDER_TEMPLATES[0].defaultInstructions
  );
  const [thumbnailUrl, setThumbnailUrl] = useState(
    BUILDER_TEMPLATES[0].defaultThumbnail
  );
  const [rewardPoints, setRewardPoints] = useState(
    String(BUILDER_TEMPLATES[0].defaultReward)
  );
  const [maxRewardLimit, setMaxRewardLimit] = useState(
    String(BUILDER_TEMPLATES[0].defaultMaxReward)
  );
  const [featured, setFeatured] = useState(true);

  // Template-specific editors
  const [wheelPrizesStr, setWheelPrizesStr] = useState('50, 120, 80, 250, 100, 400, 75, 180');
  const [wordsStr, setWordsStr] = useState('EMERALD, VAULT, ARENA, CIPHER, TROPHY');
  const [tapDuration, setTapDuration] = useState('15');
  const [tapTarget, setTapTarget] = useState('20');
  const [questions, setQuestions] = useState<QuizQuestionConfig[]>(
    BUILDER_TEMPLATES[0].defaultConfig.questions || []
  );
  const [publishing, setPublishing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const pickTemplate = (tpl: BuilderTemplateDefinition) => {
    setSelected(tpl);
    setTitle(`${tpl.name} Edition`);
    setDescription(tpl.summary);
    setInstructions(tpl.defaultInstructions);
    setThumbnailUrl(tpl.defaultThumbnail);
    setRewardPoints(String(tpl.defaultReward));
    setMaxRewardLimit(String(tpl.defaultMaxReward));
    if (tpl.defaultConfig.questions) setQuestions(tpl.defaultConfig.questions);
    if (tpl.defaultConfig.wheelPrizes) {
      setWheelPrizesStr(tpl.defaultConfig.wheelPrizes.join(', '));
    }
    if (tpl.defaultConfig.words) setWordsStr(tpl.defaultConfig.words.join(', '));
    if (tpl.defaultConfig.durationSec) setTapDuration(String(tpl.defaultConfig.durationSec));
    if (tpl.defaultConfig.targetTaps) setTapTarget(String(tpl.defaultConfig.targetTaps));
  };

  const buildTemplateConfig = (): TemplateConfig => {
    if (selected.type === 'quiz') {
      return { durationSec: 45, questions };
    }
    if (selected.type === 'spin_wheel') {
      const parsed = wheelPrizesStr
        .split(',')
        .map((n) => Math.max(10, Number(n.trim()) || 50))
        .slice(0, 8);
      return { wheelPrizes: parsed.length >= 4 ? parsed : [50, 100, 200, 300] };
    }
    if (selected.type === 'word_puzzle') {
      const words = wordsStr
        .split(',')
        .map((w) => w.trim().toUpperCase())
        .filter((w) => w.length >= 3);
      return { words: words.length > 0 ? words : ['EMERALD', 'VAULT', 'ARENA'] };
    }
    if (selected.type === 'tap_challenge') {
      return {
        durationSec: Math.max(5, Number(tapDuration) || 15),
        targetTaps: Math.max(5, Number(tapTarget) || 20),
      };
    }
    return selected.defaultConfig;
  };

  const buildDraftGame = (): GameItem => ({
    id: 'preview_draft',
    title: title.trim() || selected.name,
    description: description.trim() || selected.summary,
    category: selected.category,
    thumbnailUrl,
    coverUrl: thumbnailUrl,
    sourceType: 'template',
    templateType: selected.type,
    templateConfig: buildTemplateConfig(),
    instructions,
    rewardPoints: Math.max(10, Number(rewardPoints) || selected.defaultReward),
    minScore: selected.defaultMinScore,
    maxRewardLimit: Math.max(10, Number(maxRewardLimit) || selected.defaultMaxReward),
    dailyPlayLimit: 10,
    durationLabel: selected.defaultDurationLabel,
    featured,
    enabled: true,
    playCount: 0,
    verifiedRevenue: 0,
  });

  const handlePublish = async () => {
    setErrorMsg('');
    if (!title.trim()) {
      setErrorMsg('Game title is required.');
      return;
    }
    const rew = Math.max(10, Number(rewardPoints) || selected.defaultReward);
    const maxRew = Math.max(10, Number(maxRewardLimit) || selected.defaultMaxReward);
    if (rew > 1000 || maxRew > 1000) {
      setErrorMsg('Reward points and max limit cannot exceed 1,000 PTS.');
      return;
    }

    setPublishing(true);
    try {
      const draft = buildDraftGame();
      await saveGameAsAdmin(
        {
          title: draft.title,
          description: draft.description,
          category: draft.category,
          thumbnailUrl: draft.thumbnailUrl,
          coverUrl: draft.coverUrl,
          sourceType: 'template',
          templateType: draft.templateType,
          templateConfig: draft.templateConfig,
          instructions: draft.instructions,
          rewardPoints: rew,
          minScore: draft.minScore,
          maxRewardLimit: maxRew,
          dailyPlayLimit: draft.dailyPlayLimit,
          durationLabel: draft.durationLabel,
          featured: draft.featured,
          enabled: true,
        },
        true,
        adminUser
      );
      await onPublished();
      onToast(`Published "${draft.title}" to User Game Center`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to publish game.';
      setErrorMsg(msg);
      onToast(msg);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="font-display text-base font-bold text-white">
          Admin Game Builder
        </h2>
        <p className="text-xs text-slate-400">
          Select a playable template, customize rules, preview, and publish live
        </p>
      </div>

      {/* 6 Playable Template Cards */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {BUILDER_TEMPLATES.map((tpl) => {
          const active = selected.type === tpl.type;
          return (
            <button
              key={tpl.type}
              type="button"
              onClick={() => pickTemplate(tpl)}
              className={`rounded-2xl border p-3 text-left transition-colors ${
                active
                  ? 'border-emerald-400 bg-emerald-500/15'
                  : 'border-white/[0.08] bg-[#0D172B]/90 hover:border-white/20'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-display text-xs font-bold text-white">
                  {tpl.name}
                </span>
                <Wand2
                  className={`h-3.5 w-3.5 ${
                    active ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                />
              </div>
              <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">
                {tpl.summary}
              </p>
            </button>
          );
        })}
      </div>

      {/* Configuration Form */}
      <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-3.5">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Game Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Reward &amp; Max Limit (PTS)
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={rewardPoints}
                onChange={(e) => setRewardPoints(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
              />
              <input
                type="number"
                value={maxRewardLimit}
                onChange={(e) => setMaxRewardLimit(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">
            Rules &amp; Instructions
          </label>
          <input
            type="text"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 text-xs text-white"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">
            Artwork
          </label>
          <div className="flex flex-wrap gap-1.5">
            {ARTWORK_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setThumbnailUrl(p.url)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                  thumbnailUrl === p.url
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                    : 'border-white/10 bg-white/5 text-slate-300'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Template-specific Controls */}
        {selected.type === 'spin_wheel' && (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Wheel Prize Segments (comma separated PTS)
            </label>
            <input
              type="text"
              value={wheelPrizesStr}
              onChange={(e) => setWheelPrizesStr(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
            />
          </div>
        )}

        {selected.type === 'word_puzzle' && (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Word List (comma separated)
            </label>
            <input
              type="text"
              value={wordsStr}
              onChange={(e) => setWordsStr(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
            />
          </div>
        )}

        {selected.type === 'tap_challenge' && (
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-xs text-slate-300">Duration (sec)</label>
              <input
                type="number"
                value={tapDuration}
                onChange={(e) => setTapDuration(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-300">Target Taps</label>
              <input
                type="number"
                value={tapTarget}
                onChange={(e) => setTapTarget(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-white/10 bg-[#081020] px-3 font-mono text-xs text-white"
              />
            </div>
          </div>
        )}

        {selected.type === 'quiz' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                Quiz Questions ({questions.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setQuestions((prev) => [
                    ...prev,
                    {
                      question: 'New bonus trivia question?',
                      options: ['Option A', 'Option B', 'Option C', 'Option D'],
                      correctIndex: 0,
                    },
                  ])
                }
                className="flex items-center gap-1 text-xs font-semibold text-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" /> Add Question
              </button>
            </div>
            {questions.map((q, qi) => (
              <div
                key={qi}
                className="space-y-1.5 rounded-xl border border-white/[0.06] bg-[#081020] p-2.5"
              >
                <input
                  type="text"
                  value={q.question}
                  onChange={(e) =>
                    setQuestions((prev) =>
                      prev.map((item, i) =>
                        i === qi ? { ...item, question: e.target.value } : item
                      )
                    )
                  }
                  className="min-h-[36px] w-full rounded-lg border border-white/10 bg-[#0D172B] px-2.5 text-xs text-white"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  {q.options.map((opt, oi) => (
                    <div key={oi} className="flex items-center gap-1">
                      <input
                        type="radio"
                        name={`q-${qi}`}
                        checked={q.correctIndex === oi}
                        onChange={() =>
                          setQuestions((prev) =>
                            prev.map((item, i) =>
                              i === qi ? { ...item, correctIndex: oi } : item
                            )
                          )
                        }
                      />
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) =>
                          setQuestions((prev) =>
                            prev.map((item, i) => {
                              if (i !== qi) return item;
                              const nextOpts = [...item.options] as [
                                string,
                                string,
                                string,
                                string,
                              ];
                              nextOpts[oi] = e.target.value;
                              return { ...item, options: nextOpts };
                            })
                          )
                        }
                        className="min-h-[32px] w-full rounded-lg border border-white/10 bg-[#0D172B] px-2 text-[11px] text-white"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <label className="flex items-center gap-2 text-xs text-slate-200">
          <input
            type="checkbox"
            checked={featured}
            onChange={(e) => setFeatured(e.target.checked)}
            className="accent-amber-400"
          />
          Feature on Home Screen upon publish
        </label>

        {errorMsg && (
          <p className="text-xs font-medium text-rose-400" role="alert">
            {errorMsg}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => onPreviewGame(buildDraftGame())}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] text-xs font-bold text-white"
          >
            <Eye className="h-4 w-4 text-emerald-400" />
            Preview Game
          </button>
          <button
            type="button"
            disabled={publishing}
            onClick={handlePublish}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 text-xs font-bold text-slate-950"
          >
            <Rocket className="h-4 w-4" />
            {publishing ? 'Publishing...' : 'Publish Live'}
          </button>
        </div>
      </div>
    </div>
  );
}
