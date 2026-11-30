import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, MapPin, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ListenToCraftPlayer } from '../components/ListenToCraftPlayer';
import { MediaGallery } from '../components/MediaGallery';
import { MotifSvg } from '../components/MotifSvg';
import { ProductCard } from '../components/ProductCard';
import { SafeImage } from '../components/SafeImage';

export function CraftDetailPage() {
  const { craftId } = useParams();
  const { crafts, motifs, products, artisans } = useApp();

  const craft = crafts.find((c) => c.id === craftId) || crafts[0];
  const craftMotifs = motifs.filter((m) => m.craftId === craft.id);
  const relatedProducts = products.filter((p) => p.craftId === craft.id);
  const relatedArtisans = artisans.filter((a) => a.craftId === craft.id);
  const craftArtisanLabel =
    relatedArtisans.length > 0
      ? relatedArtisans
          .map((a) => a.name.replace(/\s*\(Demo\)\s*/gi, '').trim())
          .slice(0, 2)
          .join(', ')
      : 'Unassigned';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-14">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          to="/heritage"
          className="inline-flex items-center gap-2 text-sm text-[#665D52] hover:text-[#A64B35]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Explore Heritage
        </Link>
        {craft.passportId && (
          <Link
            to={`/passport/${craft.passportId}`}
            className="text-xs uppercase tracking-widest text-[#692C36] hover:text-[#A64B35]"
          >
            View Heritage Passport Record →
          </Link>
        )}
      </div>

      {/* Museum Editorial Hero */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#665D52]">
              <span className="inline-flex items-center gap-1 text-[#A64B35] font-medium">
                <MapPin className="w-3.5 h-3.5" />
                {craft.district}, Odisha
              </span>
              <span aria-hidden="true">·</span>
              <span>{craft.craftType}</span>
              <span aria-hidden="true">·</span>
              <span>{craft.artCategory}</span>
            </div>

            <h1 className="font-serif text-4xl sm:text-5xl text-[#29251F] leading-tight">
              {craft.name}
            </h1>
            <p className="font-serif text-xl italic text-[#692C36]">{craft.subtitle}</p>
            <p className="text-base text-[#29251F]/85 leading-relaxed">{craft.summary}</p>
          </div>

          <div className="bg-[#FBF8F2] border border-[#29251F]/12 p-4 flex items-start gap-3 text-xs text-[#665D52]">
            <ShieldCheck className="w-4 h-4 text-[#53634A] shrink-0 mt-0.5" />
            <p className="leading-relaxed">{craft.verifiedNote}</p>
          </div>
        </div>

        <div className="lg:col-span-6">
          <MediaGallery
            title={craft.name}
            aspectClass="aspect-[4/3] min-h-[300px]"
            images={
              craft.imageGallery && craft.imageGallery.length > 0
                ? craft.imageGallery
                : (craft.images && craft.images.length > 0 ? craft.images : [craft.image]).map(
                    (url, idx) => ({
                      id: `${craft.id}-img-${idx}`,
                      url,
                      alt: idx === 0 ? craft.imageAlt || craft.name : `${craft.name} photo ${idx + 1}`,
                      isPrimary: idx === 0,
                    })
                  )
            }
          />
        </div>
      </div>

      {/* Multilingual Voice Guide ("Listen to this Craft") */}
      <ListenToCraftPlayer
        targetType="craft"
        targetId={craft.id}
        itemName={craft.name}
        artisanLabel={craftArtisanLabel}
        contentUpdatedAt={craft.contentUpdatedAt}
      />

      {/* Museum Accession Metadata Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 border-t border-[#29251F]/12 pt-10">
        <div className="lg:col-span-7 space-y-8">
          <section className="space-y-3">
            <h2 className="font-serif text-2xl sm:text-3xl text-[#29251F]">
              Historical Background
            </h2>
            <p className="text-sm sm:text-base text-[#665D52] leading-relaxed">
              {craft.historicalBackground}
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-2xl sm:text-3xl text-[#29251F]">
              Cultural Significance & Community Context
            </h2>
            <p className="text-sm sm:text-base text-[#665D52] leading-relaxed">
              {craft.culturalSignificance}
            </p>
            <p className="text-sm text-[#29251F] bg-[#EFE7D8]/70 p-4 border border-[#29251F]/10">
              <strong className="font-medium">Community Context: </strong>
              {craft.communityContext}
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="font-serif text-2xl sm:text-3xl text-[#29251F]">
              From Walls to Wardrobes: Contemporary Application
            </h2>
            <p className="text-sm sm:text-base text-[#665D52] leading-relaxed">
              {craft.contemporaryApplication}
            </p>
            <div className="pt-2">
              <Link
                to="/customize"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-sm font-medium hover:bg-[#8A3B28] transition-colors"
              >
                Customize with {craft.name.split(' ')[0]} Motifs
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </section>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="bg-[#FBF8F2] border border-[#29251F]/10 p-6 space-y-4">
            <h3 className="font-serif text-2xl text-[#29251F]">Materials Used</h3>
            <ul className="space-y-2 text-sm text-[#665D52]">
              {craft.materialsUsed.map((mat) => (
                <li key={mat} className="pb-2 border-b border-[#29251F]/8 last:border-0 last:pb-0">
                  {mat}
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-[#FBF8F2] border border-[#29251F]/10 p-6 space-y-4">
            <h3 className="font-serif text-2xl text-[#29251F]">Production Techniques</h3>
            <ol className="space-y-2.5 text-sm text-[#665D52] list-decimal list-inside">
              {craft.productionTechniques.map((step) => (
                <li key={step} className="leading-relaxed">
                  {step}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      {/* Traditional Motifs Section */}
      {craftMotifs.length > 0 && (
        <section className="space-y-6 border-t border-[#29251F]/12 pt-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#A64B35]">
                Traditional Motifs &amp; Patterns
              </p>
              <h2 className="font-serif text-3xl text-[#29251F]">
                Iconography &amp; Respectful Modern Use
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {craftMotifs.map((motif) => (
              <div
                key={motif.id}
                className="bg-[#FBF8F2] border border-[#29251F]/10 p-6 flex flex-col sm:flex-row gap-5"
              >
                <div className="sm:w-28 shrink-0 bg-[#F7F1E6] border border-[#29251F]/10 flex items-center justify-center p-3">
                  <MotifSvg svgKey={motif.svgKey} className="w-20 h-20" />
                </div>
                <div className="space-y-2">
                  <p className="text-xs text-[#A64B35]">
                    {motif.localName} · {motif.originDistrict}
                  </p>
                  <h3 className="font-serif text-2xl text-[#29251F]">{motif.name}</h3>
                  <p className="text-sm text-[#665D52]">{motif.meaning}</p>
                  <p className="text-xs text-[#665D52] leading-relaxed">{motif.culturalContext}</p>
                  <p className="text-xs text-[#53634A] pt-1">{motif.respectfulUseNote}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Artisan Representation (Real Registered Studios & Demo Collectives) */}
      {relatedArtisans.length > 0 && (
        <section className="space-y-5 border-t border-[#29251F]/12 pt-10">
          <p className="text-xs uppercase tracking-[0.2em] text-[#A64B35]">
            Artisans Practicing {craft.name} on RUPANTARA
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {relatedArtisans.map((artisan) => (
              <div
                key={artisan.id}
                className="bg-[#FBF8F2] border border-[#29251F]/10 p-6 flex flex-col sm:flex-row gap-5"
              >
                <div className="w-24 h-24 shrink-0 overflow-hidden bg-[#EFE7D8]">
                  <SafeImage
                    src={artisan.image}
                    alt={artisan.studioName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-serif text-2xl text-[#29251F]">{artisan.studioName}</h3>
                    <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-[#1B3B2F]/10 text-[#1B3B2F] font-medium">
                      {artisan.isDemo ? 'Demo Collective' : 'Registered Studio'}
                    </span>
                  </div>
                  <p className="text-xs text-[#A64B35]">
                    {artisan.name.replace(/\s*\(Demo\)\s*/gi, '').trim()} · {artisan.village}, {artisan.district}
                  </p>
                  <p className="text-sm text-[#665D52] leading-relaxed">{artisan.bio}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Related Marketplace Products */}
      <section className="space-y-6 border-t border-[#29251F]/12 pt-10">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#A64B35]">
              Related Marketplace Creations
            </p>
            <h2 className="font-serif text-3xl text-[#29251F]">
              Shop Creations Inspired by {craft.name}
            </h2>
          </div>
          <Link to="/marketplace" className="text-sm font-medium text-[#692C36] hover:text-[#A64B35]">
            All Products →
          </Link>
        </div>

        {relatedProducts.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {relatedProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="bg-[#FBF8F2] border border-[#29251F]/10 p-8 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-sm text-[#665D52]">
              Explore KalaMorph to customize {craft.name} patterns onto a contemporary garment or home accent.
            </p>
            <Link
              to="/customize"
              className="px-5 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-sm font-medium whitespace-nowrap"
            >
              Customize Now
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
