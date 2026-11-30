import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { GraduationCap, Package, RotateCcw, Search, ShoppingBag } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PRODUCT_CATEGORIES } from '../data/seedData';
import { ProductCard } from '../components/ProductCard';

export function MarketplacePage() {
  const { products, crafts, wishlist, cartCount, user, myOrders } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [selectedCategory, setSelectedCategory] = useState<string>(
    searchParams.get('category') || 'All'
  );
  const [selectedCraft, setSelectedCraft] = useState<string>(
    searchParams.get('craft') || 'All'
  );
  const [creatorFilter, setCreatorFilter] = useState<'all' | 'ARTISAN' | 'STUDENT'>('all');
  const [customizableOnly, setCustomizableOnly] = useState(
    searchParams.get('customizable') === 'true'
  );
  const [wishlistOnly, setWishlistOnly] = useState(searchParams.get('wishlist') === 'true');
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'rating'>(
    'featured'
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3) return;
    const timer = setTimeout(() => {
      fetch('/api/analytics/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'search', term: trimmed }),
      }).catch(() => {});
    }, 900);
    return () => clearTimeout(timer);
  }, [query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = products.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (selectedCraft !== 'All' && p.craftId !== selectedCraft) return false;
      if (creatorFilter === 'STUDENT' && p.creatorType !== 'STUDENT') return false;
      if (creatorFilter === 'ARTISAN' && p.creatorType === 'STUDENT') return false;
      if (customizableOnly && !p.customizable) return false;
      if (wishlistOnly && !wishlist.includes(p.id)) return false;
      if (q) {
        const hay = `${p.name} ${p.craftName} ${p.category} ${p.district} ${p.verifiedOriginLocation || ''} ${p.artisanName} ${p.studentCollege || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...base].sort((a, b) => {
      if (sortBy === 'price-asc') return a.price - b.price;
      if (sortBy === 'price-desc') return b.price - a.price;
      if (sortBy === 'rating') return b.rating - a.rating;
      return Number(b.featured) - Number(a.featured);
    });
  }, [
    products,
    query,
    selectedCategory,
    selectedCraft,
    creatorFilter,
    customizableOnly,
    wishlistOnly,
    wishlist,
    sortBy,
  ]);

  function resetAll() {
    setQuery('');
    setSelectedCategory('All');
    setSelectedCraft('All');
    setCreatorFilter('all');
    setCustomizableOnly(false);
    setWishlistOnly(false);
    setSortBy('featured');
    setSearchParams({});
  }

  const ordersPath =
    user?.role === 'STUDENT'
      ? '/dashboard/student'
      : user?.role === 'ARTISAN'
        ? '/dashboard/artisan'
        : user
          ? '/dashboard/buyer'
          : '/login?redirect=/dashboard/buyer';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      {/* Shop Header + Direct Cart & Orders Hub */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
            Mayurbhanj Cultural Marketplace
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl text-[#1C2420]">
            Shop Mayurbhanj Handmade Creations
          </h1>
          <p className="text-sm text-[#58635D]">
            Browse artisan crafts from Gohaldihi, Kuliana, Kesana, Khiching, and Baripada alongside zero-commission student creations. Sample demonstration listings are clearly noted.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/cart"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1B3B2F] text-[#F8F7F4] text-xs font-medium hover:bg-[#132A21] transition-colors"
          >
            <ShoppingBag className="w-4 h-4 text-[#C8A253]" />
            <span>Shopping Cart ({cartCount})</span>
          </Link>
          <Link
            to={ordersPath}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#FFFFFF] border border-[#1B3B2F]/20 text-[#1B3B2F] text-xs font-medium hover:bg-[#F1EFEA] transition-colors"
          >
            <Package className="w-4 h-4 text-[#B85A3F]" />
            <span>My Orders{user ? ` (${myOrders.length})` : ''}</span>
          </Link>
          <Link
            to="/student-collection"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#F1EFEA] border border-[#C8A253]/60 text-[#1B3B2F] text-xs font-medium hover:border-[#1B3B2F] transition-colors"
          >
            <GraduationCap className="w-4 h-4 text-[#B85A3F]" />
            <span>Campus Collective</span>
          </Link>
        </div>
      </div>

      {/* Search + Creator Type Quick Tabs */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="inline-flex bg-[#FFFFFF] border border-[#1B3B2F]/14 p-1">
          {[
            { id: 'all', label: 'All Creations' },
            { id: 'ARTISAN', label: 'Mayurbhanj Artisans' },
            { id: 'STUDENT', label: 'Student Collection (0% Fee)' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setCreatorFilter(opt.id as typeof creatorFilter)}
              className={`px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                creatorFilter === opt.id
                  ? 'bg-[#1B3B2F] text-[#F8F7F4]'
                  : 'text-[#58635D] hover:text-[#1C2420]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-[#58635D] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Sabai, Dhokra, Tassar, Khiching..."
            className="w-full pl-10 pr-4 py-2.5 bg-[#FFFFFF] border border-[#1B3B2F]/20 text-sm text-[#1C2420] focus:outline-none focus:border-[#1B3B2F]"
          />
        </div>
      </div>

      {/* Category Filter Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-[#1B3B2F]/12">
        {['All', ...PRODUCT_CATEGORIES].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              selectedCategory === cat
                ? 'bg-[#1B3B2F] text-[#F8F7F4]'
                : 'bg-[#FFFFFF] text-[#58635D] border border-[#1B3B2F]/12 hover:text-[#1B3B2F]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Secondary Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#FFFFFF] border border-[#1B3B2F]/12 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-2">
            <span className="text-[#58635D]">Craft:</span>
            <select
              value={selectedCraft}
              onChange={(e) => setSelectedCraft(e.target.value)}
              className="px-2.5 py-1.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-[#1C2420]"
            >
              <option value="All">All Mayurbhanj Crafts</option>
              {crafts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer text-[#1C2420]">
            <input
              type="checkbox"
              checked={customizableOnly}
              onChange={(e) => setCustomizableOnly(e.target.checked)}
              className="accent-[#1B3B2F]"
            />
            AI Customizable Only
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer text-[#1C2420]">
            <input
              type="checkbox"
              checked={wishlistOnly}
              onChange={(e) => setWishlistOnly(e.target.checked)}
              className="accent-[#B85A3F]"
            />
            Saved Wishlist ({wishlist.length})
          </label>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <span className="text-[#58635D] tabular-nums">{filtered.length} creations</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="px-2.5 py-1.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-[#1C2420]"
          >
            <option value="featured">Sort: Featured</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="rating">Highest Rated</option>
          </select>
          <button
            type="button"
            onClick={resetAll}
            className="inline-flex items-center gap-1 text-[#B85A3F] font-medium hover:underline"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Product Grid */}
      {filtered.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-12 text-center space-y-3">
          <p className="font-serif text-2xl text-[#1C2420]">No creations match your current filters</p>
          <p className="text-sm text-[#58635D]">
            Try clearing a category or craft filter to view all Mayurbhanj marketplace pieces.
          </p>
          <button
            type="button"
            onClick={resetAll}
            className="px-5 py-2.5 bg-[#1B3B2F] text-[#F8F7F4] text-sm font-medium"
          >
            Reset Shop Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
