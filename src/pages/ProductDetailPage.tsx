import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Heart,
  MapPin,
  MessageSquare,
  Send,
  SlidersHorizontal,
  Sparkles,
  Star,
  Truck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ListenToCraftPlayer } from '../components/ListenToCraftPlayer';
import { MediaGallery } from '../components/MediaGallery';
import { ProductCard } from '../components/ProductCard';
import { SafeImage } from '../components/SafeImage';

export function ProductDetailPage() {
  const { productId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    products,
    crafts,
    artisans,
    reviews,
    wishlist,
    savedCustomizations,
    attachedProductDesigns,
    clearAttachedDesign,
    submitCustomizationRequest,
    user,
    toggleWishlist,
    addToCart,
    submitReview,
    recordRecentlyViewed,
    apiFetch,
    showToast,
  } = useApp();

  const product = products.find((p) => p.id === productId) || products[0];
  const queryCustomId = searchParams.get('customDesignId');
  const attachedDesign =
    attachedProductDesigns[product.id] ||
    (queryCustomId ? savedCustomizations.find((c) => c.id === queryCustomId) : undefined);
  const [requestingCustom, setRequestingCustom] = useState(false);
  const craft = crafts.find((c) => c.id === product.craftId);
  const artisan = product.artisanId ? artisans.find((a) => a.id === product.artisanId) : undefined;
  const cleanArtisanName = artisan ? artisan.name.replace(/\s*\(Demo\)\s*/gi, '').trim() : '';
  const displayedArtisanLabel =
    product.creatorType === 'STUDENT'
      ? product.studentCreatorName || product.artisanName
      : artisan
        ? cleanArtisanName
        : undefined;
  const productReviews = reviews.filter((r) => r.productId === product.id);
  const related = products
    .filter((p) => p.id !== product.id && (p.craftId === product.craftId || p.category === product.category))
    .slice(0, 3);

  const [selectedColor, setSelectedColor] = useState(product.availableColors[0] || '');
  const [selectedSize, setSelectedSize] = useState(product.availableSizes[0] || '');
  const [quantity, setQuantity] = useState(1);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [enquiryName, setEnquiryName] = useState(user?.fullName || '');
  const [enquiryEmail, setEnquiryEmail] = useState(user?.email || '');
  const [enquiryMessage, setEnquiryMessage] = useState('');
  const [sendingEnquiry, setSendingEnquiry] = useState(false);

  useEffect(() => {
    setSelectedColor(product.availableColors[0] || '');
    setSelectedSize(product.availableSizes[0] || '');
    setQuantity(1);
    recordRecentlyViewed(product.id);
    fetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'product_view', productId: product.id }),
    }).catch(() => {});
  }, [product.id, product.availableColors, product.availableSizes, recordRecentlyViewed]);

  const isWishlisted = wishlist.includes(product.id);

  async function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      showToast('Please sign in to submit a review.', 'info');
      navigate('/login');
      return;
    }
    setSubmittingReview(true);
    try {
      await submitReview(product.id, reviewRating, reviewComment);
      setReviewComment('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to post review.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  }

  async function handleRequestAttachedCustomization() {
    if (!attachedDesign) return;
    if (!user) {
      showToast('Please sign in to send this customization request to the artisan studio.', 'info');
      navigate(`/login?redirect=/product/${product.id}`);
      return;
    }
    setRequestingCustom(true);
    try {
      await submitCustomizationRequest({
        productId: product.id,
        artisanId: product.artisanId,
        productType: attachedDesign.productType,
        designTitle: attachedDesign.name,
        craftInspiration: attachedDesign.craftInspiration || product.craftName,
        designDescription:
          attachedDesign.designPrompt ||
          attachedDesign.notes ||
          `${attachedDesign.artStyle} in ${attachedDesign.colorCombination} (${attachedDesign.placement})`,
        imagePreference: attachedDesign.imagePreference,
        generatedImageUrl: attachedDesign.generatedImageUrl,
        estimatedPrice: product.price + (attachedDesign.customizationFee || 350),
        buyerNotes: attachedDesign.notes,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send customization request.', 'error');
    } finally {
      setRequestingCustom(false);
    }
  }

  async function handleEnquirySubmit(e: React.FormEvent) {
    e.preventDefault();
    setSendingEnquiry(true);
    try {
      await apiFetch('/api/enquiries', {
        method: 'POST',
        body: JSON.stringify({
          productId: product.id,
          buyerName: enquiryName || user?.fullName || 'Guest',
          buyerEmail: enquiryEmail || user?.email || '',
          message: enquiryMessage,
        }),
      });
      showToast('Your enquiry has been sent to the artisan studio.');
      setEnquiryMessage('');
      setEnquiryOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send enquiry.', 'error');
    } finally {
      setSendingEnquiry(false);
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-16">
      <div className="flex items-center justify-between gap-4">
        <Link
          to={product.creatorType === 'STUDENT' ? '/student-collection' : '/marketplace'}
          className="inline-flex items-center gap-2 text-sm text-[#58635D] hover:text-[#B85A3F]"
        >
          <ArrowLeft className="w-4 h-4" />
          {product.creatorType === 'STUDENT' ? 'Back to Student Collection' : 'Back to Shop'}
        </Link>
        <span className="text-xs text-[#58635D]">
          {product.creatorType === 'STUDENT' ? 'Rupantara Campus Collective' : product.category} · Mayurbhanj, Odisha
        </span>
      </div>

      {/* Main Contiguous Purchase Module */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Left Multi-Image Gallery */}
        <div className="lg:col-span-6">
          <MediaGallery
            title={product.name}
            aspectClass="aspect-[4/3]"
            images={
              product.imageGallery && product.imageGallery.length > 0
                ? product.imageGallery
                : (product.images || []).map((url, idx) => ({
                    id: `${product.id}-img-${idx}`,
                    url,
                    alt: idx === 0 ? product.imageAlt || product.name : `${product.name} view ${idx + 1}`,
                    isPrimary: idx === 0,
                  }))
            }
          />
        </div>

        {/* Right Purchase Column */}
        <div className="lg:col-span-6 bg-[#FBF8F2] border border-[#29251F]/10 p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#665D52]">
              <span className="text-[#A64B35] font-medium">{product.craftName}</span>
              <span aria-hidden="true">·</span>
              <span>{product.district}, Odisha</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 tabular-nums text-[#29251F]">
                <Star className="w-3.5 h-3.5 text-[#C5A15B] fill-[#C5A15B]" />
                {product.rating.toFixed(1)} ({product.reviewCount} demo reviews)
              </span>
            </div>

            <h1 className="font-serif text-3xl sm:text-4xl text-[#29251F] leading-tight">
              {product.name}
            </h1>

            {product.creatorType === 'STUDENT' && (
              <div className="p-3.5 rounded-xl bg-[#1B3B2F]/8 border border-[#1B3B2F]/20 text-xs text-[#1B3B2F] space-y-1">
                <p className="font-semibold">
                  Student Creator · {product.studentCreatorName || product.artisanName}
                  {product.studentCollege ? ` (${product.studentCollege})` : ''}
                </p>
                <p className="text-[#58635D]">
                  <strong>0% Platform Commission:</strong> 100% of the listed ₹{product.price.toLocaleString('en-IN')} price goes directly to the student creator. Payment processing and delivery charges apply separately.
                </p>
              </div>
            )}

            <div className="flex items-baseline gap-3 pt-1">
              <span className="font-mono text-2xl font-medium tabular-nums text-[#1C2420]">
                ₹{product.price.toLocaleString('en-IN')}
              </span>
              <span className="text-xs text-[#1B3B2F] font-medium">
                {product.stock > 0 ? `In Stock (${product.stock} demo units)` : 'Out of Stock'}
              </span>
            </div>
          </div>

          <p className="text-sm text-[#58635D] leading-relaxed">{product.description}</p>

          {/* Real Assigned Artisan Attribution Strip */}
          {product.creatorType !== 'STUDENT' && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/10 text-xs">
              <span className="text-[#665D52]">
                Crafted by:{' '}
                <strong className="text-[#29251F] font-semibold">
                  {artisan
                    ? `${cleanArtisanName}${
                        artisan.studioName && artisan.studioName.toLowerCase() !== cleanArtisanName.toLowerCase()
                          ? ` · ${artisan.studioName}`
                          : ''
                      }`
                    : 'Artisan studio assignment pending'}
                </strong>
              </span>
              {artisan && (
                <span className="text-[10px] uppercase tracking-wider font-medium px-2 py-0.5 rounded bg-[#1B3B2F]/10 text-[#1B3B2F]">
                  {artisan.isDemo ? 'Demo Collective' : 'Verified Artisan'}
                </span>
              )}
            </div>
          )}

          {/* Multilingual Voice Guide ("Listen to this Craft") */}
          <ListenToCraftPlayer
            targetType="product"
            targetId={product.id}
            itemName={product.name}
            artisanLabel={displayedArtisanLabel || 'Unassigned'}
            contentUpdatedAt={product.contentUpdatedAt}
            compact
          />

          {/* Selectors */}
          <div className="space-y-4 pt-2 border-t border-[#29251F]/10">
            <div>
              <p className="text-xs text-[#665D52] mb-2">
                Colour Palette: <strong className="text-[#29251F]">{selectedColor}</strong>
              </p>
              <div className="flex flex-wrap gap-2">
                {product.availableColors.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setSelectedColor(col)}
                    className={`px-3 py-1.5 text-xs border transition-colors ${
                      selectedColor === col
                        ? 'bg-[#29251F] text-[#FBF8F2] border-[#29251F]'
                        : 'bg-[#F7F1E6] text-[#29251F] border-[#29251F]/20 hover:border-[#A64B35]'
                    }`}
                  >
                    {col}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs text-[#665D52] mb-2">
                Size / Format: <strong className="text-[#29251F]">{selectedSize}</strong>
              </p>
              <div className="flex flex-wrap gap-2">
                {product.availableSizes.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSelectedSize(sz)}
                    className={`px-3 py-1.5 text-xs border transition-colors ${
                      selectedSize === sz
                        ? 'bg-[#29251F] text-[#FBF8F2] border-[#29251F]'
                        : 'bg-[#F7F1E6] text-[#29251F] border-[#29251F]/20 hover:border-[#A64B35]'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-[#665D52]">Quantity:</span>
              <div className="inline-flex items-center border border-[#29251F]/20 bg-[#F7F1E6]">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="px-3 py-1.5 text-sm hover:bg-[#EFE7D8]"
                >
                  −
                </button>
                <span className="px-3 py-1.5 font-mono text-sm tabular-nums">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(product.stock || 10, q + 1))}
                  className="px-3 py-1.5 text-sm hover:bg-[#EFE7D8]"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Attached AI Custom Design Banner (when returning from Customize Studio) */}
          {attachedDesign && (
            <div className="p-4 bg-[#F7F1E6] border border-[#C5A15B]/70 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  {attachedDesign.generatedImageUrl && (
                    <img
                      src={attachedDesign.generatedImageUrl}
                      alt={attachedDesign.name}
                      className="w-16 h-16 object-cover border border-[#29251F]/15 shrink-0 bg-[#EFE7D8]"
                    />
                  )}
                  <div className="space-y-0.5">
                    <p className="text-[11px] uppercase tracking-wider text-[#A64B35] inline-flex items-center gap-1">
                      <Sparkles className="w-3 h-3" /> Attached AI Custom Concept
                    </p>
                    <p className="font-serif text-lg text-[#29251F] leading-snug">{attachedDesign.name}</p>
                    <p className="text-xs text-[#665D52] line-clamp-2">
                      {attachedDesign.designPrompt ||
                        `${attachedDesign.craftInspiration || attachedDesign.artStyle} · ${attachedDesign.colorCombination}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => clearAttachedDesign(product.id)}
                  aria-label="Remove attached design"
                  className="p-1 text-[#665D52] hover:text-[#692C36]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={requestingCustom}
                  onClick={() => void handleRequestAttachedCustomization()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#29251F] text-[#FBF8F2] text-xs font-medium hover:bg-[#692C36] transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  {requestingCustom ? 'Sending to Artisan...' : 'Request Artisan Customization'}
                </button>
                <Link
                  to={`/customize?product=${product.id}${attachedDesign.id ? `&edit=${attachedDesign.id}` : ''}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#29251F]/25 text-xs font-medium text-[#29251F] hover:border-[#A64B35]"
                >
                  Refine in AI Studio
                </Link>
              </div>
            </div>
          )}

          {/* Primary Actions */}
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              disabled={product.stock === 0}
              onClick={() =>
                addToCart({
                  productId: product.id,
                  name: attachedDesign ? `${product.name} — ${attachedDesign.name}` : product.name,
                  price: attachedDesign
                    ? product.price + (attachedDesign.customizationFee || 350)
                    : product.price,
                  image: attachedDesign?.generatedImageUrl || product.images[0],
                  artisanId: product.artisanId,
                  artisanName: product.studentCreatorName || product.artisanName,
                  creatorType: product.creatorType || 'ARTISAN',
                  studentCreatorId: product.studentCreatorId,
                  studentCollege: product.studentCollege,
                  craftName: attachedDesign?.craftInspiration || product.craftName,
                  district: product.district,
                  quantity,
                  selectedColor: attachedDesign ? attachedDesign.colorCombination : selectedColor,
                  selectedSize: attachedDesign ? 'AI Custom Made-to-Order' : selectedSize,
                  customization: attachedDesign
                    ? { ...attachedDesign, baseProductId: product.id }
                    : undefined,
                })
              }
              className="flex-1 min-w-[160px] py-3 px-5 rounded-xl bg-[#1B3B2F] text-[#FFFFFF] text-sm font-medium hover:bg-[#163026] transition-colors"
            >
              {attachedDesign ? 'Add Customized Product to Bag' : 'Add to Bag'}
            </button>

            <Link
              to={`/customize?product=${product.id}`}
              className="inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-[#B85A3F] text-[#FFFFFF] text-sm font-medium hover:bg-[#9E4B33] transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="w-4 h-4" />
              {attachedDesign ? 'Edit in AI Studio' : 'Customize in AI Studio'}
            </Link>

            <button
              type="button"
              onClick={() => void toggleWishlist(product.id)}
              aria-label="Toggle wishlist"
              className={`p-3 border transition-colors ${
                isWishlisted
                  ? 'bg-[#692C36] text-[#FBF8F2] border-[#692C36]'
                  : 'border-[#29251F]/25 text-[#29251F] hover:border-[#A64B35]'
              }`}
            >
              <Heart className="w-4 h-4" fill={isWishlisted ? 'currentColor' : 'none'} />
            </button>
          </div>

          {/* Materials & Delivery */}
          <dl className="pt-4 border-t border-[#29251F]/10 space-y-2.5 text-xs">
            <div className="flex justify-between gap-4">
              <dt className="text-[#665D52]">Materials</dt>
              <dd className="text-[#29251F] text-right">{product.materials}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#665D52]">Craftsmanship</dt>
              <dd className="text-[#29251F] text-right">{product.manufacturingDetails}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#665D52] inline-flex items-center gap-1">
                <Truck className="w-3.5 h-3.5" /> Delivery
              </dt>
              <dd className="text-[#29251F] text-right">{product.deliveryEstimate}</dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={() => setEnquiryOpen((v) => !v)}
            className="inline-flex items-center gap-2 text-xs font-medium text-[#692C36] hover:text-[#A64B35]"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Ask the Artisan Studio a Question
          </button>

          {enquiryOpen && (
            <form onSubmit={handleEnquirySubmit} className="p-4 bg-[#F7F1E6] border border-[#29251F]/15 space-y-3">
              <p className="text-xs font-medium text-[#29251F]">Send Enquiry to {product.artisanName}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={enquiryName}
                  onChange={(e) => setEnquiryName(e.target.value)}
                  placeholder="Your Name"
                  className="px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20 text-xs"
                />
                <input
                  type="email"
                  required
                  value={enquiryEmail}
                  onChange={(e) => setEnquiryEmail(e.target.value)}
                  placeholder="Your Email"
                  className="px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20 text-xs"
                />
              </div>
              <textarea
                required
                rows={2}
                value={enquiryMessage}
                onChange={(e) => setEnquiryMessage(e.target.value)}
                placeholder="Ask about custom borders, natural dyes, or bulk festive orders..."
                className="w-full px-3 py-2 bg-[#FBF8F2] border border-[#29251F]/20 text-xs"
              />
              <button
                type="submit"
                disabled={sendingEnquiry}
                className="px-4 py-2 bg-[#29251F] text-[#FBF8F2] text-xs font-medium"
              >
                {sendingEnquiry ? 'Sending...' : 'Send Enquiry'}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* KNOW YOUR CRAFT – ARTISAN & ORIGIN TRANSPARENCY SECTION */}
      <section className="bg-[#FBF8F2] border border-[#29251F]/12 p-7 sm:p-10 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#29251F]/10 pb-6">
          <div className="space-y-1">
            <p className="text-xs uppercase tracking-[0.22em] text-[#A64B35]">
              Know Your Craft · Origin Transparency
            </p>
            <h2 className="font-serif text-3xl text-[#29251F]">
              Cultural Lineage Behind This Creation
            </h2>
          </div>
          {craft && (
            <Link
              to={`/heritage/${craft.id}`}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-sm font-medium hover:bg-[#8A3B28] transition-colors whitespace-nowrap"
            >
              <MapPin className="w-4 h-4" />
              Explore the Origin
            </Link>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-sm">
          <div className="space-y-2">
            <p className="text-xs uppercase tracking-widest text-[#665D52]">Traditional Inspiration</p>
            <h3 className="font-serif text-2xl text-[#29251F]">{product.craftName}</h3>
            <p className="text-[#665D52] leading-relaxed">{product.culturalStory}</p>
            {craft && (
              <p className="text-xs text-[#53634A] pt-1">
                Originating Region: {craft.district}, Odisha (Verified Cultural Heritage)
              </p>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs uppercase tracking-widest text-[#665D52]">How It Is Crafted</p>
            <p className="text-[#29251F] font-medium">{product.materials}</p>
            <p className="text-[#665D52] leading-relaxed">
              {craft?.productionTechniques.slice(0, 2).join(' • ') || product.manufacturingDetails}
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs uppercase tracking-widest text-[#665D52]">
              {product.creatorType === 'STUDENT'
                ? 'Student Creator Studio'
                : artisan
                  ? artisan.isDemo
                    ? 'Artisan Studio (Demo Collective)'
                    : 'Assigned Registered Artisan Studio'
                  : 'Artisan Studio Assignment'}
            </p>
            {product.creatorType === 'STUDENT' ? (
              <>
                <h3 className="font-serif text-2xl text-[#29251F]">
                  {product.studentCreatorName || product.artisanName}
                </h3>
                <p className="text-xs text-[#A64B35]">
                  {product.studentCollege || 'Mayurbhanj Campus Collective'} · {product.district}
                </p>
                <p className="text-[#665D52] leading-relaxed">
                  Independent student maker participating in RUPANTARA’s 0% commission Campus Collective.
                </p>
              </>
            ) : artisan ? (
              <>
                <h3 className="font-serif text-2xl text-[#29251F]">{artisan.studioName}</h3>
                <p className="text-xs text-[#A64B35]">
                  {cleanArtisanName} · {artisan.village}, {artisan.district}
                </p>
                <p className="text-[#665D52] leading-relaxed">
                  {artisan.bio || artisan.story || `Specializing in ${artisan.craftSpecialty} in ${artisan.district}.`}
                </p>
              </>
            ) : (
              <>
                <h3 className="font-serif text-2xl text-[#29251F]">Artisan Assignment Pending</h3>
                <p className="text-xs text-[#A64B35]">{product.district}, Odisha</p>
                <p className="text-[#665D52] leading-relaxed">
                  No individual artisan studio has been assigned to this product record yet. Once assigned by an administrator, their real studio profile will appear here and in the voice guide.
                </p>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Reviews Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-7 space-y-5">
          <h2 className="font-serif text-3xl text-[#29251F]">
            Customer Reviews ({productReviews.length})
          </h2>
          {productReviews.length === 0 ? (
            <p className="text-sm text-[#665D52]">No reviews yet. Be the first to share your thoughts.</p>
          ) : (
            <div className="space-y-4">
              {productReviews.map((rev) => (
                <div key={rev.id} className="bg-[#FBF8F2] border border-[#29251F]/10 p-5 space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#665D52]">
                    <span className="font-semibold text-[#29251F]">{rev.authorName}</span>
                    <span className="font-mono tabular-nums text-[#A64B35]">{rev.rating} / 5</span>
                  </div>
                  <p className="text-sm text-[#665D52] leading-relaxed">{rev.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-[#FBF8F2] border border-[#29251F]/10 p-6 space-y-4 h-fit">
          <h3 className="font-serif text-2xl text-[#29251F]">Write a Review</h3>
          <form onSubmit={handleReviewSubmit} className="space-y-3">
            <label className="block space-y-1">
              <span className="text-xs text-[#665D52]">Rating</span>
              <select
                value={reviewRating}
                onChange={(e) => setReviewRating(Number(e.target.value))}
                className="w-full px-3 py-2 bg-[#F7F1E6] border border-[#29251F]/20 text-sm"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} Stars
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#665D52]">Your Experience</span>
              <textarea
                required
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share your thoughts on craftsmanship, fabric, or motif detail..."
                className="w-full px-3 py-2 bg-[#F7F1E6] border border-[#29251F]/20 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={submittingReview}
              className="w-full py-2.5 bg-[#29251F] text-[#FBF8F2] text-sm font-medium hover:bg-[#692C36] transition-colors"
            >
              {submittingReview ? 'Submitting...' : 'Submit Review'}
            </button>
          </form>
        </div>
      </section>

      {/* Related Creations */}
      {related.length > 0 && (
        <section className="space-y-6 border-t border-[#29251F]/12 pt-10">
          <h2 className="font-serif text-3xl text-[#29251F]">Related Handcrafted Creations</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
