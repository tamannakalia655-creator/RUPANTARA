import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Compass, Heart, Package, ShoppingBag, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SAATHI_STARTERS, SaathiConversation } from '../components/saathi/SaathiConversation';

const EXAMPLE_SHOPPING_PROMPTS = [
  'Suggest a Mayurbhanj handmade gift for my mother under ₹1,500.',
  'Show me student-made accessories from the Rupantara Campus Collective.',
  'Compare the Gohaldihi Sabai Grass basket and Kuliana Dhokra sculpture.',
  'I want a Mayurbhanj Chhau-inspired cotton dupatta with terracotta borders.',
];

export function SaathiPage() {
  const { user, cart, wishlist, myOrders, savedCustomizations } = useApp();
  const [queuedPrompt, setQueuedPrompt] = useState<string>('');

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Editorial Header */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#1C2420]/10 pb-6">
        <div className="max-w-3xl space-y-2">
          <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
            RUPANTARA SAATHI · Personal AI Shopping &amp; Mayurbhanj Craft Companion
          </p>
          <h1 className="font-serif text-3xl sm:text-5xl text-[#1C2420] leading-tight">
            Shop, Style &amp; Discover Mayurbhanj Craft in Conversation
          </h1>
          <p className="text-sm text-[#58635D] leading-relaxed">
            Chat naturally with SAATHI to discover real handmade creations from Mayurbhanj artisans and student creators, learn Mayurbhanj Chhau &amp; tribal heritage stories, compare products, style outfits, track orders, or jump into AI Studio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <Link
            to="/marketplace"
            className="inline-flex items-center gap-1 font-medium text-[#29251F] hover:text-[#A64B35] whitespace-nowrap"
          >
            Browse Marketplace <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            to="/customize"
            className="inline-flex items-center gap-1 font-medium text-[#692C36] hover:text-[#A64B35] whitespace-nowrap"
          >
            Open Customize Studio <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-8 items-start">
        {/* Left Sidebar: Companion Guide, Buyer Account Context & Curated Starters */}
        <aside className="lg:col-span-4 space-y-5">
          {/* Buyer Account Context Card */}
          <section className="bg-[#FBF8F2] border border-[#29251F]/12 p-5 space-y-3">
            <p className="text-xs uppercase tracking-widest text-[#A64B35]">
              {user?.role === 'BUYER' ? 'Your Buyer Session' : 'Guest Discovery Mode'}
            </p>

            {user?.role === 'BUYER' ? (
              <>
                <p className="text-sm text-[#29251F]">
                  Namaste, <strong className="font-semibold">{user.fullName}</strong>. SAATHI can securely assist with your orders, cart, wishlist, and saved designs.
                </p>
                <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                  <Link
                    to="/cart"
                    className="p-2.5 bg-[#F7F1E6] border border-[#29251F]/10 hover:border-[#A64B35] flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[#665D52]">
                      <ShoppingBag className="w-3.5 h-3.5 text-[#A64B35]" /> Bag
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[#29251F]">
                      {cartCount}
                    </span>
                  </Link>
                  <Link
                    to="/dashboard/buyer?tab=wishlist"
                    className="p-2.5 bg-[#F7F1E6] border border-[#29251F]/10 hover:border-[#A64B35] flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[#665D52]">
                      <Heart className="w-3.5 h-3.5 text-[#692C36]" /> Wishlist
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[#29251F]">
                      {wishlist.length}
                    </span>
                  </Link>
                  <Link
                    to="/dashboard/buyer?tab=orders"
                    className="p-2.5 bg-[#F7F1E6] border border-[#29251F]/10 hover:border-[#A64B35] flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[#665D52]">
                      <Package className="w-3.5 h-3.5 text-[#53634A]" /> Orders
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[#29251F]">
                      {myOrders.length}
                    </span>
                  </Link>
                  <Link
                    to="/dashboard/buyer?tab=designs"
                    className="p-2.5 bg-[#F7F1E6] border border-[#29251F]/10 hover:border-[#A64B35] flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[#665D52]">
                      <Sparkles className="w-3.5 h-3.5 text-[#C5A15B]" /> Designs
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[#29251F]">
                      {savedCustomizations.length}
                    </span>
                  </Link>
                </div>
              </>
            ) : (
              <div className="space-y-3 text-xs text-[#665D52] leading-relaxed">
                <p>
                  You can explore Odisha crafts, search products, style outfits, compare items, and start custom designs right away. Sign in with a buyer account to ask SAATHI about your orders and saved items.
                </p>
                {!user && (
                  <Link
                    to="/login"
                    className="inline-flex items-center px-3.5 py-2 bg-[#A64B35] text-[#FBF8F2] text-xs font-medium hover:bg-[#8A3B28] transition-colors"
                  >
                    Sign In for Personal Account Support
                  </Link>
                )}
              </div>
            )}
          </section>

          {/* Curated Conversation Starters */}
          <section className="bg-[#FBF8F2] border border-[#29251F]/12 p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-[#A64B35]">
              <Compass className="w-3.5 h-3.5" />
              <span>Quick Starters</span>
            </div>
            <div className="space-y-2">
              {SAATHI_STARTERS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => setQueuedPrompt(starter)}
                  className="w-full text-left px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/12 text-xs text-[#29251F] hover:border-[#A64B35] hover:bg-[#EFE7D8] transition-colors"
                >
                  {starter}
                </button>
              ))}
            </div>
          </section>

          {/* Rich Example Scenarios */}
          <section className="bg-[#EFE7D8]/70 border border-[#29251F]/10 p-5 space-y-2.5">
            <p className="text-xs uppercase tracking-widest text-[#692C36]">
              Try Real Scenarios
            </p>
            <div className="space-y-2">
              {EXAMPLE_SHOPPING_PROMPTS.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => setQueuedPrompt(example)}
                  className="w-full text-left text-xs text-[#665D52] hover:text-[#A64B35] leading-relaxed block transition-colors"
                >
                  “{example}”
                </button>
              ))}
            </div>
          </section>
        </aside>

        {/* Main Conversational Panel */}
        <section className="lg:col-span-8 border border-[#29251F]/15 bg-[#FBF8F2] h-[72vh] min-h-[560px] max-h-[820px] flex flex-col overflow-hidden">
          <SaathiConversation
            mode="full"
            externalPrompt={queuedPrompt}
            onExternalPromptConsumed={() => setQueuedPrompt('')}
          />
        </section>
      </div>
    </div>
  );
}
