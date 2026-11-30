import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Recycle, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { KalaMorphWorkspace } from '../components/ai/KalaMorphWorkspace';
import { CraftLoopWorkspace } from '../components/ai/CraftLoopWorkspace';
import type { AiChatMessage, CraftLoopPlan, KalaMorphDesign } from '../types';

type BuyerStudioTab = 'kalamorph' | 'craftloop';

const BUYER_MODULES: Array<{
  id: BuyerStudioTab;
  num: string;
  name: string;
  role: string;
  icon: typeof Sparkles;
}> = [
  { id: 'kalamorph', num: '01', name: 'KALA-MORPH', role: 'AI Craft Customization', icon: Sparkles },
  { id: 'craftloop', num: '02', name: 'CRAFTLOOP', role: 'Sustainability & Upcycling', icon: Recycle },
];

export function AIInnovationLabPage({
  defaultModule = 'kalamorph',
}: {
  defaultModule?: BuyerStudioTab;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { products, apiFetch } = useApp();

  const paramModule = searchParams.get('module');
  const resolvedInitial: BuyerStudioTab =
    paramModule === 'craftloop'
      ? 'craftloop'
      : paramModule === 'kalamorph'
        ? 'kalamorph'
        : defaultModule;

  const [activeModule, setActiveModule] = useState<BuyerStudioTab>(resolvedInitial);

  const selectedProductId = searchParams.get('product') || searchParams.get('productId') || undefined;
  const matchedProduct = useMemo(
    () => (selectedProductId ? products.find((p) => p.id === selectedProductId) : undefined),
    [products, selectedProductId]
  );

  const [capabilitiesLoaded, setCapabilitiesLoaded] = useState(false);
  const [chatReady, setChatReady] = useState(false);
  const [activeTextProvider, setActiveTextProvider] = useState<string>('unconfigured');
  const [activeChatModel, setActiveChatModel] = useState<string>('openrouter/free');
  const [chatSetupHint, setChatSetupHint] = useState(
    'Add OPENROUTER_API_KEY in Settings > Secrets to activate conversational AI.'
  );
  const [imageGenEnabled, setImageGenEnabled] = useState(false);
  const [activeImageModel, setActiveImageModel] = useState<string>('@cf/black-forest-labs/flux-1-schnell');
  const [imageSetupHint, setImageSetupHint] = useState(
    'Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in Settings > Secrets to enable photorealistic Cloudflare FLUX image generation.'
  );

  const [pendingDrafts, setPendingDrafts] = useState<Partial<Record<BuyerStudioTab, string>>>(() => {
    const initialPrompt = searchParams.get('prompt');
    if (initialPrompt && initialPrompt.trim()) {
      return { [resolvedInitial]: initialPrompt.trim() };
    }
    return {};
  });

  useEffect(() => {
    if (matchedProduct && !searchParams.get('prompt')) {
      const productPrompt = `Customize a Mayurbhanj ${matchedProduct.craftName} design inspired by "${matchedProduct.name}" (${matchedProduct.materials}) with bespoke colours and motifs for my personal order.`;
      setPendingDrafts((prev) => (prev.kalamorph ? prev : { ...prev, kalamorph: productPrompt }));
      setActiveModule('kalamorph');
    }
  }, [matchedProduct, searchParams]);

  useEffect(() => {
    apiFetch<{
      chatReady: boolean;
      activeTextProvider?: string;
      chatModel?: string;
      chatSetupHint?: string;
      imageGenerationEnabled: boolean;
      imageModel?: string;
      imageSetupHint?: string;
    }>('/api/ai/capabilities')
      .then((cap) => {
        setChatReady(Boolean(cap.chatReady));
        if (cap.activeTextProvider) setActiveTextProvider(cap.activeTextProvider);
        if (cap.chatModel) setActiveChatModel(cap.chatModel);
        if (cap.chatSetupHint) setChatSetupHint(cap.chatSetupHint);
        setImageGenEnabled(Boolean(cap.imageGenerationEnabled));
        if (cap.imageModel) setActiveImageModel(cap.imageModel);
        if (cap.imageSetupHint) setImageSetupHint(cap.imageSetupHint);
      })
      .catch(() => {})
      .finally(() => setCapabilitiesLoaded(true));
  }, [apiFetch]);

  useEffect(() => {
    const m = searchParams.get('module');
    const p = searchParams.get('prompt');
    if (m === 'craftloop' || m === 'kalamorph') {
      setActiveModule(m);
    } else {
      setActiveModule(defaultModule);
    }
    if (p && p.trim()) {
      const target: BuyerStudioTab = m === 'craftloop' ? 'craftloop' : defaultModule;
      setPendingDrafts((prev) => ({ ...prev, [target]: p.trim() }));
    }
  }, [searchParams, defaultModule]);

  function selectModule(m: BuyerStudioTab) {
    setActiveModule(m);
    setSearchParams({ module: m });
  }

  function clearDraft(targetModule: BuyerStudioTab) {
    setPendingDrafts((prev) => {
      if (!prev[targetModule]) return prev;
      const next = { ...prev };
      delete next[targetModule];
      return next;
    });
  }

  // Persistent conversational & visual states across KALA-MORPH and CRAFTLOOP switches
  const [morphMessages, setMorphMessages] = useState<AiChatMessage[]>([
    {
      id: 'km-init',
      role: 'assistant',
      text: 'Namaskar! I am KALA-MORPH, RUPANTARA’s dedicated AI Craft Customization Studio for Mayurbhanj crafts. Describe any Sabai grass basket, Tassar silk saree, Dhokra brass piece, tribal jewellery, or terracotta artwork — or upload a reference image — and I will generate a real visual image you can commission directly from a Mayurbhanj artisan.',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [morphDesign, setMorphDesign] = useState<KalaMorphDesign | null>(null);
  const [morphArtworkUrl, setMorphArtworkUrl] = useState<string | null>(null);

  const [loopMessages, setLoopMessages] = useState<AiChatMessage[]>([
    {
      id: 'cl-init',
      role: 'assistant',
      text: 'Namaskar! I am CRAFTLOOP, RUPANTARA’s Circular Sustainability Assistant. Tell me about leftover fabrics, chipped terracotta clay, spare Sabai grass, or craft offcuts — or attach a photo — and I will craft zero-waste reuse and upcycling ideas connected to Mayurbhanj artisans.',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [loopPlan, setLoopPlan] = useState<CraftLoopPlan | null>(null);
  const [loopConceptImage, setLoopConceptImage] = useState<string | null>(null);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#1C2420]/10 pb-6">
        <div className="max-w-3xl space-y-2">
          <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
            {activeModule === 'craftloop'
              ? 'RUPANTARA CraftLoop · Circular Mayurbhanj Sustainability'
              : 'RUPANTARA KalaMorph · AI Craft Customization Studio'}
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl text-[#1C2420]">
            {activeModule === 'craftloop'
              ? 'CraftLoop Reuse & Upcycling Hub'
              : 'KalaMorph AI Design Studio'}
          </h1>
          <p className="text-sm text-[#58635D] leading-relaxed">
            {activeModule === 'craftloop'
              ? 'Discover sustainable Mayurbhanj crafts, generate zero-waste upcycling plans from leftover materials, and share community reuse projects.'
              : 'Describe your custom Mayurbhanj craft design to generate real photorealistic visuals, commission a selected local artisan to handcraft it, and request a verified Kala Passport upon physical completion.'}
          </p>
          {capabilitiesLoaded && chatReady && (
            <p className="text-xs text-[#1B3B2F] font-medium">
              Active Text Provider: {activeTextProvider === 'openrouter' ? 'OpenRouter Free Tier' : 'Cloudflare Workers AI Free Tier'} ({activeChatModel})
              {' · '}
              Visual Engine: {imageGenEnabled ? `Cloudflare ${activeImageModel.split('/').pop()} Ready` : 'Image Engine Pending Setup'}
            </p>
          )}
        </div>

        {/* Clean 2-tab Switcher: KALA-MORPH & CRAFTLOOP */}
        <div className="flex items-center gap-2 shrink-0 self-start lg:self-end">
          {BUYER_MODULES.map((mod) => {
            const Icon = mod.icon;
            const isActive = activeModule === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => selectModule(mod.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border transition-all ${
                  isActive
                    ? 'bg-[#1B3B2F] text-[#FFFFFF] border-[#1B3B2F] shadow-sm'
                    : 'bg-[#FFFFFF] text-[#1C2420] border-[#1C2420]/15 hover:border-[#B85A3F] hover:text-[#B85A3F]'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-[#C8A253]' : 'text-[#B85A3F]'}`} />
                <span>{mod.name}</span>
                <span className="hidden sm:inline text-[10px] font-normal opacity-80">
                  · {mod.role}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {capabilitiesLoaded && !chatReady && (
        <div className="p-4 bg-[#F1EFEA] border border-[#C8A253]/60 rounded-xl text-xs text-[#1C2420] space-y-1">
          <p className="font-semibold text-[#1B3B2F]">
            Free-Tier AI Provider Credentials Needed (No Paid Subscription Required)
          </p>
          <p className="text-[#58635D] leading-relaxed">{chatSetupHint}</p>
        </div>
      )}

      {matchedProduct && activeModule === 'kalamorph' && (
        <div className="p-3.5 bg-[#FFFFFF] border border-[#1B3B2F]/20 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
          <p className="text-[#1C2420]">
            Customizing from catalog piece: <strong>{matchedProduct.name}</strong> by{' '}
            <span className="text-[#B85A3F] font-medium">{matchedProduct.artisanName}</span>
          </p>
          <span className="font-mono text-[11px] text-[#58635D]">
            Pre-linked to artisan studio for direct commissioning
          </span>
        </div>
      )}

      {/* Active Buyer Workspace */}
      {activeModule === 'kalamorph' && (
        <KalaMorphWorkspace
          messages={morphMessages}
          setMessages={setMorphMessages}
          design={morphDesign}
          setDesign={setMorphDesign}
          generatedArtworkUrl={morphArtworkUrl}
          setGeneratedArtworkUrl={setMorphArtworkUrl}
          imageGenerationEnabled={imageGenEnabled}
          configuredImageModel={activeImageModel}
          imageSetupHint={imageSetupHint}
          draftPrompt={pendingDrafts.kalamorph}
          onDraftConsumed={() => clearDraft('kalamorph')}
          productId={matchedProduct?.id}
          defaultArtisanId={matchedProduct?.artisanId}
        />
      )}

      {activeModule === 'craftloop' && (
        <CraftLoopWorkspace
          messages={loopMessages}
          setMessages={setLoopMessages}
          plan={loopPlan}
          setPlan={setLoopPlan}
          conceptImageUrl={loopConceptImage}
          setConceptImageUrl={setLoopConceptImage}
          imageGenerationEnabled={imageGenEnabled}
          configuredImageModel={activeImageModel}
          imageSetupHint={imageSetupHint}
          draftPrompt={pendingDrafts.craftloop}
          onDraftConsumed={() => clearDraft('craftloop')}
        />
      )}
    </div>
  );
}
