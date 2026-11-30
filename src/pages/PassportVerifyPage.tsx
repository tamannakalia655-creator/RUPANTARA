import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  Printer,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { ArtisanProfile, CraftPassport, Product } from '../types';

interface PassportVerifyPayload {
  passport: CraftPassport;
  artisan: Omit<ArtisanProfile, 'email'> | null;
  product: Product | null;
  customizationRequest: {
    id: string;
    requestNumber: string;
    designTitle: string;
    status: string;
    completedAt?: string;
  } | null;
}

export function PassportVerifyPage() {
  const { passportId } = useParams<{ passportId: string }>();
  const { apiFetch, showToast } = useApp();

  const [data, setData] = useState<PassportVerifyPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!passportId) return;
      setLoading(true);
      setError('');
      try {
        const res = await apiFetch<PassportVerifyPayload>(
          `/api/passports/${encodeURIComponent(passportId)}`,
          {},
        );
        if (active) setData(res);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Kala Passport could not be found.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [passportId, apiFetch]);

  const verifyUrl =
    typeof window !== 'undefined' && data
      ? `${window.location.origin}/passport/${data.passport.id}`
      : '';

  function handleCopyLink() {
    if (!verifyUrl) return;
    void navigator.clipboard?.writeText(verifyUrl);
    setCopied(true);
    showToast('Verification link copied to clipboard.', 'info');
    setTimeout(() => setCopied(false), 1800);
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-20 text-center space-y-3">
        <p className="text-xs uppercase tracking-[0.2em] text-[#B85A3F]">Verifying Provenance Record</p>
        <p className="font-serif text-3xl text-[#1C2420]">Loading Kala Passport...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-20">
        <div className="bg-[#FFFFFF] border border-[#B85A3F]/30 p-8 text-center space-y-4">
          <AlertTriangle className="w-10 h-10 text-[#B85A3F] mx-auto" />
          <h1 className="font-serif text-3xl text-[#1C2420]">Passport Record Not Found</h1>
          <p className="text-sm text-[#58635D]">
            {error || 'We could not locate a Kala Passport matching that verification code.'}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              to="/heritage"
              className="px-4 py-2.5 bg-[#1B3B2F] text-[#F8F7F4] text-xs font-medium"
            >
              Explore Mayurbhanj Crafts
            </Link>
            <Link
              to="/"
              className="px-4 py-2.5 border border-[#1B3B2F]/25 text-xs font-medium text-[#1C2420]"
            >
              Return Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { passport, artisan, product, customizationRequest } = data;
  const isVerifiedPhysical = Boolean(
    passport.physicalProductVerified ||
      passport.recordClassification === 'Verified Artisan Product Passport'
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/heritage"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B3B2F] hover:text-[#B85A3F]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Explore Mayurbhanj Crafts
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#1B3B2F]/20 bg-[#FFFFFF] text-xs font-medium text-[#1C2420] hover:border-[#1B3B2F]"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#1B3B2F]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Link Copied' : 'Copy Verification Link'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#1B3B2F] text-[#F8F7F4] text-xs font-medium hover:bg-[#132A21]"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Record
          </button>
        </div>
      </div>

      {/* Main Digital Craft Passport Certificate */}
      <article className="bg-[#FFFFFF] border-2 border-[#1B3B2F]/25 shadow-sm overflow-hidden">
        <div className="bg-[#163026] text-[#F8F7F4] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-[#C8A253]/35">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider bg-[#C8A253] text-[#163026]">
                <ShieldCheck className="w-3.5 h-3.5" />
                {isVerifiedPhysical ? 'Verified Physical Craft Passport' : passport.recordClassification}
              </span>
              <span className="font-mono text-xs text-[#D7E0DB]">{passport.accessionCode}</span>
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl text-[#F8F7F4]">{passport.craftName}</h1>
            <p className="text-xs text-[#C8A253] flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {passport.originDistrict}, {passport.state}
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                {passport.completionDate || passport.completedDate
                  ? `Completed ${passport.completionDate || passport.completedDate}`
                  : `Updated ${passport.lastUpdated}`}
              </span>
            </p>
          </div>

          {/* Real Scannable QR Code */}
          <div className="bg-[#FFFFFF] p-3 border border-[#C8A253] flex flex-col items-center gap-1.5 shrink-0 self-start md:self-auto">
            <QRCodeSVG value={verifyUrl || passport.id} size={96} fgColor="#163026" bgColor="#FFFFFF" />
            <span className="font-mono text-[10px] text-[#163026] font-semibold">
              SCAN TO VERIFY
            </span>
          </div>
        </div>

        <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left: Physical Product Photograph & Verification Status */}
          <div className="lg:col-span-5 space-y-4">
            <div className="aspect-[4/3] bg-[#F1EFEA] border border-[#1B3B2F]/15 overflow-hidden">
              {passport.productPhotoUrl || product?.images?.[0] ? (
                <img
                  src={passport.productPhotoUrl || product?.images?.[0]}
                  alt={passport.craftName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs text-[#58635D]">
                  Documented Craft Record
                </div>
              )}
            </div>

            <div className="p-4 bg-[#F8F7F4] border border-[#1B3B2F]/15 space-y-2 text-xs">
              <p className="text-[11px] uppercase tracking-wider text-[#B85A3F] font-semibold">
                Artisan Studio &amp; Attribution
              </p>
              <p className="font-serif text-xl text-[#1C2420]">{passport.artisanStudioName}</p>
              {artisan && (
                <p className="text-[#58635D]">
                  {artisan.village}, {artisan.district} · {artisan.craftSpecialty}
                </p>
              )}
              {customizationRequest && (
                <p className="text-[#1B3B2F] pt-1 border-t border-[#1B3B2F]/10">
                  Bespoke Request: <strong className="font-mono">{customizationRequest.requestNumber}</strong> —{' '}
                  {customizationRequest.designTitle} ({customizationRequest.status})
                </p>
              )}
              {product && (
                <div className="pt-2">
                  <Link
                    to={`/product/${product.id}`}
                    className="text-[#B85A3F] font-medium hover:underline"
                  >
                    View Linked Marketplace Listing →
                  </Link>
                </div>
              )}
            </div>
          </div>

          {/* Right: Cultural & Material Verification */}
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-2">
              <h2 className="text-xs uppercase tracking-[0.18em] text-[#58635D] font-semibold">
                Craft Story &amp; Creation Context
              </h2>
              <p className="text-sm text-[#1C2420] leading-relaxed">{passport.culturalHistory}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 bg-[#F8F7F4] border border-[#1B3B2F]/12 space-y-2">
                <h3 className="text-xs uppercase tracking-wider text-[#1B3B2F] font-semibold">
                  Verified Materials
                </h3>
                <ul className="space-y-1 text-xs text-[#1C2420]">
                  {passport.materials.map((m, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <Sparkles className="w-3 h-3 text-[#C8A253] shrink-0 mt-0.5" />
                      <span>{m}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-4 bg-[#F8F7F4] border border-[#1B3B2F]/12 space-y-2">
                <h3 className="text-xs uppercase tracking-wider text-[#1B3B2F] font-semibold">
                  Traditional Methods
                </h3>
                <ul className="space-y-1 text-xs text-[#1C2420]">
                  {passport.traditionalMethods.map((m, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <CheckCircle2 className="w-3 h-3 text-[#1B3B2F] shrink-0 mt-0.5" />
                      <span>{m}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs uppercase tracking-wider text-[#1B3B2F] font-semibold">
                Verified Provenance Statements
              </h3>
              <ul className="space-y-1.5 text-xs text-[#1C2420]">
                {(passport.verifiedClaims || []).map((claim, idx) => (
                  <li
                    key={idx}
                    className="p-3 bg-[#1B3B2F]/6 border border-[#1B3B2F]/15 flex items-start gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#1B3B2F] shrink-0 mt-0.5" />
                    <span>{claim}</span>
                  </li>
                ))}
              </ul>
            </div>

            {passport.needsVerification && passport.needsVerification.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs uppercase tracking-wider text-[#B85A3F] font-semibold">
                  Transparency Notes (Items Marked Demo / Pending Field Audit)
                </h3>
                <ul className="space-y-1 text-xs text-[#58635D] list-disc list-inside">
                  {passport.needsVerification.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="pt-3 border-t border-[#1B3B2F]/12 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#58635D]">
              <span>Passport ID: {passport.id}</span>
              <span>RUPANTARA · Mayurbhanj Living Craft Verification</span>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
