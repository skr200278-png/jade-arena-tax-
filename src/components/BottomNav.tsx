import { CheckSquare, Gamepad2, Home, User, Wallet } from 'lucide-react';
import { motion } from 'motion/react';
import type { TabId } from '../types';

interface BottomNavProps {
  activeTab: TabId;
  isAdminView?: boolean;
  claimableCount: number;
  onSelectTab: (tab: TabId) => void;
}

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'games', label: 'Games', icon: Gamepad2 },
  { id: 'wallet', label: 'Wallet', icon: Wallet },
  { id: 'profile', label: 'Profile', icon: User },
];

export function BottomNav({
  activeTab,
  isAdminView = false,
  claimableCount,
  onSelectTab,
}: BottomNavProps) {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-1/2 z-40 w-full max-w-lg -translate-x-1/2 border-t border-white/[0.08] bg-[#081020]/95 pb-[max(8px,var(--tg-safe-bottom,env(safe-area-inset-bottom,0px)))] backdrop-blur-xl"
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-5 items-center px-1.5">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = !isAdminView && activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className="relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-transform active:scale-95"
            >
              {isActive && (
                <motion.span
                  layoutId="bottom-nav-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-x-2 top-1 h-0.5 rounded-full bg-gradient-to-r from-emerald-400 to-amber-400"
                />
              )}
              <div className="relative flex h-6 w-6 items-center justify-center">
                <Icon
                  className={`h-[21px] w-[21px] transition-colors duration-150 ${
                    isActive ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                  strokeWidth={isActive ? 2.3 : 1.85}
                />
                {id === 'tasks' && claimableCount > 0 && (
                  <span className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[10px] font-bold text-slate-950">
                    {claimableCount}
                  </span>
                )}
              </div>
              <span
                className={`whitespace-nowrap text-[11px] leading-tight transition-colors duration-150 ${
                  isActive
                    ? 'font-semibold text-emerald-300'
                    : 'font-medium text-slate-400'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
