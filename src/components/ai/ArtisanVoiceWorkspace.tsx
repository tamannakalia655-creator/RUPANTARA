import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Check,
  Copy,
  Download,
  FileAudio,
  Headphones,
  ImagePlus,
  Languages,
  Loader2,
  Maximize2,
  Megaphone,
  MessageSquare,
  Mic,
  Radio,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  formatRecordingTime,
  useGeminiAudioRecorder,
} from '../../hooks/useGeminiAudioRecorder';
import { ImageLightboxModal } from '../ImageLightboxModal';
import { AiChatPanel, type PendingImageAttachment } from './AiChatPanel';
import type {
  AiChatMessage,
  AiModuleId,
  ArtisanCustomizationRequest,
  ArtisanVoiceArtifact,
  NotebookAudioBrief,
} from '../../types';

export interface NotebookSourcePreset {
  title: string;
  description: string;
  imageUrl?: string;
}

interface ArtisanVoiceWorkspaceProps {
  messages: AiChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<AiChatMessage[]>>;
  artifact: ArtisanVoiceArtifact | null;
  setArtifact: React.Dispatch<React.SetStateAction<ArtisanVoiceArtifact | null>>;
  draftPrompt?: string;
  onDraftConsumed?: () => void;
  onTransferToModule?: (target: AiModuleId, prompt: string) => void;
  initialNotebookSource?: NotebookSourcePreset | null;
  onNotebookSourceConsumed?: () => void;
  artisanRequests?: ArtisanCustomizationRequest[];
  onUseListingDraft?: (draft: {
    title: string;
    description: string;
    category?: string;
  }) => void;
}

export function ArtisanVoiceWorkspace({
  messages,
  setMessages,
  artifact,
  setArtifact,
  draftPrompt,
  onDraftConsumed,
  onTransferToModule,
  initialNotebookSource,
  onNotebookSourceConsumed,
  artisanRequests = [],
  onUseListingDraft,
}: ArtisanVoiceWorkspaceProps) {
  const navigate = useNavigate();
  const { user, savedCustomizations, apiFetch, showToast } = useApp();

  // Left Chat & Listing Pack State
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'listing' | 'translate' | 'marketing' | 'reply'>('listing');

  // Right Studio Mode Switcher: NotebookLM Audio & Image Translator vs Listing Pack
  const [studioMode, setStudioMode] = useState<'notebook' | 'listing'>('notebook');

  // NotebookLM Audio Overview & EN -> Odia/Hindi Piece Translator State
  const [nbTitle, setNbTitle] = useState('');
  const [nbText, setNbText] = useState('');
  const [nbImagePreview, setNbImagePreview] = useState<string | null>(null);
  const [nbImageBase64, setNbImageBase64] = useState<string | undefined>(undefined);
  const [nbImageMime, setNbImageMime] = useState<string | undefined>(undefined);
  const [nbImageUrl, setNbImageUrl] = useState<string | undefined>(undefined);
  const [nbTargetLang, setNbTargetLang] = useState<'odia' | 'hindi' | 'english'>('odia');
  const [nbAudioMode, setNbAudioMode] = useState<'podcast' | 'single'>('podcast');
  const [nbLoading, setNbLoading] = useState(false);
  const [nbError, setNbError] = useState<string | null>(null);
  const [nbBrief, setNbBrief] = useState<NotebookAudioBrief | null>(null);
  const [nbLightboxUrl, setNbLightboxUrl] = useState<string | null>(null);
  const [nbRecLang, setNbRecLang] = useState<'en-IN' | 'or-IN' | 'hi-IN'>('en-IN');
  const [browserSpeaking, setBrowserSpeaking] = useState(false);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function handleToggleBrowserSpeech(brief: NotebookAudioBrief) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      showToast('Browser speech playback is not supported on this device.', 'info');
      return;
    }
    if (browserSpeaking) {
      window.speechSynthesis.cancel();
      setBrowserSpeaking(false);
      return;
    }
    const textToSpeak =
      brief.spokenScript?.trim() ||
      (brief.targetLanguage === 'odia'
        ? brief.odiaTranslation
        : brief.targetLanguage === 'hindi'
          ? brief.hindiTranslation
          : brief.englishSummary) ||
      brief.englishSummary;
    if (!textToSpeak) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    const langCode =
      brief.targetLanguage === 'odia'
        ? 'or-IN'
        : brief.targetLanguage === 'hindi'
          ? 'hi-IN'
          : 'en-IN';
    utterance.lang = langCode;
    const voices = window.speechSynthesis.getVoices();
    const matchedVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith(langCode.toLowerCase())) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(langCode.slice(0, 2))) ||
      voices.find((v) => v.lang.toLowerCase().includes('in'));
    if (matchedVoice) utterance.voice = matchedVoice;
    utterance.onend = () => setBrowserSpeaking(false);
    utterance.onerror = () => setBrowserSpeaking(false);
    setBrowserSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }

  const nbImageInputRef = useRef<HTMLInputElement | null>(null);
  const nbAudioInputRef = useRef<HTMLInputElement | null>(null);

  const nbRecorder = useGeminiAudioRecorder({
    languageHint: nbRecLang,
    onTranscribed: (transcript, modelUsed) => {
      setNbError(null);
      setNbText((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
      showToast(`Audio transcribed with ${modelUsed}.`, 'info');
    },
    onError: (msg) => {
      setNbError(msg);
      showToast(msg, 'error');
    },
  });

  // Load incoming customization piece passed from Artisan Portal
  useEffect(() => {
    if (!initialNotebookSource) return;
    setStudioMode('notebook');
    setNbTitle(initialNotebookSource.title || 'Custom Odisha Craft Piece');
    setNbText(initialNotebookSource.description || '');
    if (initialNotebookSource.imageUrl) {
      setNbImagePreview(initialNotebookSource.imageUrl);
      setNbImageUrl(initialNotebookSource.imageUrl);
      setNbImageBase64(undefined);
      setNbImageMime(undefined);
    }
    setNbError(null);
    onNotebookSourceConsumed?.();
  }, [initialNotebookSource, onNotebookSourceConsumed]);

  async function handleSendMessage(text: string, attachment?: PendingImageAttachment) {
    setError(null);
    const userMsg: AiChatMessage = {
      id: `av-u-${Date.now()}`,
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
        artifact: ArtisanVoiceArtifact;
      }>('/api/ai/voice/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({
            role: m.role,
            text: m.text,
            imageBase64: m.imageBase64,
            imageMime: m.imageMime,
          })),
          currentArtifact: artifact,
        }),
      });

      if (res.artifact) {
        setArtifact(res.artifact);
        setStudioMode('listing');
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `av-a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          followUpSuggestions: Array.isArray(res.followUpSuggestions) ? res.followUpSuggestions : [],
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Artisan Voice AI could not process your message.');
    } finally {
      setLoading(false);
    }
  }

  function handleNbImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/.test(file.type)) {
      setNbError('Please choose a PNG, JPEG, or WebP craft image.');
      return;
    }
    if (file.size > 5_500_000) {
      setNbError('Please choose an image smaller than 5.5 MB.');
      return;
    }
    setNbError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const [, b64] = reader.result.split(',');
        setNbImagePreview(reader.result);
        setNbImageBase64(b64 || undefined);
        setNbImageMime(file.type || 'image/jpeg');
        setNbImageUrl(undefined);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function handleSelectSavedPiece(value: string) {
    if (!value) return;
    if (value.startsWith('req:')) {
      const reqId = value.slice(4);
      const found = artisanRequests.find((r) => r.id === reqId);
      if (found) {
        setNbTitle(found.designTitle);
        setNbText(
          `${found.productType} (${found.craftInspiration}): ${found.designDescription}${
            found.buyerNotes ? ` Buyer Notes: ${found.buyerNotes}` : ''
          }`
        );
        if (found.generatedImageUrl) {
          setNbImagePreview(found.generatedImageUrl);
          setNbImageUrl(found.generatedImageUrl);
          setNbImageBase64(undefined);
          setNbImageMime(undefined);
        } else {
          setNbImagePreview(null);
          setNbImageUrl(undefined);
          setNbImageBase64(undefined);
          setNbImageMime(undefined);
        }
        setNbError(null);
      }
      return;
    }

    if (value.startsWith('saved:')) {
      const cfgId = value.slice(6);
      const found = savedCustomizations.find((c) => c.id === cfgId);
      if (found) {
        setNbTitle(found.name);
        const parts = [
          `Product Type: ${found.productType}`,
          `Craft & Art Style: ${found.craftInspiration || found.artStyle}`,
          `Colour Palette: ${found.colorCombination}`,
          `Motif Placement: ${found.placement} (${found.motifDensity} density)`,
          found.designPrompt ? `Design Brief: ${found.designPrompt}` : '',
          found.notes ? `Artisan Notes: ${found.notes}` : '',
        ].filter(Boolean);
        setNbText(parts.join('. '));
        if (found.generatedImageUrl) {
          setNbImagePreview(found.generatedImageUrl);
          setNbImageUrl(found.generatedImageUrl);
          setNbImageBase64(undefined);
          setNbImageMime(undefined);
        } else {
          setNbImagePreview(null);
          setNbImageUrl(undefined);
          setNbImageBase64(undefined);
          setNbImageMime(undefined);
        }
        setNbError(null);
      }
    }
  }

  async function handleGenerateNotebookBrief(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!nbText.trim() && !nbImageBase64 && !nbImageUrl) {
      setNbError(
        'Record audio, type an English customization description, pick a saved piece, or upload an image first.'
      );
      return;
    }

    setNbLoading(true);
    setNbError(null);
    try {
      const res = await apiFetch<NotebookAudioBrief>('/api/ai/voice/notebook-brief', {
        method: 'POST',
        body: JSON.stringify({
          sourceTitle: nbTitle.trim() || undefined,
          sourceText: nbText.trim() || undefined,
          imageBase64: nbImageBase64,
          imageMime: nbImageMime,
          imageUrl: nbImageUrl,
          targetLanguage: nbTargetLang,
          audioMode: nbAudioMode,
        }),
      });
      setNbBrief(res);
      if (res.audioDataUrl) {
        showToast(
          `NotebookLM ${
            res.targetLanguage === 'odia'
              ? 'Odia (ଓଡ଼ିଆ)'
              : res.targetLanguage === 'hindi'
                ? 'Hindi (हिन्दी)'
                : 'English'
          } audio brief is ready.`
        );
      } else {
        showToast('Odia & Hindi translations generated.', 'info');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not generate the NotebookLM audio brief.';
      setNbError(msg);
      showToast(msg, 'error');
    } finally {
      setNbLoading(false);
    }
  }

  function handleDownloadNotebookAudio() {
    if (!nbBrief?.audioDataUrl) return;
    const slug = (nbBrief.title || 'rupantara-notebook-brief')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const a = document.createElement('a');
    a.href = nbBrief.audioDataUrl;
    a.download = `rupantara-${slug}-${nbBrief.targetLanguage}.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast('Downloaded NotebookLM audio overview (.wav).');
  }

  async function handleCopy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      showToast('Copied to clipboard.', 'info');
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      showToast('Unable to copy automatically. Please select text manually.', 'info');
    }
  }

  function handleExportDraft() {
    if (!artifact) return;
    const content = [
      `RUPANTARA ARTISAN VOICE AI — MULTILINGUAL LISTING PACK`,
      `Headline: ${artifact.headline}`,
      `Suggested Category: ${artifact.suggestedCategory}`,
      ``,
      `--- ENGLISH DESCRIPTION ---`,
      artifact.englishDescription,
      ``,
      `--- HINDI TRANSLATION (हिन्दी) ---`,
      artifact.hindiTranslation,
      ``,
      `--- ODIA TRANSLATION (ଓଡ଼ିଆ) ---`,
      artifact.odiaTranslation,
      ``,
      `--- SOCIAL MEDIA CAPTIONS ---`,
      ...artifact.socialCaptions.map((c, i) => `${i + 1}. ${c}`),
      ``,
      `--- PROMOTIONAL / WHATSAPP MESSAGE ---`,
      artifact.promotionalMessage,
      ``,
      `--- CUSTOMER ENQUIRY REPLY ---`,
      artifact.customerReplyDraft,
      ``,
      `--- FAIR PRICING GUIDANCE ---`,
      artifact.fairPricingNote,
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rupantara-artisan-voice-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Multilingual artisan listing pack exported.', 'info');
  }

  function handleSendToArtisanStudio() {
    if (!artifact) return;
    if (onUseListingDraft) {
      onUseListingDraft({
        title: artifact.headline,
        description: artifact.englishDescription,
        category: artifact.suggestedCategory,
      });
      return;
    }
    const params = new URLSearchParams({
      prefillTitle: artifact.headline,
      prefillDesc: artifact.englishDescription,
      prefillCategory: artifact.suggestedCategory,
    });
    if (user?.role === 'ARTISAN') {
      navigate(`/dashboard/artisan?${params.toString()}`);
    } else {
      showToast('Sign in as an Artisan to publish directly into the Artisan Dashboard.', 'info');
      navigate('/login');
    }
  }

  function handleReset() {
    setArtifact(null);
    setError(null);
    setMessages([
      {
        id: 'av-welcome-reset',
        role: 'assistant',
        text: 'Namaskar! I am ARTISAN VOICE AI — powered with microphone audio transcription (gemini-3.5-transcribe) and NotebookLM Odia & Hindi audio briefings. Record your voice, upload a product photo, or convert any customization description from English into spoken Odia or Hindi.',
        timestamp: new Date().toISOString(),
      },
    ]);
  }

  const hasSavedPieces = savedCustomizations.length > 0 || artisanRequests.length > 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left: Microphone-Transcribed (gemini-3.5-transcribe) & Photo-Enabled Artisan Coach */}
      <div className="lg:col-span-5">
        <AiChatPanel
          moduleCode="Module 04 · Voice Transcription & Artisan AI"
          title="ARTISAN VOICE AI"
          subtitle="Record with your microphone (gemini-3.5-transcribe), upload an audio clip or product photo, and generate Odia, Hindi, and English listings and buyer replies."
          accentColor="#692C36"
          messages={messages}
          loading={loading}
          error={error}
          placeholder="Record your voice, type craft notes, or ask to translate into Odia / Hindi..."
          allowImageUpload
          imageUploadLabel="Product Photo"
          allowVoiceInput
          useGeminiTranscribe
          voiceLangOptions={[
            { code: 'en-IN', label: 'EN (IN)' },
            { code: 'or-IN', label: 'ଓଡ଼ିଆ' },
            { code: 'hi-IN', label: 'हिन्दी' },
          ]}
          starterPrompts={[
            'I hand-painted a red clay terracotta necklace with gold beads in Balasore, takes 2 days, price around ₹450 — write my listing in English, Hindi & Odia',
            'A buyer asked if we can deliver 15 custom Saura canvas totes for a college fest in 10 days—draft a polite reply',
            'Create Instagram captions and a short WhatsApp promo for our Sambalpuri Ikat handloom kurti',
          ]}
          onSendMessage={handleSendMessage}
          onResetConversation={handleReset}
          externalDraftPrompt={draftPrompt}
          onDraftConsumed={onDraftConsumed}
        />
      </div>

      {/* Right: Studio Mode Switcher — NotebookLM Odia/Hindi Audio & Image Translator OR Multilingual Listing Pack */}
      <div className="lg:col-span-7 space-y-5">
        {/* Top Studio Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#29251F]/12 pb-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setStudioMode('notebook')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border transition-colors whitespace-nowrap ${
                studioMode === 'notebook'
                  ? 'bg-[#692C36] text-[#FBF8F2] border-[#692C36]'
                  : 'bg-[#FBF8F2] text-[#29251F] border-[#29251F]/15 hover:border-[#A64B35]'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              NotebookLM Audio &amp; EN → ଓଡ଼ିଆ / हिन्दी
            </button>
            <button
              type="button"
              onClick={() => setStudioMode('listing')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border transition-colors whitespace-nowrap ${
                studioMode === 'listing'
                  ? 'bg-[#29251F] text-[#FBF8F2] border-[#29251F]'
                  : 'bg-[#FBF8F2] text-[#29251F] border-[#29251F]/15 hover:border-[#A64B35]'
              }`}
            >
              <Languages className="w-3.5 h-3.5" />
              Multilingual Listing Pack{artifact ? ' (Ready)' : ''}
            </button>
          </div>
          <span className="text-[11px] font-mono text-[#665D52]">
            gemini-3.5-transcribe · NotebookLM Audio
          </span>
        </div>

        {/* STUDIO MODE 1: NOTEBOOKLM AUDIO OVERVIEW & IMAGE / CUSTOMIZATION TRANSLATOR (EN -> ODIA / HINDI) */}
        {studioMode === 'notebook' && (
          <div className="space-y-5">
            <form onSubmit={handleGenerateNotebookBrief} className="atelier-surface p-6 space-y-4">
              <div className="space-y-1 border-b border-[#29251F]/10 pb-3.5">
                <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#692C36]">
                  NotebookLM Craft Brief Studio · English → ଓଡ଼ିଆ &amp; हिन्दी
                </p>
                <h3 className="font-serif text-2xl sm:text-3xl text-[#29251F]">
                  Convert Any Image or Customisation Piece into Spoken Odia &amp; Hindi
                </h3>
                <p className="text-xs text-[#665D52] leading-relaxed">
                  Upload a craft or KALA-MORPH design photo, select a saved customisation piece, or record your voice with <span className="font-mono text-[#29251F]">gemini-3.5-transcribe</span>. Get written Odia &amp; Hindi instructions plus a playable NotebookLM-style audio briefing.
                </p>
              </div>

              {/* Saved Customization or Artisan Request Quick Loader */}
              {hasSavedPieces && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="nb-saved-piece"
                    className="block text-[11px] uppercase tracking-wider text-[#665D52] font-medium"
                  >
                    Load Existing Customisation Piece (Optional)
                  </label>
                  <select
                    id="nb-saved-piece"
                    defaultValue=""
                    onChange={(e) => handleSelectSavedPiece(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-xs text-[#29251F]"
                  >
                    <option value="">
                      — Choose a saved KALA-MORPH / Customize Studio design or incoming request —
                    </option>
                    {artisanRequests.map((reqItem) => (
                      <option key={`req-${reqItem.id}`} value={`req:${reqItem.id}`}>
                        Artisan Request · {reqItem.designTitle} ({reqItem.productType} ·{' '}
                        {reqItem.buyerName})
                      </option>
                    ))}
                    {savedCustomizations.map((cfg) => (
                      <option key={`saved-${cfg.id}`} value={`saved:${cfg.id}`}>
                        Saved Custom Piece · {cfg.name} ({cfg.productType} · {cfg.colorCombination})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Title + Image Attachment Row */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <div className="sm:col-span-7 space-y-1.5">
                  <label
                    htmlFor="nb-title"
                    className="block text-[11px] uppercase tracking-wider text-[#665D52] font-medium"
                  >
                    Piece / Customisation Title
                  </label>
                  <input
                    id="nb-title"
                    type="text"
                    value={nbTitle}
                    onChange={(e) => setNbTitle(e.target.value)}
                    placeholder="e.g., Ivory Sambalpuri Saree with Wide Maroon Border"
                    className="w-full px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-xs text-[#29251F]"
                  />
                </div>

                <div className="sm:col-span-5 space-y-1.5">
                  <span className="block text-[11px] uppercase tracking-wider text-[#665D52] font-medium">
                    Piece / Design Image
                  </span>
                  <input
                    ref={nbImageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleNbImageUpload}
                    className="hidden"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => nbImageInputRef.current?.click()}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-xs text-[#29251F] hover:border-[#A64B35] whitespace-nowrap"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-[#A64B35]" />
                      {nbImagePreview ? 'Replace Image' : 'Upload Piece Image'}
                    </button>
                    {nbImagePreview && (
                      <button
                        type="button"
                        onClick={() => {
                          setNbImagePreview(null);
                          setNbImageBase64(undefined);
                          setNbImageMime(undefined);
                          setNbImageUrl(undefined);
                        }}
                        aria-label="Remove attached image"
                        className="p-2.5 border border-[#29251F]/20 text-[#665D52] hover:text-[#692C36]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Attached Image Preview */}
              {nbImagePreview && (
                <div className="flex items-center gap-3 p-2.5 bg-[#F7F1E6] border border-[#C5A15B]/50">
                  <button
                    type="button"
                    onClick={() => setNbLightboxUrl(nbImagePreview)}
                    className="relative w-16 h-16 shrink-0 border border-[#29251F]/15 overflow-hidden bg-[#EFE7D8] group"
                    title="View full image"
                  >
                    <img
                      src={nbImagePreview}
                      alt={nbTitle || 'Craft piece to translate'}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-0.5 right-0.5 p-0.5 bg-[#29251F]/80 text-[#FBF8F2]">
                      <Maximize2 className="w-2.5 h-2.5" />
                    </span>
                  </button>
                  <div className="text-xs space-y-0.5 min-w-0">
                    <p className="font-medium text-[#29251F] truncate">
                      Image attached for visual craft analysis &amp; translation
                    </p>
                    <p className="text-[11px] text-[#665D52]">
                      AI will inspect colours, borders, weave, and motifs directly from this image and explain them in Odia &amp; Hindi.
                    </p>
                  </div>
                </div>
              )}

              {/* English / Voice Description Box + Inline gemini-3.5-transcribe Controls */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="nb-description"
                    className="text-[11px] uppercase tracking-wider text-[#665D52] font-medium"
                  >
                    Customisation Description or Voice Note (English / Odia / Hindi)
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      value={nbRecLang}
                      onChange={(e) => setNbRecLang(e.target.value as typeof nbRecLang)}
                      aria-label="Microphone language hint"
                      className="px-2 py-1 text-[11px] bg-[#F7F1E6] border border-[#29251F]/20 text-[#29251F]"
                    >
                      <option value="en-IN">Mic: English</option>
                      <option value="or-IN">Mic: ଓଡ଼ିଆ</option>
                      <option value="hi-IN">Mic: हिन्दी</option>
                    </select>
                    <button
                      type="button"
                      disabled={nbLoading || nbRecorder.transcribing}
                      onClick={() => {
                        setNbError(null);
                        nbRecorder.toggleRecording();
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium border transition-colors whitespace-nowrap ${
                        nbRecorder.recording
                          ? 'bg-[#692C36] text-[#FBF8F2] border-[#692C36]'
                          : 'bg-[#F7F1E6] text-[#29251F] border-[#29251F]/20 hover:border-[#A64B35]'
                      } disabled:opacity-50`}
                    >
                      {nbRecorder.transcribing ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin text-[#A64B35]" />
                          Transcribing...
                        </>
                      ) : nbRecorder.recording ? (
                        <>
                          <Square className="w-2.5 h-2.5 fill-current" />
                          <span className="font-mono tabular-nums">
                            Stop ({formatRecordingTime(nbRecorder.elapsedSeconds)})
                          </span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-3 h-3 text-[#A64B35]" />
                          Record Mic
                        </>
                      )}
                    </button>

                    <input
                      ref={nbAudioInputRef}
                      type="file"
                      accept="audio/webm,audio/wav,audio/mp3,audio/mpeg,audio/ogg,audio/mp4,audio/m4a"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setNbError(null);
                          void nbRecorder.transcribeFile(file);
                        }
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={nbLoading || nbRecorder.recording || nbRecorder.transcribing}
                      onClick={() => nbAudioInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] bg-[#F7F1E6] border border-[#29251F]/20 text-[#29251F] hover:border-[#A64B35] whitespace-nowrap disabled:opacity-50"
                      title="Upload an audio file to transcribe with gemini-3.5-transcribe"
                    >
                      <FileAudio className="w-3 h-3 text-[#692C36]" />
                      Upload Audio
                    </button>
                  </div>
                </div>

                <textarea
                  id="nb-description"
                  rows={3}
                  value={nbText}
                  onChange={(e) => setNbText(e.target.value)}
                  placeholder="Paste an English customisation brief, record with your microphone, or leave blank if you attached a piece image above..."
                  className="w-full px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-xs sm:text-sm text-[#29251F] focus:outline-none focus:border-[#A64B35]"
                />
              </div>

              {/* Language & NotebookLM Audio Mode Selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="block text-[11px] uppercase tracking-wider text-[#665D52] font-medium">
                    Spoken Audio Language (Both ଓଡ଼ିଆ &amp; हिन्दी Text Always Included)
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'odia', label: 'ଓଡ଼ିଆ Odia' },
                        { id: 'hindi', label: 'हिन्दी Hindi' },
                        { id: 'english', label: 'English' },
                      ] as const
                    ).map((lang) => (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => setNbTargetLang(lang.id)}
                        className={`px-2.5 py-2 text-xs font-medium border transition-colors whitespace-nowrap ${
                          nbTargetLang === lang.id
                            ? 'bg-[#A64B35] text-[#FBF8F2] border-[#A64B35]'
                            : 'bg-[#F7F1E6] text-[#29251F] border-[#29251F]/15 hover:border-[#A64B35]'
                        }`}
                      >
                        {lang.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] uppercase tracking-wider text-[#665D52] font-medium">
                    NotebookLM Audio Style
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setNbAudioMode('podcast')}
                      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium border transition-colors whitespace-nowrap ${
                        nbAudioMode === 'podcast'
                          ? 'bg-[#692C36] text-[#FBF8F2] border-[#692C36]'
                          : 'bg-[#F7F1E6] text-[#29251F] border-[#29251F]/15 hover:border-[#A64B35]'
                      }`}
                    >
                      <Radio className="w-3.5 h-3.5" />
                      2-Host Overview
                    </button>
                    <button
                      type="button"
                      onClick={() => setNbAudioMode('single')}
                      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium border transition-colors whitespace-nowrap ${
                        nbAudioMode === 'single'
                          ? 'bg-[#692C36] text-[#FBF8F2] border-[#692C36]'
                          : 'bg-[#F7F1E6] text-[#29251F] border-[#29251F]/15 hover:border-[#A64B35]'
                      }`}
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      Single Narrator
                    </button>
                  </div>
                </div>
              </div>

              {nbError && (
                <div className="p-3 bg-[#692C36]/10 border border-[#692C36]/30 text-xs text-[#692C36] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{nbError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setNbTitle('Ivory Sambalpuri Saree with Wide Maroon Border');
                    setNbText(
                      'Custom ivory handloom Sambalpuri saree with a wider deep maroon woven temple border, delicate antique gold zari highlights along the edge, and traditional Mayurbhanj & shankha motifs across the pallu. Buyer requested natural cotton-silk blend for an evening wedding.'
                    );
                  }}
                  className="text-xs text-[#692C36] hover:text-[#A64B35] underline"
                >
                  Load sample English customisation brief
                </button>
                <button
                  type="submit"
                  disabled={nbLoading || nbRecorder.recording || nbRecorder.transcribing}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-xs font-medium hover:bg-[#8A3B28] disabled:opacity-50 whitespace-nowrap"
                >
                  {nbLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Translating &amp; Generating Audio...
                    </>
                  ) : (
                    <>
                      <Headphones className="w-3.5 h-3.5" />
                      Convert to Odia &amp; Hindi + Audio Brief
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Generated NotebookLM Audio Player & Multilingual Brief Output */}
            {nbBrief && (
              <div className="atelier-surface border-[#C5A15B]/60 p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#29251F]/10 pb-4">
                  <div className="space-y-1">
                    <p className="text-[11px] font-mono uppercase tracking-widest text-[#A64B35]">
                      NotebookLM Audio Brief ·{' '}
                      {nbBrief.targetLanguage === 'odia'
                        ? 'ଓଡ଼ିଆ (Odia)'
                        : nbBrief.targetLanguage === 'hindi'
                          ? 'हिन्दी (Hindi)'
                          : 'English'}{' '}
                      · {nbBrief.audioMode === 'podcast' ? '2-Host Overview' : 'Single Narrator'}
                    </p>
                    <h4 className="font-serif text-2xl sm:text-3xl text-[#29251F]">
                      {nbBrief.title}
                    </h4>
                  </div>
                  {nbBrief.audioDataUrl && (
                    <button
                      type="button"
                      onClick={handleDownloadNotebookAudio}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F7F1E6] border border-[#29251F]/20 text-xs font-medium text-[#29251F] hover:border-[#A64B35] whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download WAV
                    </button>
                  )}
                </div>

                {/* Native Audio Player */}
                {nbBrief.audioDataUrl ? (
                  <div className="p-4 bg-[#29251F] text-[#FBF8F2] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-[#E7C986] font-medium">
                        <Headphones className="w-3.5 h-3.5" />
                        {nbBrief.audioMode === 'podcast'
                          ? 'NotebookLM Two-Host Craft Audio Overview (Ananya & Rohan)'
                          : 'Artisan Studio Spoken Brief'}
                      </span>
                      {nbBrief.audioModelUsed && (
                        <span className="font-mono text-[10px] text-[#F7F1E6]/70">
                          {nbBrief.audioModelUsed}
                        </span>
                      )}
                    </div>
                    <audio
                      key={nbBrief.audioDataUrl}
                      controls
                      src={nbBrief.audioDataUrl}
                      className="w-full h-10"
                    />
                  </div>
                ) : nbBrief.audioError ? (
                  <div className="p-4 bg-[#29251F] text-[#FBF8F2] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#E7C986] font-medium">
                        <Volume2 className="w-3.5 h-3.5" />
                        Listen Aloud (Device Voice Preview)
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleBrowserSpeech(nbBrief)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#A64B35] text-[#FBF8F2] text-xs font-medium hover:bg-[#8A3B28]"
                      >
                        {browserSpeaking ? (
                          <>
                            <Square className="w-3 h-3 fill-current" />
                            Stop Speaking
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3.5 h-3.5" />
                            Play Spoken Brief
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-[11px] text-[#F7F1E6]/75">
                      <strong>Studio WAV audio note: </strong>
                      {nbBrief.audioError}
                    </p>
                  </div>
                ) : null}

                {/* Side-by-Side Odia & Hindi Craft Instructions */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Odia Card */}
                  <div className="p-4 bg-[#F7F1E6] border border-[#A64B35]/30 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono uppercase tracking-widest text-[#A64B35]">
                        ଓଡ଼ିଆ (Odia Brief)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            'nb-odia',
                            `${nbBrief.odiaTranslation}\n\n${nbBrief.artisanChecklistOdia
                              .map((item) => `• ${item}`)
                              .join('\n')}`
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs text-[#A64B35]"
                      >
                        {copiedKey === 'nb-odia' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedKey === 'nb-odia' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="text-sm text-[#29251F] leading-relaxed whitespace-pre-wrap">
                      {nbBrief.odiaTranslation}
                    </p>
                    {nbBrief.artisanChecklistOdia.length > 0 && (
                      <div className="pt-2 border-t border-[#29251F]/10 space-y-1.5">
                        <p className="text-[11px] font-semibold text-[#692C36]">
                          କାରୀଗର ଯାଞ୍ଚ ତାଲିକା (Artisan Checklist):
                        </p>
                        <ul className="list-disc list-inside text-xs text-[#29251F] space-y-1">
                          {nbBrief.artisanChecklistOdia.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Hindi Card */}
                  <div className="p-4 bg-[#F7F1E6] border border-[#692C36]/30 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono uppercase tracking-widest text-[#692C36]">
                        हिन्दी (Hindi Brief)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            'nb-hindi',
                            `${nbBrief.hindiTranslation}\n\n${nbBrief.artisanChecklistHindi
                              .map((item) => `• ${item}`)
                              .join('\n')}`
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs text-[#A64B35]"
                      >
                        {copiedKey === 'nb-hindi' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedKey === 'nb-hindi' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="text-sm text-[#29251F] leading-relaxed whitespace-pre-wrap">
                      {nbBrief.hindiTranslation}
                    </p>
                    {nbBrief.artisanChecklistHindi.length > 0 && (
                      <div className="pt-2 border-t border-[#29251F]/10 space-y-1.5">
                        <p className="text-[11px] font-semibold text-[#692C36]">
                          कारीगर चेकलिस्ट (Artisan Checklist):
                        </p>
                        <ul className="list-disc list-inside text-xs text-[#29251F] space-y-1">
                          {nbBrief.artisanChecklistHindi.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>

                {/* NotebookLM Dialogue Script */}
                {nbBrief.notebookDialogue.length > 0 && (
                  <div className="p-4 bg-[#EFE7D8]/70 border border-[#29251F]/12 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono uppercase tracking-widest text-[#665D52]">
                        NotebookLM Audio Transcript (Ananya &amp; Rohan)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            'nb-dialogue',
                            nbBrief.notebookDialogue
                              .map((t) => `${t.speaker}: ${t.text}`)
                              .join('\n')
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs text-[#A64B35]"
                      >
                        {copiedKey === 'nb-dialogue' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        Copy Script
                      </button>
                    </div>
                    <div className="space-y-2 text-xs sm:text-sm text-[#29251F]">
                      {nbBrief.notebookDialogue.map((turn, idx) => (
                        <p key={idx} className="leading-relaxed">
                          <strong
                            className={
                              turn.speaker === 'Ananya' ? 'text-[#A64B35]' : 'text-[#53634A]'
                            }
                          >
                            {turn.speaker}:
                          </strong>{' '}
                          {turn.text}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {/* English Source Summary */}
                <div className="p-4 bg-[#F7F1E6] border border-[#29251F]/10 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono uppercase tracking-widest text-[#665D52]">
                      English Visual &amp; Customisation Summary
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy('nb-en', nbBrief.englishSummary)}
                      className="text-[#A64B35]"
                    >
                      {copiedKey === 'nb-en' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className="text-[#29251F] leading-relaxed">{nbBrief.englishSummary}</p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STUDIO MODE 2: MULTILINGUAL COMMERCE LISTING & REPLY PACK (PRESERVED) */}
        {studioMode === 'listing' && (
          <>
            {!artifact ? (
              <div className="atelier-surface p-7 space-y-5">
                <p className="text-xs font-mono uppercase tracking-widest text-[#692C36]">
                  Multilingual Commerce Workbench · English · हिन्दी · ଓଡ଼ିଆ
                </p>
                <h3 className="font-serif text-3xl text-[#29251F]">
                  Record Your Voice or Upload a Craft Photo to Build Your Listing Pack
                </h3>
                <p className="text-sm text-[#665D52] leading-relaxed">
                  Artisans should never struggle with formal English copywriting or marketing jargon. Tap <strong>Record &amp; Transcribe</strong> in the chat on the left (powered by <span className="font-mono text-[#29251F]">gemini-3.5-transcribe</span>), type casual craft notes, or attach a product photo to generate polished listings, Odia/Hindi translations, captions, and buyer replies.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-2">
                  <div className="p-4 bg-[#F7F1E6] border border-[#29251F]/10 space-y-1">
                    <Languages className="w-4 h-4 text-[#A64B35]" />
                    <p className="font-semibold text-[#29251F]">3-Language Fluency</p>
                    <p className="text-[#665D52]">Authentic Odia script, Devanagari Hindi, and refined English.</p>
                  </div>
                  <div className="p-4 bg-[#F7F1E6] border border-[#29251F]/10 space-y-1">
                    <Megaphone className="w-4 h-4 text-[#692C36]" />
                    <p className="font-semibold text-[#29251F]">Captions &amp; WhatsApp Ads</p>
                    <p className="text-[#665D52]">Ready-to-post cultural storytelling without hollow hype.</p>
                  </div>
                  <div className="p-4 bg-[#F7F1E6] border border-[#29251F]/10 space-y-1">
                    <MessageSquare className="w-4 h-4 text-[#53634A]" />
                    <p className="font-semibold text-[#29251F]">Buyer Replies &amp; Pricing</p>
                    <p className="text-[#665D52]">Warm customer responses and transparent INR pricing guidance.</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="atelier-surface p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#29251F]/12 pb-4">
                  <div className="space-y-1">
                    <p className="text-[11px] font-mono uppercase tracking-widest text-[#A64B35]">
                      Suggested Category: {artifact.suggestedCategory}
                    </p>
                    <h3 className="font-serif text-3xl text-[#29251F]">{artifact.headline}</h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setNbTitle(artifact.headline);
                        setNbText(artifact.englishDescription);
                        setStudioMode('notebook');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#EFE7D8] border border-[#692C36]/30 text-xs font-medium text-[#692C36] hover:bg-[#692C36] hover:text-[#FBF8F2] transition-colors"
                    >
                      <Headphones className="w-3.5 h-3.5" /> Convert to Odia/Hindi Audio
                    </button>
                    {onTransferToModule && (
                      <button
                        type="button"
                        onClick={() =>
                          onTransferToModule(
                            'pulse',
                            `Analyze buyer demand, search trends, and competitive pricing guidance on RUPANTARA for "${artifact.headline}" in the ${artifact.suggestedCategory} category.`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#EFE7D8] border border-[#692C36]/30 text-xs font-medium text-[#692C36] hover:bg-[#692C36] hover:text-[#FBF8F2] transition-colors"
                      >
                        <BarChart3 className="w-3.5 h-3.5" /> Analyze Demand
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleExportDraft}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#F7F1E6] border border-[#29251F]/20 text-xs text-[#29251F] hover:border-[#A64B35]"
                    >
                      <Download className="w-3.5 h-3.5" /> Export Pack
                    </button>
                    <button
                      type="button"
                      onClick={handleSendToArtisanStudio}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#A64B35] text-[#FBF8F2] text-xs font-medium hover:bg-[#8A3B28]"
                    >
                      Use in Artisan Studio <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Output Section Switcher */}
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'listing', label: 'Listing & Pricing' },
                    { id: 'translate', label: 'Odia & Hindi Translations' },
                    { id: 'marketing', label: 'Social Captions & Promo' },
                    { id: 'reply', label: 'Customer Enquiry Reply' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id as typeof activeTab)}
                      className={`px-3.5 py-2 text-xs font-medium border ${
                        activeTab === t.id
                          ? 'bg-[#29251F] text-[#FBF8F2] border-[#29251F]'
                          : 'bg-[#F7F1E6] text-[#29251F] border-[#29251F]/15 hover:border-[#A64B35]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {activeTab === 'listing' && (
                  <div className="space-y-4">
                    <div className="p-4 bg-[#F7F1E6] border border-[#29251F]/12 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono uppercase tracking-widest text-[#665D52]">
                          English Marketplace Description
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy('en', artifact.englishDescription)}
                          className="inline-flex items-center gap-1 text-xs text-[#A64B35]"
                        >
                          {copiedKey === 'en' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedKey === 'en' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <p className="text-sm text-[#29251F] leading-relaxed whitespace-pre-wrap">
                        {artifact.englishDescription}
                      </p>
                    </div>

                    <div className="p-4 bg-[#53634A]/10 border border-[#53634A]/25 space-y-1.5 text-xs">
                      <p className="font-semibold text-[#53634A]">Fair-Trade Pricing Guidance (INR)</p>
                      <p className="text-[#29251F] leading-relaxed whitespace-pre-wrap">{artifact.fairPricingNote}</p>
                    </div>
                  </div>
                )}

                {activeTab === 'translate' && (
                  <div className="space-y-4">
                    <div className="p-4 bg-[#F7F1E6] border border-[#29251F]/12 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono uppercase tracking-widest text-[#A64B35]">
                          Odia Translation (ଓଡ଼ିଆ)
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy('or', artifact.odiaTranslation)}
                          className="inline-flex items-center gap-1 text-xs text-[#A64B35]"
                        >
                          {copiedKey === 'or' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          Copy Odia
                        </button>
                      </div>
                      <p className="text-sm text-[#29251F] leading-relaxed whitespace-pre-wrap">
                        {artifact.odiaTranslation}
                      </p>
                    </div>

                    <div className="p-4 bg-[#F7F1E6] border border-[#29251F]/12 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono uppercase tracking-widest text-[#692C36]">
                          Hindi Translation (हिन्दी)
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy('hi', artifact.hindiTranslation)}
                          className="inline-flex items-center gap-1 text-xs text-[#A64B35]"
                        >
                          {copiedKey === 'hi' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          Copy Hindi
                        </button>
                      </div>
                      <p className="text-sm text-[#29251F] leading-relaxed whitespace-pre-wrap">
                        {artifact.hindiTranslation}
                      </p>
                    </div>
                  </div>
                )}

                {activeTab === 'marketing' && (
                  <div className="space-y-4">
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-mono uppercase tracking-widest text-[#665D52]">
                        Social Media Captions
                      </p>
                      {artifact.socialCaptions.map((cap, idx) => (
                        <div
                          key={cap}
                          className="p-4 bg-[#F7F1E6] border border-[#29251F]/12 flex items-start justify-between gap-3"
                        >
                          <p className="text-sm text-[#29251F] leading-relaxed">{cap}</p>
                          <button
                            type="button"
                            onClick={() => void handleCopy(`cap-${idx}`, cap)}
                            className="text-xs text-[#A64B35] shrink-0"
                          >
                            {copiedKey === `cap-${idx}` ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="p-4 bg-[#EFE7D8] border border-[#29251F]/12 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-mono uppercase tracking-widest text-[#692C36]">
                          Promotional / WhatsApp Broadcast Message
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopy('promo', artifact.promotionalMessage)}
                          className="text-xs text-[#A64B35]"
                        >
                          {copiedKey === 'promo' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <p className="text-sm text-[#29251F] leading-relaxed whitespace-pre-wrap">
                        {artifact.promotionalMessage}
                      </p>
                    </div>
                  </div>
                )}

                {activeTab === 'reply' && (
                  <div className="p-5 bg-[#F7F1E6] border border-[#29251F]/12 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono uppercase tracking-widest text-[#53634A]">
                        Draft Customer Enquiry Reply
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy('reply', artifact.customerReplyDraft)}
                        className="inline-flex items-center gap-1 text-xs text-[#A64B35]"
                      >
                        {copiedKey === 'reply' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        Copy Reply
                      </button>
                    </div>
                    <p className="text-sm text-[#29251F] leading-relaxed whitespace-pre-wrap">
                      {artifact.customerReplyDraft}
                    </p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <ImageLightboxModal
        isOpen={Boolean(nbLightboxUrl)}
        imageUrl={nbLightboxUrl}
        title={nbTitle || 'Craft Piece Preview'}
        subtitle="Uploaded / Selected Piece for Odia & Hindi Translation"
        onClose={() => setNbLightboxUrl(null)}
      />
    </div>
  );
}
