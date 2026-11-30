import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Images, MapPin, Search, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { IMAGES } from '../data/seedData';
import { OdishaCraftMap } from '../components/OdishaCraftMap';
import { SafeImage } from '../components/SafeImage';

export function ExploreHeritagePage() {
  const { crafts, artisans } = useApp();
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [query, setQuery] = useState('');

  const categories = ['All', ...Array.from(new Set(crafts.map((c) => c.artCategory)))];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return crafts.filter((c) => {
      if (selectedCategory !== 'All' && c.artCategory !== selectedCategory) return false;
      if (q) {
        const hay = `${c.name} ${c.district} ${c.material} ${c.summary} ${c.subtitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [crafts, selectedCategory, query]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-16">
      {/* Page Intro */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
            Explore Mayurbhanj Handicrafts · Odisha, India
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl text-[#1C2420] leading-tight">
            Twelve Living Crafts of Mayurbhanj
          </h1>
          <p className="text-sm sm:text-base text-[#58635D] leading-relaxed">
            Discover Mayurbhanj’s remarkable craft landscape — from Gohaldihi Sabai grass weaving and Kuliana lost-wax Dhokra brass to Kesana &amp; Khiching stone carving, wild Tassar silk, Sal leaf eco-tableware, and Baripada’s Mayurbhanj Chhau heritage.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-[#58635D] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Sabai, Dhokra, Khiching, Chhau..."
            className="w-full pl-10 pr-4 py-2.5 bg-[#FFFFFF] border border-[#1B3B2F]/20 text-sm text-[#1C2420] focus:outline-none focus:border-[#1B3B2F]"
          />
        </div>
      </div>

      {/* Interactive Geographical Craft Discovery Map (Leaflet + OpenStreetMap) */}
      <OdishaCraftMap crafts={crafts} artisans={artisans} />

      {/* Category Filter Tabs */}
      <div className="space-y-8">
        <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-[#1B3B2F]/12">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                selectedCategory === cat
                  ? 'bg-[#1B3B2F] text-[#F8F7F4]'
                  : 'bg-[#FFFFFF] text-[#58635D] border border-[#1B3B2F]/14 hover:text-[#1B3B2F]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* 12 Mayurbhanj Crafts Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
          {filtered.map((craft) => (
            <article
              key={craft.id}
              className="group bg-[#FFFFFF] border border-[#1B3B2F]/12 overflow-hidden flex flex-col justify-between hover:border-[#1B3B2F]/40 transition-all"
            >
              <div>
                <Link to={`/heritage/${craft.id}`} className="relative block aspect-[4/3] bg-[#F1EFEA] overflow-hidden">
                  <SafeImage
                    src={craft.image}
                    alt={craft.imageAlt || craft.name}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  {(craft.images?.length || craft.imageGallery?.length || 1) > 1 && (
                    <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-0.5 bg-[#10231C]/82 text-[#F8F7F4] text-[10px] font-medium backdrop-blur-xs">
                      <Images className="w-3 h-3 text-[#C8A253]" />
                      <span>{craft.imageGallery?.length || craft.images?.length} photos</span>
                    </span>
                  )}
                </Link>
                <div className="p-6 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 text-[#B85A3F] font-semibold">
                      <MapPin className="w-3.5 h-3.5" />
                      {craft.district}
                    </span>
                    <span className="text-[#58635D]">{craft.artCategory}</span>
                  </div>
                  <Link to={`/heritage/${craft.id}`}>
                    <h2 className="font-serif text-2xl text-[#1C2420] group-hover:text-[#1B3B2F] transition-colors">
                      {craft.name}
                    </h2>
                  </Link>
                  <p className="text-xs font-medium text-[#1B3B2F]">{craft.subtitle}</p>
                  <p className="text-sm text-[#58635D] leading-relaxed line-clamp-3">
                    {craft.summary}
                  </p>
                </div>
              </div>

              <div className="px-6 py-4 bg-[#F8F7F4] border-t border-[#1B3B2F]/10 flex items-center justify-between text-xs">
                <Link
                  to={`/heritage/${craft.id}`}
                  className="font-semibold text-[#1B3B2F] hover:text-[#B85A3F] inline-flex items-center gap-1"
                >
                  <span>Read Craft Heritage</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to={`/marketplace?craft=${craft.id}`}
                  className="text-[#58635D] hover:text-[#1B3B2F] font-medium"
                >
                  Shop Pieces
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* DEDICATED CULTURAL DISCOVERY: MAYURBHANJ CULTURE, TRIBAL PATTERNS & MAYURBHANJ CHHAU */}
      <section className="bg-[#163026] text-[#F8F7F4] border border-[#C8A253]/30 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-5 min-h-[280px]">
          <SafeImage
            src={IMAGES.mayurbhanjChhau}
            alt="Mayurbhanj Chhau performing heritage and cultural motifs"
            className="w-full h-full object-cover"
          />
        </div>
        <div className="lg:col-span-7 p-8 sm:p-12 space-y-5 flex flex-col justify-center">
          <p className="text-xs uppercase tracking-[0.22em] text-[#C8A253] font-semibold">
            Mayurbhanj Cultural Heritage Spotlight
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl text-[#F8F7F4] leading-tight">
            Tribal Artistic Heritage &amp; Mayurbhanj Chhau
          </h2>
          <p className="text-sm sm:text-base text-[#D3DDD8] leading-relaxed">
            Mayurbhanj is celebrated for its expressive tribal wall patterns, nature-inspired geometric craft traditions, and Baripada’s iconic maskless <strong className="text-[#F8F7F4]">Mayurbhanj Chhau</strong> (inscribed on UNESCO’s Intangible Cultural Heritage list in 2010). Across RUPANTARA, these documented visual rhythms inspire modern handloom drapes, framed folk art, accessories, home decor, and custom AI-generated concepts — always honoring cultural origins transparently.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              to="/customize?prompt=Create%20a%20photorealistic%20contemporary%20handloom%20Tassar%20dupatta%20inspired%20by%20Mayurbhanj%20Chhau%20rhythmic%20borders%20in%20deep%20forest%20green%2C%20muted%20terracotta%2C%20and%20warm%20gold"
              className="inline-flex items-center gap-2 px-5 py-3 bg-[#C8A253] text-[#132A21] text-sm font-semibold hover:bg-[#D7B66F] transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              <span>Design with Chhau Motifs in KalaMorph</span>
            </Link>
            <Link
              to="/craftloop"
              className="inline-flex items-center gap-2 px-5 py-3 border border-[#F8F7F4]/30 text-[#F8F7F4] text-sm font-medium hover:bg-[#F8F7F4]/10 transition-colors"
            >
              <span>Explore CraftLoop Sustainability</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
