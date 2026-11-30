import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="bg-[#163026] text-[#F8F7F4] border-t border-[#C8A253]/25 mt-20 pb-20 lg:pb-0">
      <div className="saura-border-line w-full opacity-90" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 md:grid-cols-12 gap-10">
        <div className="md:col-span-5 space-y-4">
          <p className="font-serif text-2xl tracking-[0.16em] text-[#F8F7F4]">RUPANTARA</p>
          <p className="text-xs uppercase tracking-[0.2em] text-[#C8A253]">
            Crafted in Mayurbhanj. Reimagined for the World.
          </p>
          <p className="text-sm text-[#CFD9D4] leading-relaxed max-w-md">
            Discover the untold creativity of Mayurbhanj, where traditional craftsmanship meets modern imagination — connecting rural artisan clusters, student makers, and AI-guided design customization.
          </p>
          <p className="text-xs text-[#9BB0A6]">
            Current Marketplace Focus: Mayurbhanj, Odisha · Scalable architecture ready for Odisha-wide craft expansion.
          </p>
        </div>

        <div className="md:col-span-2 space-y-2.5 text-sm">
          <p className="text-xs uppercase tracking-widest text-[#C8A253] mb-3">Navigation</p>
          <Link to="/" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            Home
          </Link>
          <Link to="/heritage" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            Explore Crafts
          </Link>
          <Link to="/customize" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            KalaMorph AI Studio
          </Link>
          <Link to="/student-collection" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            Student Collection
          </Link>
          <Link to="/marketplace" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            Shop &amp; Orders
          </Link>
        </div>

        <div className="md:col-span-2 space-y-2.5 text-sm">
          <p className="text-xs uppercase tracking-widest text-[#C8A253] mb-3">Mayurbhanj Clusters</p>
          <Link to="/heritage/sabai-grass" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            Sabai Grass (Gohaldihi)
          </Link>
          <Link to="/heritage/dhokra-craft" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            Dhokra (Kuliana)
          </Link>
          <Link to="/heritage/stone-carving" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            Stone Carving (Khiching)
          </Link>
          <Link to="/heritage/traditional-folk-art" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            Mayurbhanj Chhau &amp; Folk
          </Link>
          <Link to="/heritage/tassar-textiles" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            Tassar Textiles
          </Link>
        </div>

        <div className="md:col-span-3 space-y-2.5 text-sm">
          <p className="text-xs uppercase tracking-widest text-[#C8A253] mb-3">Transparency &amp; Lab</p>
          <Link to="/student-collection" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            0% Commission Student Policy
          </Link>
          <Link to="/craftloop" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            CraftLoop Sustainability
          </Link>
          <Link to="/about" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            About &amp; Cultural Ethics
          </Link>
          <Link to="/help" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            Help Centre &amp; Support
          </Link>
          <Link to="/login" className="block text-[#DDE5E0] hover:text-[#C8A253] transition-colors">
            Account Sign In
          </Link>
          <p className="text-xs text-[#9BB0A6] pt-2 leading-relaxed">
            Verified craft clusters include Gohaldihi, Kuliana, Kudiakhunta, Kesana, Khiching, and Baripada. Sample studio profiles and listings are transparently labelled demonstration records.
          </p>
        </div>
      </div>

      <div className="border-t border-[#F8F7F4]/12 py-5 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#A5B8AF]">
        <span>© {new Date().getFullYear()} RUPANTARA · Mayurbhanj Cultural Commerce &amp; Campus Collective</span>
        <span>0% Commission for Student Creators · Preserving Living Craft</span>
      </div>
    </footer>
  );
}
