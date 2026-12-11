import { useState } from 'react';
import { Menu, Radio, Search, UserCheck, UserRound, X } from 'lucide-react';
import type { NavTab } from '../types/stream.ts';
import type { AuthSessionState } from './AuthModal.tsx';

interface NavbarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onWatchLive: () => void;
  onOpenAuth: () => void;
  authSession: AuthSessionState;
  myListCount: number;
}

const NAV_ITEMS: { id: NavTab; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'live', label: 'Live' },
  { id: 'sports', label: 'Sports' },
  { id: 'drama', label: 'Drama' },
  { id: 'loader', label: 'Stream Loader' },
  { id: 'mylist', label: 'My List' },
];

export function Navbar({
  activeTab,
  onSelectTab,
  searchQuery,
  onSearchChange,
  onWatchLive,
  onOpenAuth,
  authSession,
  myListCount,
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const handleNavClick = (tab: NavTab) => {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0d0f25]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="group flex items-center gap-2 text-left focus:outline-none sm:gap-2.5"
            aria-label="Rabbithole Stream Home"
          >
            <span className="flex h-7 w-7 flex-none items-center justify-center rounded-md bg-[#f45e11] text-white transition-transform group-hover:scale-105 sm:h-8 sm:w-8">
              <Radio className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={2.4} />
            </span>
            <span className="font-display text-base font-extrabold tracking-tight text-white sm:text-xl">
              RABBITHOLE<span className="text-[#f45e11]">.</span>
            </span>
          </button>
        </div>

        {/* Zone 2: Single-line Primary Navigation */}
        <nav className="hidden items-center gap-6 md:flex" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`relative py-5 text-sm font-medium whitespace-nowrap transition-colors ${
                  isActive ? 'text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                {item.label}
                {item.id === 'mylist' && myListCount > 0 && (
                  <span className="ml-1.5 font-mono text-xs text-[#f45e11] tabular-nums">
                    ({myListCount})
                  </span>
                )}
                {isActive && (
                  <span className="absolute right-0 bottom-0 left-0 h-0.5 bg-[#f45e11]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Search + Account + Primary Watch Live CTA */}
        <div className="flex flex-none items-center gap-1.5 sm:gap-2">
          <div className="relative hidden sm:block">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search matches..."
              aria-label="Search matches and series"
              className="w-44 rounded-lg border border-slate-700/80 bg-[#161b38] py-1.5 pr-3 pl-9 text-sm text-white placeholder-slate-400 transition-all focus:w-56 focus:border-[#f45e11] focus:outline-none lg:w-52 lg:focus:w-64"
            />
          </div>

          <button
            type="button"
            onClick={() => setMobileSearchOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700/80 bg-[#161b38] text-slate-200 hover:border-slate-500 sm:hidden"
            aria-label="Toggle search"
          >
            <Search className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenAuth}
            aria-label={authSession.authenticated ? 'Rabbithole Account' : 'Sign In'}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap transition-colors sm:h-auto sm:px-3 sm:py-2 ${
              authSession.authenticated
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400'
                : 'border-slate-700 bg-[#161b38] text-slate-200 hover:border-[#f45e11] hover:text-white'
            }`}
          >
            {authSession.authenticated ? (
              <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <UserRound className="h-3.5 w-3.5 text-[#f45e11]" />
            )}
            <span className="hidden sm:inline">
              {authSession.authenticated ? 'Account' : 'Sign In'}
            </span>
          </button>

          <button
            type="button"
            onClick={onWatchLive}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-[#f45e11] px-2.5 text-xs font-semibold whitespace-nowrap text-white transition-colors hover:bg-[#f7671d] sm:h-auto sm:px-3.5 sm:py-2 sm:text-sm"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-white sm:h-2 sm:w-2" />
            <span>Watch Live</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700/80 bg-[#161b38] text-slate-200 hover:border-slate-500 md:hidden"
            aria-label="Toggle menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Search Bar */}
      {mobileSearchOpen && (
        <div className="border-t border-slate-800 bg-[#0d0f25] px-4 py-2.5 sm:hidden">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search matches, series..."
              aria-label="Search matches and series mobile"
              className="w-full rounded-lg border border-slate-700 bg-[#161b38] py-2 pr-3 pl-9 text-sm text-white placeholder-slate-400 focus:border-[#f45e11] focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Mobile Nav Drawer */}
      {mobileMenuOpen && (
        <nav
          className="border-t border-slate-800 bg-[#0d0f25] px-4 py-3 md:hidden"
          aria-label="Mobile navigation"
        >
          <div className="grid grid-cols-2 gap-2">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`rounded-lg border px-3 py-2 text-left text-sm font-medium transition-colors ${
                    isActive
                      ? 'border-[#f45e11] bg-[#f45e11]/15 text-white'
                      : 'border-slate-800 bg-[#161b38] text-slate-300 hover:text-white'
                  }`}
                >
                  {item.label}
                  {item.id === 'mylist' && myListCount > 0 ? ` (${myListCount})` : ''}
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
}
