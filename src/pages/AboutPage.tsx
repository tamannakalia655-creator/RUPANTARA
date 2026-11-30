import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Compass,
  GraduationCap,
  HeartHandshake,
  MapPin,
  Mic,
  Palette,
  Recycle,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { IMAGES } from '../data/seedData';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';

const INNOVATION_MODULES = [
  {
    name: 'SAATHI AI & Craft Trends',
    icon: Sparkles,
    summary:
      'Personal AI shopping, cultural guide & live CraftPulse trend insights (popular crafts, trending items, and buyer interests) in English, Hindi, and Odia.',
    link: '/saathi',
  },
  {
    name: 'KalaMorph',
    icon: Palette,
    summary:
      'Dedicated AI design customization studio generating photorealistic Mayurbhanj craft visuals sent directly to your chosen artisan.',
    link: '/customize',
  },
  {
    name: 'Kala Passport',
    icon: ShieldCheck,
    summary:
      'Scannable QR authenticity records requested after KalaMorph image generation and issued strictly by artisans after physical completion.',
    link: '/customize',
  },
  {
    name: 'CraftLoop',
    icon: Recycle,
    summary:
      'Circular sustainability assistant and community project gallery transforming leftover Sabai strands, clay, textiles, and metal scraps into new creations.',
    link: '/craftloop',
  },
  {
    name: 'Artisan Voice AI (Artisan Portal)',
    icon: Mic,
    summary:
      'Exclusively inside the Artisan Workspace: multilingual speech input and audio briefs translating English, Hindi, and Odia craft notes and buyer briefs.',
    link: '/login',
  },
];

const MAYURBHANJ_CLUSTERS = [
  { craft: 'Sabai Grass Craft', location: 'Gohaldihi, Mayurbhanj' },
  { craft: 'Dhokra Metal Craft', location: 'Kuliana & Kudiakhunta, Mayurbhanj' },
  { craft: 'Stone Carving', location: 'Kesana & Khiching, Mayurbhanj' },
  { craft: 'Mayurbhanj Chhau & Traditional Folk Art', location: 'Baripada, Mayurbhanj' },
  { craft: 'Tassar Textiles, Terracotta & Tribal Jewellery', location: 'Mayurbhanj District Clusters' },
  { craft: 'Cane, Bamboo, Sal Leaf & Lacquered Toys', location: 'Forest & Rural Clusters, Mayurbhanj' },
];

export function AboutPage() {
  const { teamMembers } = useApp();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-16">
      {/* Brand Header */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-6 space-y-5 flex flex-col justify-center">
          <div className="space-y-2">
            <p className="text-xs uppercase tracking-[0.24em] text-[#B85A3F] font-semibold">
              Mayurbhanj, Odisha · Cultural Commerce Platform
            </p>
            <h1 className="font-serif text-5xl sm:text-6xl text-[#1C2420] leading-tight tracking-tight">
              RUPANTARA
            </h1>
            <p className="font-serif text-2xl sm:text-3xl text-[#1B3B2F] italic">
              From Mayurbhanj to the World.
            </p>
          </div>
          <p className="text-base text-[#58635D] leading-relaxed">
            Rupantara is a digital platform dedicated to discovering, preserving and reimagining the artistic heritage of Mayurbhanj — uniting traditional village artisans and emerging college student creators in a transparent cultural marketplace.
          </p>
          <p className="text-sm text-[#58635D] leading-relaxed">
            By pairing verified craft provenance, AI-assisted bespoke customization with committed production deadlines, and dedicated role-specific workspaces, we help living skill thrive in modern wardrobes and homes — beginning deeply in Mayurbhanj with scalable architecture for Odisha-wide growth.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              to="/heritage"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1B3B2F] text-[#F8F7F4] text-xs font-medium hover:bg-[#132A21]"
            >
              Explore Mayurbhanj Crafts <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              to="/help"
              className="px-5 py-2.5 border border-[#1B3B2F]/25 text-xs font-medium text-[#1C2420] hover:border-[#1B3B2F]"
            >
              Visit Help Centre
            </Link>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="h-full min-h-[340px] bg-[#EFECE6] border border-[#1B3B2F]/14 overflow-hidden">
            <SafeImage
              src={IMAGES.artisanStudio}
              alt="Mayurbhanj artisan studio crafting heritage textiles and natural-fibre pieces"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Our Story, Mission & Vision */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-[#1B3B2F]/12 pt-12">
        <div className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-7 space-y-3">
          <p className="font-mono text-xs text-[#B85A3F] font-semibold">01 · OUR STORY</p>
          <h2 className="font-serif text-2xl text-[#1C2420]">Rooted in Living Craft</h2>
          <p className="text-sm text-[#58635D] leading-relaxed">
            Rupantara is a digital platform dedicated to discovering, preserving and reimagining the artistic heritage of Mayurbhanj — from Sabai grass weavers in Gohaldihi and Dhokra casters in Kuliana to stone carvers near Khiching and Chhau heritage artists in Baripada.
          </p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-7 space-y-3">
          <p className="font-mono text-xs text-[#B85A3F] font-semibold">02 · OUR MISSION</p>
          <h2 className="font-serif text-2xl text-[#1C2420]">Dignified Cultural Commerce</h2>
          <p className="text-sm text-[#58635D] leading-relaxed">
            Connect traditional artisans and emerging student creators with buyers through technology, creativity and a sustainable digital marketplace — equipped with multilingual AI tools, clear deadlines, and verified physical Kala Passports.
          </p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-7 space-y-3">
          <p className="font-mono text-xs text-[#B85A3F] font-semibold">03 · OUR VISION</p>
          <h2 className="font-serif text-2xl text-[#1C2420]">Mayurbhanj to the World</h2>
          <p className="text-sm text-[#58635D] leading-relaxed">
            Make the hidden creativity of Mayurbhanj visible to the world — establishing a deeply authentic cluster-first marketplace for Mayurbhanj’s 12 traditional crafts and campus makers, ready to expand responsibly across Odisha.
          </p>
        </div>
      </section>

      {/* Craft Heritage */}
      <section className="bg-[#163026] text-[#F8F7F4] p-8 sm:p-10 border border-[#C8A253]/25 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs uppercase tracking-[0.22em] text-[#C8A253] flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" />
              Mayurbhanj Craft Heritage
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#F8F7F4]">
              Documented Craft Clusters of Mayurbhanj
            </h2>
            <p className="text-sm text-[#CFD9D4]">
              We reference verified Mayurbhanj craft geographies and transparently distinguish sample demonstration studios from field-certified artisan records.
            </p>
          </div>
          <Link
            to="/heritage"
            className="text-xs font-semibold text-[#C8A253] hover:underline whitespace-nowrap"
          >
            View All 12 Crafts →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {MAYURBHANJ_CLUSTERS.map((cluster) => (
            <div
              key={cluster.craft}
              className="p-4 bg-[#1B3B2F] border border-[#C8A253]/25 space-y-1.5"
            >
              <h3 className="font-serif text-xl text-[#F8F7F4]">{cluster.craft}</h3>
              <p className="text-xs text-[#C8A253] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>{cluster.location}</span>
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Innovation — All 7 Platform Tools */}
      <section className="space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
            Human-Centred Craft Innovation
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl text-[#1C2420]">
            Seven Integrated Tools Supporting Craft &amp; Commerce
          </h2>
          <p className="text-sm text-[#58635D]">
            Technology on RUPANTARA assists human craftspeople — it never replaces artisan handwork or fabricates authenticity.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {INNOVATION_MODULES.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link
                key={mod.name}
                to={mod.link}
                className="group bg-[#FFFFFF] border border-[#1B3B2F]/12 hover:border-[#B85A3F] p-6 space-y-3 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 bg-[#1B3B2F]/8 text-[#1B3B2F] flex items-center justify-center">
                    <Icon className="w-4 h-4" />
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#58635D] group-hover:text-[#B85A3F] transition-colors" />
                </div>
                <h3 className="font-serif text-2xl text-[#1C2420]">{mod.name}</h3>
                <p className="text-xs text-[#58635D] leading-relaxed">{mod.summary}</p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Social Impact */}
      <section className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-8 sm:p-10 space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs uppercase tracking-[0.22em] text-[#1B3B2F] font-semibold flex items-center gap-1.5">
            <HeartHandshake className="w-4 h-4 text-[#B85A3F]" />
            Social Impact &amp; Transparency
          </p>
          <h2 className="font-serif text-3xl text-[#1C2420]">
            Built for Artisan Livelihoods &amp; Student Creators
          </h2>
          <p className="text-xs text-[#58635D]">
            These commitments guide RUPANTARA’s platform architecture. We never publish invented impact percentages or unverified sustainability awards.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="p-5 bg-[#F8F7F4] border border-[#1B3B2F]/10 space-y-2">
            <h3 className="font-serif text-xl text-[#1C2420]">Direct Artisan Workspaces</h3>
            <p className="text-xs text-[#58635D] leading-relaxed">
              Dedicated Artisan Portals let studios control their own products, confirm custom feasibility, commit realistic completion deadlines, and verify finished work with QR Kala Passports.
            </p>
          </div>
          <div className="p-5 bg-[#F8F7F4] border border-[#1B3B2F]/10 space-y-2">
            <h3 className="font-serif text-xl text-[#1C2420] flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[#B85A3F]" />
              0% Commission Student Collection
            </h3>
            <p className="text-xs text-[#58635D] leading-relaxed">
              Through Rupantara Campus Collective, student makers across Mayurbhanj list handmade work with ₹0 platform fees and retain 100% of their listed selling price.
            </p>
          </div>
          <div className="p-5 bg-[#F8F7F4] border border-[#1B3B2F]/10 space-y-2">
            <h3 className="font-serif text-xl text-[#1C2420]">Circular Materials &amp; Ethics</h3>
            <p className="text-xs text-[#58635D] leading-relaxed">
              CraftLoop encourages repurposing natural Sabai grass, clay, and handloom offcuts, while Explore Crafts documents Mayurbhanj’s traditional techniques and respectful cultural boundaries.
            </p>
          </div>
        </div>
      </section>

      {/* About Our Team (Dynamically Editable from Admin Portal) */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              About Our Team
            </p>
            <h2 className="font-serif text-3xl text-[#1C2420]">
              The People Stewardship Behind RUPANTARA
            </h2>
          </div>
          <p className="text-xs text-[#58635D]">
            Team profiles can be updated directly by platform administrators via Admin Portal → Settings.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {teamMembers.map((member) => (
            <div
              key={member.id}
              className="bg-[#FFFFFF] border border-[#1B3B2F]/14 p-6 space-y-2.5"
            >
              <p className="text-[11px] uppercase tracking-wider text-[#B85A3F] font-semibold">
                {member.role}
              </p>
              <h3 className="font-serif text-2xl text-[#1C2420]">{member.name}</h3>
              <p className="text-xs text-[#58635D] leading-relaxed">{member.bio}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
