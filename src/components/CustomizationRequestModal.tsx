import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, CheckCircle2, Clock, MapPin, Send, ShieldCheck, Upload, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PRODUCT_CATEGORIES } from '../data/seedData';
import type { CustomizableProductType, ImageStylePreference } from '../types';

export interface CustomizationRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultArtisanId?: string;
  productId?: string;
  productType: string;
  productCategory?: string;
  designTitle: string;
  craftInspiration: string;
  designDescription: string;
  imagePreference?: ImageStylePreference;
  generatedImageUrl?: string | null;
  defaultMaterials?: string;
  defaultColors?: string;
  estimatedPrice: number;
  defaultRequestPassport?: boolean;
  onSubmitted?: (requestNumber: string, artisanName: string) => void;
}

function getDefaultDeadlineIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return d.toISOString().slice(0, 10);
}

export function CustomizationRequestModal({
  isOpen,
  onClose,
  defaultArtisanId,
  productId,
  productType,
  productCategory,
  designTitle,
  craftInspiration,
  designDescription,
  imagePreference,
  generatedImageUrl,
  defaultMaterials,
  defaultColors,
  estimatedPrice,
  defaultRequestPassport = false,
  onSubmitted,
}: CustomizationRequestModalProps) {
  const { user, artisans, products, submitCustomizationRequest, showToast } = useApp();

  const [selectedArtisanId, setSelectedArtisanId] = useState(
    defaultArtisanId || artisans[0]?.id || ''
  );
  const [category, setCategory] = useState(productCategory || PRODUCT_CATEGORIES[0]);
  const [materialPreferences, setMaterialPreferences] = useState(defaultMaterials || '');
  const [colorPreferences, setColorPreferences] = useState(defaultColors || '');
  const [sizeOrSpecs, setSizeOrSpecs] = useState('');
  const [requestedBudget, setRequestedBudget] = useState(String(estimatedPrice || 1500));
  const [preferredCompletionDate, setPreferredCompletionDate] = useState(getDefaultDeadlineIso());
  const [buyerName, setBuyerName] = useState(user?.fullName || '');
  const [buyerEmail, setBuyerEmail] = useState(user?.email || '');
  const [buyerNotes, setBuyerNotes] = useState('');
  const [referenceImageUrl, setReferenceImageUrl] = useState('');
  const [requestPassport, setRequestPassport] = useState(Boolean(defaultRequestPassport));
  const [submitting, setSubmitting] = useState(false);
  const [submittedInfo, setSubmittedInfo] = useState<{
    requestNumber: string;
    artisanName: string;
    passportRequested: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSubmittedInfo(null);
    setRequestPassport(Boolean(defaultRequestPassport));
    if (defaultArtisanId && artisans.some((a) => a.id === defaultArtisanId)) {
      setSelectedArtisanId(defaultArtisanId);
    } else if (!selectedArtisanId && artisans[0]) {
      setSelectedArtisanId(artisans[0].id);
    }
    if (defaultColors) setColorPreferences(defaultColors);
    if (defaultMaterials) setMaterialPreferences(defaultMaterials);
    if (estimatedPrice) setRequestedBudget(String(estimatedPrice));
    if (user?.fullName && !buyerName) setBuyerName(user.fullName);
    if (user?.email && !buyerEmail) setBuyerEmail(user.email);
  }, [
    isOpen,
    defaultArtisanId,
    defaultRequestPassport,
    artisans,
    defaultColors,
    defaultMaterials,
    estimatedPrice,
    user,
    buyerName,
    buyerEmail,
    selectedArtisanId,
  ]);

  const selectedArtisan = useMemo(
    () => artisans.find((a) => a.id === selectedArtisanId) || artisans[0] || null,
    [artisans, selectedArtisanId]
  );

  if (!isOpen) return null;

  function handleReferencePhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      showToast('Reference photo must be under 4 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setReferenceImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedArtisan) {
      showToast('Please select a Mayurbhanj artisan studio to send your request to.', 'error');
      return;
    }
    if (!buyerName.trim() || !buyerEmail.trim()) {
      showToast('Please provide your name and email.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const created = await submitCustomizationRequest({
        productId,
        artisanId: selectedArtisan.id,
        productType: productType as CustomizableProductType,
        productCategory: category,
        designTitle,
        craftInspiration,
        designDescription,
        imagePreference,
        generatedImageUrl: generatedImageUrl || undefined,
        referenceImageUrl: referenceImageUrl || undefined,
        materialPreferences: materialPreferences.trim() || undefined,
        colorPreferences: colorPreferences.trim() || undefined,
        sizeSpecifications: sizeOrSpecs.trim() || undefined,
        requestedBudget: Number(requestedBudget) || estimatedPrice,
        preferredCompletionDate: preferredCompletionDate || undefined,
        estimatedPrice: Number(requestedBudget) || estimatedPrice,
        buyerName: buyerName.trim(),
        buyerEmail: buyerEmail.trim(),
        buyerNotes: buyerNotes.trim(),
        passportRequested: Boolean(generatedImageUrl && requestPassport),
      });
      setSubmittedInfo({
        requestNumber: created.requestNumber,
        artisanName: selectedArtisan.studioName,
        passportRequested: Boolean(generatedImageUrl && requestPassport),
      });
      onSubmitted?.(created.requestNumber, selectedArtisan.studioName);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to send customization request.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#10231C]/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Send Production Request to Mayurbhanj Artisan"
    >
      <div className="bg-[#F8F7F4] border border-[#1C2420]/15 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-[#FFFFFF] border-b border-[#1C2420]/10 px-6 py-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#B85A3F] font-semibold">
              Direct Mayurbhanj Artisan Production Request
            </p>
            <h2 className="font-serif text-2xl text-[#1C2420]">{designTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#58635D] hover:text-[#1C2420] hover:bg-[#F8F7F4]"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {submittedInfo ? (
            <div className="bg-[#1B3B2F]/8 border border-[#1B3B2F]/25 rounded-xl p-6 text-center space-y-4">
              <CheckCircle2 className="w-10 h-10 text-[#1B3B2F] mx-auto" />
              <div className="space-y-1">
                <p className="font-mono text-xs uppercase tracking-widest text-[#B85A3F]">
                  Request Number: {submittedInfo.requestNumber}
                </p>
                <h3 className="font-serif text-3xl text-[#1C2420]">
                  Sent to {submittedInfo.artisanName}
                </h3>
                <p className="text-sm text-[#58635D] max-w-lg mx-auto">
                  Your AI visual design, specifications, and preferred completion date have been delivered straight to this artisan’s workspace. You will be notified as soon as they confirm feasibility and timeline.
                </p>
                {submittedInfo.passportRequested && (
                  <p className="text-xs text-[#1B3B2F] bg-[#FFFFFF] border border-[#1B3B2F]/20 rounded-lg px-4 py-2.5 max-w-lg mx-auto">
                    <strong>Kala Passport Requested:</strong> Linked to this custom order. Once {submittedInfo.artisanName} physically completes and verifies your handcrafted piece, they will issue the official QR-linked Kala Passport.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <Link
                  to="/dashboard/buyer?tab=designs"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-lg bg-[#1B3B2F] text-white text-xs font-semibold hover:bg-[#132920]"
                >
                  Track Request in My Dashboard
                </Link>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-lg border border-[#1C2420]/20 bg-white text-[#1C2420] text-xs font-medium"
                >
                  Continue Designing
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
              {/* Design Concept Snapshot */}
              <div className="flex flex-col sm:flex-row gap-4 p-4 bg-[#FFFFFF] border border-[#1C2420]/10 rounded-xl">
                {generatedImageUrl && (
                  <img
                    src={generatedImageUrl}
                    alt={designTitle}
                    className="w-24 h-24 rounded-lg object-cover border border-[#1C2420]/10 shrink-0 bg-[#EFE7D8]"
                  />
                )}
                <div className="space-y-1 text-xs flex-1">
                  <p className="font-semibold text-[#1C2420]">
                    {productType} · {craftInspiration}
                  </p>
                  <p className="text-[#58635D] leading-relaxed line-clamp-3">
                    {designDescription}
                  </p>
                  <p className="text-[11px] text-[#B85A3F]">
                    {generatedImageUrl
                      ? 'Includes your exact AI-generated visual preview.'
                      : 'Tip: Generate a visual image first so the artisan can inspect exact colours & motif placement.'}
                  </p>
                </div>
              </div>

              {/* Step 1: Select Mayurbhanj Artisan Studio */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#1B3B2F]">
                    1. Choose Your Mayurbhanj Artisan Studio
                  </p>
                  <span className="text-[11px] text-[#58635D]">
                    Request is routed exclusively to your selected studio
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {artisans.map((art) => {
                    const isSelected = selectedArtisan?.id === art.id;
                    const portfolioCount = products.filter((p) => p.artisanId === art.id).length;
                    const avail = art.availabilityStatus || 'Available';
                    const availColor =
                      avail === 'Available'
                        ? 'text-[#1B3B2F] bg-[#1B3B2F]/10'
                        : avail === 'Busy'
                          ? 'text-[#9A6A1C] bg-[#C8A253]/20'
                          : 'text-[#8C2D2D] bg-[#8C2D2D]/10';
                    return (
                      <button
                        key={art.id}
                        type="button"
                        onClick={() => setSelectedArtisanId(art.id)}
                        className={`text-left p-3.5 rounded-xl border transition-all space-y-1.5 ${
                          isSelected
                            ? 'bg-[#FFFFFF] border-[#B85A3F] ring-2 ring-[#B85A3F]/25'
                            : 'bg-[#FFFFFF] border-[#1C2420]/12 hover:border-[#1B3B2F]/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-serif text-base font-semibold text-[#1C2420] leading-snug">
                            {art.studioName}
                          </p>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${availColor}`}>
                            {avail}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#B85A3F] font-medium">
                          {art.craftSpecialty}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#58635D]">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            {art.village}, {art.district}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />~{art.typicalTurnaroundDays || 12} days
                          </span>
                          <span>{portfolioCount} studio pieces</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Specifications & Preferred Deadline */}
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#1B3B2F]">
                  2. Specifications, Budget &amp; Preferred Completion Date
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="block space-y-1">
                    <span className="text-[#58635D]">Product Category</span>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#1C2420]/15 rounded-lg"
                    >
                      {PRODUCT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[#58635D] inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[#B85A3F]" />
                      Preferred Completion Date *
                    </span>
                    <input
                      type="date"
                      required
                      min={todayIso}
                      value={preferredCompletionDate}
                      onChange={(e) => setPreferredCompletionDate(e.target.value)}
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#1C2420]/15 rounded-lg font-mono"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[#58635D]">Material Preferences</span>
                    <input
                      type="text"
                      value={materialPreferences}
                      onChange={(e) => setMaterialPreferences(e.target.value)}
                      placeholder="e.g., Raw Tassar silk, hand-coiled Sabai grass, antique brass"
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#1C2420]/15 rounded-lg"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[#58635D]">Colour Preferences</span>
                    <input
                      type="text"
                      value={colorPreferences}
                      onChange={(e) => setColorPreferences(e.target.value)}
                      placeholder="e.g., Ivory, deep forest green, natural terracotta"
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#1C2420]/15 rounded-lg"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[#58635D]">Size / Dimensions / Specifications</span>
                    <input
                      type="text"
                      value={sizeOrSpecs}
                      onChange={(e) => setSizeOrSpecs(e.target.value)}
                      placeholder="e.g., 5.5m + 0.8m blouse piece, 14-inch diameter, Size M"
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#1C2420]/15 rounded-lg"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[#58635D]">Target Budget (₹ INR)</span>
                    <input
                      type="number"
                      min={200}
                      value={requestedBudget}
                      onChange={(e) => setRequestedBudget(e.target.value)}
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#1C2420]/15 rounded-lg font-mono"
                    />
                  </label>
                </div>

                <label className="block space-y-1 text-xs">
                  <span className="text-[#58635D]">Additional Notes for the Artisan</span>
                  <textarea
                    rows={2}
                    value={buyerNotes}
                    onChange={(e) => setBuyerNotes(e.target.value)}
                    placeholder="Share occasion, motif placement preferences, gift wrapping, or feasibility questions..."
                    className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#1C2420]/15 rounded-lg"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-2 px-3 py-2 bg-[#FFFFFF] border border-[#1C2420]/15 rounded-lg cursor-pointer hover:border-[#B85A3F]">
                    <Upload className="w-3.5 h-3.5 text-[#B85A3F]" />
                    <span>
                      {referenceImageUrl ? 'Extra Reference Photo Attached ✓' : 'Attach Optional Reference Photo'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleReferencePhoto}
                      className="hidden"
                    />
                  </label>
                  {referenceImageUrl && (
                    <button
                      type="button"
                      onClick={() => setReferenceImageUrl('')}
                      className="text-[11px] text-[#8C2D2D] hover:underline"
                    >
                      Remove reference
                    </button>
                  )}
                </div>

                {/* Kala Passport Request Option (only available after visual image generation) */}
                {generatedImageUrl && (
                  <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#1B3B2F]/6 border border-[#1B3B2F]/20 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={requestPassport}
                      onChange={(e) => setRequestPassport(e.target.checked)}
                      className="mt-0.5 accent-[#1B3B2F] w-4 h-4 shrink-0"
                    />
                    <span className="space-y-1">
                      <span className="font-semibold text-[#1B3B2F] flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#B85A3F]" />
                        Request Verified Kala Passport for this customized item
                      </span>
                      <span className="block text-[11px] text-[#58635D] leading-relaxed">
                        Your passport request will be linked to this custom order. No completed-product passport is issued from an AI preview — the selected Mayurbhanj artisan will issue the official QR-verified Kala Passport only after physically crafting and verifying the finished piece.
                      </span>
                    </span>
                  </label>
                )}
              </div>

              {/* Step 3: Contact Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-[#1C2420]/10">
                <label className="block space-y-1">
                  <span className="text-[#58635D]">Your Full Name *</span>
                  <input
                    type="text"
                    required
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#1C2420]/15 rounded-lg"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[#58635D]">Your Email *</span>
                  <input
                    type="email"
                    required
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#1C2420]/15 rounded-lg"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#1C2420]/10">
                <p className="text-[11px] text-[#58635D]">
                  The artisan will confirm feasibility, expected crafting days, and committed date before production begins.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 rounded-lg border border-[#1C2420]/20 bg-white text-xs font-medium text-[#1C2420]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#B85A3F] text-white text-xs font-semibold hover:bg-[#99462E] disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {submitting ? 'Sending Request...' : 'Send to Selected Artisan'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
