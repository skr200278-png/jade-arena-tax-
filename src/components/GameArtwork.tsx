import { useState } from 'react';
import { Gamepad2, Zap } from 'lucide-react';
import type { GameItem } from '../types';

interface GameArtworkProps {
  game: GameItem;
  className?: string;
}

export function GameArtwork({ game, className = '' }: GameArtworkProps) {
  const [imgError, setImgError] = useState(false);
  const src = game.thumbnailUrl || game.coverUrl;

  if (!src || imgError) {
    return (
      <div
        className={`relative overflow-hidden bg-gradient-to-br from-[#0A182E] via-[#0E223D] to-[#081326] ${className}`}
      >
        <svg
          viewBox="0 0 320 240"
          className="h-full w-full"
          aria-label={`${game.title} artwork`}
        >
          <defs>
            <radialGradient id={`glow-${game.id}`} cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.38" />
              <stop offset="60%" stopColor="#F59E0B" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#070D19" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="320" height="240" fill="#091324" />
          <circle cx="160" cy="115" r="95" fill={`url(#glow-${game.id})`} />
          <g stroke="#1E3354" strokeWidth="1" opacity="0.7">
            <line x1="60" y1="60" x2="260" y2="60" />
            <line x1="60" y1="115" x2="260" y2="115" />
            <line x1="60" y1="170" x2="260" y2="170" />
            <line x1="105" y1="30" x2="105" y2="200" />
            <line x1="160" y1="30" x2="160" y2="200" />
            <line x1="215" y1="30" x2="215" y2="200" />
          </g>
          <circle
            cx="160"
            cy="115"
            r="46"
            fill="#0D1D36"
            stroke="#10B981"
            strokeWidth="2.5"
          />
          <circle cx="215" cy="60" r="8" fill="#FBBF24" />
          <circle cx="105" cy="170" r="7" fill="#34D399" />
        </svg>
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/20 text-emerald-300 shadow-lg">
            {game.templateType === 'tap_challenge' || game.templateType === 'pulse_reflex' ? (
              <Zap className="h-6 w-6 text-amber-300" />
            ) : (
              <Gamepad2 className="h-6 w-6" />
            )}
          </div>
        </div>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#081020] via-transparent to-transparent" />
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#0A1324] ${className}`}>
      <img
        src={src}
        alt={game.title}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#091121]/90 via-[#091121]/20 to-transparent" />
    </div>
  );
}
