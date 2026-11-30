import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Eye, Plus, Sparkles, Upload, Wand2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { MotifSvg } from '../MotifSvg';
import { AiChatPanel, type PendingImageAttachment } from './AiChatPanel';
import type { AiChatMessage, AiModuleId, CraftMotif, MotifAnalysisResult } from '../../types';

interface MotifMuseumWorkspaceProps {
  messages: AiChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<AiChatMessage[]>>;
  analysis: MotifAnalysisResult | null;
  setAnalysis: React.Dispatch<React.SetStateAction<MotifAnalysisResult | null>>;
  draftPrompt?: string;
  onDraftConsumed?: () => void;
  onTransferToModule?: (target: AiModuleId, prompt: string) => void;
}

export function MotifMuseumWorkspace({
  messages,
  setMessages,
  analysis,
  setAnalysis,
  draftPrompt,
  onDraftConsumed,
  onTransferToModule,
}: MotifMuseumWorkspaceProps) {
  const navigate = useNavigate();
  const { user, crafts, motifs, apiFetch, showToast } = useApp();
  const [motifCategory, setMotifCategory] = useState('All');
  const [selectedMotifId, setSelectedMotifId] = useState(motifs[0]?.id || 'motif-saura-dancers');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Artisan Motif Submission state
  const [showContributeForm, setShowContributeForm] = useState(false);
  const [mName, setMName] = useState('');
  const [mLocalName, setMLocalName] = useState('');
  const [mCraftId, setMCraftId] = useState(crafts[0]?.id || 'sabai-grass');
  const [mCategory, setMCategory] = useState<CraftMotif['category']>('Geometric');
  const [mDistrict, setMDistrict] = useState('Mayurbhanj');
  const [mMeaning, setMMeaning] = useState('');
  const [mContext, setMContext] = useState('');
  const [mRespectfulNote, setMRespectfulNote] = useState('');
  const [mImageDataUrl, setMImageDataUrl] = useState('');
  const [submittingMotif, setSubmittingMotif] = useState(false);

  function handleMotifPhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      showToast('Please select a photo under 4 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setMImageDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function handleSubmitMotifContribution(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingMotif(true);
    try {
      await apiFetch('/api/artisan/motifs', {
        method: 'POST',
        body: JSON.stringify({
          name: mName.trim(),
          localName: mLocalName.trim() || mName.trim(),
          craftId: mCraftId,
          category: mCategory,
          originDistrict: mDistrict.trim() || 'Mayurbhanj',
          meaning: mMeaning.trim(),
          culturalContext: mContext.trim(),
          respectfulUseNote: mRespectfulNote.trim(),
          imageDataUrl: mImageDataUrl || undefined,
        }),
      });
      showToast('Motif submitted for Admin verification before appearing in the public Motif Museum.');
      setMName('');
      setMLocalName('');
      setMMeaning('');
      setMContext('');
      setMRespectfulNote('');
      setMImageDataUrl('');
      setShowContributeForm(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit motif contribution.', 'error');
    } finally {
      setSubmittingMotif(false);
    }
  }

  const filteredMotifs =
    motifCategory === 'All' ? motifs : motifs.filter((m) => m.category === motifCategory);
  const selectedMotif = motifs.find((m) => m.id === selectedMotifId) || motifs[0];

  async function handleSendMessage(text: string, attachment?: PendingImageAttachment) {
    setError(null);
    const userMsg: AiChatMessage = {
      id: `mm-u-${Date.now()}`,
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
        analysis: MotifAnalysisResult;
      }>('/api/ai/museum/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({
            role: m.role,
            text: m.text,
            imageBase64: m.imageBase64,
            imageMime: m.imageMime,
          })),
          currentAnalysis: analysis,
        }),
      });

      setAnalysis(res.analysis);
      setMessages((prev) => [
        ...prev,
        {
          id: `mm-a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          followUpSuggestions: res.followUpSuggestions || [],
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'MOTIF MUSEUM could not analyze that pattern.');
    } finally {
      setLoading(false);
    }
  }

  function handleInspectArchiveMotif(m: CraftMotif) {
    setSelectedMotifId(m.id);
    void handleSendMessage(
      `Analyze the "${m.name}" (${m.localName}) motif from ${m.originDistrict}, Odisha. Explain its documented meaning, visual characteristics, and respectful ways to adapt it onto modern products.`
    );
  }

  function handleAdaptIdea(productType: string, palette: string, ideaTitle: string) {
    const params = new URLSearchParams({
      fromMorph: '1',
      name: `${analysis?.motifTitle || selectedMotif.name} ${productType}`,
      productType,
      colorCombination: palette,
      notes: ideaTitle,
    });
    navigate(`/customize?${params.toString()}`);
  }

  function handleReset() {
    setAnalysis(null);
    setError(null);
    setMessages([
      {
        id: 'mm-welcome-reset',
        role: 'assistant',
        text: 'Welcome to the MOTIF MUSEUM AI Explorer. Upload a photograph of any pattern or motif, describe geometric/floral elements you spotted, or click a documented motif from the Odisha gallery on the right. I will separate verified cultural heritage from visual AI interpretation.',
        timestamp: new Date().toISOString(),
      },
    ]);
  }

  const relatedMotifs = analysis?.relatedMotifIds?.length
    ? motifs.filter((m) => analysis.relatedMotifIds.includes(m.id))
    : motifs.slice(0, 3);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left: Conversational Cultural Ethnographer */}
      <div className="lg:col-span-5">
        <AiChatPanel
          moduleCode="Module 05 · AI Cultural Motif Explorer"
          title="MOTIF MUSEUM"
          subtitle="Upload a motif photograph or describe a pattern. Explore verified cultural meanings vs. AI visual interpretation and respectful modern adaptations."
          accentColor="#A64B35"
          messages={messages}
          loading={loading}
          error={error}
          placeholder="Upload a motif photo, describe a tribal/textile pattern, or ask a follow-up question..."
          allowImageUpload
          imageUploadLabel="Motif Photo"
          starterPrompts={[
            'What do the opposing-triangle dancing figures in Rayagada Saura Idital art signify, and what boundaries apply in fashion?',
            'I saw white concentric diamond borders and a stylized sun painted on a red wall in Odisha—what craft could this be?',
            'How does Sambalpuri Bandha Shankha-Kumbha geometry translate cleanly onto modern kurtis or cushion covers?',
          ]}
          onSendMessage={handleSendMessage}
          onResetConversation={handleReset}
          externalDraftPrompt={draftPrompt}
          onDraftConsumed={onDraftConsumed}
        />
      </div>

      {/* Right: AI Analysis Dossier + Interactive Documented Motif Gallery */}
      <div className="lg:col-span-7 space-y-6">
        {analysis && (
          <div className="bg-[#FBF8F2] border border-[#C5A15B]/60 p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#29251F]/12 pb-4">
              <div className="space-y-1">
                <p className="text-[11px] font-mono uppercase tracking-widest text-[#A64B35]">
                  Possible Craft Associations: {analysis.possibleCraftAssociations.join(' · ')}
                </p>
                <h3 className="font-serif text-3xl text-[#29251F]">{analysis.motifTitle}</h3>
                <p className="text-xs text-[#665D52]">{analysis.originContext}</p>
              </div>
              {onTransferToModule && (
                <button
                  type="button"
                  onClick={() =>
                    onTransferToModule(
                      'kalamorph',
                      `Create a respectful contemporary Odisha design inspired by the "${analysis.motifTitle}" motif (${analysis.possibleCraftAssociations.join(', ')}). Keep the Heritage Ivory, terracotta, and antique gold aesthetic while honoring traditional boundaries: ${analysis.respectfulAdaptationGuidelines}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#A64B35] text-[#FBF8F2] text-xs font-medium hover:bg-[#8A3B28]"
                >
                  <Wand2 className="w-3.5 h-3.5" /> Design with this Motif in KALA-MORPH
                </button>
              )}
            </div>

            {/* Strict Separation: Verified Cultural Meanings vs AI Visual Interpretations */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-[#53634A]/10 border border-[#53634A]/25 space-y-2">
                <p className="font-semibold text-[#53634A] inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Verified Documented Cultural Meanings
                </p>
                <ul className="space-y-1.5 text-[#29251F] list-disc list-inside leading-relaxed">
                  {analysis.verifiedCulturalMeanings.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="p-4 bg-[#EFE7D8] border border-[#C5A15B]/50 space-y-2">
                <p className="font-semibold text-[#692C36] inline-flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5" /> AI Visual Interpretation (Not Verified Lore)
                </p>
                <ul className="space-y-1.5 text-[#29251F] list-disc list-inside leading-relaxed">
                  {analysis.aiVisualInterpretations.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1.5">
                <p className="uppercase tracking-widest text-[#A64B35] font-medium">Visual Characteristics</p>
                <ul className="space-y-1 text-[#29251F] list-disc list-inside">
                  {analysis.visualCharacteristics.map((v) => (
                    <li key={v}>{v}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-1.5">
                <p className="uppercase tracking-widest text-[#A64B35] font-medium">Traditional Contexts</p>
                <ul className="space-y-1 text-[#29251F] list-disc list-inside">
                  {analysis.traditionalUses.map((u) => (
                    <li key={u}>{u}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="p-3.5 bg-[#F7F1E6] border border-[#29251F]/12 text-xs text-[#29251F]">
              <strong className="text-[#53634A]">Respectful Adaptation Guideline: </strong>
              {analysis.respectfulAdaptationGuidelines}
            </div>

            {/* Modern Product Adaptation Ideas -> Direct to Customize Studio */}
            <div className="space-y-2.5">
              <p className="text-xs uppercase tracking-widest text-[#665D52]">
                Explore Modern Product Adaptations
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {analysis.modernProductIdeas.map((idea) => (
                  <div
                    key={`${idea.productType}-${idea.idea}`}
                    className="p-4 bg-[#F7F1E6] border border-[#29251F]/12 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <p className="text-[10px] font-mono uppercase text-[#A64B35]">
                        {idea.productType} · {idea.suggestedPalette}
                      </p>
                      <p className="text-xs text-[#29251F] leading-relaxed">{idea.idea}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAdaptIdea(idea.productType, idea.suggestedPalette, idea.idea)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#A64B35] hover:text-[#692C36]"
                    >
                      Adapt in Customize Studio <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#29251F]/10 text-xs">
              <span className="text-[#665D52]">
                Related Archive Motifs: {relatedMotifs.map((m) => m.name).join(', ')}
              </span>
              <Link
                to={`/heritage/${analysis.relatedCraftId || 'sabai-grass'}`}
                className="font-medium text-[#A64B35] hover:underline"
              >
                Open Craft Heritage Origin Page →
              </Link>
            </div>
          </div>
        )}

        {/* Documented Odisha Motif Archive Gallery */}
        <div className="bg-[#FBF8F2] border border-[#29251F]/12 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-widest text-[#665D52]">
                Documented Odisha Motif Archive ({motifs.length})
              </p>
              <h3 className="font-serif text-2xl text-[#29251F]">
                Click Any Motif to Analyze Conversationally
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {user?.role === 'ARTISAN' && (
                <button
                  type="button"
                  onClick={() => setShowContributeForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1B3B2F] text-[#FBF8F2] text-xs font-medium hover:bg-[#132920] transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {showContributeForm ? 'Close Form' : 'Submit Mayurbhanj Motif'}
                </button>
              )}
              {onTransferToModule && selectedMotif && (
                <button
                  type="button"
                  onClick={() =>
                    onTransferToModule(
                      'kalamorph',
                      `Create a modern Mayurbhanj fashion or lifestyle product featuring the "${selectedMotif.name}" (${selectedMotif.localName}) motif from ${selectedMotif.originDistrict}. Keep authentic craft proportions and an ivory-terracotta-gold palette.`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F7F1E6] border border-[#A64B35]/40 text-xs font-medium text-[#A64B35] hover:bg-[#A64B35] hover:text-[#FBF8F2] transition-colors"
                >
                  <Wand2 className="w-3.5 h-3.5" /> Design with {selectedMotif.name}
                </button>
              )}
            </div>
          </div>

          {user?.role === 'ARTISAN' && showContributeForm && (
            <form
              onSubmit={(e) => void handleSubmitMotifContribution(e)}
              className="p-4 bg-[#F7F1E6] border border-[#1B3B2F]/25 space-y-3 text-xs"
            >
              <p className="font-semibold text-[#1B3B2F]">
                Contribute a Documented Motif for Admin Verification
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={mName}
                  onChange={(e) => setMName(e.target.value)}
                  placeholder="Motif Name (e.g., Similipal Leaf Spiral)"
                  className="px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20"
                />
                <input
                  type="text"
                  value={mLocalName}
                  onChange={(e) => setMLocalName(e.target.value)}
                  placeholder="Local / Odia / Santali Name"
                  className="px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={mCraftId}
                  onChange={(e) => setMCraftId(e.target.value)}
                  className="px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20"
                >
                  {crafts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={mCategory}
                  onChange={(e) => setMCategory(e.target.value as CraftMotif['category'])}
                  className="px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20"
                >
                  {(['Geometric', 'Nature', 'Textile', 'Terracotta', 'Saura', 'Pattachitra'] as const).map(
                    (cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    )
                  )}
                </select>
                <input
                  type="text"
                  value={mDistrict}
                  onChange={(e) => setMDistrict(e.target.value)}
                  placeholder="Origin Village / District"
                  className="px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20"
                />
              </div>
              <textarea
                required
                rows={2}
                value={mMeaning}
                onChange={(e) => setMMeaning(e.target.value)}
                placeholder="Documented meaning & traditional symbolism..."
                className="w-full px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20"
              />
              <textarea
                rows={2}
                value={mContext}
                onChange={(e) => setMContext(e.target.value)}
                placeholder="Cultural context / where traditionally crafted (optional)"
                className="w-full px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20"
              />
              <input
                type="text"
                value={mRespectfulNote}
                onChange={(e) => setMRespectfulNote(e.target.value)}
                placeholder="Respectful modern usage guidance for buyers & designers"
                className="w-full px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#FBF8F2] border border-[#29251F]/20 cursor-pointer hover:border-[#A64B35]">
                  <Upload className="w-3.5 h-3.5 text-[#A64B35]" />
                  <span>{mImageDataUrl ? 'Motif Photo Attached ✓' : 'Attach Motif Reference Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleMotifPhotoUpload}
                    className="hidden"
                  />
                </label>
                <button
                  type="submit"
                  disabled={submittingMotif}
                  className="px-4 py-2 bg-[#A64B35] text-[#FBF8F2] font-medium hover:bg-[#8A3B28] disabled:opacity-50"
                >
                  {submittingMotif ? 'Submitting...' : 'Submit for Admin Review'}
                </button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap gap-1.5">
            {['All', 'Saura', 'Geometric', 'Nature', 'Textile', 'Terracotta', 'Pattachitra'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setMotifCategory(cat)}
                className={`px-3 py-1.5 text-xs border ${
                  motifCategory === cat
                    ? 'bg-[#29251F] text-[#FBF8F2] border-[#29251F]'
                    : 'bg-[#F7F1E6] text-[#665D52] border-[#29251F]/15'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filteredMotifs.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={loading}
                onClick={() => handleInspectArchiveMotif(m)}
                className={`p-3.5 border text-center flex flex-col items-center gap-2 transition-colors ${
                  selectedMotifId === m.id
                    ? 'bg-[#F7F1E6] border-[#A64B35]'
                    : 'bg-[#FBF8F2] border-[#29251F]/12 hover:border-[#A64B35]'
                }`}
              >
                {(m as CraftMotif & { image?: string }).image ? (
                  <img
                    src={(m as CraftMotif & { image?: string }).image}
                    alt={m.name}
                    className="w-16 h-12 object-cover border border-[#29251F]/15"
                  />
                ) : (
                  <MotifSvg svgKey={m.svgKey} className="w-16 h-12" />
                )}
                <span className="font-serif text-sm text-[#29251F] leading-tight">{m.name}</span>
                <span className="text-[10px] text-[#665D52]">{m.originDistrict}</span>
                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#A64B35]">
                  <Sparkles className="w-3 h-3" /> Ask Explorer
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
