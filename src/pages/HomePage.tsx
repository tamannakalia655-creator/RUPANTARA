import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Compass,
  GraduationCap,
  MapPin,
  Percent,
  ShoppingBag,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { IMAGES, STUDENT_COLLECTION_POLICY } from '../data/seedData';
import { ProductCard } from '../components/ProductCard';
import { SafeImage } from '../components/SafeImage';

export function HomePage() {
  const { crafts, products, artisans, studentProfiles } = useApp();

  const featuredCrafts = crafts.slice(0, 4);
  const studentProducts = products.filter((p) => p.creatorType === 'STUDENT').slice(0, 3);
  const trendingProducts = [
    ...products.filter((p) => p.creatorType !== 'STUDENT' && p.featured).slice(0, 4),
    ...products.filter((p) => p.creatorType === 'STUDENT').slice(0, 2),
  ].slice(0, 6);

  return (
    <div className="space-y-20 pb-12">
      {/* HERO SECTION: MAYURBHANJ IDENTITY */}
      <section className="bg-[#163026] text-[#F8F7F4] border-b border-[#C8A253]/25 overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.24em] text-[#C8A253] font-medium">
              <MapPin className="w-3.5 h-3.5" />
              <span>Mayurbhanj, Odisha · Living Craft &amp; AI Studio</span>
            </div>

            <div className="space-y-3">
              <h1 className="font-serif text-5xl sm:text-6xl lg:text-7xl font-medium tracking-[0.06em] leading-[1.02] text-[#F8F7F4]">
                RUPANTARA
              </h1>
              <p className="font-serif text-2xl sm:text-3xl italic text-[#E9C9B8] leading-snug">
                Crafted in Mayurbhanj. Reimagined for the World.
              </p>
            </div>

            <p className="text-base text-[#D3DDD8] leading-relaxed max-w-xl">
              Discover the untold creativity of Mayurbhanj, where traditional craftsmanship meets modern imagination.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                to="/heritage"
                className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#C8A253] text-[#132A21] text-sm font-semibold hover:bg-[#D7B66F] transition-colors"
              >
                <Compass className="w-4 h-4" />
                <span>Explore Crafts</span>
              </Link>
              <Link
                to="/marketplace"
                className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#B85A3F] text-[#FFFFFF] text-sm font-medium hover:bg-[#97462F] transition-colors"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Shop Collection</span>
              </Link>
              <Link
                to="/customize"
                className="inline-flex items-center gap-2 px-6 py-3.5 border border-[#F8F7F4]/30 text-[#F8F7F4] text-sm font-medium hover:bg-[#F8F7F4]/10 transition-colors"
              >
                <Sparkles className="w-4 h-4 text-[#C8A253]" />
                <span>Try AI Studio</span>
              </Link>
            </div>

            {/* Verified Mayurbhanj Craft Cluster Strip */}
            <div className="pt-5 border-t border-[#F8F7F4]/12 grid grid-cols-3 gap-4 text-xs">
              <div>
                <p className="font-serif text-2xl text-[#C8A253] tabular-nums">{crafts.length}</p>
                <p className="text-[#B8C6BF]">Mayurbhanj Craft Forms</p>
              </div>
              <div>
                <p className="font-serif text-2xl text-[#C8A253] tabular-nums">0%</p>
                <p className="text-[#B8C6BF]">Student Commission</p>
              </div>
              <div>
                <p className="font-serif text-2xl text-[#C8A253]">Gohaldihi · Kuliana</p>
                <p className="text-[#B8C6BF]">Khiching · Kesana · Baripada</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative bg-[#1B3B2F] p-2.5 sm:p-3.5 border border-[#C8A253]/40 shadow-2xl">
              <div className="aspect-[16/10] overflow-hidden bg-[#132A21]">
                <SafeImage
                  src={IMAGES.hero}
                  alt="Authentic Mayurbhanj Sabai grass basket, Kuliana Dhokra brass figurine, wild Tassar silk textile, and earthen pottery"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="pt-3 px-1 flex flex-wrap items-center justify-between gap-2 text-xs text-[#D3DDD8]">
                <span>Sabai Grass · Dhokra Brass · Wild Tassar · Terracotta</span>
                <span className="text-[#C8A253]">Handcrafted in Mayurbhanj</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 1: FEATURED MAYURBHANJ CRAFTS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
              01 · Signature Living Traditions
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#1C2420]">
              Featured Mayurbhanj Crafts
            </h2>
          </div>
          <Link
            to="/heritage"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1B3B2F] hover:text-[#B85A3F] transition-colors"
          >
            <span>Explore all {crafts.length} crafts</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {featuredCrafts.map((craft) => (
            <Link
              key={craft.id}
              to={`/heritage/${craft.id}`}
              className="group bg-[#FFFFFF] border border-[#1B3B2F]/12 overflow-hidden flex flex-col hover:border-[#1B3B2F]/40 transition-all"
            >
              <div className="aspect-[4/3] bg-[#F1EFEA] overflow-hidden">
                <SafeImage
                  src={craft.image}
                  alt={craft.name}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#B85A3F] font-semibold">
                    {craft.district}
                  </p>
                  <h3 className="font-serif text-2xl text-[#1C2420] group-hover:text-[#1B3B2F] transition-colors">
                    {craft.name}
                  </h3>
                  <p className="text-xs text-[#58635D] leading-relaxed line-clamp-3">
                    {craft.summary}
                  </p>
                </div>
                <span className="text-xs font-medium text-[#1B3B2F] inline-flex items-center gap-1 pt-2 border-t border-[#1B3B2F]/10">
                  Discover Craft Origin <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* SECTION 2: EXPLORE BY CRAFT CATEGORY (ALL 12 MAYURBHANJ CRAFTS) */}
      <section className="bg-[#F1EFEA] border-y border-[#1B3B2F]/10 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
                02 · Twelve Documented Craft Forms
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl text-[#1C2420]">
                Explore by Craft Category
              </h2>
            </div>
            <p className="text-xs text-[#58635D] max-w-md">
              From Gohaldihi Sabai baskets and Kuliana Dhokra brass to Kesana &amp; Khiching stonework, wild Tassar silk, Sal leaf tableware, and lacquered folk toys.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {crafts.map((craft) => (
              <Link
                key={craft.id}
                to={`/marketplace?craft=${craft.id}`}
                className="group bg-[#FFFFFF] border border-[#1B3B2F]/12 p-3.5 flex items-center gap-3.5 hover:border-[#1B3B2F] transition-colors"
              >
                <div className="w-16 h-16 shrink-0 bg-[#F8F7F4] overflow-hidden">
                  <SafeImage
                    src={craft.image}
                    alt={craft.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="min-w-0">
                  <h3 className="font-serif text-lg text-[#1C2420] leading-tight group-hover:text-[#1B3B2F] truncate">
                    {craft.name}
                  </h3>
                  <p className="text-[11px] text-[#58635D] truncate mt-0.5">{craft.district}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 3: MEET OUR ARTISANS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
              03 · Verified Mayurbhanj Craft Clusters
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#1C2420]">
              Meet Our Artisans
            </h2>
          </div>
          <p className="text-xs text-[#58635D] max-w-md">
            Representative studio collectives grounded in Mayurbhanj’s verified craft locations (clearly marked as demonstration profiles).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {artisans.slice(0, 4).map((artisan) => (
            <article
              key={artisan.id}
              className="bg-[#FFFFFF] border border-[#1B3B2F]/12 overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="aspect-[4/3] bg-[#F1EFEA] overflow-hidden">
                  <SafeImage
                    src={artisan.image}
                    alt={artisan.studioName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 space-y-2">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#B85A3F] font-semibold flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    <span>
                      {artisan.village}, {artisan.district}
                    </span>
                  </p>
                  <h3 className="font-serif text-xl text-[#1C2420] leading-snug">
                    {artisan.studioName}
                  </h3>
                  <p className="text-xs font-medium text-[#1B3B2F]">{artisan.craftSpecialty}</p>
                  <p className="text-xs text-[#58635D] leading-relaxed line-clamp-3">
                    {artisan.story}
                  </p>
                </div>
              </div>
              <div className="px-5 py-3 bg-[#F8F7F4] border-t border-[#1B3B2F]/10 flex items-center justify-between text-xs">
                <span className="text-[#58635D]">Demo Collective</span>
                <Link
                  to={`/marketplace?craft=${artisan.craftId}`}
                  className="text-[#1B3B2F] font-medium hover:text-[#B85A3F]"
                >
                  View Works →
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* SECTION 4: RUPANTARA CAMPUS COLLECTIVE (0% COMMISSION STUDENT COLLECTION) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-[#1B3B2F] text-[#F8F7F4] border border-[#C8A253]/35 p-6 sm:p-10 lg:p-12 space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.22em] text-[#C8A253] font-semibold">
                <GraduationCap className="w-4 h-4" />
                <span>04 · Rupantara Campus Collective</span>
              </div>
              <h2 className="font-serif text-3xl sm:text-5xl text-[#F8F7F4] leading-tight">
                Hidden Campus Creativity. A World of Possibilities.
              </h2>
              <p className="text-sm sm:text-base text-[#D3DDD8] leading-relaxed max-w-2xl">
                Our dedicated marketplace empowering college student creators across Mayurbhanj. With{' '}
                <strong className="text-[#C8A253]">₹0 listing fees and 0% platform commission</strong>
                , students retain 100% of their listed selling price on every handmade piece.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/student-collection"
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#C8A253] text-[#132A21] text-sm font-semibold hover:bg-[#D7B66F] transition-colors"
                >
                  <span>Explore Student Collection</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <span className="inline-flex items-center gap-1.5 text-xs text-[#E9C9B8]">
                  <Percent className="w-3.5 h-3.5 text-[#C8A253]" />
                  <span>{STUDENT_COLLECTION_POLICY.headline}</span>
                </span>
              </div>
            </div>

            <div className="lg:col-span-5 grid grid-cols-3 gap-3 text-center">
              <div className="bg-[#132A21] border border-[#C8A253]/25 p-4">
                <p className="font-serif text-3xl text-[#C8A253] tabular-nums">0%</p>
                <p className="text-[11px] text-[#CFD9D4] mt-1">Platform Commission</p>
              </div>
              <div className="bg-[#132A21] border border-[#C8A253]/25 p-4">
                <p className="font-serif text-3xl text-[#C8A253] tabular-nums">100%</p>
                <p className="text-[11px] text-[#CFD9D4] mt-1">Price to Student</p>
              </div>
              <div className="bg-[#132A21] border border-[#C8A253]/25 p-4">
                <p className="font-serif text-3xl text-[#C8A253] tabular-nums">
                  {studentProfiles.length}+
                </p>
                <p className="text-[11px] text-[#CFD9D4] mt-1">Campus Creators</p>
              </div>
            </div>
          </div>

          {studentProducts.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2">
              {studentProducts.map((sp) => (
                <Link
                  key={sp.id}
                  to={`/product/${sp.id}`}
                  className="bg-[#FFFFFF] text-[#1C2420] border border-[#C8A253]/30 overflow-hidden flex items-center gap-4 p-3 hover:border-[#C8A253] transition-colors"
                >
                  <div className="w-20 h-20 shrink-0 bg-[#F1EFEA] overflow-hidden">
                    <SafeImage
                      src={sp.images[0]}
                      alt={sp.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <span className="text-[10px] uppercase tracking-wider text-[#B85A3F] font-semibold">
                      Student Creator
                    </span>
                    <h3 className="font-serif text-lg leading-tight line-clamp-1">{sp.name}</h3>
                    <p className="text-[11px] text-[#58635D] truncate">{sp.studentCollege}</p>
                    <p className="text-sm font-semibold text-[#1B3B2F] tabular-nums">
                      ₹{sp.price.toLocaleString('en-IN')}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SECTION 5: DISCOVER THE STORIES BEHIND THE CRAFTS (INCLUDING MAYURBHANJ CHHAU) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-[#FFFFFF] border border-[#1B3B2F]/14 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          <div className="lg:col-span-5 bg-[#F1EFEA] min-h-[280px]">
            <SafeImage
              src={IMAGES.mayurbhanjChhau}
              alt="Mayurbhanj Chhau heritage textiles, tribal visual motifs, and craft rhythms"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-center space-y-5">
            <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
              05 · Discover the Stories Behind the Crafts
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#1C2420] leading-tight">
              Mayurbhanj Heritage, Tribal Patterns &amp; Mayurbhanj Chhau
            </h2>
            <p className="text-sm sm:text-base text-[#58635D] leading-relaxed">
              From Baripada’s UNESCO-recognized maskless <strong className="text-[#1C2420]">Mayurbhanj Chhau</strong> tradition and rhythmic Dhamsa percussion to Santal &amp; Bathudi geometric wall borders and forest Sal-leaf wisdom, Mayurbhanj’s visual language naturally inspires modern fashion, accessories, interior accents, and respectful AI-assisted customization.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
              <div className="p-3 bg-[#F8F7F4] border border-[#1B3B2F]/10">
                <p className="font-semibold text-[#1B3B2F]">Mayurbhanj Chhau</p>
                <p className="text-[#58635D] mt-0.5">Kinetic motifs &amp; festive borders from Baripada</p>
              </div>
              <div className="p-3 bg-[#F8F7F4] border border-[#1B3B2F]/10">
                <p className="font-semibold text-[#1B3B2F]">Tribal Geometry</p>
                <p className="text-[#58635D] mt-0.5">Woodland leaf &amp; rhythmic chevron bands</p>
              </div>
              <div className="p-3 bg-[#F8F7F4] border border-[#1B3B2F]/10">
                <p className="font-semibold text-[#1B3B2F]">Living Craft Clusters</p>
                <p className="text-[#58635D] mt-0.5">Gohaldihi, Kuliana, Kesana &amp; Khiching</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/heritage"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1B3B2F] text-[#F8F7F4] text-sm font-medium hover:bg-[#132A21] transition-colors"
              >
                <span>Read Cultural Stories</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/heritage/traditional-folk-art"
                className="inline-flex items-center gap-2 px-5 py-2.5 border border-[#1B3B2F]/25 text-[#1B3B2F] text-sm font-medium hover:bg-[#F1EFEA] transition-colors"
              >
                <span>Explore Mayurbhanj Chhau</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 6: CUSTOMIZE YOUR OWN CREATION WITH AI */}
      <section className="bg-[#F1EFEA] border-y border-[#1B3B2F]/10 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
              06 · AI Studio &amp; Innovation Lab
            </p>
            <h2 className="font-serif text-3xl sm:text-5xl text-[#1C2420] leading-tight">
              Customize Your Own Creation with AI
            </h2>
            <p className="text-sm sm:text-base text-[#58635D] leading-relaxed">
              Describe your dream Mayurbhanj-inspired Tassar saree, Sabai grass basket, Dhokra brass accent, or terracotta artwork in natural language. KalaMorph generates photorealistic product concepts you can send straight to a Mayurbhanj artisan — alongside CraftLoop for sustainable upcycling and SAATHI for personalized recommendations &amp; craft trends.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                to="/customize"
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#1B3B2F] text-[#F8F7F4] text-sm font-medium hover:bg-[#132A21] transition-colors"
              >
                <Wand2 className="w-4 h-4 text-[#C8A253]" />
                <span>Open KalaMorph AI Studio</span>
              </Link>
              <Link
                to="/craftloop"
                className="inline-flex items-center gap-2 px-6 py-3 border border-[#1B3B2F]/30 bg-[#FFFFFF] text-[#1B3B2F] text-sm font-medium hover:bg-[#1B3B2F] hover:text-[#F8F7F4] transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>Explore CraftLoop</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              {
                title: 'KALA-MORPH Visual Studio',
                desc: 'Describe a Mayurbhanj Tassar saree, Sabai tote, or Dhokra piece to generate real studio visuals and commission a local artisan.',
                to: '/customize?prompt=Create%20a%20photorealistic%20Mayurbhanj%20handwoven%20raw%20Tassar%20silk%20saree%20in%20warm%20ivory%20with%20deep%20forest%20green%20and%20muted%20terracotta%20Mayurbhanj%20Chhau%20geometric%20borders',
              },
              {
                title: 'SAATHI AI & Craft Trends',
                desc: 'Ask SAATHI for curated gifts, outfit styling, trending Mayurbhanj crafts, popular products, and customer preferences.',
                to: '/saathi',
              },
              {
                title: 'CRAFTLOOP Upcycling',
                desc: 'Turn leftover Sabai trimmings, Tassar offcuts, and clay scraps into sustainable new pieces and share community ideas.',
                to: '/craftloop',
              },
              {
                title: 'Verified Kala Passport',
                desc: 'Request a QR-verified Kala Passport after generating your KalaMorph design — issued by the artisan once physically crafted.',
                to: '/customize',
              },
            ].map((card) => (
              <Link
                key={card.title}
                to={card.to}
                className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-5 hover:border-[#B85A3F] transition-colors flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <h3 className="font-serif text-xl text-[#1C2420]">{card.title}</h3>
                  <p className="text-xs text-[#58635D] leading-relaxed">{card.desc}</p>
                </div>
                <span className="text-xs font-medium text-[#B85A3F]">Launch →</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 7: TRENDING HANDMADE PRODUCTS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
              07 · Curated Marketplace Picks
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#1C2420]">
              Trending Handmade Products
            </h2>
          </div>
          <Link
            to="/marketplace"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1B3B2F] hover:text-[#B85A3F] transition-colors"
          >
            <span>Browse Full Shop</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {trendingProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>
    </div>
  );
}
