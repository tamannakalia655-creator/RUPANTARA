import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Edit3,
  GraduationCap,
  ImagePlus,
  Package,
  Percent,
  Plus,
  ShoppingBag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { IMAGES, PRODUCT_CATEGORIES } from '../data/seedData';
import { SafeImage } from '../components/SafeImage';
import type { Order, OrderStatus, Product, ProductCategory, StudentCreatorProfile } from '../types';

interface StudentDashboardData {
  profile: StudentCreatorProfile;
  products: Product[];
  orders: Order[];
  earnings: {
    grossStudentSales: number;
    rupantaraCommission: number;
    commissionRatePercent: number;
    studentNetPayout: number;
  };
}

export function StudentDashboardPage() {
  const { apiFetch, showToast, refreshCatalog } = useApp();
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'listings' | 'orders' | 'profile'>('listings');

  // Create / Edit Product form state
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ProductCategory>('Traditional Folk Art');
  const [price, setPrice] = useState('350');
  const [stock, setStock] = useState('10');
  const [materials, setMaterials] = useState('');
  const [description, setDescription] = useState('');
  const [imagePreview, setImagePreview] = useState<string>(IMAGES.campusCollective);
  const [savingProduct, setSavingProduct] = useState(false);

  // Profile form state
  const [profName, setProfName] = useState('');
  const [profCollege, setProfCollege] = useState('');
  const [profDept, setProfDept] = useState('');
  const [profYear, setProfYear] = useState('');
  const [profFocus, setProfFocus] = useState('');
  const [profBio, setProfBio] = useState('');
  const [profStory, setProfStory] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<StudentDashboardData>('/api/student/dashboard');
      setData(res);
      setProfName(res.profile.fullName);
      setProfCollege(res.profile.college);
      setProfDept(res.profile.department);
      setProfYear(res.profile.yearOfStudy);
      setProfFocus(res.profile.craftFocus);
      setProfBio(res.profile.bio);
      setProfStory(res.profile.story);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load student studio.', 'error');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, showToast]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  function openCreateForm() {
    setEditingProductId(null);
    setName('');
    setCategory('Traditional Folk Art');
    setPrice('350');
    setStock('10');
    setMaterials('');
    setDescription('');
    setImagePreview(IMAGES.campusCollective);
    setShowForm(true);
  }

  function openEditForm(prod: Product) {
    setEditingProductId(prod.id);
    setName(prod.name);
    setCategory(prod.category);
    setPrice(String(prod.price));
    setStock(String(prod.stock));
    setMaterials(prod.materials);
    setDescription(prod.description);
    setImagePreview(prod.images[0] || IMAGES.campusCollective);
    setShowForm(true);
  }

  function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Please upload a JPG, PNG, or WebP photograph.', 'error');
      return;
    }
    if (file.size > 3.2 * 1024 * 1024) {
      showToast('Please select an image smaller than 3 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImagePreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setSavingProduct(true);
    try {
      const payload = {
        name: name.trim(),
        category,
        price: Number(price),
        stock: Number(stock),
        materials: materials.trim() || 'Handmade Student Craft Materials',
        description: description.trim(),
        image: imagePreview,
      };
      if (editingProductId) {
        await apiFetch(`/api/student/products/${editingProductId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast('Student product listing updated.');
      } else {
        await apiFetch('/api/student/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('New student creation published live at 0% commission!');
      }
      setShowForm(false);
      await Promise.all([loadDashboard(), refreshCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save listing.', 'error');
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleDeleteProduct(productId: string) {
    try {
      await apiFetch(`/api/student/products/${productId}`, { method: 'DELETE' });
      showToast('Listing removed from Campus Collective.', 'info');
      await Promise.all([loadDashboard(), refreshCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete listing.', 'error');
    }
  }

  async function handleOrderStatusUpdate(orderId: string, status: OrderStatus) {
    try {
      await apiFetch(`/api/student/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast(`Order status updated to ${status}.`);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update order status.', 'error');
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch('/api/student/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: profName,
          college: profCollege,
          department: profDept,
          yearOfStudy: profYear,
          craftFocus: profFocus,
          bio: profBio,
          story: profStory,
        }),
      });
      showToast('Student Creator profile updated.');
      await Promise.all([loadDashboard(), refreshCatalog()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  if (loading || !data) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center text-sm text-[#58635D]">
        Loading your Rupantara Campus Collective Creator Studio...
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header Banner */}
      <div className="bg-[#1B3B2F] text-[#F8F7F4] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 border border-[#C8A253]/30">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-[#C8A253]">
            <GraduationCap className="w-4 h-4" />
            <span>Rupantara Campus Collective · Student Creator Studio</span>
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl text-[#F8F7F4]">
            {data.profile.fullName}
          </h1>
          <p className="text-sm text-[#CFD9D4]">
            {data.profile.college} · {data.profile.department} ({data.profile.yearOfStudy})
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C8A253] text-[#132A21] text-sm font-semibold hover:bg-[#D7B66F] transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>List New Handmade Creation</span>
          </button>
          <Link
            to="/student-collection"
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#F8F7F4]/30 text-[#F8F7F4] text-sm hover:bg-[#F8F7F4]/10 transition-colors"
          >
            <span>View Public Storefront</span>
          </Link>
        </div>
      </div>

      {/* Zero-Commission KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-5 space-y-1">
          <p className="text-xs uppercase tracking-wider text-[#58635D]">Active Student Listings</p>
          <p className="font-serif text-3xl text-[#1C2420] tabular-nums">{data.products.length}</p>
          <p className="text-xs text-[#1B3B2F]">₹0 listing fee applied</p>
        </div>
        <div className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-5 space-y-1">
          <p className="text-xs uppercase tracking-wider text-[#58635D]">Campus Orders</p>
          <p className="font-serif text-3xl text-[#1C2420] tabular-nums">{data.orders.length}</p>
          <p className="text-xs text-[#58635D]">Direct buyer requests</p>
        </div>
        <div className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-5 space-y-1">
          <p className="text-xs uppercase tracking-wider text-[#58635D]">Rupantara Commission</p>
          <p className="font-serif text-3xl text-[#1B3B2F] tabular-nums">
            ₹{data.earnings.rupantaraCommission} (0%)
          </p>
          <p className="text-xs text-[#1B3B2F] inline-flex items-center gap-1">
            <Percent className="w-3 h-3" />
            Zero-Commission Student Policy
          </p>
        </div>
        <div className="bg-[#FFFFFF] border border-[#C8A253]/60 p-5 space-y-1">
          <p className="text-xs uppercase tracking-wider text-[#B85A3F] font-semibold">
            Your Net Payout (100%)
          </p>
          <p className="font-serif text-3xl text-[#1C2420] tabular-nums">
            ₹{data.earnings.studentNetPayout.toLocaleString('en-IN')}
          </p>
          <p className="text-xs text-[#58635D]">100% of your listed product prices</p>
        </div>
      </div>

      {/* Studio Tabs */}
      <div className="flex items-center gap-2 border-b border-[#1B3B2F]/12">
        {[
          { id: 'listings', label: `My Creations (${data.products.length})`, icon: Package },
          { id: 'orders', label: `Orders (${data.orders.length})`, icon: ShoppingBag },
          { id: 'profile', label: 'Creator Profile', icon: User },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                active
                  ? 'border-[#1B3B2F] text-[#1B3B2F]'
                  : 'border-transparent text-[#58635D] hover:text-[#1C2420]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: MY LISTINGS */}
      {activeTab === 'listings' && (
        <div className="space-y-6">
          {showForm && (
            <form
              onSubmit={handleSaveProduct}
              className="bg-[#FFFFFF] border border-[#1B3B2F]/20 p-6 sm:p-8 space-y-5 shadow-sm"
            >
              <div className="flex items-center justify-between border-b border-[#1B3B2F]/10 pb-3">
                <h2 className="font-serif text-2xl text-[#1C2420]">
                  {editingProductId ? 'Edit Student Creation' : 'Publish New Student Creation (₹0 Fee)'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  aria-label="Close product form"
                  className="p-1 text-[#58635D] hover:text-[#1C2420]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                {/* Photo Upload Column */}
                <div className="md:col-span-4 space-y-3">
                  <div className="aspect-[4/3] bg-[#F1EFEA] border border-[#1B3B2F]/15 overflow-hidden">
                    <SafeImage
                      src={imagePreview}
                      alt="Product preview"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <label className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/25 text-xs font-medium text-[#1B3B2F] hover:bg-[#F1EFEA] cursor-pointer transition-colors">
                    <ImagePlus className="w-4 h-4" />
                    <span>Upload Product Photo (JPG/PNG/WebP)</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Product Fields Column */}
                <div className="md:col-span-8 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#1C2420] mb-1">
                        Product Name *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g., Hand-Painted Mayurbhanj Leaf Canvas Tote"
                        className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1C2420] mb-1">
                        Category *
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value as ProductCategory)}
                        className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
                      >
                        {PRODUCT_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#1C2420] mb-1">
                        Your Price (₹) *
                      </label>
                      <input
                        type="number"
                        required
                        min={50}
                        max={50000}
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm tabular-nums"
                      />
                      <p className="text-[11px] text-[#1B3B2F] mt-1">
                        You receive ₹{Number(price || 0).toLocaleString('en-IN')} (100%)
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1C2420] mb-1">
                        Available Quantity *
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        max={500}
                        value={stock}
                        onChange={(e) => setStock(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1C2420] mb-1">
                        Materials Used
                      </label>
                      <input
                        type="text"
                        value={materials}
                        onChange={(e) => setMaterials(e.target.value)}
                        placeholder="Cotton canvas, clay, Sabai..."
                        className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#1C2420] mb-1">
                      Product Description *
                    </label>
                    <textarea
                      rows={3}
                      required
                      minLength={10}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Describe how you crafted this piece, dimensions, and styling notes..."
                      className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowForm(false)}
                      className="px-4 py-2 text-sm text-[#58635D]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingProduct}
                      className="px-6 py-2.5 bg-[#1B3B2F] text-[#F8F7F4] text-sm font-medium hover:bg-[#132A21] disabled:opacity-60"
                    >
                      {savingProduct
                        ? 'Saving...'
                        : editingProductId
                        ? 'Save Changes'
                        : 'Publish to Campus Collective'}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          )}

          {data.products.length === 0 ? (
            <div className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-12 text-center space-y-3">
              <p className="font-serif text-2xl text-[#1C2420]">No creations listed yet</p>
              <p className="text-sm text-[#58635D]">
                Publish your first handmade item with ₹0 listing fees and 0% commission.
              </p>
              <button
                type="button"
                onClick={openCreateForm}
                className="px-5 py-2.5 bg-[#1B3B2F] text-[#F8F7F4] text-sm font-medium"
              >
                + Add Your First Creation
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {data.products.map((prod) => (
                <div
                  key={prod.id}
                  className="bg-[#FFFFFF] border border-[#1B3B2F]/12 overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <div className="aspect-[4/3] bg-[#F1EFEA] overflow-hidden">
                      <SafeImage
                        src={prod.images[0]}
                        alt={prod.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-4 space-y-1.5">
                      <p className="text-[11px] uppercase tracking-wider text-[#B85A3F] font-semibold">
                        {prod.category}
                      </p>
                      <h3 className="font-serif text-xl text-[#1C2420] leading-snug">{prod.name}</h3>
                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="font-semibold text-[#1C2420] text-base tabular-nums">
                          ₹{prod.price.toLocaleString('en-IN')}
                        </span>
                        <span className="text-[#58635D] tabular-nums">Stock: {prod.stock}</span>
                      </div>
                      <p className="text-xs text-[#1B3B2F] flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>100% payout to you (0% commission)</span>
                      </p>
                    </div>
                  </div>

                  <div className="px-4 py-3 bg-[#F8F7F4] border-t border-[#1B3B2F]/10 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openEditForm(prod)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B3B2F] hover:underline"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteProduct(prod.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B85A3F] hover:underline"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: STUDENT ORDERS */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          {data.orders.length === 0 ? (
            <div className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-10 text-center text-sm text-[#58635D]">
              No buyer orders for your listings yet. Share your Campus Collective page to get started!
            </div>
          ) : (
            data.orders.map((order) => {
              const myItems = order.items.filter(
                (i) => i.studentCreatorId === data.profile.id
              );
              const myPayout = myItems.reduce((s, i) => s + i.price * i.quantity, 0);
              return (
                <div
                  key={order.id}
                  className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1B3B2F]/10 pb-3">
                    <div>
                      <p className="text-xs font-mono text-[#58635D]">{order.orderNumber}</p>
                      <h3 className="font-serif text-xl text-[#1C2420]">
                        Buyer: {order.buyerName} · {order.shippingAddress.city}
                      </h3>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-[#1B3B2F] font-semibold">
                        Your Payout: ₹{myPayout.toLocaleString('en-IN')} (0% Commission)
                      </p>
                      <p className="text-xs text-[#58635D]">Status: {order.status}</p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {myItems.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between text-sm">
                        <span className="text-[#1C2420]">
                          {item.name} × {item.quantity}
                        </span>
                        <span className="font-medium tabular-nums">
                          ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))}
                  </div>

                  {order.status !== 'Delivered' && order.status !== 'Cancelled' && (
                    <div className="pt-3 border-t border-[#1B3B2F]/10 flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-[#58635D] mr-1">Update Order Progress:</span>
                      {(['Accepted', 'Crafting', 'Shipped', 'Delivered'] as OrderStatus[]).map(
                        (st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleOrderStatusUpdate(order.id, st)}
                            className={`px-3 py-1.5 border transition-colors ${
                              order.status === st
                                ? 'bg-[#1B3B2F] text-[#F8F7F4] border-[#1B3B2F]'
                                : 'bg-[#F8F7F4] text-[#1C2420] border-[#1B3B2F]/20 hover:border-[#1B3B2F]'
                            }`}
                          >
                            {st}
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: CREATOR PROFILE */}
      {activeTab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-[#FFFFFF] border border-[#1B3B2F]/12 p-6 sm:p-8 max-w-3xl space-y-5"
        >
          <h2 className="font-serif text-2xl text-[#1C2420]">Edit Student Creator Profile</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#1C2420] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={profName}
                onChange={(e) => setProfName(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C2420] mb-1">
                College / University
              </label>
              <input
                type="text"
                required
                value={profCollege}
                onChange={(e) => setProfCollege(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C2420] mb-1">Department</label>
              <input
                type="text"
                value={profDept}
                onChange={(e) => setProfDept(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C2420] mb-1">Year of Study</label>
              <input
                type="text"
                value={profYear}
                onChange={(e) => setProfYear(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1C2420] mb-1">Craft Specialty</label>
            <input
              type="text"
              value={profFocus}
              onChange={(e) => setProfFocus(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1C2420] mb-1">Creator Bio</label>
            <textarea
              rows={2}
              value={profBio}
              onChange={(e) => setProfBio(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1C2420] mb-1">Creator Story</label>
            <textarea
              rows={3}
              value={profStory}
              onChange={(e) => setProfStory(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1B3B2F]/20 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="px-6 py-2.5 bg-[#1B3B2F] text-[#F8F7F4] text-sm font-medium hover:bg-[#132A21] disabled:opacity-60"
          >
            {savingProfile ? 'Saving Profile...' : 'Save Creator Profile'}
          </button>
        </form>
      )}
    </div>
  );
}
