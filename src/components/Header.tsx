import { Bell, Shield, SlidersHorizontal, X } from 'lucide-react';
import { DEFAULT_AVATAR_URL } from '../data/defaultTemplates';
import type { AnnouncementItem, SystemSettings, TabId, UserProfile } from '../types';

interface HeaderProps {
  profile: UserProfile | null;
  settings: SystemSettings;
  announcements: AnnouncementItem[];
  showNotifications: boolean;
  isAdmin: boolean;
  isAdminView: boolean;
  onToggleNotifications: () => void;
  onToggleAdminView: () => void;
  onSelectTab: (tab: TabId) => void;
  onSignIn: () => void;
}

export function Header({
  profile,
  settings,
  announcements,
  showNotifications,
  isAdmin,
  isAdminView,
  onToggleNotifications,
  onToggleAdminView,
  onSelectTab,
  onSignIn,
}: HeaderProps) {
  return (
    <header className="relative z-30 flex min-h-[3.5rem] shrink-0 items-center justify-between px-4 pt-[var(--tg-safe-top,env(safe-area-inset-top,0px))]">
      {/* Brand Lockup */}
      <button
        type="button"
        onClick={() => {
          if (isAdminView) onToggleAdminView();
          onSelectTab('home');
        }}
        className="flex min-h-[44px] items-center gap-2.5 text-left transition-opacity active:opacity-80"
      >
        {settings.logoUrl ? (
          <img
            src={settings.logoUrl}
            alt={settings.appName}
            referrerPolicy="no-referrer"
            className="h-9 w-9 rounded-xl border border-emerald-400/30 object-cover"
          />
        ) : (
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/30 bg-gradient-to-br from-emerald-500/25 to-amber-500/15 shadow-sm">
            <Shield className="h-5 w-5 text-emerald-400" />
          </div>
        )}
        <span className="font-display text-lg font-bold tracking-tight text-white">
          {settings.appName || 'JadeArena'}
        </span>
      </button>

      {/* Right Actions */}
      <div className="flex items-center gap-2">
        {isAdmin && (
          <button
            type="button"
            onClick={onToggleAdminView}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition-colors active:scale-95 ${
              isAdminView
                ? 'border-amber-400/60 bg-amber-400 text-slate-950'
                : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{isAdminView ? 'Player App' : 'Admin'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleNotifications}
          aria-label="Announcements"
          aria-expanded={showNotifications}
          className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-white/[0.08] bg-[#101B30]/90 text-slate-200 transition-colors hover:border-emerald-400/30 hover:text-white active:scale-95"
        >
          <Bell className="h-5 w-5" />
          {announcements.length > 0 && (
            <span className="absolute right-2 top-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-400 px-1 font-mono text-[10px] font-bold text-slate-950">
              {announcements.length}
            </span>
          )}
        </button>

        {profile ? (
          <button
            type="button"
            onClick={() => {
              if (isAdminView) onToggleAdminView();
              onSelectTab('profile');
            }}
            aria-label="Open profile"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-400/30 bg-[#101B30] p-0.5 transition-transform active:scale-95"
          >
            <img
              src={profile.avatar || DEFAULT_AVATAR_URL}
              alt={profile.name}
              referrerPolicy="no-referrer"
              className="h-full w-full rounded-[10px] object-cover"
            />
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="flex min-h-[40px] items-center rounded-xl bg-emerald-500 px-3 text-xs font-bold text-slate-950 transition-transform active:scale-95"
          >
            Sign In
          </button>
        )}
      </div>

      {/* Announcements Drawer */}
      {showNotifications && (
        <div className="absolute left-4 right-4 top-14 z-50 rounded-2xl border border-white/[0.1] bg-[#0D172B]/98 p-3.5 shadow-2xl backdrop-blur-xl">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-white">
              Announcements
            </h3>
            <button
              type="button"
              onClick={onToggleNotifications}
              aria-label="Close announcements"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {announcements.length === 0 ? (
            <p className="py-3 text-center text-xs text-slate-400">
              No active announcements right now.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {announcements.map((item) => (
                <div key={item.id} className="py-2.5 first:pt-1 last:pb-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">
                      {item.title}
                    </span>
                    {item.priority === 'important' && (
                      <span className="shrink-0 font-mono text-[10px] font-bold text-amber-400">
                        Priority
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs leading-snug text-slate-400">
                    {item.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </header>
  );
}
