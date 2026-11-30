import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Download,
  Image as ImageIcon,
  Info,
  Loader2,
  Maximize2,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CustomizationRequestModal } from '../CustomizationRequestModal';
import { ImageLightboxModal } from '../ImageLightboxModal';
import { ProductPreviewCanvas } from '../ProductPreviewCanvas';
import { AiChatPanel, type PendingImageAttachment } from './AiChatPanel';
import type { AiChatMessage, CustomizationConfig, KalaMorphDesign } from '../../types';

interface KalaMorphWorkspaceProps {
  messages: AiChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<AiChatMessage[]>>;
  design: KalaMorphDesign | null;
  setDesign: React.Dispatch<React.SetStateAction<KalaMorphDesign | null>>;
  generatedArtworkUrl: string | null;
  setGeneratedArtworkUrl: React.Dispatch<React.SetStateAction<string | null>>;
  imageGenerationEnabled: boolean;
  configuredImageModel?: string;
  imageSetupHint: string;
  draftPrompt?: string;
  onDraftConsumed?: () => void;
  productId?: string;
  defaultArtisanId?: string;
}

interface MorphImageRevision {
  id: string;
  version: number;
  imageUrl: string;
  title: string;
  promptUsed: string;
  modelUsed: string;
  usedReferenceImageEdit: boolean;
  createdAt: string;
}

const VALID_PRODUCT_TYPES = [
  'Saree',
  'Dupatta',
  'Kurti',
  'Tote Bag',
  'Cushion Cover',
  'Terracotta Wall Decor',
] as const;

const VALID_ART_STYLES = [
  'Saura Tribal Motifs',
  'Geometric Tribal Patterns',
  'Terracotta-Inspired Patterns',
  'Traditional Floral Patterns',
  'Pattachitra-Inspired Motifs',
] as const;

const VALID_PALETTES = [
  'Terracotta & Ivory',
  'Maroon & Gold',
  'Black & Cream',
  'Earthy Brown & Beige',
  'Earthy Green & Ivory',
] as const;

const VALID_PLACEMENTS = [
  'Saree Border',
  'Saree Pallu',
  'Full Fabric Pattern',
  'Sleeve Design',
  'Front Panel',
  'Bag Centre',
  'Cushion Border',
] as const;

const BASE_PRICES: Record<string, number> = {
  Saree: 1499,
  Dupatta: 599,
  Kurti: 1299,
  'Tote Bag': 399,
  'Cushion Cover': 749,
  'Terracotta Wall Decor': 899,
};

function sanitizeDesignToConfig(design: KalaMorphDesign): CustomizationConfig {
  const productType = (VALID_PRODUCT_TYPES as readonly string[]).includes(design.productType)
    ? design.productType
    : 'Saree';
  const artStyle = (VALID_ART_STYLES as readonly string[]).includes(design.artStyle)
    ? design.artStyle
    : 'Saura Tribal Motifs';
  const colorCombination = (VALID_PALETTES as readonly string[]).includes(design.colorCombination)
    ? design.colorCombination
    : 'Terracotta & Ivory';
  const placement = (VALID_PLACEMENTS as readonly string[]).includes(design.placement)
    ? design.placement
    : 'Saree Pallu';
  const motifDensity =
    design.motifDensity === 'Subtle' || design.motifDensity === 'Rich' ? design.motifDensity : 'Balanced';
  const basePrice = BASE_PRICES[productType] || 1499;
  const customizationFee = 350;

  return {
    name: design.conceptTitle,
    productType,
    artStyle,
    colorCombination,
    placement,
    motifDensity,
    basePrice,
    customizationFee,
    finalPrice: basePrice + customizationFee,
    notes: `${design.motifArrangement} — ${design.stylingSuggestion}`,
  };
}

export function KalaMorphWorkspace({
  messages,
  setMessages,
  design,
  setDesign,
  generatedArtworkUrl,
  setGeneratedArtworkUrl,
  imageGenerationEnabled,
  configuredImageModel = '@cf/black-forest-labs/flux-1-schnell',
  imageSetupHint,
  draftPrompt,
  onDraftConsumed,
  productId,
  defaultArtisanId,
}: KalaMorphWorkspaceProps) {
  const { apiFetch, saveCustomization, showToast } = useApp();

  const [loading, setLoading] = useState(false);
  const [generationPhase, setGenerationPhase] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [imgLoading, setImgLoading] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const [editInstruction, setEditInstruction] = useState('');
  const [activeImagePrompt, setActiveImagePrompt] = useState<string | null>(null);
  const [activeImageModel, setActiveImageModel] = useState<string>(configuredImageModel);
  const [usedRefEdit, setUsedRefEdit] = useState<boolean>(false);
  const [activeSeed, setActiveSeed] = useState<number | undefined>(undefined);
  const [revisions, setRevisions] = useState<MorphImageRevision[]>([]);
  const [showSchematicBlueprint, setShowSchematicBlueprint] = useState(false);
  const [savingDesign, setSavingDesign] = useState(false);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [showArtisanModal, setShowArtisanModal] = useState(false);
  const [requestPassportDefault, setRequestPassportDefault] = useState(false);

  useEffect(() => {
    if (configuredImageModel) {
      setActiveImageModel(configuredImageModel);
    }
  }, [configuredImageModel]);

  async function handleSendMessage(text: string, attachment?: PendingImageAttachment) {
    setError(null);
    setImgError(null);

    const userMsg: AiChatMessage = {
      id: `km-u-${Date.now()}`,
      role: 'user',
      text,
      imageDataUrl: attachment?.dataUrl,
      imageBase64: attachment?.base64,
      imageMime: attachment?.mime,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setLoading(true);
    setGenerationPhase('Step 1/2: Interpreting your design direction with OpenRouter...');

    const phaseTimer = window.setTimeout(() => {
      setGenerationPhase(
        `Step 2/2: Generating photorealistic image via Cloudflare Workers AI (${configuredImageModel})...`
      );
    }, 2200);

    try {
      const payloadMessages = nextHistory.slice(-10).map((m) => ({
        role: m.role,
        text: m.text,
        imageBase64: m.imageBase64,
        imageMime: m.imageMime,
      }));

      const res = await apiFetch<{
        reply: string;
        design: KalaMorphDesign;
        followUpSuggestions: string[];
        shouldGenerateImage?: boolean;
        generatedImageUrl?: string | null;
        effectiveImagePrompt?: string;
        seed?: number;
        imageModelUsed?: string | null;
        usedReferenceImageEdit?: boolean;
        supportsReferenceEdit?: boolean;
        generatedFreshVariation?: boolean;
        imageError?: string | null;
      }>('/api/ai/kala-morph/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: payloadMessages,
          currentDesign: design,
          previousImageDataUrl: generatedArtworkUrl || undefined,
          autoGenerateImage: true,
        }),
      });

      setDesign(res.design);
      if (res.effectiveImagePrompt) {
        setActiveImagePrompt(res.effectiveImagePrompt);
      } else if (res.design?.imageGenerationPrompt) {
        setActiveImagePrompt(res.design.imageGenerationPrompt);
      }
      if (res.seed) setActiveSeed(res.seed);

      const usedModel = res.imageModelUsed || configuredImageModel;
      setActiveImageModel(usedModel);
      setUsedRefEdit(Boolean(res.usedReferenceImageEdit));

      if (res.generatedImageUrl) {
        setGeneratedArtworkUrl(res.generatedImageUrl);
        setImgError(null);
        const rev: MorphImageRevision = {
          id: `km-rev-${Date.now()}`,
          version: revisions.length + 1,
          imageUrl: res.generatedImageUrl,
          title: res.design?.conceptTitle || `Concept v${revisions.length + 1}`,
          promptUsed: res.effectiveImagePrompt || res.design?.imageGenerationPrompt || text,
          modelUsed: usedModel,
          usedReferenceImageEdit: Boolean(res.usedReferenceImageEdit),
          createdAt: new Date().toISOString(),
        };
        setRevisions((prev) => [...prev, rev]);
      } else if (res.imageError) {
        setImgError(res.imageError);
      }

      // Append transparent status note if a fresh variation was generated or if image generation failed
      let assistantText = res.reply;
      if (res.imageError) {
        assistantText = `${res.reply}\n\nImage generation did not complete: ${res.imageError} Use "Retry Image Generation" on the studio canvas to try again.`;
      } else if (res.generatedImageUrl && res.generatedFreshVariation) {
        assistantText = `${res.reply}\n\nNote: ${usedModel} generated a fresh photorealistic variation from your updated cumulative brief rather than editing the previous image pixels in-place.`;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `km-a-${Date.now()}`,
          role: 'assistant',
          text: assistantText,
          generatedImageUrl: res.generatedImageUrl || undefined,
          followUpSuggestions: res.followUpSuggestions || [],
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'KALA-MORPH could not process that request.');
    } finally {
      window.clearTimeout(phaseTimer);
      setLoading(false);
      setGenerationPhase('');
    }
  }

  async function handleGenerateArtwork(isEditMode = false) {
    if (!design) return;
    if (isEditMode && !editInstruction.trim()) {
      showToast('Enter a refinement instruction first.', 'info');
      return;
    }

    setImgLoading(true);
    setImgError(null);
    setGenerationPhase(
      isEditMode
        ? `Refining prompt via OpenRouter and rendering via Cloudflare (${configuredImageModel})...`
        : `Generating photorealistic product photograph via Cloudflare (${configuredImageModel})...`
    );

    try {
      const instruction = isEditMode ? editInstruction.trim() : undefined;
      const res = await apiFetch<{
        configured: boolean;
        imageDataUrl?: string;
        effectivePrompt?: string;
        model?: string;
        usedReferenceImageEdit?: boolean;
        supportsReferenceEdit?: boolean;
        seed?: number;
      }>('/api/ai/generate-image', {
        method: 'POST',
        body: JSON.stringify({
          prompt: design.imageGenerationPrompt,
          previousPrompt: isEditMode ? activeImagePrompt || design.imageGenerationPrompt : undefined,
          previousImageDataUrl: isEditMode && generatedArtworkUrl ? generatedArtworkUrl : undefined,
          editInstruction: instruction,
          allowFallback: true,
        }),
      });

      if (!res.imageDataUrl) {
        throw new Error('Cloudflare Workers AI did not return a displayable image. Please retry.');
      }

      const usedModel = res.model || configuredImageModel;
      setGeneratedArtworkUrl(res.imageDataUrl);
      if (res.effectivePrompt) setActiveImagePrompt(res.effectivePrompt);
      setActiveImageModel(usedModel);
      setUsedRefEdit(Boolean(res.usedReferenceImageEdit));
      if (res.seed) setActiveSeed(res.seed);

      const rev: MorphImageRevision = {
        id: `km-rev-${Date.now()}`,
        version: revisions.length + 1,
        imageUrl: res.imageDataUrl,
        title: design.conceptTitle || `Variation v${revisions.length + 1}`,
        promptUsed: res.effectivePrompt || design.imageGenerationPrompt,
        modelUsed: usedModel,
        usedReferenceImageEdit: Boolean(res.usedReferenceImageEdit),
        createdAt: new Date().toISOString(),
      };
      setRevisions((prev) => [...prev, rev]);

      if (isEditMode && instruction) {
        setMessages((prev) => [
          ...prev,
          {
            id: `km-ref-u-${Date.now()}`,
            role: 'user',
            text: instruction,
            timestamp: new Date().toISOString(),
          },
          {
            id: `km-ref-a-${Date.now() + 1}`,
            role: 'assistant',
            text: res.usedReferenceImageEdit
              ? `Refined your design using ${usedModel} with the previous image as reference.`
              : `Generated a fresh photorealistic variation incorporating "${instruction}" using ${usedModel} (this model creates a new variation from the updated brief rather than editing pixels in-place).`,
            generatedImageUrl: res.imageDataUrl,
            timestamp: new Date().toISOString(),
          },
        ]);
      }

      setEditInstruction('');
      showToast(
        isEditMode
          ? res.usedReferenceImageEdit
            ? `Refined using reference image (${usedModel}).`
            : `Fresh refined variation generated via ${usedModel}.`
          : `Photorealistic image generated via ${usedModel}.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloudflare image generation request failed.';
      setImgError(msg);
      showToast(msg, 'error');
    } finally {
      setImgLoading(false);
      setGenerationPhase('');
    }
  }

  function handleDownloadImage() {
    if (!generatedArtworkUrl) return;
    const slug = (design?.conceptTitle || 'kala-morph-design')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const ext = generatedArtworkUrl.startsWith('data:image/png')
      ? 'png'
      : generatedArtworkUrl.startsWith('data:image/webp')
        ? 'webp'
        : 'jpg';
    const link = document.createElement('a');
    link.href = generatedArtworkUrl;
    link.download = `rupantara-${slug}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Downloaded generated KALA-MORPH image.');
  }

  async function handleSaveDesign() {
    if (!design) return;
    setSavingDesign(true);
    try {
      const cfg = sanitizeDesignToConfig(design);
      await saveCustomization({
        ...cfg,
        generatedImageUrl: generatedArtworkUrl || undefined,
        designPrompt: design.imageGenerationPrompt,
        effectiveImagePrompt: activeImagePrompt || design.imageGenerationPrompt,
        craftInspiration: design.craftTradition,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save design.', 'error');
    } finally {
      setSavingDesign(false);
    }
  }

  function handleExportBlueprint() {
    if (!design) return;
    const blob = new Blob([JSON.stringify(design, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rupantara-kala-morph-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Design blueprint exported as JSON.', 'info');
  }

  function handleReset() {
    setDesign(null);
    setGeneratedArtworkUrl(null);
    setRevisions([]);
    setActiveImagePrompt(null);
    setActiveSeed(undefined);
    setUsedRefEdit(false);
    setImgError(null);
    setError(null);
    setMessages([
      {
        id: 'km-welcome-reset',
        role: 'assistant',
        text: 'Namaskar! I am KALA-MORPH, your Mayurbhanj AI Craft Customization Studio. Describe any Sabai grass decor, Tassar silk saree, Dhokra brass figurine, tribal jewellery, terracotta art, or handloom kurti — or upload a reference image — and I will generate a real photorealistic visual design you can send directly to a Mayurbhanj artisan.',
        timestamp: new Date().toISOString(),
      },
    ]);
  }

  const activeConfig: CustomizationConfig = design
    ? sanitizeDesignToConfig(design)
    : {
        name: 'Saura Tribal Handloom Saree Concept',
        productType: 'Saree',
        artStyle: 'Saura Tribal Motifs',
        colorCombination: 'Terracotta & Ivory',
        placement: 'Saree Pallu',
        motifDensity: 'Balanced',
        basePrice: 1499,
        customizationFee: 350,
        finalPrice: 1849,
      };

  const isGeneratingAny = loading || imgLoading;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left: Conversational Design Director */}
      <div className="lg:col-span-5">
        <AiChatPanel
          moduleCode="Module 01 · AI Design Creation Studio"
          title="KALA-MORPH"
          subtitle="Describe your design in natural language — OpenRouter crafts the creative brief and Cloudflare Workers AI generates a real photorealistic product image automatically."
          accentColor="#A64B35"
          messages={messages}
          loading={loading}
          error={error}
          placeholder="e.g., Design a hand-woven Mayurbhanj Sabai grass tote bag with terracotta geometric bands and wooden handles..."
          allowImageUpload
          imageUploadLabel="Reference Photo"
          starterPrompts={[
            'Design a hand-coiled Mayurbhanj Sabai grass storage basket with natural ivory and terracotta geometric weaving.',
            'Create an authentic Mayurbhanj Tassar silk saree in ivory with deep forest green borders and antique gold tribal motifs.',
            'Design a handcrafted Kuliana Dhokra antique brass tribal pendant necklace with spiral motifs.',
          ]}
          onSendMessage={handleSendMessage}
          onResetConversation={handleReset}
          externalDraftPrompt={draftPrompt}
          onDraftConsumed={onDraftConsumed}
          onViewImageLarge={(url) => {
            setGeneratedArtworkUrl(url);
            setLightboxImageUrl(url);
          }}
        />
      </div>

      {/* Right: Real Cloudflare Workers AI Photorealistic Image Studio */}
      <div className="lg:col-span-7 space-y-6">
        <div className="atelier-surface p-6 space-y-5">
          {/* Header + Actions */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#29251F]/10 pb-4">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-widest text-[#A64B35]">
                Cloudflare Workers AI · {activeImageModel}
              </p>
              <h3 className="font-serif text-2xl sm:text-3xl text-[#29251F]">
                {generatedArtworkUrl
                  ? usedRefEdit
                    ? 'Refined Design Photograph (Reference Edit)'
                    : 'Generated Photorealistic Design'
                  : 'Live AI Product Image Studio'}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {generatedArtworkUrl && (
                <>
                  <button
                    type="button"
                    onClick={() => setLightboxImageUrl(generatedArtworkUrl)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F7F1E6] border border-[#29251F]/20 text-xs font-medium text-[#29251F] hover:border-[#A64B35] hover:text-[#A64B35] whitespace-nowrap"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    View Large
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadImage}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F7F1E6] border border-[#29251F]/20 text-xs font-medium text-[#29251F] hover:border-[#A64B35] whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                </>
              )}
              {design && (
                <button
                  type="button"
                  disabled={isGeneratingAny}
                  onClick={() => void handleGenerateArtwork(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#A64B35] text-[#FBF8F2] text-xs font-medium hover:bg-[#8A3B28] disabled:opacity-50 whitespace-nowrap"
                >
                  {imgLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : generatedArtworkUrl ? (
                    <RefreshCw className="w-3.5 h-3.5" />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5" />
                  )}
                  {generatedArtworkUrl ? 'Regenerate Image' : 'Generate Image'}
                </button>
              )}
            </div>
          </div>

          {!imageGenerationEnabled && !generatedArtworkUrl && (
            <div className="p-4 bg-[#EFE7D8] border border-[#C5A15B]/50 text-xs text-[#29251F] flex items-start gap-2.5">
              <Info className="w-4 h-4 text-[#692C36] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-[#692C36]">
                  Cloudflare Workers AI Credentials Required for Image Rendering
                </p>
                <p className="text-[#665D52] leading-relaxed">{imageSetupHint}</p>
              </div>
            </div>
          )}

          {/* Honest Error Banner with Retry */}
          {imgError && (
            <div className="p-4 bg-[#692C36]/10 border border-[#692C36]/30 text-xs text-[#692C36] flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2 max-w-xl">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">Cloudflare Workers AI Image Generation Failed</p>
                  <p className="leading-relaxed">{imgError}</p>
                </div>
              </div>
              {design && (
                <button
                  type="button"
                  disabled={isGeneratingAny}
                  onClick={() => void handleGenerateArtwork(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#692C36] text-[#FBF8F2] text-xs font-medium hover:bg-[#522029] disabled:opacity-50 shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry Image Generation
                </button>
              )}
            </div>
          )}

          {/* Primary Image Stage */}
          <div className="relative min-h-[340px] sm:min-h-[400px] bg-[#EFE7D8] border border-[#29251F]/12 flex items-center justify-center overflow-hidden">
            {generatedArtworkUrl ? (
              <div className="relative w-full h-full flex items-center justify-center group">
                <img
                  src={generatedArtworkUrl}
                  alt={design?.conceptTitle || 'KALA-MORPH generated product photograph'}
                  onClick={() => setLightboxImageUrl(generatedArtworkUrl)}
                  className="w-full max-h-[500px] object-contain bg-[#F7F1E6] cursor-zoom-in"
                />
                <button
                  type="button"
                  onClick={() => setLightboxImageUrl(generatedArtworkUrl)}
                  className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#29251F]/85 text-[#FBF8F2] text-xs font-medium hover:bg-[#A64B35] transition-colors shadow-sm"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  View Large
                </button>
              </div>
            ) : (
              <div className="p-8 sm:p-10 text-center max-w-md space-y-3">
                <div className="w-12 h-12 mx-auto border border-[#A64B35]/30 bg-[#FBF8F2] flex items-center justify-center text-[#A64B35]">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <p className="text-xs uppercase tracking-[0.2em] text-[#A64B35]">
                  Ready for Real Image Generation
                </p>
                <h4 className="font-serif text-2xl text-[#29251F]">
                  No AI Image Generated Yet
                </h4>
                <p className="text-xs text-[#665D52] leading-relaxed">
                  Send a natural-language prompt in the KALA-MORPH chat on the left. OpenRouter prepares a realistic product photography brief and Cloudflare Workers AI ({configuredImageModel}) renders the actual photograph right here.
                </p>
              </div>
            )}

            {/* Live Progress Overlay */}
            {isGeneratingAny && (
              <div className="absolute inset-0 bg-[#F7F1E6]/90 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center z-20">
                <Loader2 className="w-8 h-8 animate-spin text-[#A64B35] mb-3" />
                <p className="font-serif text-2xl text-[#29251F]">
                  Crafting Photorealistic Mayurbhanj Design
                </p>
                <p className="text-xs text-[#665D52] mt-1.5 max-w-md leading-relaxed">
                  {generationPhase ||
                    `Generating real product photograph via Cloudflare Workers AI (${configuredImageModel})...`}
                </p>
              </div>
            )}
          </div>

          {/* Post-Generation Artisan Commissioning & Kala Passport Action Bar (ONLY shown after an image exists) */}
          {generatedArtworkUrl && design && (
            <div className="p-4 bg-[#1B3B2F]/6 border border-[#1B3B2F]/20 rounded-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-[#1B3B2F]">
                    Next Steps for Your Generated Design
                  </p>
                  <p className="text-xs text-[#58635D]">
                    Commission a Mayurbhanj artisan to handcraft this exact visual design and optionally request a Kala Passport upon physical completion.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setRequestPassportDefault(false);
                    setShowArtisanModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#1B3B2F] text-[#FFFFFF] text-xs font-semibold hover:bg-[#132920] transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  Request Artisan to Craft This Design
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRequestPassportDefault(true);
                    setShowArtisanModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#B85A3F] text-[#FFFFFF] text-xs font-semibold hover:bg-[#99462E] transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Request Kala Passport
                </button>
              </div>
              <p className="text-[11px] text-[#58635D]">
                Verified QR Kala Passports are issued by the artisan only after physically completing and verifying your handcrafted piece — never from an AI preview alone.
              </p>
            </div>
          )}

          {/* Revision Thumbnails Strip */}
          {revisions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2 overflow-x-auto">
                <span className="text-[11px] uppercase tracking-wider text-[#665D52] shrink-0">
                  Generated ({revisions.length})
                </span>
                {revisions.map((rev) => {
                  const selected = rev.imageUrl === generatedArtworkUrl;
                  return (
                    <button
                      key={rev.id}
                      type="button"
                      onClick={() => {
                        setGeneratedArtworkUrl(rev.imageUrl);
                        setActiveImagePrompt(rev.promptUsed);
                        setActiveImageModel(rev.modelUsed);
                        setUsedRefEdit(rev.usedReferenceImageEdit);
                      }}
                      className={`relative w-12 h-12 border overflow-hidden shrink-0 transition-all ${
                        selected
                          ? 'border-[#A64B35] ring-2 ring-[#A64B35]/35'
                          : 'border-[#29251F]/20 opacity-75 hover:opacity-100'
                      }`}
                      title={`v${rev.version}: ${rev.title}`}
                    >
                      <img
                        src={rev.imageUrl}
                        alt={`Variation v${rev.version}`}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-0 right-0 bg-[#29251F]/80 text-[#FBF8F2] text-[10px] font-mono px-1">
                        v{rev.version}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#665D52]">
                {usedRefEdit
                  ? `Reference-image edit via ${activeImageModel}`
                  : `Fresh photorealistic variation via ${activeImageModel}`}
              </p>
            </div>
          )}

          {/* Direct Follow-Up Visual Refinement Bar */}
          {design && (
            <div className="space-y-2 pt-2 border-t border-[#29251F]/10">
              <p className="text-[11px] uppercase tracking-widest text-[#665D52]">
                Quick Visual Refinement (Or Chat on the Left)
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={editInstruction}
                  onChange={(e) => setEditInstruction(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && editInstruction.trim() && !isGeneratingAny) {
                      e.preventDefault();
                      void handleGenerateArtwork(true);
                    }
                  }}
                  placeholder="e.g., Make the border wider, change the colour to deep red, add Mayurbhanj motifs..."
                  className="flex-1 px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-xs text-[#29251F] focus:outline-none focus:border-[#A64B35]"
                />
                <button
                  type="button"
                  disabled={isGeneratingAny || !editInstruction.trim()}
                  onClick={() => void handleGenerateArtwork(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#692C36] text-[#FBF8F2] text-xs font-medium hover:bg-[#522029] disabled:opacity-50 whitespace-nowrap"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Refine Variation
                </button>
              </div>
            </div>
          )}

          {/* Optional Schematic Placement Blueprint (explicitly collapsed so never mistaken for AI photograph) */}
          <div className="pt-2 border-t border-[#29251F]/10">
            <button
              type="button"
              onClick={() => setShowSchematicBlueprint((v) => !v)}
              className="w-full flex items-center justify-between text-left text-xs text-[#665D52] hover:text-[#29251F] py-1"
            >
              <span>
                Optional Schematic Placement Blueprint ({activeConfig.productType} ·{' '}
                {activeConfig.colorCombination})
              </span>
              {showSchematicBlueprint ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
            {showSchematicBlueprint && (
              <div className="pt-3">
                <ProductPreviewCanvas config={activeConfig} />
              </div>
            )}
          </div>
        </div>

        {/* Structured Design Specification & Transfer Actions */}
        {design && (
          <div className="atelier-surface border-[#C5A15B]/60 p-6 space-y-5 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#29251F]/10 pb-4">
              <div className="space-y-1">
                <p className="text-[11px] font-mono uppercase tracking-widest text-[#692C36]">
                  {design.craftTradition} · {design.placement} · {design.motifDensity} Density
                </p>
                <h3 className="font-serif text-3xl text-[#29251F]">{design.conceptTitle}</h3>
              </div>
              <span className="font-mono text-xs text-[#53634A] tabular-nums">
                ~{design.estimatedArtisanHours} Artisan Hours
              </span>
            </div>

            <p className="text-[#665D52] leading-relaxed">{design.culturalRationale}</p>

            <div className="p-3.5 bg-[#53634A]/10 text-xs text-[#29251F]">
              <strong className="text-[#53634A]">Cultural Respect Guardrail: </strong>
              {design.respectfulBoundaries}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 bg-[#F7F1E6] border border-[#29251F]/10 space-y-1">
                <p className="font-semibold text-[#29251F]">Motif Arrangement</p>
                <p className="text-[#665D52] leading-relaxed">{design.motifArrangement}</p>
              </div>
              <div className="p-3.5 bg-[#F7F1E6] border border-[#29251F]/10 space-y-1">
                <p className="font-semibold text-[#29251F]">Colour Harmony</p>
                <p className="text-[#665D52] leading-relaxed">{design.colorHarmonyNote}</p>
              </div>
            </div>

            <div className="text-xs space-y-1.5">
              <p className="font-semibold text-[#29251F]">Artisan Handcrafting Blueprint</p>
              <ol className="list-decimal list-inside text-[#665D52] space-y-1">
                {design.artisanSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>

            <p className="text-xs text-[#692C36]">
              <strong>Styling Note:</strong> {design.stylingSuggestion}
            </p>

            <div className="p-3 bg-[#F7F1E6] border border-[#29251F]/10 text-[11px] text-[#665D52]">
              <strong className="text-[#29251F] inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-[#A64B35]" /> Image Prompt Sent to {activeImageModel}:
              </strong>{' '}
              {activeImagePrompt || design.imageGenerationPrompt}
            </div>

            <div className="flex flex-wrap gap-2.5 pt-2">
              {generatedArtworkUrl ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setRequestPassportDefault(false);
                      setShowArtisanModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#1B3B2F] text-[#FBF8F2] text-xs font-medium hover:bg-[#132920]"
                  >
                    <Send className="w-3.5 h-3.5" /> Request Artisan to Craft This Design
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRequestPassportDefault(true);
                      setShowArtisanModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#B85A3F] text-[#FBF8F2] text-xs font-medium hover:bg-[#99462E]"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> Request Kala Passport
                  </button>
                </>
              ) : (
                <p className="w-full text-xs text-[#B85A3F] bg-[#B85A3F]/8 border border-[#B85A3F]/20 rounded-lg px-3.5 py-2.5">
                  Click <strong>Generate Image</strong> above first to preview your visual design and unlock <strong>Request Artisan</strong> and <strong>Request Kala Passport</strong>.
                </p>
              )}
              <button
                type="button"
                disabled={savingDesign}
                onClick={() => void handleSaveDesign()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#EFE7D8] border border-[#29251F]/25 text-[#29251F] text-xs font-medium hover:border-[#A64B35] hover:text-[#A64B35] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" /> {savingDesign ? 'Saving...' : 'Save to My Designs'}
              </button>
              <button
                type="button"
                onClick={handleExportBlueprint}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#F7F1E6] border border-[#29251F]/20 text-[#29251F] text-xs font-medium hover:border-[#A64B35]"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON
              </button>
            </div>
            <p className="text-[11px] text-[#665D52]">
              AI Concept Preview Notice: Generated photographs and studio blueprints assist creative planning only. Final handcrafted execution and Kala Passport verification happen only after a Mayurbhanj artisan physically crafts your item.
            </p>
          </div>
        )}
      </div>

      {/* Full-Screen Uncropped Lightbox Viewer */}
      <ImageLightboxModal
        isOpen={Boolean(lightboxImageUrl)}
        imageUrl={lightboxImageUrl}
        title={design?.conceptTitle || 'KALA-MORPH Generated Design'}
        subtitle={`Cloudflare Workers AI · ${activeImageModel}`}
        promptText={activeImagePrompt || design?.imageGenerationPrompt}
        onClose={() => setLightboxImageUrl(null)}
        onDownload={handleDownloadImage}
        revisions={revisions.map((rev) => ({
          id: rev.id,
          imageUrl: rev.imageUrl,
          title: rev.title,
          label: `v${rev.version}`,
        }))}
        onSelectRevision={(item) => {
          const found = revisions.find((r) => r.id === item.id);
          setLightboxImageUrl(item.imageUrl);
          setGeneratedArtworkUrl(item.imageUrl);
          if (found) {
            setActiveImagePrompt(found.promptUsed);
            setActiveImageModel(found.modelUsed);
            setUsedRefEdit(found.usedReferenceImageEdit);
          }
        }}
      />
      {/* Direct Mayurbhanj Artisan Customization Request Modal */}
      {design && (
        <CustomizationRequestModal
          isOpen={showArtisanModal}
          onClose={() => setShowArtisanModal(false)}
          productId={productId}
          defaultArtisanId={defaultArtisanId}
          productType={activeConfig.productType}
          designTitle={design.conceptTitle}
          craftInspiration={design.craftTradition}
          designDescription={`${design.motifArrangement}. ${design.culturalRationale}`.trim()}
          generatedImageUrl={generatedArtworkUrl}
          defaultColors={design.colorCombination}
          estimatedPrice={activeConfig.finalPrice}
          defaultRequestPassport={requestPassportDefault}
          onSubmitted={(reqNum, artisanName) => {
            showToast(`Production request ${reqNum} sent to ${artisanName}.`);
          }}
        />
      )}
    </div>
  );
}
