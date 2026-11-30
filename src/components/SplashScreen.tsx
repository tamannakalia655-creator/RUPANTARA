import { useEffect, useState } from 'react';
import { IMAGES } from '../data/seedData';

const SPLASH_SESSION_KEY = 'rupantara_splash_shown_v3';
const SPLASH_VISIBLE_MS = 3200;
const SPLASH_FADE_MS = 550;

function CornerOrnament({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={`w-6 h-6 sm:w-7 sm:h-7 pointer-events-none ${className}`}
      fill="none"
      aria-hidden="true"
    >
      <path d="M2 2H26" stroke="#C8A253" strokeWidth="1" />
      <path d="M2 2V26" stroke="#C8A253" strokeWidth="1" />
      <path d="M7 7H17" stroke="#B85A3F" strokeWidth="0.9" strokeOpacity="0.7" />
      <path d="M7 7V17" stroke="#B85A3F" strokeWidth="0.9" strokeOpacity="0.7" />
      <polygon points="7,7 12,10 10,12" fill="#C8A253" fillOpacity="0.75" />
    </svg>
  );
}

export function SplashScreen() {
  const [visible, setVisible] = useState<boolean>(() => {
    try {
      if (typeof window === 'undefined') return false;
      return !window.sessionStorage.getItem(SPLASH_SESSION_KEY);
    } catch {
      return true;
    }
  });
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (!visible) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const holdDuration = prefersReduced ? 1200 : SPLASH_VISIBLE_MS;
    const fadeDuration = prefersReduced ? 150 : SPLASH_FADE_MS;

    const fadeTimer = window.setTimeout(() => {
      setExiting(true);
    }, holdDuration);

    const doneTimer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
      } catch {
        // ignore storage restrictions
      }
      setVisible(false);
    }, holdDuration + fadeDuration);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [visible]);

  function handleDismiss() {
    setExiting(true);
    try {
      window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
    } catch {
      // ignore storage restrictions
    }
    window.setTimeout(() => setVisible(false), 300);
  }

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="RUPANTARA Mayurbhanj Welcome Splash"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#163026] text-[#F8F7F4] px-6 transition-[opacity,transform] duration-500 ease-out ${
        exiting ? 'opacity-0 scale-[1.015] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Atmospheric Mayurbhanj Craft Backdrop Veil */}
      <div
        className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.16] scale-105"
        style={{ backgroundImage: `url(${IMAGES.hero})` }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 75% 65% at 50% 44%, rgba(27, 59, 47, 0.88) 0%, rgba(19, 42, 33, 0.94) 60%, rgba(12, 29, 23, 0.98) 100%)',
        }}
      />

      {/* Double Architectural Museum Frame with Subtle Warm Gold Ornaments */}
      <div className="pointer-events-none absolute inset-3.5 sm:inset-7 border border-[#C8A253]/40" />
      <div className="pointer-events-none absolute inset-5 sm:inset-9 border border-[#F8F7F4]/12" />
      <CornerOrnament className="absolute top-3.5 sm:top-7 left-3.5 sm:left-7" />
      <CornerOrnament className="absolute top-3.5 sm:top-7 right-3.5 sm:right-7 rotate-90" />
      <CornerOrnament className="absolute bottom-3.5 sm:bottom-7 right-3.5 sm:right-7 rotate-180" />
      <CornerOrnament className="absolute bottom-3.5 sm:bottom-7 left-3.5 sm:left-7 -rotate-90" />

      {/* Center Editorial Showcase */}
      <div className="relative z-10 max-w-2xl w-full flex flex-col items-center text-center space-y-5 sm:space-y-6">
        {/* Three-Frame Mayurbhanj Craft Triptych */}
        <div className="flex items-end justify-center gap-3 sm:gap-5 pt-1">
          <div
            className="w-16 h-20 sm:w-20 sm:h-24 p-1 bg-[#F8F7F4]/95 border border-[#C8A253]/60 shadow-md animate-splash-triptych -rotate-2"
            style={{ animationDelay: '60ms' }}
          >
            <img
              src={IMAGES.sabaiBasket}
              alt="Gohaldihi Sabai Grass Craft"
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>

          <div className="relative flex flex-col items-center animate-splash-emblem">
            <div className="relative w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center">
              <svg
                viewBox="0 0 140 140"
                className="absolute inset-0 w-full h-full animate-splash-spin"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="70"
                  cy="70"
                  r="64"
                  stroke="#C8A253"
                  strokeWidth="1"
                  strokeDasharray="2 5"
                />
                <circle
                  cx="70"
                  cy="70"
                  r="56"
                  stroke="#C8A253"
                  strokeWidth="0.8"
                  strokeOpacity="0.6"
                />
                {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                  <g key={deg} transform={`rotate(${deg} 70 70)`}>
                    <polygon points="70,4 73,12 70,15 67,12" fill="#C8A253" fillOpacity="0.85" />
                  </g>
                ))}
              </svg>

              <svg
                viewBox="0 0 120 120"
                className="relative w-20 h-20 sm:w-24 sm:h-24"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="60"
                  cy="60"
                  r="42"
                  fill="#132A21"
                  fillOpacity="0.92"
                  stroke="#C8A253"
                  strokeWidth="1.2"
                />
                <polygon
                  points="60,18 102,60 60,102 18,60"
                  stroke="#B85A3F"
                  strokeWidth="1"
                  strokeOpacity="0.85"
                />
                <polygon
                  points="60,31 74,56 46,56"
                  stroke="#C8A253"
                  strokeWidth="1.3"
                  fill="#C8A253"
                  fillOpacity="0.16"
                />
                <polygon
                  points="60,89 46,64 74,64"
                  stroke="#B85A3F"
                  strokeWidth="1.3"
                  fill="#B85A3F"
                  fillOpacity="0.22"
                />
                <circle cx="60" cy="60" r="7" fill="#C8A253" />
                <circle cx="60" cy="60" r="3" fill="#132A21" />
              </svg>
            </div>
          </div>

          <div
            className="w-16 h-20 sm:w-20 sm:h-24 p-1 bg-[#F8F7F4]/95 border border-[#C8A253]/60 shadow-md animate-splash-triptych rotate-2"
            style={{ animationDelay: '150ms' }}
          >
            <img
              src={IMAGES.dhokraSculpture}
              alt="Kuliana Dhokra Brass Craft"
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>

        {/* Luxury Editorial Wordmark Lockup */}
        <div className="space-y-2.5 animate-splash-fade-up" style={{ animationDelay: '160ms' }}>
          <p className="text-[11px] uppercase tracking-[0.32em] text-[#C8A253] font-medium">
            Mayurbhanj Heritage &amp; Campus Collective
          </p>
          <h1 className="font-serif text-5xl sm:text-7xl font-medium tracking-[0.1em] text-[#F8F7F4] leading-none">
            RUPANTARA
          </h1>
          <div className="flex items-center justify-center gap-3 pt-1">
            <span className="h-[1px] w-8 sm:w-12 bg-[#C8A253]" aria-hidden="true" />
            <p className="font-serif text-xl sm:text-3xl italic text-[#E9C9B8] tracking-[0.02em]">
              Crafted in Mayurbhanj. Reimagined for the World.
            </p>
            <span className="h-[1px] w-8 sm:w-12 bg-[#C8A253]" aria-hidden="true" />
          </div>
        </div>

        <p
          className="text-xs sm:text-sm text-[#D7E0DB] max-w-md leading-relaxed animate-splash-fade-up"
          style={{ animationDelay: '280ms' }}
        >
          Discover the untold creativity of Mayurbhanj, where traditional craftsmanship meets modern imagination.
        </p>

        {/* Progress Hairline + Verified Mayurbhanj Craft Clusters */}
        <div
          className="w-64 sm:w-80 space-y-2.5 pt-2 animate-splash-fade-up"
          style={{ animationDelay: '380ms' }}
        >
          <div className="h-[2px] w-full bg-[#F8F7F4]/15 overflow-hidden">
            <div className="h-full w-full bg-gradient-to-r from-[#B85A3F] via-[#C8A253] to-[#6FA48C] animate-splash-progress" />
          </div>
          <p className="text-[11px] text-[#B8C6BF] tracking-[0.15em]">
            Gohaldihi · Kuliana · Kudiakhunta · Khiching · Kesana · Baripada
          </p>
        </div>
      </div>

      {/* Discreet Enter Studio Action */}
      <button
        type="button"
        onClick={handleDismiss}
        className="absolute bottom-7 sm:bottom-11 right-7 sm:right-11 z-20 px-4 py-2 text-xs font-medium text-[#F8F7F4] hover:text-[#132A21] border border-[#C8A253]/70 bg-[#1B3B2F]/80 hover:bg-[#C8A253] transition-colors whitespace-nowrap"
      >
        Enter Studio →
      </button>
    </div>
  );
}
