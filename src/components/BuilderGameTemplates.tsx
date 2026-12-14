import { useEffect, useRef, useState } from 'react';
import { Check, RotateCcw, Sparkles, Timer, Zap } from 'lucide-react';
import type { TemplateConfig } from '../types';
import { playSound } from '../utils/sound';

export interface TemplatePlayProps {
  config?: TemplateConfig;
  rewardPoints: number;
  maxRewardLimit: number;
  soundEnabled: boolean;
  onFinish: (rawScore: number, pointsCandidate: number, note: string) => void;
}

/* 1. QUIZ GAME TEMPLATE */
export function QuizTemplateGame({
  config,
  rewardPoints,
  maxRewardLimit,
  soundEnabled,
  onFinish,
}: TemplatePlayProps) {
  const questions =
    config?.questions && config.questions.length > 0
      ? config.questions
      : [
          {
            question: 'Which asset powers the JadeArena ledger?',
            options: ['Emerald PTS', 'Paper Scrip', 'Copper Dust', 'Iron Shard'],
            correctIndex: 0,
          },
          {
            question: 'What prevents duplicate task claims?',
            options: ['Honor system', 'Deterministic task_claims ID', 'Browser refresh', 'Local cache'],
            correctIndex: 1,
          },
        ];

  const [idx, setIdx] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const q = questions[idx];

  const selectOption = (optIdx: number) => {
    if (picked !== null) return;
    setPicked(optIdx);
    const isRight = optIdx === q.correctIndex;
    const nextCorrect = isRight ? correctCount + 1 : correctCount;
    playSound(isRight ? 'coin' : 'miss', soundEnabled);

    timerRef.current = window.setTimeout(() => {
      if (idx + 1 >= questions.length) {
        const ratio = nextCorrect / questions.length;
        const pts = Math.round(Math.min(maxRewardLimit, rewardPoints * ratio));
        const normScore = nextCorrect > 0 ? Math.round(ratio * 100) : 0;
        onFinish(normScore, pts, `Answered ${nextCorrect}/${questions.length} correctly`);
      } else {
        setCorrectCount(nextCorrect);
        setPicked(null);
        setIdx((i) => i + 1);
      }
    }, 550);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#0D172B] px-4 py-3 text-sm">
        <span className="text-slate-300">
          Question {idx + 1} of {questions.length}
        </span>
        <span className="font-mono font-bold text-emerald-400 tabular-nums">
          {correctCount} Correct
        </span>
      </div>

      <div className="rounded-2xl border border-white/[0.08] bg-[#0D172B] p-4">
        <h3 className="font-display text-base font-bold text-white">{q.question}</h3>
        <div className="mt-4 space-y-2">
          {q.options.map((opt, optIdx) => {
            const showRight = picked !== null && optIdx === q.correctIndex;
            const showWrong = picked === optIdx && optIdx !== q.correctIndex;
            return (
              <button
                key={optIdx}
                type="button"
                onClick={() => selectOption(optIdx)}
                className={`flex min-h-[46px] w-full items-center justify-between rounded-xl border px-4 py-2.5 text-left text-sm font-medium transition-colors ${
                  showRight
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : showWrong
                      ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                      : 'border-white/10 bg-[#081020] text-slate-200 hover:border-emerald-400/40'
                }`}
              >
                <span>{opt}</span>
                {showRight && <Check className="h-4 w-4 text-emerald-400" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* 2. NUMBER PUZZLE (3x3 Sliding Tile Puzzle) */
function isSolved(board: number[]): boolean {
  for (let i = 0; i < 8; i++) {
    if (board[i] !== i + 1) return false;
  }
  return board[8] === 0;
}

function createShuffledBoard(): number[] {
  const b = [1, 2, 3, 4, 5, 6, 7, 8, 0];
  let empty = 8;
  // Perform 24 valid random slides so the puzzle is always solvable & brisk
  for (let step = 0; step < 24; step++) {
    const r = Math.floor(empty / 3);
    const c = empty % 3;
    const neighbors: number[] = [];
    if (r > 0) neighbors.push(empty - 3);
    if (r < 2) neighbors.push(empty + 3);
    if (c > 0) neighbors.push(empty - 1);
    if (c < 2) neighbors.push(empty + 1);
    const pick = neighbors[Math.floor(Math.random() * neighbors.length)];
    [b[empty], b[pick]] = [b[pick], b[empty]];
    empty = pick;
  }
  if (isSolved(b)) {
    [b[7], b[8]] = [b[8], b[7]];
  }
  return b;
}

export function NumberPuzzleTemplateGame({
  rewardPoints,
  maxRewardLimit,
  soundEnabled,
  onFinish,
}: TemplatePlayProps) {
  const [board, setBoard] = useState<number[]>(() => createShuffledBoard());
  const [moves, setMoves] = useState(0);
  const [solved, setSolved] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const slideTile = (idx: number) => {
    if (solved) return;
    const emptyIdx = board.indexOf(0);
    const r1 = Math.floor(idx / 3);
    const c1 = idx % 3;
    const r2 = Math.floor(emptyIdx / 3);
    const c2 = emptyIdx % 3;
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return;

    playSound('tap', soundEnabled);
    const next = [...board];
    [next[idx], next[emptyIdx]] = [next[emptyIdx], next[idx]];
    const nextMoves = moves + 1;
    setBoard(next);
    setMoves(nextMoves);

    if (isSolved(next)) {
      setSolved(true);
      const bonus = Math.max(rewardPoints, Math.min(maxRewardLimit, rewardPoints + Math.max(0, 40 - nextMoves) * 2));
      timerRef.current = window.setTimeout(() => {
        onFinish(100, bonus, `Solved 3x3 Number Cipher in ${nextMoves} moves`);
      }, 280);
    }
  };

  const correctTiles = board.filter((v, i) => i < 8 && v === i + 1).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#0D172B] px-4 py-3 text-sm">
        <span className="text-slate-300">
          Aligned: <strong className="font-mono text-emerald-400">{correctTiles}/8</strong>
        </span>
        <span className="font-mono font-semibold text-amber-400 tabular-nums">
          Moves: {moves}
        </span>
      </div>

      <div className="mx-auto grid max-w-[280px] grid-cols-3 gap-2.5">
        {board.map((val, idx) => (
          <button
            key={idx}
            type="button"
            disabled={val === 0}
            onClick={() => slideTile(idx)}
            className={`flex h-20 items-center justify-center rounded-2xl border font-mono text-2xl font-bold transition-transform active:scale-95 ${
              val === 0
                ? 'border-dashed border-white/10 bg-[#070D19]'
                : val === idx + 1
                  ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                  : 'border-white/10 bg-[#0E192F] text-white'
            }`}
          >
            {val === 0 ? '' : val}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={() => {
          const partial = Math.round((correctTiles / 8) * (rewardPoints * 0.6));
          const normScore = correctTiles > 0 ? Math.round((correctTiles / 8) * 100) : 0;
          onFinish(normScore, partial, `Aligned ${correctTiles}/8 tiles in ${moves} moves`);
        }}
        className="flex min-h-[42px] w-full items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-xs font-semibold text-slate-300"
      >
        Finish &amp; Claim Partial Score
      </button>
    </div>
  );
}

/* 3. TAP CHALLENGE TEMPLATE */
export function TapChallengeTemplateGame({
  config,
  rewardPoints,
  maxRewardLimit,
  soundEnabled,
  onFinish,
}: TemplatePlayProps) {
  const duration = config?.durationSec || 12;
  const targetTaps = config?.targetTaps || 20;
  const [timeLeft, setTimeLeft] = useState(duration);
  const [taps, setTaps] = useState(0);
  const [litIdx, setLitIdx] = useState(4);
  const tapsRef = useRef(0);
  tapsRef.current = taps;
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const finishedRef = useRef(false);

  useEffect(() => {
    setTimeLeft(duration);
  }, [duration]);

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(timer);
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (timeLeft === 0 && !finishedRef.current) {
      finishedRef.current = true;
      const count = tapsRef.current;
      const pts = Math.min(maxRewardLimit, Math.round((count / targetTaps) * rewardPoints));
      const normScore = count > 0 ? Math.max(count, Math.round((count / targetTaps) * 100)) : 0;
      onFinishRef.current(normScore, pts, `Landed ${count} rapid taps in ${duration}s`);
    }
  }, [timeLeft, duration, maxRewardLimit, rewardPoints, targetTaps]);

  const strike = (idx: number) => {
    if (idx !== litIdx) {
      playSound('miss', soundEnabled);
      return;
    }
    playSound('coin', soundEnabled);
    setTaps((t) => t + 1);
    let next = Math.floor(Math.random() * 9);
    if (next === litIdx) next = (next + 1) % 9;
    setLitIdx(next);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#0D172B] px-4 py-3 text-sm">
        <span className="flex items-center gap-1.5 font-mono font-semibold text-emerald-400">
          <Timer className="h-4 w-4" /> {timeLeft}s
        </span>
        <span className="font-mono font-bold text-amber-400 tabular-nums">
          {taps}/{targetTaps} taps
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2.5">
        {Array.from({ length: 9 }, (_, idx) => {
          const isLit = idx === litIdx;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => strike(idx)}
              className={`flex h-20 items-center justify-center rounded-2xl border transition-transform active:scale-95 ${
                isLit
                  ? 'border-emerald-400 bg-emerald-500/25 text-amber-300 shadow-lg'
                  : 'border-white/[0.06] bg-[#0B1426] text-slate-700'
              }`}
            >
              <Zap className="h-6 w-6" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* 4. SPIN WHEEL TEMPLATE */
export function SpinWheelTemplateGame({
  config,
  maxRewardLimit,
  soundEnabled,
  onFinish,
}: TemplatePlayProps) {
  const prizes =
    config?.wheelPrizes && config.wheelPrizes.length >= 4
      ? config.wheelPrizes.slice(0, 8)
      : [5, 6, 7, 8, 9, 10, 8, 10];

  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const sliceDeg = 360 / prizes.length;

  const spin = () => {
    if (spinning) return;
    setSpinning(true);
    playSound('tap', soundEnabled);

    const winnerIdx = Math.floor(Math.random() * prizes.length);
    const targetAngle = 360 * 5 + (360 - winnerIdx * sliceDeg - sliceDeg / 2);
    setRotation(targetAngle);

    timerRef.current = window.setTimeout(() => {
      const won = Math.min(maxRewardLimit, prizes[winnerIdx]);
      onFinish(100, won, `Wheel landed on +${won} PTS`);
    }, 2400);
  };

  return (
    <div className="space-y-5 text-center">
      <div className="relative mx-auto flex h-60 w-60 items-center justify-center">
        {/* Top pointer */}
        <div className="absolute -top-2 z-20 h-0 w-0 border-x-[10px] border-t-[16px] border-x-transparent border-t-amber-400 drop-shadow" />
        <div
          className="relative h-56 w-56 rounded-full border-4 border-amber-400/60 bg-[#0D172B] shadow-2xl transition-transform duration-[2300ms] ease-[cubic-bezier(0.15,0.85,0.2,1)]"
          style={{ transform: `rotate(${rotation}deg)` }}
        >
          {prizes.map((val, i) => {
            const angle = i * sliceDeg + sliceDeg / 2;
            return (
              <div
                key={i}
                className="absolute inset-0 flex justify-center pt-4"
                style={{ transform: `rotate(${angle}deg)` }}
              >
                <span
                  className={`font-mono text-xs font-bold ${
                    i % 2 === 0 ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {val}
                </span>
              </div>
            );
          })}
          <div className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full border border-emerald-400/50 bg-[#081020]">
            <Sparkles className="h-6 w-6 text-amber-300" />
          </div>
        </div>
      </div>

      <button
        type="button"
        disabled={spinning}
        onClick={spin}
        className="flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 font-display text-base font-bold text-slate-950 transition-transform active:scale-95 disabled:opacity-60"
      >
        {spinning ? 'Spinning Wheel...' : 'Spin Prize Wheel'}
      </button>
    </div>
  );
}

/* 5. WORD PUZZLE TEMPLATE */
function shuffleLetters(word: string): string[] {
  const arr = word.split('');
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr.join('') === word && arr.length > 1) {
    [arr[0], arr[arr.length - 1]] = [arr[arr.length - 1], arr[0]];
  }
  return arr;
}

export function WordPuzzleTemplateGame({
  config,
  rewardPoints,
  maxRewardLimit,
  soundEnabled,
  onFinish,
}: TemplatePlayProps) {
  const words =
    config?.words && config.words.length > 0
      ? config.words.map((w) => w.toUpperCase())
      : ['EMERALD', 'VAULT', 'ARENA'];
  const roundWords = words.slice(0, 3);

  const [roundIdx, setRoundIdx] = useState(0);
  const [solvedCount, setSolvedCount] = useState(0);
  const [locked, setLocked] = useState(false);
  const targetWord = roundWords[roundIdx];
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const [letters, setLetters] = useState<string[]>(() => shuffleLetters(targetWord));
  const [pickedIndices, setPickedIndices] = useState<number[]>([]);

  const resetWord = (word: string) => {
    setLetters(shuffleLetters(word));
    setPickedIndices([]);
    setLocked(false);
  };

  const removeSlot = (slotIdx: number) => {
    if (locked || slotIdx >= pickedIndices.length) return;
    playSound('tap', soundEnabled);
    setPickedIndices((prev) => prev.filter((_, i) => i !== slotIdx));
  };

  const tapLetter = (i: number) => {
    if (locked || pickedIndices.includes(i)) return;
    playSound('tap', soundEnabled);
    const nextPicked = [...pickedIndices, i];
    setPickedIndices(nextPicked);

    if (nextPicked.length === targetWord.length) {
      setLocked(true);
      const guess = nextPicked.map((idx) => letters[idx]).join('');
      const isMatch = guess === targetWord;
      const nextSolved = isMatch ? solvedCount + 1 : solvedCount;
      playSound(isMatch ? 'coin' : 'miss', soundEnabled);

      timerRef.current = window.setTimeout(() => {
        if (roundIdx + 1 >= roundWords.length) {
          const ratio = nextSolved / roundWords.length;
          const pts = Math.min(
            maxRewardLimit,
            Math.round(ratio * rewardPoints)
          );
          const normScore = nextSolved > 0 ? Math.round(ratio * 100) : 0;
          onFinish(normScore, pts, `Unscrambled ${nextSolved}/${roundWords.length} words`);
        } else {
          setSolvedCount(nextSolved);
          const nextW = roundWords[roundIdx + 1];
          setRoundIdx((r) => r + 1);
          resetWord(nextW);
        }
      }, 450);
    }
  };

  return (
    <div className="space-y-4 text-center">
      <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#0D172B] px-4 py-3 text-sm">
        <span className="text-slate-300">
          Word {roundIdx + 1} of {roundWords.length}
        </span>
        <span className="font-mono font-bold text-emerald-400 tabular-nums">
          {solvedCount} Solved
        </span>
      </div>

      {/* Answer Slots (tap a filled slot to remove that letter) */}
      <div className="flex flex-wrap items-center justify-center gap-2 py-2">
        {targetWord.split('').map((_, slotIdx) => {
          const char =
            slotIdx < pickedIndices.length ? letters[pickedIndices[slotIdx]] : '';
          return (
            <button
              key={slotIdx}
              type="button"
              disabled={!char || locked}
              onClick={() => removeSlot(slotIdx)}
              aria-label={char ? `Remove ${char}` : `Empty letter slot ${slotIdx + 1}`}
              className="flex h-12 w-10 items-center justify-center rounded-xl border border-emerald-400/40 bg-[#081020] font-mono text-lg font-bold text-amber-300 disabled:opacity-90"
            >
              {char}
            </button>
          );
        })}
      </div>

      {/* Scrambled Letter Tiles */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {letters.map((ch, idx) => {
          const used = pickedIndices.includes(idx);
          return (
            <button
              key={idx}
              type="button"
              disabled={used || locked}
              onClick={() => tapLetter(idx)}
              className={`flex h-12 w-12 items-center justify-center rounded-xl border font-mono text-lg font-bold transition-transform active:scale-95 ${
                used
                  ? 'border-white/5 bg-white/5 text-slate-600'
                  : 'border-white/15 bg-[#101C34] text-white'
              }`}
            >
              {ch}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        disabled={locked || pickedIndices.length === 0}
        onClick={() => setPickedIndices([])}
        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/10 px-4 text-xs font-semibold text-slate-300 disabled:opacity-50"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        Clear Letters
      </button>
    </div>
  );
}
