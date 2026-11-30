import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Save,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useApp } from '../../context/AppContext';
import { AiChatPanel, type PendingImageAttachment } from './AiChatPanel';
import type { AiChatMessage, AiModuleId, CraftPassport } from '../../types';

interface KalaPassportWorkspaceProps {
  messages: AiChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<AiChatMessage[]>>;
  activePassport: CraftPassport;
  setActivePassport: React.Dispatch<React.SetStateAction<CraftPassport>>;
  draftPrompt?: string;
  onDraftConsumed?: () => void;
  onTransferToModule?: (target: AiModuleId, prompt: string) => void;
}

export function KalaPassportWorkspace({
  messages,
  setMessages,
  activePassport,
  setActivePassport,
  draftPrompt,
  onDraftConsumed,
  onTransferToModule,
}: KalaPassportWorkspaceProps) {
  const { passports, products, apiFetch, addPassport, showToast } = useApp();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSendMessage(text: string, attachment?: PendingImageAttachment) {
    setError(null);
    const userMsg: AiChatMessage = {
      id: `kp-u-${Date.now()}`,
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
        passportDraft: {
          craftId: string;
          craftName: string;
          originDistrict: string;
          state: string;
          culturalHistory: string;
          materials: string[];
          traditionalMethods: string[];
          associatedMotifs: string[];
          artisanStudioName: string;
          verifiedClaims: string[];
          needsVerification: string[];
        };
      }>('/api/ai/passport/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({
            role: m.role,
            text: m.text,
            imageBase64: m.imageBase64,
            imageMime: m.imageMime,
          })),
          currentPassport: activePassport,
        }),
      });

      const d = res.passportDraft;
      const isExistingRegistryRecord = passports.some((p) => p.id === activePassport.id);
      const demoCode = isExistingRegistryRecord
        ? `RUP-OD-DEMO-2026-${String(Math.floor(200 + Math.random() * 799))}`
        : activePassport.accessionCode;

      setActivePassport({
        id: isExistingRegistryRecord ? `kp-draft-${Date.now()}` : activePassport.id,
        accessionCode: demoCode,
        craftId: d.craftId || 'sabai-grass',
        craftName: d.craftName,
        originDistrict: d.originDistrict,
        state: d.state || 'Odisha, India',
        culturalHistory: d.culturalHistory,
        materials: d.materials || [],
        traditionalMethods: d.traditionalMethods || [],
        associatedMotifs: d.associatedMotifs || [],
        artisanStudioName: d.artisanStudioName,
        linkedProductIds: products
          .filter((p) => p.craftId === d.craftId)
          .slice(0, 3)
          .map((p) => p.id),
        recordClassification: 'Demonstration Product Record',
        lastUpdated: new Date().toISOString().slice(0, 10),
        verifiedClaims: d.verifiedClaims || [],
        needsVerification: d.needsVerification || [],
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `kp-a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          followUpSuggestions: res.followUpSuggestions || [],
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'KALA-PASSPORT could not analyze your submission.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSavePassport() {
    setSaving(true);
    try {
      const saved = await addPassport(activePassport);
      setActivePassport(saved);
      showToast(`Digital Passport ${saved.accessionCode} saved to RUPANTARA registry.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save passport.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyShareLink() {
    const shareUrl = `${window.location.origin}/passport/${encodeURIComponent(activePassport.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Public Kala Passport verification link copied.', 'info');
    } catch {
      showToast(`Passport ID: ${activePassport.accessionCode}`, 'info');
    }
  }

  function handleExportPassport() {
    const blob = new Blob([JSON.stringify(activePassport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activePassport.accessionCode.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Digital Craft Passport exported as JSON.', 'info');
  }

  function handleReset() {
    setError(null);
    setMessages([
      {
        id: 'kp-welcome-reset',
        role: 'assistant',
        text: 'Welcome to KALA-PASSPORT. Describe an Odisha craft object, share artisan or village details you know, or upload a photograph. I will help assemble an honest Digital Craft Passport — clearly separating verified heritage facts from details that still need artisan confirmation.',
        timestamp: new Date().toISOString(),
      },
    ]);
  }

  const linkedProducts = products.filter(
    (p) => activePassport.linkedProductIds?.includes(p.id) || p.craftId === activePassport.craftId
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left: Conversational Craft Archivist */}
      <div className="lg:col-span-5">
        <AiChatPanel
          moduleCode="Module 02 · AI Craft Identity Creator"
          title="KALA-PASSPORT"
          subtitle="Upload a craft photograph or describe a handmade piece to draft an honest Digital Craft Passport and explore its provenance conversationally."
          accentColor="#53634A"
          messages={messages}
          loading={loading}
          error={error}
          placeholder="Describe a craft piece, ask about this passport, or add verified artisan details..."
          allowImageUpload
          imageUploadLabel="Craft Photo"
          starterPrompts={[
            'Create a digital craft passport for a hand-painted red-ochre Saura cotton wall hanging from Rayagada',
            'I bought a brass tribal deer figurine in Odisha—help draft a passport without assuming unverified origin',
            'What materials and traditional methods are verified in the currently open passport?',
          ]}
          onSendMessage={handleSendMessage}
          onResetConversation={handleReset}
          externalDraftPrompt={draftPrompt}
          onDraftConsumed={onDraftConsumed}
        />
      </div>

      {/* Right: Live Shareable Digital Craft Passport & Registry */}
      <div className="lg:col-span-7 space-y-6">
        {/* Existing Registry Switcher */}
        <div className="bg-[#FBF8F2] border border-[#29251F]/12 p-4 space-y-2.5">
          <p className="text-[11px] font-mono uppercase tracking-widest text-[#665D52]">
            Saved Registry Passports ({passports.length}) — Click to Inspect or Ask AI About It
          </p>
          <div className="flex flex-wrap gap-2">
            {passports.map((pp) => (
              <button
                key={pp.id}
                type="button"
                onClick={() => setActivePassport(pp)}
                className={`px-3 py-2 text-left border text-xs transition-colors ${
                  activePassport.id === pp.id
                    ? 'bg-[#29251F] text-[#FBF8F2] border-[#29251F]'
                    : 'bg-[#F7F1E6] text-[#29251F] border-[#29251F]/15 hover:border-[#A64B35]'
                }`}
              >
                <span className="block font-mono text-[10px] text-[#C5A15B]">{pp.accessionCode}</span>
                <span className="font-medium">{pp.craftName}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Active Digital Passport Document */}
        <div className="bg-[#FBF8F2] border border-[#29251F]/20 p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#29251F]/12 pb-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <ShieldCheck className="w-4 h-4 text-[#53634A]" />
                <span className="font-medium text-[#53634A]">{activePassport.recordClassification}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[#665D52]">{activePassport.accessionCode}</span>
              </div>
              <h2 className="font-serif text-3xl sm:text-4xl text-[#29251F]">{activePassport.craftName}</h2>
              <p className="text-sm text-[#A64B35]">
                Origin: {activePassport.originDistrict}, {activePassport.state}
              </p>
            </div>

            <div className="p-3 bg-[#F7F1E6] border border-[#29251F]/15 text-center shrink-0 flex flex-col items-center">
              <QRCodeSVG
                value={`${window.location.origin}/passport/${encodeURIComponent(activePassport.id)}`}
                size={76}
                bgColor="#F7F1E6"
                fgColor="#1B3B2F"
                level="M"
              />
              <span className="block font-mono text-[10px] text-[#665D52] mt-1.5">
                {activePassport.accessionCode}
              </span>
              <Link
                to={`/passport/${encodeURIComponent(activePassport.id)}`}
                className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-[#A64B35] hover:underline"
              >
                Verify QR <ExternalLink className="w-2.5 h-2.5" />
              </Link>
            </div>
          </div>

          <p className="text-sm text-[#665D52] leading-relaxed">{activePassport.culturalHistory}</p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
            <div className="space-y-1.5">
              <p className="uppercase tracking-widest text-[#A64B35] font-medium">Materials</p>
              <ul className="space-y-1 text-[#29251F]">
                {activePassport.materials.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
            <div className="space-y-1.5">
              <p className="uppercase tracking-widest text-[#A64B35] font-medium">Techniques</p>
              <ul className="space-y-1 text-[#29251F]">
                {activePassport.traditionalMethods.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
            <div className="space-y-1.5">
              <p className="uppercase tracking-widest text-[#A64B35] font-medium">Associated Motifs</p>
              <ul className="space-y-1 text-[#29251F]">
                {activePassport.associatedMotifs.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Transparent Verification Breakdown */}
          {(activePassport.verifiedClaims?.length || activePassport.needsVerification?.length) ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-[#53634A]/10 border border-[#53634A]/25 space-y-2">
                <p className="font-semibold text-[#53634A] inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Verified Heritage / User-Confirmed
                </p>
                <ul className="space-y-1 text-[#29251F] list-disc list-inside">
                  {(activePassport.verifiedClaims || []).map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
              <div className="p-4 bg-[#692C36]/10 border border-[#692C36]/25 space-y-2">
                <p className="font-semibold text-[#692C36] inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" /> Needs Field / Artisan Verification
                </p>
                <ul className="space-y-1 text-[#29251F] list-disc list-inside">
                  {(activePassport.needsVerification || []).map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          <div className="p-4 bg-[#F7F1E6] border border-[#29251F]/10 text-xs space-y-1">
            <p className="text-[#665D52]">
              <strong className="text-[#29251F]">Artisan / Studio Record:</strong>{' '}
              {activePassport.artisanStudioName}
            </p>
            <p className="text-[#665D52]">
              Verified Artisan Product Passports are issued strictly from the Artisan Workspace after physical completion of a handcrafted piece — never for unmade AI design drafts. RUPANTARA never invents authenticity certificates, GI tags, or unconfirmed geographic origins.
            </p>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSavePassport()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#53634A] text-[#FBF8F2] text-xs font-medium hover:bg-[#3F4D37]"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save to Passport Registry'}
            </button>
            <Link
              to={`/passport/${encodeURIComponent(activePassport.id)}`}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#1B3B2F] text-[#FBF8F2] text-xs font-medium hover:bg-[#132920]"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open Public Verification Page
            </Link>
            <button
              type="button"
              onClick={() => void handleCopyShareLink()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#29251F] text-[#FBF8F2] text-xs font-medium hover:bg-[#692C36]"
            >
              <Share2 className="w-3.5 h-3.5" /> Copy Verification Link
            </button>
            <button
              type="button"
              onClick={handleExportPassport}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-[#29251F] text-xs font-medium hover:border-[#A64B35]"
            >
              <Download className="w-3.5 h-3.5" /> Export Passport JSON
            </button>
            {onTransferToModule && (
              <button
                type="button"
                onClick={() =>
                  onTransferToModule(
                    'kalamorph',
                    `Design a contemporary fashion or home decor piece respectfully inspired by ${activePassport.craftName} from ${activePassport.originDistrict}, using documented motifs (${activePassport.associatedMotifs.slice(0, 3).join(', ')}).`
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#692C36] text-[#FBF8F2] text-xs font-medium hover:bg-[#522129]"
              >
                Design Inspired Piece in KALA-MORPH
              </button>
            )}
            <Link
              to={`/heritage/${activePassport.craftId}`}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-xs font-medium hover:bg-[#8A3B28]"
            >
              Explore Craft Origin
            </Link>
          </div>

          {linkedProducts.length > 0 && (
            <div className="pt-3 border-t border-[#29251F]/10 space-y-2">
              <p className="text-[11px] uppercase tracking-widest text-[#665D52]">
                Related RUPANTARA Marketplace Pieces
              </p>
              <div className="flex flex-wrap gap-2">
                {linkedProducts.slice(0, 3).map((p) => (
                  <Link
                    key={p.id}
                    to={`/product/${p.id}`}
                    className="px-3.5 py-2 bg-[#F7F1E6] border border-[#29251F]/15 text-xs text-[#29251F] hover:border-[#A64B35]"
                  >
                    {p.name} (₹{p.price}) →
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
