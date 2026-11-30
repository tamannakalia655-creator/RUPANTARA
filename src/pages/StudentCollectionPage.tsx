import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  MapPin,
  Percent,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { IMAGES, PRODUCT_CATEGORIES, STUDENT_COLLECTION_POLICY } from '../data/seedData';
import { ProductCard } from '../components/ProductCard';
import { SafeImage } from '../components/SafeImage';

export function StudentCollectionPage() {
  const { products, studentProfiles, user, registerStudent, authLoading, showToast } = useApp();
  const navigate = useNavigate();

  const studentProducts = useMemo(
    () => products.filter((p) => p.creatorType === 'STUDENT'),
    [products]
  );

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedCollege, setSelectedCollege] = useState<string>('All');
  const [priceRange, setPriceRange] = useState<'all' | 'under-350' | '350-500' | 'above-500'>('all');

  const [registerOpen, setRegisterOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [college, setCollege] = useState('');
  const [department, setDepartment] = useState('');
  const [yearOfStudy, setYearOfStudy] = useState('2nd Year');
  const [craftFocus, setCraftFocus] = useState('');
  const [story, setStory] = useState('');
  const [formError, setFormError] = useState('');

  const colleges = useMemo(() => {
    const set = new Set<string>();
    for (const sp of studentProfiles) {
      if (sp.college) set.add(sp.college);
    }
    for (const p of studentProducts) {
      if (p.studentCollege) set.add(p.studentCollege);
    }
    return Array.from(set);
  }, [studentProfiles, studentProducts]);

  const categoriesPresent = useMemo(() => {
    const set = new Set<string>(studentProducts.map((p) => p.category));
    return PRODUCT_CATEGORIES.filter((c) => set.has(c));
  }, [studentProducts]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return studentProducts.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (selectedCollege !== 'All' && (p.studentCollege || '') !== selectedCollege) return false;
      if (priceRange === 'under-350' && p.price >= 350) return false;
      if (priceRange === '350-500' && (p.price < 350 || p.price > 500)) return false;
      if (priceRange === 'above-500' && p.price <= 500) return false;
      if (q) {
        const hay = `${p.name} ${p.category} ${p.studentCreatorName || ''} ${p.studentCollege || ''} ${p.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [studentProducts, selectedCategory, selectedCollege, priceRange, query]);

  function resetFilters() {
    setQuery('');
    setSelectedCategory('All');
    setSelectedCollege('All');
    setPriceRange('all');
  }

  async function handleStudentRegister(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    try {
      await registerStudent({
        fullName,
        email,
        phone,
        password,
        college,
        department,
        yearOfStudy,
        craftFocus,
        story,
      });
      setRegisterOpen(false);
      navigate('/dashboard/student');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to register student account.';
      setFormError(msg);
      showToast(msg, 'error');
    }
  }

  return (
    <div className="space-y-16 pb-12">
      {/* HERO: RUPANTARA CAMPUS COLLECTIVE */}
      <section className="bg-[#163026] text-[#F8F7F4] border-b border-[#C8A253]/25">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.22em] text-[#C8A253] font-medium">
              <GraduationCap className="w-4 h-4" />
              <span>Rupantara Campus Collective · Mayurbhanj</span>
            </div>

            <div className="space-y-3">
              <h1 className="font-serif text-4xl sm:text-6xl font-medium tracking-tight leading-[1.05] text-[#F8F7F4]">
                RUPANTARA CAMPUS COLLECTIVE
              </h1>
              <p className="font-serif text-2xl sm:text-3xl italic text-[#E9C9B8]">
                Hidden Campus Creativity. A World of Possibilities.
              </p>
            </div>

            <p className="text-sm sm:text-base text-[#D3DDD8] leading-relaxed max-w-2xl">
              A dedicated zero-commission storefront celebrating college student artists, makers, and craft innovators across Mayurbhanj. Every bag, earring, journal, and framed artwork is handcrafted on campus — and students keep 100% of their listed selling price.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {user?.role === 'STUDENT' ? (
                <Link
                  to="/dashboard/student"
                  className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#C8A253] text-[#132A21] text-sm font-semibold hover:bg-[#D7B66F] transition-colors"
                >
                  <Store className="w-4 h-4" />
                  <span>Open My Student Creator Studio</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setRegisterOpen(true)}
                  className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#C8A253] text-[#132A21] text-sm font-semibold hover:bg-[#D7B66F] transition-colors"
                >
                  <GraduationCap className="w-4 h-4" />
                  <span>Register as a Student Creator</span>
                </button>
              )}

              <a
                href="#student-marketplace"
                className="inline-flex items-center gap-2 px-6 py-3.5 border border-[#F8F7F4]/30 text-[#F8F7F4] text-sm font-medium hover:bg-[#F8F7F4]/10 transition-colors"
              >
                <span>Browse Student Creations</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative bg-[#1B3B2F] p-2.5 border border-[#C8A253]/40 shadow-2xl">
              <div className="aspect-[4/3] overflow-hidden bg-[#132A21]">
                <SafeImage
                  src={IMAGES.campusCollective}
                  alt="Handmade student creations from Mayurbhanj college campuses"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="pt-3 px-2 pb-1 flex items-center justify-between text-xs">
                <span className="text-[#E9C9B8] font-medium">0% Platform Commission</span>
                <span className="text-[#C8A253] tabular-nums">
                  {studentProducts.length} Live Campus Creations
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* TRANSPARENT ZERO-COMMISSION STUDENT POLICY */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-[#FFFFFF] border border-[#1B3B2F]/15 p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-3">
            <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-[#B85A3F] font-semibold">
              <Percent className="w-4 h-4" />
              <span>{STUDENT_COLLECTION_POLICY.title}</span>
            </div>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#1C2420] leading-tight">
              {STUDENT_COLLECTION_POLICY.headline}
            </h2>
            <p className="text-sm text-[#58635D] leading-relaxed">
              {STUDENT_COLLECTION_POLICY.sustainabilityModel}
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {STUDENT_COLLECTION_POLICY.points.map((point, idx) => (
              <div
                key={idx}
                className="p-4 bg-[#F8F7F4] border border-[#1B3B2F]/10 flex items-start gap-3"
              >
                <CheckCircle2 className="w-4 h-4 text-[#1B3B2F] shrink-0 mt-0.5" />
                <p className="text-sm text-[#1C2420] leading-relaxed">{point}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* STUDENT MARKETPLACE & FILTERS */}
      <section
        id="student-marketplace"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
              Shop Student Creations
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#1C2420]">
              Handmade on Mayurbhanj Campuses
            </h2>
          </div>

          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-[#58635D] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search totes, earrings, journals, college..."
              className="w-full pl-10 pr-4 py-2.5 bg-[#FFFFFF] border border-[#1B3B2F]/20 text-sm text-[#1C2420] focus:outline-none focus:border-[#1B3B2F]"
            />
          </div>
        </div>

        {/* Filter Bar: Category, College, Price Range */}
        <div className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2">
              <span className="text-[#58635D] font-medium">Category:</span>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="px-3 py-2 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-[#1C2420]"
              >
                <option value="All">All Categories</option>
                {(categoriesPresent.length > 0 ? categoriesPresent : PRODUCT_CATEGORIES).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2">
              <span className="text-[#58635D] font-medium">College:</span>
              <select
                value={selectedCollege}
                onChange={(e) => setSelectedCollege(e.target.value)}
                className="px-3 py-2 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-[#1C2420]"
              >
                <option value="All">All Colleges</option>
                {colleges.map((col) => (
                  <option key={col} value={col}>
                    {col}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2">
              <span className="text-[#58635D] font-medium">Price:</span>
              <select
                value={priceRange}
                onChange={(e) => setPriceRange(e.target.value as typeof priceRange)}
                className="px-3 py-2 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-[#1C2420]"
              >
                <option value="all">Any Price</option>
                <option value="under-350">Under ₹350</option>
                <option value="350-500">₹350 – ₹500</option>
                <option value="above-500">Above ₹500</option>
              </select>
            </label>
          </div>

          <div className="flex items-center gap-4">
            <span className="text-[#58635D] tabular-nums">
              {filteredProducts.length} student {filteredProducts.length === 1 ? 'creation' : 'creations'}
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-[#B85A3F] font-medium hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Product Grid */}
        {filteredProducts.length === 0 ? (
          <div className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-12 text-center space-y-3">
            <p className="font-serif text-2xl text-[#1C2420]">
              No student creations match your filters
            </p>
            <p className="text-sm text-[#58635D]">
              Try resetting your college, category, or price filter to view all Campus Collective pieces.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="px-5 py-2.5 bg-[#1B3B2F] text-[#F8F7F4] text-sm font-medium hover:bg-[#132A21]"
            >
              Show All Student Creations
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>

      {/* MEET STUDENT CREATORS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
              Student Makers of Mayurbhanj
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#1C2420]">
              Meet Our Student Creators
            </h2>
          </div>
          <p className="text-xs text-[#58635D] max-w-md">
            Seeded campus maker profiles are clearly labelled as demonstration creators alongside any real student accounts registered live.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {studentProfiles.map((creator) => {
            const count = studentProducts.filter((p) => p.studentCreatorId === creator.id).length;
            return (
              <article
                key={creator.id}
                className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-4">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 shrink-0 bg-[#F1EFEA] border border-[#C8A253]/50 overflow-hidden">
                      <SafeImage
                        src={creator.avatar}
                        alt={creator.fullName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-serif text-xl text-[#1C2420] leading-snug truncate">
                        {creator.fullName}
                      </h3>
                      <p className="text-xs text-[#1B3B2F] font-medium flex items-center gap-1 mt-0.5 truncate">
                        <MapPin className="w-3 h-3 text-[#B85A3F] shrink-0" />
                        <span className="truncate">{creator.college}</span>
                      </p>
                      <p className="text-[11px] text-[#58635D] truncate">
                        {creator.department} · {creator.yearOfStudy}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs font-semibold uppercase tracking-wider text-[#B85A3F]">
                    {creator.craftFocus}
                  </p>
                  <p className="text-sm text-[#58635D] leading-relaxed">{creator.story}</p>
                </div>

                <div className="pt-4 border-t border-[#1B3B2F]/10 flex items-center justify-between text-xs">
                  <span className="text-[#1B3B2F] font-medium tabular-nums">
                    {count} Listed {count === 1 ? 'Product' : 'Products'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCollege(creator.college);
                      document.getElementById('student-marketplace')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="text-[#B85A3F] font-medium hover:underline"
                  >
                    View Creations →
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* CTA BANNER FOR STUDENT REGISTRATION */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-[#1B3B2F] text-[#F8F7F4] p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-6 border border-[#C8A253]/30">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-[#C8A253]">
              <Sparkles className="w-4 h-4" />
              <span>Launch Your Campus Brand Today</span>
            </div>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#F8F7F4]">
              Are you a college student creating handmade goods in Mayurbhanj?
            </h2>
            <p className="text-sm text-[#CFD9D4] leading-relaxed">
              Upload your product photographs, set your own fair price, manage orders from your Student Creator Studio, and keep 100% of every sale — zero listing fees and 0% commission.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            {user?.role === 'STUDENT' ? (
              <Link
                to="/dashboard/student"
                className="px-6 py-3.5 bg-[#C8A253] text-[#132A21] text-sm font-semibold hover:bg-[#D7B66F] transition-colors"
              >
                Go to Creator Studio
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setRegisterOpen(true)}
                  className="px-6 py-3.5 bg-[#C8A253] text-[#132A21] text-sm font-semibold hover:bg-[#D7B66F] transition-colors"
                >
                  Join Campus Collective (Free)
                </button>
                <Link
                  to="/login"
                  className="px-6 py-3.5 border border-[#F8F7F4]/30 text-[#F8F7F4] text-sm font-medium hover:bg-[#F8F7F4]/10 transition-colors"
                >
                  Existing Creator Sign In
                </Link>
              </>
            )}
          </div>
        </div>
      </section>

      {/* STUDENT CREATOR REGISTRATION MODAL */}
      {registerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Register as a Rupantara Student Creator"
          className="fixed inset-0 z-50 bg-[#132A21]/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-[#FFFFFF] border border-[#1B3B2F]/20 max-w-xl w-full p-6 sm:p-8 shadow-2xl my-8 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-[#1B3B2F]/10 pb-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#B85A3F] font-semibold">
                  0% Commission · Zero Listing Fee
                </p>
                <h3 className="font-serif text-3xl text-[#1C2420] mt-1">
                  Register as a Student Creator
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRegisterOpen(false)}
                aria-label="Close registration modal"
                className="p-1.5 text-[#58635D] hover:text-[#1C2420]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleStudentRegister} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1C2420] mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Suman Hansdah"
                    className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1C2420] mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@college.edu.in"
                    className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1C2420] mb-1">
                    Password (min 6 chars) *
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a secure password"
                      className="w-full pl-3.5 pr-10 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      title={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#58635D] hover:text-[#1B3B2F] transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1C2420] mb-1">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98610 XXXXX"
                    className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#1C2420] mb-1">
                    College / University *
                  </label>
                  <input
                    type="text"
                    required
                    value={college}
                    onChange={(e) => setCollege(e.target.value)}
                    placeholder="e.g., MSCB University, Baripada"
                    className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#1C2420] mb-1">
                    Department &amp; Year
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="Fine Arts"
                      className="w-full px-3 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
                    />
                    <select
                      value={yearOfStudy}
                      onChange={(e) => setYearOfStudy(e.target.value)}
                      className="w-full px-2.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
                    >
                      <option>1st Year</option>
                      <option>2nd Year</option>
                      <option>3rd Year</option>
                      <option>Final Year</option>
                      <option>Postgraduate</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C2420] mb-1">
                  What Do You Craft?
                </label>
                <input
                  type="text"
                  value={craftFocus}
                  onChange={(e) => setCraftFocus(e.target.value)}
                  placeholder="e.g., Hand-painted canvas totes, terracotta jewellery, Sabai coasters"
                  className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C2420] mb-1">
                  Short Creator Story (Optional)
                </label>
                <textarea
                  rows={2}
                  value={story}
                  onChange={(e) => setStory(e.target.value)}
                  placeholder="Share what inspires your handmade creations..."
                  className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
                />
              </div>

              <div className="p-3 bg-[#F1EFEA] border border-[#1B3B2F]/15 flex items-start gap-2.5 text-xs text-[#1C2420]">
                <ShieldCheck className="w-4 h-4 text-[#1B3B2F] shrink-0 mt-0.5" />
                <span>
                  <strong>Zero-Commission Guarantee:</strong> ₹0 listing fee and 0% Rupantara commission on your sales. You receive 100% of your listed product price.
                </span>
              </div>

              {formError && <p className="text-xs text-[#B85A3F] font-medium">{formError}</p>}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRegisterOpen(false)}
                  className="px-4 py-2.5 text-sm text-[#58635D] hover:text-[#1C2420]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={authLoading}
                  className="px-6 py-2.5 bg-[#1B3B2F] text-[#F8F7F4] text-sm font-medium hover:bg-[#132A21] disabled:opacity-60 transition-colors"
                >
                  {authLoading ? 'Creating Studio...' : 'Create Student Creator Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
