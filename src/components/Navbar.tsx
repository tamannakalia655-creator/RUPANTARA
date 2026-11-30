import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Compass,
  GraduationCap,
  Home,
  LogOut,
  Search,
  ShoppingBag,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

const FIVE_TABS = [
  { label: 'Home', mobileLabel: 'Home', to: '/', icon: Home, match: (p: string) => p === '/' },
  {
    label: 'Explore Crafts',
    mobileLabel: 'Crafts',
    to: '/heritage',
    icon: Compass,
    match: (p: string) => p.startsWith('/heritage'),
  },
  {
    label: 'AI Studio',
    mobileLabel: 'AI Studio',
    to: '/customize',
    icon: Sparkles,
    match: (p: string) =>
      p.startsWith('/customize') || p.startsWith('/ai-lab') || p.startsWith('/craftloop'),
  },
  {
    label: 'Student Collection',
    mobileLabel: 'Students',
    to: '/student-collection',
    icon: GraduationCap,
    match: (p: string) => p.startsWith('/student-collection') || p.startsWith('/dashboard/student'),
  },
  {
    label: 'Shop',
    mobileLabel: 'Shop',
    to: '/marketplace',
    icon: ShoppingBag,
    match: (p: string) =>
      p.startsWith('/marketplace') || p.startsWith('/product') || p.startsWith('/cart'),
  },
] as const;

export function Navbar() {
  const { user, cartCount, logout } = useApp();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const dashboardPath =
    user?.role === 'ADMIN'
      ? '/dashboard/admin'
      : user?.role === 'ARTISAN'
      ? '/dashboard/artisan'
      : user?.role === 'STUDENT'
      ? '/dashboard/student'
      : '/dashboard/buyer';

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    setSearchOpen(false);
    navigate(q ? `/marketplace?q=${encodeURIComponent(q)}` : '/marketplace');
  }

  return (
    <>
      {/* Top Horizontal App Bar (Desktop full 5-tab bar; Mobile compact header) */}
      <header className="sticky top-0 z-40 bg-[#FFFFFF]/95 backdrop-blur-md border-b border-[#1B3B2F]/12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          {/* Brand Lockup */}
          <Link to="/" className="flex flex-col leading-none shrink-0 group">
            <span className="font-serif text-xl sm:text-2xl font-semibold tracking-[0.14em] text-[#1B3B2F] group-hover:text-[#B85A3F] transition-colors">
              RUPANTARA
            </span>
            <span className="text-[9.5px] uppercase tracking-[0.22em] text-[#58635D] mt-0.5">
              Mayurbhanj · Odisha
            </span>
          </Link>

          {/* Desktop 5-Tab Horizontal Navigation */}
          <nav
            aria-label="Primary Navigation"
            className="hidden lg:flex items-center gap-1"
          >
            {FIVE_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = tab.match(pathname);
              return (
                <Link
                  key={tab.to}
                  to={tab.to}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors relative ${
                    active
                      ? 'bg-[#1B3B2F] text-[#F8F7F4]'
                      : 'text-[#1C2420]/80 hover:text-[#1B3B2F] hover:bg-[#F1EFEA]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#C8A253]' : 'text-[#58635D]'
                    }`}
                  />
                  <span>{tab.label}</span>
                  {active && (
                    <span
                      className="absolute bottom-0 inset-x-0 h-[2px] bg-[#C8A253]"
                      aria-hidden="true"
                    />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Compact Utility Actions (Search, Cart, Unified Account Login/Dashboard) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Search Mayurbhanj crafts and products"
              className="p-2 text-[#1C2420]/80 hover:text-[#1B3B2F] hover:bg-[#F1EFEA] transition-colors"
            >
              {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>

            <Link
              to="/cart"
              aria-label="Shopping Cart"
              className={`relative p-2 transition-colors ${
                pathname === '/cart'
                  ? 'text-[#1B3B2F] bg-[#F1EFEA]'
                  : 'text-[#1C2420]/80 hover:text-[#1B3B2F] hover:bg-[#F1EFEA]'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              {cartCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-[#B85A3F] text-[#FFFFFF] text-[10px] font-semibold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </Link>

            {user ? (
              <div className="flex items-center gap-1">
                <Link
                  to={dashboardPath}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1B3B2F] text-[#F8F7F4] hover:bg-[#132A21] transition-colors whitespace-nowrap"
                >
                  <User className="w-3.5 h-3.5 text-[#C8A253]" />
                  <span className="max-w-[96px] truncate">{user.fullName.split(' ')[0]}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    navigate('/');
                  }}
                  title="Sign out"
                  aria-label="Sign out"
                  className="p-2 text-[#58635D] hover:text-[#B85A3F] transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1B3B2F] text-[#F8F7F4] hover:bg-[#132A21] transition-colors whitespace-nowrap"
              >
                <User className="w-3.5 h-3.5 text-[#C8A253]" />
                <span>Sign In</span>
              </Link>
            )}
          </div>
        </div>

        {/* Expandable Inline Search Bar */}
        {searchOpen && (
          <div className="border-t border-[#1B3B2F]/10 bg-[#F8F7F4]">
            <form
              onSubmit={handleSearchSubmit}
              className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-2"
            >
              <Search className="w-4 h-4 text-[#58635D] shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Sabai grass, Dhokra, Khiching stone, Tassar, Student Collection..."
                className="flex-1 bg-transparent text-sm text-[#1C2420] placeholder:text-[#58635D] focus:outline-none"
              />
              <button
                type="submit"
                className="px-4 py-1.5 bg-[#1B3B2F] text-[#F8F7F4] text-xs font-medium hover:bg-[#132A21] transition-colors whitespace-nowrap"
              >
                Search
              </button>
            </form>
          </div>
        )}
      </header>

      {/* Mobile Fixed Bottom App Navigation Bar (5 Tabs with Lucide Icons & Labels) */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FFFFFF]/98 backdrop-blur-md border-t border-[#1B3B2F]/15 shadow-[0_-4px_20px_-6px_rgba(27,59,47,0.12)]"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          {FIVE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = tab.match(pathname);
            return (
              <Link
                key={tab.to}
                to={tab.to}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 px-1 relative transition-colors ${
                  active ? 'text-[#1B3B2F] bg-[#1B3B2F]/[0.05]' : 'text-[#58635D] hover:text-[#1B3B2F]'
                }`}
              >
                {active && (
                  <span
                    className="absolute top-0 inset-x-3 h-[2.5px] bg-[#1B3B2F]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative">
                  <Icon
                    className={`w-5 h-5 ${active ? 'text-[#1B3B2F] stroke-[2.2]' : 'text-[#58635D]'}`}
                  />
                  {tab.to === '/marketplace' && cartCount > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 bg-[#B85A3F] text-[#FFFFFF] text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {cartCount}
                    </span>
                  )}
                </span>
                <span
                  className={`text-[10px] leading-none tracking-tight ${
                    active ? 'font-semibold text-[#1B3B2F]' : 'font-medium'
                  }`}
                >
                  {tab.mobileLabel}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
