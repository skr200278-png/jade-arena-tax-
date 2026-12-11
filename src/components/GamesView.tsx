import { useState } from 'react';
import { Coins, Gamepad2, Play, Trophy } from 'lucide-react';
import type { GameCategoryItem, GameItem } from '../types';
import { AdsterraBanner } from './AdsterraBanner';
import { GameArtwork } from './GameArtwork';

interface GamesViewProps {
  games: GameItem[];
  categories: GameCategoryItem[];
  bannerKey?: string;
  adFree?: boolean;
  onPlayGame: (game: GameItem) => void;
}

export function GamesView({
  games,
  categories,
  bannerKey,
  adFree = false,
  onPlayGame,
}: GamesViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const categoryTabs = ['All', ...categories.map((c) => c.name)];
  const filtered =
    selectedCategory === 'All'
      ? games
      : games.filter((g) => g.category === selectedCategory);

  return (
    <div className="space-y-3.5 px-4 pb-4">
      <div>
        <h1 className="font-display text-xl font-bold text-white">
          Game Center
        </h1>
        <p className="text-xs text-slate-400">
          Dynamic games managed live from the Admin Registry
        </p>
      </div>

      {/* Category Filter Strip */}
      <div
        role="tablist"
        aria-label="Game categories"
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.06] bg-[#0B1426] p-1"
      >
        {categoryTabs.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-xl px-3 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {!adFree && <AdsterraBanner adKey={bannerKey} compact />}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0D172B]/90 p-8 text-center">
          <Gamepad2 className="mx-auto h-8 w-8 text-slate-500" />
          <p className="mt-2 font-display text-sm font-bold text-white">
            No games in this category
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Enable or publish games in the Admin Dashboard to show them here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {filtered.map((game, index) => {
            const isFullSpan = filtered.length % 2 === 1 && index === 0;
            return (
              <article
                key={game.id}
                className={`group flex flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0D172B]/95 backdrop-blur-md ${
                  isFullSpan ? 'col-span-2' : ''
                }`}
              >
                <div>
                  <GameArtwork
                    game={game}
                    className={
                      isFullSpan ? 'aspect-[16/8] w-full' : 'aspect-[4/3] w-full'
                    }
                  />
                  <div className="p-3 pb-2">
                    <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400">
                      <span className="truncate">{game.category}</span>
                      <span className="flex shrink-0 items-center gap-1 font-mono tabular-nums">
                        <Trophy className="h-3 w-3 text-emerald-400" />
                        {game.playCount || 0}
                      </span>
                    </div>
                    <h2 className="mt-1 truncate font-display text-sm font-bold text-white">
                      {game.title}
                    </h2>
                    <p className="mt-1 line-clamp-2 text-xs leading-snug text-slate-400">
                      {game.description}
                    </p>
                  </div>
                </div>

                <div className="px-3 pb-3 pt-1">
                  <div className="mb-2 flex items-center justify-between font-mono text-xs font-bold text-amber-400 tabular-nums">
                    <span className="flex items-center gap-1">
                      <Coins className="h-3.5 w-3.5 shrink-0" />
                      +{game.maxRewardLimit} PTS
                    </span>
                    <span className="font-sans text-[11px] font-medium text-slate-400">
                      {game.durationLabel || `${game.dailyPlayLimit}/day`}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onPlayGame(game)}
                    className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-3 py-2 font-display text-xs font-bold text-slate-950 shadow-md shadow-emerald-950/40 transition-transform active:scale-95"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Play Now
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
