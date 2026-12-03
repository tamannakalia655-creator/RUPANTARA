import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Download,
  Image as ImageIcon,
  Info,
  Leaf,
  Loader2,
  Maximize2,
  Plus,
  Recycle,
  RefreshCw,
  Sparkles,
  Upload,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ImageLightboxModal } from '../ImageLightboxModal';
import { AiChatPanel, type PendingImageAttachment } from './AiChatPanel';
import type { AiChatMessage, AiModuleId, CraftLoopPlan } from '../../types';

interface CraftLoopWorkspaceProps {
  messages: AiChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<AiChatMessage[]>>;
  plan: CraftLoopPlan | null;
  setPlan: React.Dispatch<React.SetStateAction<CraftLoopPlan | null>>;
  conceptImageUrl: string | null;
  setConceptImageUrl: React.Dispatch<React.SetStateAction<string | null>>;
  imageGenerationEnabled: boolean;
  configuredImageModel?: string;
  imageSetupHint: string;
  draftPrompt?: string;
  onDraftConsumed?: () => void;
  onTransferToModule?: (target: AiModuleId, prompt: string) => void;
  artisanContext?: {
    studioName: string;
    craftSpecialty: string;
    district: string;
  };
  onUseAsListing?: (draft: {
    title: string;
    description: string;
    materials: string;
    imageUrl?: string | null;
  }) => void;
}

export function CraftLoopWorkspace({
  messages,
  setMessages,
  plan,
  setPlan,
  conceptImageUrl,
  setConceptImageUrl,
  imageGenerationEnabled,
  configuredImageModel = '@cf/black-forest-labs/flux-1-schnell',
  imageSetupHint,
  draftPrompt,
  onDraftConsumed,
  onTransferToModule,
  artisanContext,
  onUseAsListing,
}: CraftLoopWorkspaceProps) {
  const { user, products, artisans, craftLoopProjects, apiFetch, refreshCatalog, showToast } = useApp();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgLoading, setImgLoading] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  // Community Sustainable Project Upload state
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [projTitle, setProjTitle] = useState('');
  const [projSourceMaterial, setProjSourceMaterial] = useState('');
  const [projOutputProduct, setProjOutputProduct] = useState('');
  const [projDescription, setProjDescription] = useState('');
  const [projSteps, setProjSteps] = useState('');
  const [projImageDataUrl, setProjImageDataUrl] = useState('');
  const [submittingProject, setSubmittingProject] = useState(false);

  function handleProjectPhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      showToast('Please choose an image under 4 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setProjImageDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function handleSubmitCommunityProject(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      showToast('Sign in to share your CraftLoop sustainable project.', 'info');
      return;
    }
    setSubmittingProject(true);
    try {
      const stepsArray = projSteps
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiFetch('/api/craftloop/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: projTitle.trim(),
          sourceMaterial: projSourceMaterial.trim(),
          outputProduct: projOutputProduct.trim(),
          description: projDescription.trim(),
          steps: stepsArray,
          imageDataUrl: projImageDataUrl || undefined,
        }),
      });
      showToast('Your sustainable CraftLoop project is now published in the community showcase!');
      setProjTitle('');
      setProjSourceMaterial('');
      setProjOutputProduct('');
      setProjDescription('');
      setProjSteps('');
      setProjImageDataUrl('');
      setShowProjectForm(false);
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to publish CraftLoop project.', 'error');
    } finally {
      setSubmittingProject(false);
    }
  }

  async function generateVisualForPlan(
    targetPlan: CraftLoopPlan,
    attachToMessageId?: string,
    announceToast = false
  ) {
    const promptText =
      (targetPlan.visualConceptPrompt && targetPlan.visualConceptPrompt.trim().length > 20
        ? targetPlan.visualConceptPrompt.trim()
        : `Photorealistic studio product photograph of handcrafted upcycled ${targetPlan.projectTitle} crafted from ${targetPlan.sourceMaterial} in authentic Odisha artisanal style, realistic material textures, warm natural studio lighting, clean neutral ivory background, sharp focus, no illustration, no sketch`);

    setImgLoading(true);
    setImgError(null);
    try {
      const res = await apiFetch<{ configured: boolean; imageDataUrl?: string; model?: string }>(
        '/api/ai/generate-image',
        {
          method: 'POST',
          body: JSON.stringify({
            prompt: promptText,
            imagePreference: 'Studio Product',
            skipLlmRewrite: true,
            allowFallback: true,
          }),
        }
      );
      if (res.imageDataUrl) {
        setConceptImageUrl(res.imageDataUrl);
        if (attachToMessageId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === attachToMessageId ? { ...m, generatedImageUrl: res.imageDataUrl } : m
            )
          );
        }
        if (announceToast) {
          showToast(`Visual concept generated via ${res.model || configuredImageModel}.`);
        }
      }
    } catch (err) {
      setImgError(err instanceof Error ? err.message : 'Visual concept generation unavailable.');
    } finally {
      setImgLoading(false);
    }
  }

  async function handleSendMessage(text: string, attachment?: PendingImageAttachment) {
    setError(null);
    const userMsg: AiChatMessage = {
      id: `cl-u-${Date.now()}`,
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

    try {
      const res = await apiFetch<{
        reply: string;
        followUpSuggestions: string[];
        plan: CraftLoopPlan;
      }>('/api/ai/craftloop/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({
            role: m.role,
            text: m.text,
            imageBase64: m.imageBase64,
            imageMime: m.imageMime,
          })),
          currentPlan: plan,
        }),
      });

      const assistantId = `cl-a-${Date.now()}`;
      setPlan(res.plan);
      setConceptImageUrl(null);
      setMessages((prev) => [
        ...prev,
        {
          id: assistantId,
          role: 'assistant',
          text: res.reply,
          followUpSuggestions: res.followUpSuggestions || [],
          timestamp: new Date().toISOString(),
        },
      ]);

      // Automatically render a photorealistic visual concept of the requested upcycled item
      void generateVisualForPlan(res.plan, assistantId, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CRAFTLOOP assistant failed to respond.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGenerateConceptImage() {
    if (!plan) return;
    await generateVisualForPlan(plan, undefined, true);
  }

  function handleDownloadConceptImage() {
    if (!conceptImageUrl || !plan) return;
    const slug = (plan.projectTitle || 'craftloop-concept')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const a = document.createElement('a');
    a.href = conceptImageUrl;
    a.download = `rupantara-craftloop-${slug}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function handleExportGuide() {
    if (!plan) return;
    const text = [
      `RUPANTARA CRAFTLOOP — UPCYCLING GUIDE`,
      `Project: ${plan.projectTitle}`,
      `Source Material: ${plan.sourceMaterial}`,
      `Difficulty: ${plan.difficulty} | Estimated Time: ${plan.estimatedTime}`,
      ``,
      `Waste Reduction Impact:`,
      plan.wasteReductionImpact,
      ``,
      `Materials Required:`,
      ...plan.materialsRequired.map((m) => `- ${m}`),
      ``,
      `Step-by-Step Instructions:`,
      ...plan.stepByStepInstructions.map((s, i) => `${i + 1}. ${s}`),
      ``,
      `Additional Reuse Ideas:`,
      ...plan.upcycleIdeas.map((idea) => `- ${idea.title} (${idea.targetProduct}): ${idea.summary}`),
    ].join('\n');

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rupantara-craftloop-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Upcycling project guide exported.', 'info');
  }

  function handleReset() {
    setPlan(null);
    setConceptImageUrl(null);
    setError(null);
    setImgError(null);
    setMessages([
      {
        id: 'cl-welcome-reset',
        role: 'assistant',
        text: 'Hello! I am CRAFTLOOP, RUPANTARA’s Circular Sustainability Assistant. Tell me what leftover craft materials you have — cotton offcuts, chipped terracotta, spare sabai grass, or an old saree — or upload a photo, and I will design zero-waste upcycling projects linked to Odisha artisans.',
        timestamp: new Date().toISOString(),
      },
    ]);
  }

  const matchedProducts = plan
    ? products.filter((p) => plan.recommendedProductIds?.includes(p.id))
    : products.filter((p) => ['prod-sabai-basket-01', 'prod-sal-leaf-07', 'prod-student-tote-01'].includes(p.id));

  const matchedArtisans = plan
    ? artisans.filter((a) => plan.recommendedArtisanIds?.includes(a.id))
    : artisans.slice(0, 2);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left: Conversational Upcycling Specialist */}
      <div className="lg:col-span-5">
        <AiChatPanel
          moduleCode={
            artisanContext
              ? `Artisan Sustainability · ${artisanContext.studioName}`
              : 'Module 03 · AI Sustainability Assistant'
          }
          title="CRAFTLOOP"
          subtitle={
            artisanContext
              ? `Turn leftover ${artisanContext.craftSpecialty.toLowerCase()} offcuts, clay, or natural fibres from your ${artisanContext.district} studio into sellable zero-waste products.`
              : 'Turn leftover textiles, clay, sabai grass, and craft offcuts into purposeful products with step-by-step zero-waste plans.'
          }
          accentColor="#53634A"
          messages={messages}
          loading={loading}
          error={error}
          placeholder="Describe leftover studio materials (e.g., cotton selvedge scraps, chipped clay pots) or upload a photo..."
          allowImageUpload
          imageUploadLabel="Material Photo"
          starterPrompts={
            artisanContext
              ? [
                  `Our ${artisanContext.district} studio has leftover ${artisanContext.craftSpecialty} offcuts—suggest 3 profitable zero-waste accessories we can list on RUPANTARA.`,
                  'How can our workshop repurpose chipped terracotta clay vessels or broken pieces into functional decor?',
                  'Design a festive gift-box sleeve or coaster set using small handloom cotton and sabai grass remnants.',
                ]
              : [
                  'I have leftover Sambalpuri cotton fabric offcuts from tailoring—what sustainable accessories can I craft?',
                  'How can our craft studio upcycle chipped kiln-fired terracotta pots into usable home decor?',
                  'Suggest a beginner-friendly eco-gift using spare Mayurbhanj sabai grass coils and natural cotton',
                ]
          }
          onSendMessage={handleSendMessage}
          onResetConversation={handleReset}
          externalDraftPrompt={draftPrompt}
          onDraftConsumed={onDraftConsumed}
        />
      </div>

      {/* Right: Live Upcycling Project & Circular Ecosystem Links */}
      <div className="lg:col-span-7 space-y-6">
        {!plan ? (
          <div className="bg-[#FBF8F2] border border-[#29251F]/12 p-7 space-y-5">
            <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-[#53634A]">
              <Recycle className="w-4 h-4" /> Circular Odisha Craft Intelligence
            </div>
            <h3 className="font-serif text-3xl text-[#29251F]">
              Describe or Photograph Leftover Materials to Generate an Upcycling Blueprint
            </h3>
            <p className="text-sm text-[#665D52] leading-relaxed">
              CRAFTLOOP analyzes your scrap fabric, river clay shards, sabai grass, or vintage textiles and produces actionable reuse ideas, required tools, numbered instructions, and direct links to Odisha artisans who champion circular making.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 text-xs">
              <div className="p-4 bg-[#F7F1E6] border border-[#29251F]/10 space-y-1">
                <p className="font-semibold text-[#29251F]">Handloom Offcuts</p>
                <p className="text-[#665D52]">Patchwork book sleeves, tassels, Pipili-inspired applique coasters.</p>
              </div>
              <div className="p-4 bg-[#F7F1E6] border border-[#29251F]/10 space-y-1">
                <p className="font-semibold text-[#29251F]">Chipped Terracotta</p>
                <p className="text-[#665D52]">Crushed grog temper, mosaic planter tiles, painted garden markers.</p>
              </div>
              <div className="p-4 bg-[#F7F1E6] border border-[#29251F]/10 space-y-1">
                <p className="font-semibold text-[#29251F]">Sabai & Natural Fibre</p>
                <p className="text-[#665D52]">Biodegradable desk organizers, woven pot trivets, gift wraps.</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-[#FBF8F2] border border-[#53634A]/40 p-6 sm:p-7 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#29251F]/10 pb-4">
              <div className="space-y-1">
                <p className="text-[11px] font-mono uppercase tracking-widest text-[#53634A]">
                  {plan.difficulty} · {plan.estimatedTime} · From {plan.sourceMaterial}
                </p>
                <h3 className="font-serif text-3xl text-[#29251F]">{plan.projectTitle}</h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {onUseAsListing && (
                  <button
                    type="button"
                    onClick={() =>
                      onUseAsListing({
                        title: plan.projectTitle,
                        description: `${plan.wasteReductionImpact} Crafted by upcycling ${plan.sourceMaterial}. ${plan.upcycleIdeas[0]?.summary || ''}`.trim(),
                        materials: plan.materialsRequired.join(', '),
                        imageUrl: conceptImageUrl,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#53634A] text-[#FBF8F2] text-xs font-medium hover:bg-[#3E4C37]"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Create Listing from Project
                  </button>
                )}
                {onTransferToModule && (
                  <button
                    type="button"
                    onClick={() =>
                      onTransferToModule(
                        'kalamorph',
                        `Design a contemporary zero-waste Odisha craft product inspired by our CRAFTLOOP project "${plan.projectTitle}" made from ${plan.sourceMaterial}. Keep an ivory, earthy terracotta, and sage sustainable craft aesthetic.`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#A64B35] text-[#FBF8F2] text-xs font-medium hover:bg-[#8A3B28]"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Refine Concept in KALA-MORPH
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportGuide}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F7F1E6] border border-[#29251F]/20 text-xs font-medium text-[#29251F] hover:border-[#53634A]"
                >
                  <Download className="w-3.5 h-3.5" /> Export Guide
                </button>
              </div>
            </div>

            <div className="p-4 bg-[#53634A]/10 text-xs text-[#29251F] flex items-start gap-2.5">
              <Leaf className="w-4 h-4 text-[#53634A] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#53634A]">Waste-Reduction Focus</p>
                <p className="mt-0.5 leading-relaxed">{plan.wasteReductionImpact}</p>
              </div>
            </div>

            {/* Prominent Photorealistic Upcycled Product Visual */}
            <div className="bg-[#F7F1E6] border border-[#53634A]/25 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-widest text-[#53634A]">
                    Requested Upcycled Product Visual
                  </p>
                  <p className="text-[11px] text-[#665D52]">
                    Auto-generated preview ({configuredImageModel})
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {conceptImageUrl && (
                    <>
                      <button
                        type="button"
                        onClick={() => setLightboxOpen(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#FBF8F2] border border-[#29251F]/20 text-xs font-medium text-[#29251F] hover:border-[#53634A]"
                      >
                        <Maximize2 className="w-3.5 h-3.5" /> View Large
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadConceptImage}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#FBF8F2] border border-[#29251F]/20 text-xs font-medium text-[#29251F] hover:border-[#53634A]"
                      >
                        <Download className="w-3.5 h-3.5" /> Download
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={imgLoading}
                    onClick={() => void handleGenerateConceptImage()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#53634A] text-[#FBF8F2] text-xs font-medium hover:bg-[#3E4C37] disabled:opacity-50"
                  >
                    {imgLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : conceptImageUrl ? (
                      <RefreshCw className="w-3.5 h-3.5" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5" />
                    )}
                    {imgLoading
                      ? 'Generating Visual...'
                      : conceptImageUrl
                        ? 'Regenerate Visual'
                        : 'Generate Visual'}
                  </button>
                </div>
              </div>

              {imgLoading && !conceptImageUrl && (
                <div className="h-60 bg-[#EFE7D8] border border-[#29251F]/10 flex flex-col items-center justify-center gap-2.5 text-xs text-[#665D52]">
                  <Loader2 className="w-6 h-6 animate-spin text-[#53634A]" />
                  <span>Rendering photorealistic visual of &ldquo;{plan.projectTitle}&rdquo;...</span>
                </div>
              )}

              {!imageGenerationEnabled && !conceptImageUrl && !imgLoading && (
                <p className="text-[11px] text-[#665D52] flex items-start gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#692C36]" />
                  <span>{imageSetupHint}</span>
                </p>
              )}

              {imgError && (
                <p className="text-xs text-[#692C36] bg-[#692C36]/10 border border-[#692C36]/25 p-2.5">
                  {imgError}
                </p>
              )}

              {conceptImageUrl && (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="block w-full group relative overflow-hidden border border-[#29251F]/15 bg-[#FBF8F2]"
                >
                  <img
                    src={conceptImageUrl}
                    alt={plan.projectTitle}
                    className="w-full max-h-80 object-contain bg-[#FBF8F2] group-hover:scale-[1.01] transition-transform"
                  />
                  {imgLoading && (
                    <div className="absolute inset-0 bg-[#29251F]/40 flex items-center justify-center text-[#FBF8F2] text-xs gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Refreshing visual concept...
                    </div>
                  )}
                </button>
              )}
            </div>

            {/* 3 Upcycle Ideas */}
            <div className="space-y-2.5">
              <p className="text-xs uppercase tracking-widest text-[#665D52]">Creative Reuse Directions</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {plan.upcycleIdeas.map((idea) => (
                  <div key={idea.title} className="p-3.5 bg-[#F7F1E6] border border-[#29251F]/10 space-y-1">
                    <p className="text-[10px] font-mono uppercase text-[#A64B35]">{idea.targetProduct}</p>
                    <p className="font-serif text-lg text-[#29251F] leading-snug">{idea.title}</p>
                    <p className="text-xs text-[#665D52] leading-relaxed">{idea.summary}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Materials & Steps */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 text-xs">
              <div className="md:col-span-4 space-y-2">
                <p className="uppercase tracking-widest text-[#A64B35] font-medium">Materials Required</p>
                <ul className="space-y-1.5 text-[#29251F] list-disc list-inside">
                  {plan.materialsRequired.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
              <div className="md:col-span-8 space-y-2">
                <p className="uppercase tracking-widest text-[#A64B35] font-medium">Step-by-Step Instructions</p>
                <ol className="space-y-2 text-[#29251F] list-decimal list-inside leading-relaxed">
                  {plan.stepByStepInstructions.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        )}

        {/* Community Sustainable Reuse Projects */}
        <div className="bg-[#FBF8F2] border border-[#29251F]/12 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-widest text-[#53634A]">
                Circular Craft Showcase ({craftLoopProjects.length})
              </p>
              <h3 className="font-serif text-2xl text-[#29251F]">
                Community Sustainable Reuse Projects
              </h3>
            </div>
            {user ? (
              <button
                type="button"
                onClick={() => setShowProjectForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#53634A] text-[#FBF8F2] text-xs font-medium hover:bg-[#3F4D37]"
              >
                <Plus className="w-3.5 h-3.5" />
                {showProjectForm ? 'Close Form' : 'Share Your Reuse Project'}
              </button>
            ) : (
              <Link
                to="/login"
                className="text-xs font-medium text-[#A64B35] hover:underline"
              >
                Sign in to share your project →
              </Link>
            )}
          </div>

          {showProjectForm && user && (
            <form
              onSubmit={(e) => void handleSubmitCommunityProject(e)}
              className="p-4 bg-[#F7F1E6] border border-[#53634A]/30 space-y-3 text-xs"
            >
              <p className="font-semibold text-[#53634A]">
                Publish a Zero-Waste Reuse Project (Visible to Mayurbhanj Buyers &amp; Artisans)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={projTitle}
                  onChange={(e) => setProjTitle(e.target.value)}
                  placeholder="Project Title (e.g., Sabai Offcut Tea Coaster Set)"
                  className="px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20"
                />
                <input
                  type="text"
                  required
                  value={projSourceMaterial}
                  onChange={(e) => setProjSourceMaterial(e.target.value)}
                  placeholder="Leftover Source Material (e.g., Sabai grass trimmings)"
                  className="px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20"
                />
              </div>
              <input
                type="text"
                required
                value={projOutputProduct}
                onChange={(e) => setProjOutputProduct(e.target.value)}
                placeholder="Finished Output Product (e.g., 4-piece woven table coasters)"
                className="w-full px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20"
              />
              <textarea
                required
                rows={2}
                value={projDescription}
                onChange={(e) => setProjDescription(e.target.value)}
                placeholder="Describe how you transformed leftover materials into a useful piece..."
                className="w-full px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20"
              />
              <textarea
                rows={3}
                value={projSteps}
                onChange={(e) => setProjSteps(e.target.value)}
                placeholder="Optional step-by-step notes (one step per line)"
                className="w-full px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#FBF8F2] border border-[#29251F]/20 cursor-pointer hover:border-[#53634A]">
                  <Upload className="w-3.5 h-3.5 text-[#53634A]" />
                  <span>{projImageDataUrl ? 'Photo Attached ✓' : 'Upload Project Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleProjectPhotoChange}
                    className="hidden"
                  />
                </label>
                <button
                  type="submit"
                  disabled={submittingProject}
                  className="px-4 py-2 bg-[#53634A] text-[#FBF8F2] font-medium hover:bg-[#3F4D37] disabled:opacity-50"
                >
                  {submittingProject ? 'Publishing...' : 'Publish Community Project'}
                </button>
              </div>
            </form>
          )}

          {craftLoopProjects.length === 0 ? (
            <p className="text-xs text-[#665D52]">
              No community projects published yet. Share the first zero-waste creation above!
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {craftLoopProjects.map((proj) => (
                <article
                  key={proj.id}
                  className="bg-[#F7F1E6] border border-[#29251F]/12 overflow-hidden flex flex-col"
                >
                  {proj.imageUrl && (
                    <img
                      src={proj.imageUrl}
                      alt={proj.title}
                      className="w-full h-36 object-cover border-b border-[#29251F]/10"
                    />
                  )}
                  <div className="p-4 space-y-1.5 flex-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase text-[#53634A]">
                        {proj.authorRole === 'ARTISAN' ? 'Artisan Workshop' : 'Community Maker'} ·{' '}
                        {proj.district || 'Mayurbhanj'}
                      </span>
                      <span className="text-[10px] text-[#665D52]">
                        {new Date(proj.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <h4 className="font-serif text-lg text-[#29251F] leading-snug">{proj.title}</h4>
                    <p className="text-[11px] text-[#A64B35]">
                      {proj.sourceMaterial} → {proj.outputProduct}
                    </p>
                    <p className="text-[#665D52] leading-relaxed">{proj.description}</p>
                    <p className="text-[11px] text-[#29251F] pt-1">
                      By <strong>{proj.authorName}</strong>
                    </p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        {/* Connected RUPANTARA Artisans & Sustainable Products */}
        <div className="bg-[#FBF8F2] border border-[#29251F]/12 p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-[#A64B35]">
            <Users className="w-3.5 h-3.5" /> Connected Mayurbhanj Artisans &amp; Circular Products
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {matchedArtisans.map((art) => (
              <Link
                key={art.id}
                to={`/heritage/${art.craftId}`}
                className="p-3.5 bg-[#F7F1E6] border border-[#29251F]/12 hover:border-[#53634A] transition-colors"
              >
                <p className="font-serif text-lg text-[#29251F]">{art.studioName}</p>
                <p className="text-xs text-[#665D52]">
                  {art.craftSpecialty} · {art.district}, Odisha
                </p>
              </Link>
            ))}
          </div>
          {matchedProducts.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {matchedProducts.map((p) => (
                <Link
                  key={p.id}
                  to={`/product/${p.id}`}
                  className="px-3.5 py-2 bg-[#F7F1E6] border border-[#29251F]/15 text-xs font-medium text-[#29251F] hover:border-[#A64B35]"
                >
                  {p.name} (₹{p.price}) →
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <ImageLightboxModal
        isOpen={Boolean(lightboxOpen && conceptImageUrl)}
        imageUrl={conceptImageUrl}
        title={plan?.projectTitle || 'CRAFTLOOP Visual Concept'}
        subtitle={
          plan
            ? `Upcycled from ${plan.sourceMaterial} · ${configuredImageModel}`
            : configuredImageModel
        }
        onClose={() => setLightboxOpen(false)}
      />
    </div>
  );
}
