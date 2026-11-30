import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Copy,
  Heart,
  Loader2,
  Package,
  RefreshCw,
  RotateCcw,
  Send,
  ShoppingBag,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  Product,
  SaathiChatMessage,
  SaathiComparison,
  SaathiCraftSpotlight,
  SaathiCustomizationHandoff,
  SaathiOrderBrief,
  SaathiRecommendedProduct,
} from '../../types';

export const SAATHI_STARTERS = [
  'What Mayurbhanj crafts and products are trending right now?',
  'Find something special for me.',
  'Explore Mayurbhanj traditional crafts.',
  'Help me choose a gift.',
  'Compare two products.',
  'Help me customize a design in KalaMorph.',
];

export const ARTISAN_SAATHI_STARTERS = [
  'Write an English & Odia description for my Sabai grass basket.',
  'Summarize my pending customization requests and deadlines.',
  'How do I issue a verified Kala Passport after completing a piece?',
  'Suggest pricing & listing tips for my Mayurbhanj studio.',
];

interface SaathiConversationProps {
  mode: 'full' | 'floating';
  onNavigateClose?: () => void;
  externalPrompt?: string;
  onExternalPromptConsumed?: () => void;
}

export function SaathiConversation({
  mode,
  onNavigateClose,
  externalPrompt,
  onExternalPromptConsumed,
}: SaathiConversationProps) {
  const navigate = useNavigate();
  const {
    user,
    cart,
    wishlist,
    saathiMessages,
    setSaathiMessages,
    resetSaathiChat,
    addToCart,
    toggleWishlist,
    apiFetch,
    showToast,
  } = useApp();

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [saathiMessages, loading]);

  useEffect(() => {
    if (externalPrompt && externalPrompt.trim()) {
      void handleSend(externalPrompt.trim());
      onExternalPromptConsumed?.();
    }
  }, [externalPrompt]);

  async function handleSend(overrideText?: string) {
    const text = (overrideText ?? input).trim();
    if (!text || loading) return;

    const userMessage: SaathiChatMessage = {
      id: `saathi-u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toISOString(),
    };

    const nextMessages = [...saathiMessages, userMessage];
    setSaathiMessages(nextMessages);
    if (!overrideText) setInput('');
    setLoading(true);

    try {
      const historyPayload = nextMessages
        .filter((m) => !m.isError && !m.id.startsWith('saathi-welcome'))
        .slice(-12)
        .map((m) => ({ role: m.role, text: m.text }));

      const cartSnapshot = cart.map((item) => ({
        productId: item.productId,
        name: item.name,
        price: item.price,
        quantity: item.quantity,
        customized: Boolean(item.customization),
      }));

      const data = await apiFetch<{
        reply: string;
        followUpSuggestions?: string[];
        recommendedProducts?: SaathiRecommendedProduct[];
        comparison?: SaathiComparison | null;
        craftSpotlight?: SaathiCraftSpotlight | null;
        customizationHandoff?: SaathiCustomizationHandoff | null;
        orderBriefs?: SaathiOrderBrief[];
        providerUsed?: string;
        modelUsed?: string;
      }>('/api/ai/saathi/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: historyPayload,
          cartSnapshot,
        }),
      });

      const assistantMsg: SaathiChatMessage = {
        id: `saathi-a-${Date.now()}`,
        role: 'assistant',
        text: data.reply,
        timestamp: new Date().toISOString(),
        followUpSuggestions: data.followUpSuggestions || [],
        recommendedProducts: data.recommendedProducts || [],
        comparison: data.comparison || null,
        craftSpotlight: data.craftSpotlight || null,
        customizationHandoff: data.customizationHandoff || null,
        orderBriefs: data.orderBriefs || [],
        providerUsed: data.providerUsed,
        modelUsed: data.modelUsed,
      };
      setSaathiMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : 'SAATHI could not connect to the AI service right now. Please try again.';
      setSaathiMessages((prev) => [
        ...prev,
        {
          id: `saathi-err-${Date.now()}`,
          role: 'assistant',
          text: errMsg,
          timestamp: new Date().toISOString(),
          isError: true,
          retryPrompt: text,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleCopy(id: string, text: string) {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast('Response copied to clipboard.', 'info');
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    }
  }

  function handleAddProductToCart(product: Product) {
    addToCart({
      productId: product.id,
      name: product.name,
      price: product.price,
      image: product.images[0],
      artisanId: product.artisanId,
      artisanName: product.artisanName,
      craftName: product.craftName,
      district: product.district,
      quantity: 1,
      selectedColor: product.availableColors[0],
      selectedSize: product.availableSizes[0],
    });
  }

  function handleOpenKalaMorphHandoff(handoff: SaathiCustomizationHandoff) {
    onNavigateClose?.();
    navigate(`/customize?prompt=${encodeURIComponent(handoff.designPrompt)}`);
  }

  const isFloating = mode === 'floating';
  const isArtisanMode = user?.role === 'ARTISAN';
  const activeStarters = isArtisanMode ? ARTISAN_SAATHI_STARTERS : SAATHI_STARTERS;
  const showStartersInline = saathiMessages.length <= 1;

  return (
    <div className="flex flex-col h-full bg-[#FBF8F2]">
      {/* Subtle Top Utility Strip */}
      <div className="px-4 py-2.5 border-b border-[#29251F]/10 bg-[#EFE7D8]/70 flex items-center justify-between gap-2 text-xs">
        <span className="text-[#665D52]">
          {isArtisanMode
            ? `Artisan Studio Helper · English, Hindi & Odia`
            : user?.role === 'BUYER'
              ? `Signed in as ${user.fullName.split(' ')[0]} · Cart (${cart.reduce((s, i) => s + i.quantity, 0)}) · Wishlist (${wishlist.length})`
              : 'Personal Shopping, Styling & Mayurbhanj Craft Companion'}
        </span>
        {saathiMessages.length > 1 && (
          <button
            type="button"
            onClick={resetSaathiChat}
            className="inline-flex items-center gap-1 text-[#665D52] hover:text-[#A64B35] whitespace-nowrap shrink-0 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            New Chat
          </button>
        )}
      </div>

      {/* Scrollable Conversation Stream */}
      <div
        ref={scrollRef}
        className={`flex-1 overflow-y-auto space-y-5 ${
          isFloating ? 'p-4' : 'p-5 sm:p-6'
        }`}
      >
        {saathiMessages.map((msg) => {
          const isUser = msg.role === 'user';

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} space-y-2.5`}
            >
              {/* Message Bubble */}
              <div
                className={`${
                  isFloating ? 'max-w-[94%]' : 'max-w-[88%]'
                } p-4 text-sm leading-relaxed ${
                  msg.isError
                    ? 'bg-[#692C36]/10 border border-[#692C36]/30 text-[#692C36]'
                    : isUser
                      ? 'bg-[#EFE7D8] border border-[#A64B35]/30 text-[#29251F]'
                      : 'bg-[#F7F1E6] border border-[#29251F]/12 text-[#29251F]'
                }`}
              >
                <div className="flex items-center justify-between gap-4 mb-1.5 text-[11px] text-[#665D52]">
                  <span className="font-medium text-[#692C36]">
                    {isUser ? 'You' : 'RUPANTARA SAATHI'}
                  </span>
                  {!isUser && !msg.isError && (
                    <button
                      type="button"
                      onClick={() => handleCopy(msg.id, msg.text)}
                      aria-label="Copy SAATHI response"
                      className="inline-flex items-center gap-1 text-[#665D52] hover:text-[#A64B35] transition-colors"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check className="w-3 h-3 text-[#53634A]" />
                          <span className="text-[#53634A]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {msg.isError ? (
                  <div className="space-y-2.5">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <p className="text-xs sm:text-sm">{msg.text}</p>
                    </div>
                    {msg.retryPrompt && (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void handleSend(msg.retryPrompt)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#692C36] text-[#FBF8F2] text-xs font-medium hover:bg-[#522029]"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Retry Message
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap text-[13.5px] sm:text-sm text-[#29251F]">
                    {msg.text}
                  </p>
                )}
              </div>

              {/* REAL MARKETPLACE PRODUCT RECOMMENDATION CARDS */}
              {msg.recommendedProducts && msg.recommendedProducts.length > 0 && (
                <div
                  className={`w-full grid gap-3 ${
                    isFloating
                      ? 'grid-cols-1'
                      : msg.recommendedProducts.length === 1
                        ? 'grid-cols-1 max-w-md'
                        : 'grid-cols-1 sm:grid-cols-2'
                  }`}
                >
                  {msg.recommendedProducts.map(({ product, reason }) => {
                    const wishlisted = wishlist.includes(product.id);
                    const imgBroken = failedImages[product.id];
                    return (
                      <article
                        key={product.id}
                        className="bg-[#FBF8F2] border border-[#29251F]/12 flex flex-col justify-between overflow-hidden"
                      >
                        <div>
                          <div className="flex gap-3 p-3">
                            <Link
                              to={`/product/${product.id}`}
                              onClick={() => onNavigateClose?.()}
                              className="w-20 h-24 bg-[#EFE7D8] shrink-0 overflow-hidden border border-[#29251F]/10 block"
                            >
                              {!imgBroken && product.images[0] ? (
                                <img
                                  src={product.images[0]}
                                  alt={product.name}
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setFailedImages((prev) => ({ ...prev, [product.id]: true }))
                                  }
                                  className="w-full h-full object-cover hover:scale-105 transition-transform"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-[10px] text-[#665D52] p-1 text-center">
                                  {product.craftName}
                                </div>
                              )}
                            </Link>

                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="text-[11px] text-[#A64B35] truncate">
                                {product.craftName} · {product.district}
                              </p>
                              <Link
                                to={`/product/${product.id}`}
                                onClick={() => onNavigateClose?.()}
                                className="block font-serif text-lg leading-snug text-[#29251F] hover:text-[#A64B35] transition-colors"
                              >
                                {product.name}
                              </Link>
                              <div className="flex items-center gap-2 text-xs">
                                <span className="font-mono font-semibold tabular-nums text-[#29251F]">
                                  ₹{product.price.toLocaleString('en-IN')}
                                </span>
                                <span className="text-[#665D52]">·</span>
                                <span className="text-[#53634A]">
                                  {product.stock > 0 ? `In stock (${product.stock})` : 'Made to order'}
                                </span>
                              </div>
                            </div>
                          </div>

                          <p className="px-3 pb-3 text-xs text-[#665D52] leading-relaxed">
                            {reason}
                          </p>
                        </div>

                        <div className="px-3 py-2.5 bg-[#F7F1E6] border-t border-[#29251F]/10 flex flex-wrap items-center gap-1.5">
                          <Link
                            to={`/product/${product.id}`}
                            onClick={() => onNavigateClose?.()}
                            className="px-2.5 py-1.5 border border-[#29251F]/20 bg-[#FBF8F2] text-[11px] font-medium text-[#29251F] hover:border-[#A64B35] transition-colors whitespace-nowrap"
                          >
                            View Product
                          </Link>

                          <button
                            type="button"
                            onClick={() => handleAddProductToCart(product)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#A64B35] text-[#FBF8F2] text-[11px] font-medium hover:bg-[#8A3B28] transition-colors whitespace-nowrap"
                          >
                            <ShoppingBag className="w-3 h-3" />
                            Add to Cart
                          </button>

                          <button
                            type="button"
                            onClick={() => void toggleWishlist(product.id)}
                            aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
                            className={`inline-flex items-center gap-1 px-2 py-1.5 border text-[11px] transition-colors whitespace-nowrap ${
                              wishlisted
                                ? 'bg-[#692C36] text-[#FBF8F2] border-[#692C36]'
                                : 'bg-[#FBF8F2] text-[#29251F] border-[#29251F]/20 hover:border-[#692C36]'
                            }`}
                          >
                            <Heart className={`w-3 h-3 ${wishlisted ? 'fill-current' : ''}`} />
                            {wishlisted ? 'Saved' : 'Wishlist'}
                          </button>

                          <Link
                            to={`/customize?product=${product.id}`}
                            onClick={() => onNavigateClose?.()}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#692C36] hover:text-[#A64B35] whitespace-nowrap ml-auto"
                          >
                            <Sliders className="w-3 h-3" />
                            Customize
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {/* SIDE-BY-SIDE PRODUCT COMPARISON TABLE */}
              {msg.comparison && msg.comparison.products.length >= 2 && (
                <div className="w-full bg-[#FBF8F2] border border-[#C5A15B]/55 overflow-hidden">
                  <div className="px-4 py-3 bg-[#EFE7D8]/80 border-b border-[#29251F]/10">
                    <p className="text-[11px] uppercase tracking-wider text-[#A64B35]">
                      Side-by-Side Comparison · Actual Catalog Details
                    </p>
                    <h4 className="font-serif text-lg text-[#29251F]">{msg.comparison.title}</h4>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[#29251F]/10 bg-[#F7F1E6]">
                          <th className="py-2.5 px-3 font-medium text-[#665D52] w-28">Detail</th>
                          {msg.comparison.products.map((p) => (
                            <th key={p.id} className="py-2.5 px-3 font-serif text-sm text-[#29251F]">
                              <Link
                                to={`/product/${p.id}`}
                                onClick={() => onNavigateClose?.()}
                                className="hover:text-[#A64B35] underline underline-offset-2"
                              >
                                {p.name}
                              </Link>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#29251F]/10">
                        <tr>
                          <td className="py-2 px-3 text-[#665D52]">Price</td>
                          {msg.comparison.products.map((p) => (
                            <td key={p.id} className="py-2 px-3 font-mono font-semibold tabular-nums text-[#A64B35]">
                              ₹{p.price.toLocaleString('en-IN')}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2 px-3 text-[#665D52]">Craft & Origin</td>
                          {msg.comparison.products.map((p) => (
                            <td key={p.id} className="py-2 px-3 text-[#29251F]">
                              {p.craftName} · {p.district || 'Not specified'}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2 px-3 text-[#665D52]">Materials</td>
                          {msg.comparison.products.map((p) => (
                            <td key={p.id} className="py-2 px-3 text-[#29251F]">
                              {p.materials || 'Not specified'}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2 px-3 text-[#665D52]">Availability</td>
                          {msg.comparison.products.map((p) => (
                            <td key={p.id} className="py-2 px-3 text-[#53634A]">
                              {p.stock > 0 ? `In Stock (${p.stock})` : 'Out of Stock'} · {p.deliveryEstimate || 'Standard'}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2 px-3 text-[#665D52]">Colours / Sizes</td>
                          {msg.comparison.products.map((p) => (
                            <td key={p.id} className="py-2 px-3 text-[#29251F]">
                              {p.availableColors.join(', ') || 'Not specified'} ({p.availableSizes.join(', ') || 'Standard'})
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2 px-3 text-[#665D52]">Customizable</td>
                          {msg.comparison.products.map((p) => (
                            <td key={p.id} className="py-2 px-3 text-[#29251F]">
                              {p.customizable ? 'Yes — AI Customize Studio' : 'Available via Studio Inspiration'}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2 px-3 text-[#665D52]">Action</td>
                          {msg.comparison.products.map((p) => (
                            <td key={p.id} className="py-2.5 px-3">
                              <button
                                type="button"
                                onClick={() => handleAddProductToCart(p)}
                                className="px-2.5 py-1 bg-[#A64B35] text-[#FBF8F2] text-[11px] font-medium hover:bg-[#8A3B28]"
                              >
                                Add to Cart
                              </button>
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {msg.comparison.verdict && (
                    <div className="px-4 py-3 bg-[#F7F1E6] border-t border-[#29251F]/10 text-xs text-[#29251F]">
                      <strong className="text-[#692C36]">SAATHI Guidance:</strong>{' '}
                      {msg.comparison.verdict}
                    </div>
                  )}
                </div>
              )}

              {/* ODISHA CRAFT SPOTLIGHT CARD */}
              {msg.craftSpotlight && (
                <div className="w-full bg-[#FBF8F2] border border-[#29251F]/12 p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-[#53634A]">
                        Odisha Craft Guide · {msg.craftSpotlight.craft.district}
                      </p>
                      <h4 className="font-serif text-xl text-[#29251F]">
                        {msg.craftSpotlight.craft.name}
                      </h4>
                    </div>
                    <Link
                      to={`/heritage/${msg.craftSpotlight.craft.id}`}
                      onClick={() => onNavigateClose?.()}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#A64B35] hover:text-[#692C36] whitespace-nowrap shrink-0"
                    >
                      Full Craft Story <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  {msg.craftSpotlight.verifiedHeritagePoints.length > 0 && (
                    <ul className="list-disc list-inside text-xs text-[#29251F] space-y-1">
                      {msg.craftSpotlight.verifiedHeritagePoints.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  )}

                  {msg.craftSpotlight.contemporaryStylingNote && (
                    <p className="text-xs text-[#665D52] pt-1 border-t border-[#29251F]/10">
                      <strong className="text-[#29251F]">Contemporary Interpretation:</strong>{' '}
                      {msg.craftSpotlight.contemporaryStylingNote}
                    </p>
                  )}
                </div>
              )}

              {/* CUSTOMIZATION STUDIO & KALA-MORPH HANDOFF CARD */}
              {msg.customizationHandoff?.ready && (
                <div className="w-full bg-[#EFE7D8]/75 border border-[#C5A15B]/65 p-4 space-y-3">
                  <div className="space-y-0.5">
                    <p className="text-[11px] uppercase tracking-wider text-[#A64B35]">
                      Ready to Visualize · {msg.customizationHandoff.productType} ·{' '}
                      {msg.customizationHandoff.craftInspiration}
                    </p>
                    <h4 className="font-serif text-xl text-[#29251F]">
                      {msg.customizationHandoff.suggestedTitle}
                    </h4>
                  </div>

                  <p className="text-xs text-[#29251F] bg-[#FBF8F2] border border-[#29251F]/10 p-3 leading-relaxed">
                    {msg.customizationHandoff.designPrompt}
                  </p>

                  {msg.customizationHandoff.improvementTip && (
                    <p className="text-xs text-[#665D52]">
                      <strong className="text-[#692C36]">SAATHI Tip:</strong>{' '}
                      {msg.customizationHandoff.improvementTip}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleOpenKalaMorphHandoff(msg.customizationHandoff!)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#A64B35] text-[#FBF8F2] text-xs font-medium hover:bg-[#8A3B28] transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Open in KalaMorph AI Studio
                    </button>
                  </div>
                </div>
              )}

              {/* AUTHORIZED BUYER ORDER BRIEF CARDS */}
              {msg.orderBriefs && msg.orderBriefs.length > 0 && (
                <div className="w-full space-y-2">
                  {msg.orderBriefs.map((ord) => (
                    <div
                      key={ord.id}
                      className="bg-[#FBF8F2] border border-[#29251F]/12 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Package className="w-3.5 h-3.5 text-[#A64B35]" />
                          <span className="font-mono font-semibold text-[#29251F]">
                            {ord.orderNumber}
                          </span>
                          <span className="text-[#665D52]">·</span>
                          <span className="font-medium text-[#53634A]">{ord.status}</span>
                        </div>
                        <p className="text-[#665D52]">{ord.itemSummary}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-semibold tabular-nums text-[#29251F]">
                          ₹{ord.totalAmount.toLocaleString('en-IN')}
                        </span>
                        <Link
                          to="/dashboard/buyer?tab=orders"
                          onClick={() => onNavigateClose?.()}
                          className="text-[#A64B35] underline underline-offset-2 whitespace-nowrap"
                        >
                          Track Order
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Contextual Follow-Up Suggestions */}
              {!isUser &&
                !msg.isError &&
                msg.followUpSuggestions &&
                msg.followUpSuggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 max-w-[95%]">
                    {msg.followUpSuggestions.slice(0, 3).map((sug, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={loading}
                        onClick={() => void handleSend(sug)}
                        className="text-left text-xs px-3 py-1.5 bg-[#FBF8F2] border border-[#C5A15B]/55 text-[#692C36] hover:bg-[#EFE7D8] disabled:opacity-50 transition-colors"
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                )}
            </div>
          );
        })}

        {/* Suggested Conversation Starters on Fresh Session */}
        {showStartersInline && (
          <div className="pt-1 space-y-2">
            <p className="text-[11px] uppercase tracking-wider text-[#665D52]">
              {isArtisanMode ? 'Artisan Workspace Quick Help' : 'Try asking SAATHI'}
            </p>
            <div className="flex flex-wrap gap-2">
              {activeStarters.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  disabled={loading}
                  onClick={() => void handleSend(starter)}
                  className="text-left text-xs px-3 py-2 bg-[#F7F1E6] border border-[#29251F]/15 text-[#29251F] hover:border-[#A64B35] hover:bg-[#EFE7D8] transition-colors"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Loading / Typing Indicator */}
        {loading && (
          <div className="flex items-start">
            <div className="bg-[#F7F1E6] border border-[#29251F]/12 px-4 py-3 text-xs text-[#665D52] inline-flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A64B35]" />
              <span>
                {isArtisanMode
                  ? 'SAATHI is preparing your studio guidance...'
                  : 'SAATHI is exploring RUPANTARA’s craft collection for you...'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Prompt Input Composer */}
      <div className="p-3.5 sm:p-4 border-t border-[#29251F]/12 bg-[#F7F1E6]/80">
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            rows={isFloating ? 2 : 2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={
              isArtisanMode
                ? 'Ask SAATHI in English, Hindi, or Odia about listings, buyer customizations, deadlines, or Kala Passports...'
                : 'Ask SAATHI (English, Hindi, or Odia) for gift ideas, styling, Mayurbhanj crafts, or custom designs...'
            }
            className="flex-1 px-3.5 py-2.5 bg-[#FBF8F2] border border-[#29251F]/20 focus:border-[#A64B35] focus:outline-none text-xs sm:text-sm text-[#29251F] placeholder:text-[#665D52]/75 resize-none"
          />
          <button
            type="button"
            disabled={loading || !input.trim()}
            onClick={() => void handleSend()}
            aria-label="Send message to SAATHI"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 h-[44px] bg-[#A64B35] text-[#FBF8F2] text-xs sm:text-sm font-medium hover:bg-[#8A3B28] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            {!isFloating && <span>Send</span>}
          </button>
        </div>
      </div>
    </div>
  );
}
