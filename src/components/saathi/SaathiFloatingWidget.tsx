import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Maximize2, MessageCircle, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SaathiConversation } from './SaathiConversation';

/**
 * Floating RUPANTARA SAATHI Companion at bottom-right across buyer-facing pages.
 * Clears the fixed mobile bottom navigation bar automatically on mobile screens.
 */
export function SaathiFloatingWidget() {
  const { pathname } = useLocation();
  const { user } = useApp();
  const [open, setOpen] = useState(false);

  const hiddenRoutes = ['/saathi', '/login', '/dashboard/admin'];
  if (hiddenRoutes.some((r) => pathname.startsWith(r))) {
    return null;
  }

  if (user && user.role === 'ADMIN' && pathname.startsWith('/dashboard')) {
    return null;
  }

  const isArtisanMode = user?.role === 'ARTISAN' || pathname.startsWith('/dashboard/artisan');

  return (
    <div className="fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-40 flex flex-col items-end">
      {open && (
        <div
          role="dialog"
          aria-label="RUPANTARA SAATHI Personal AI Companion"
          className="mb-3 w-[calc(100vw-2rem)] sm:w-[410px] h-[68vh] lg:h-[72vh] max-h-[580px] bg-[#FFFFFF] border border-[#1B3B2F]/20 shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Floating Panel Header */}
          <div className="px-4 py-3 bg-[#1B3B2F] text-[#F8F7F4] border-b border-[#C8A253]/30 flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-[#C8A253]">
                {isArtisanMode ? 'Artisan Workspace Companion' : 'RUPANTARA Companion'}
              </p>
              <h3 className="font-serif text-lg text-[#F8F7F4] leading-tight">
                {isArtisanMode ? 'SAATHI · Artisan Mode' : 'SAATHI'}
              </h3>
            </div>
            <div className="flex items-center gap-1.5">
              {!isArtisanMode && (
                <Link
                  to="/saathi"
                  onClick={() => setOpen(false)}
                  title="Open full SAATHI page"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#F8F7F4] bg-[#2A5444] border border-[#C8A253]/40 hover:border-[#C8A253] transition-colors"
                >
                  <Maximize2 className="w-3 h-3" />
                  Full Page
                </Link>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close SAATHI assistant"
                className="p-1.5 text-[#D7E0DB] hover:text-[#FFFFFF]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Shared SAATHI Conversation Engine */}
          <div className="flex-1 min-h-0">
            <SaathiConversation mode="floating" onNavigateClose={() => setOpen(false)} />
          </div>
        </div>
      )}

      {/* Floating Bottom-Right SAATHI Trigger */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Minimize SAATHI assistant' : 'Open RUPANTARA SAATHI assistant'}
        className="inline-flex items-center gap-2.5 px-3.5 py-2.5 bg-[#1B3B2F] border border-[#C8A253]/70 text-[#F8F7F4] shadow-xl hover:bg-[#132A21] transition-all"
      >
        <span className="w-7 h-7 bg-[#B85A3F] text-[#FFFFFF] flex items-center justify-center shrink-0">
          {open ? <X className="w-4 h-4" /> : <MessageCircle className="w-4 h-4" />}
        </span>
        <span className="text-left leading-tight pr-1">
          <span className="block text-xs font-semibold tracking-wide text-[#F8F7F4]">
            {open ? 'Close SAATHI' : 'Ask SAATHI'}
          </span>
          {!open && (
            <span className="hidden sm:block text-[10px] text-[#C8A253]">
              {isArtisanMode ? 'Artisan AI Helper' : 'Mayurbhanj Craft Guide'}
            </span>
          )}
        </span>
      </button>
    </div>
  );
}
