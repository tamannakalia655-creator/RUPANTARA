import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  HelpCircle,
  LogOut,
  Maximize2,
  Package,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ImageLightboxModal } from '../components/ImageLightboxModal';
import { ProductCard } from '../components/ProductCard';
import { SafeImage } from '../components/SafeImage';
import type { ArtisanCustomizationRequest, OrderStatus } from '../types';

const ORDER_STEPS: OrderStatus[] = ['Placed', 'Accepted', 'Crafting', 'Shipped', 'Delivered'];

function getDaysRemainingBadge(targetDate?: string, status?: string) {
  if (!targetDate) return null;
  if (status === 'Completed' || status === 'COMPLETED' || status === 'Rejected' || status === 'Cancelled') {
    return null;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${targetDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(due.getTime())) return null;
  const diffDays = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return { label: `Overdue by ${Math.abs(diffDays)}d`, tone: 'bg-[#8C2D2D]/12 text-[#8C2D2D]' };
  }
  if (diffDays === 0) {
    return { label: 'Due Today', tone: 'bg-[#B85A3F]/15 text-[#B85A3F]' };
  }
  return { label: `${diffDays}d remaining`, tone: 'bg-[#1B3B2F]/10 text-[#1B3B2F]' };
}

const SUGGESTED_AI_IDEAS = [
  {
    title: 'Ivory & Terracotta Saura Workwear Kurti',
    craft: 'Saura Tribal Painting',
    prompt:
      'Design a breathable Heritage Ivory handloom cotton kurti with minimalist terracotta Saura harvest dancer borders along the sleeves and hem for everyday studio wear.',
  },
  {
    title: 'Gopalpur Tussar Silk Festive Dupatta',
    craft: 'Odisha Tussar Silk',
    prompt:
      'Create a golden Odisha Tussar silk dupatta with subtle maroon and antique gold temple-spire kumbha borders suitable for autumn festivities.',
  },
  {
    title: 'Konark Lotus Inspired Modern Cushion Pair',
    craft: 'Odisha Stone Carving & Pipili',
    prompt:
      'Translate Konark sandstone lotus medallion geometry into a serene ivory and earthy green Pipili applique cushion cover pair for minimalist living rooms.',
  },
];

export function BuyerDashboardPage() {
  const {
    user,
    crafts,
    artisans,
    products,
    cart,
    wishlist,
    savedCustomizations,
    myCustomizationRequests,
    myOrders,
    myComplaints,
    notifications,
    unreadNotificationCount,
    recentlyViewed,
    refreshBuyerData,
    refreshNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    attachDesignToProduct,
    updateUserProfile,
    deleteCustomization,
    submitComplaint,
    apiFetch,
    logout,
    showToast,
  } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const urlTab = searchParams.get('tab') || 'home';
  const [tab, setTab] = useState(urlTab);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [modDrafts, setModDrafts] = useState<Record<string, string>>({});
  const [expandedHistory, setExpandedHistory] = useState<Record<string, boolean>>({});
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  function selectTab(next: string) {
    setTab(next);
    setSearchParams(next === 'home' ? {} : { tab: next }, { replace: true });
  }

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [district, setDistrict] = useState(user?.district || 'Baripada, Mayurbhanj');
  const [savingProfile, setSavingProfile] = useState(false);

  const [complaintSubject, setComplaintSubject] = useState('');
  const [complaintMessage, setComplaintMessage] = useState('');
  const [sendingTicket, setSendingTicket] = useState(false);

  useEffect(() => {
    void refreshBuyerData();
    void refreshNotifications();
  }, [refreshBuyerData, refreshNotifications]);

  async function handleCancelOrder(orderId: string) {
    setBusyActionId(orderId);
    try {
      await apiFetch(`/api/buyer/orders/${orderId}/cancel`, { method: 'PATCH' });
      showToast('Order cancelled and artisan notified.');
      await refreshBuyerData();
      await refreshNotifications();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to cancel order.', 'error');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleBuyerCustomizationAction(
    reqItem: ArtisanCustomizationRequest,
    action: 'approve_terms' | 'request_modification' | 'cancel' | 'request_passport'
  ) {
    setBusyActionId(reqItem.id);
    try {
      await apiFetch(`/api/buyer/customization-requests/${reqItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          action,
          buyerNote: (modDrafts[reqItem.id] || '').trim() || undefined,
        }),
      });
      const labels: Record<typeof action, string> = {
        approve_terms: 'Artisan timeline & price approved — production can begin!',
        request_modification: 'Modification request sent to the artisan studio.',
        cancel: 'Customization request cancelled.',
        request_passport: 'Kala Passport request sent to the artisan for your completed piece.',
      };
      showToast(labels[action]);
      setModDrafts((prev) => ({ ...prev, [reqItem.id]: '' }));
      await refreshBuyerData();
      await refreshNotifications();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setBusyActionId(null);
    }
  }

  const wishlistedProducts = products.filter((p) => wishlist.includes(p.id));
  const recentProducts = products.filter((p) => recentlyViewed.includes(p.id));
  const recommended = products.filter((p) => p.featured && !wishlist.includes(p.id)).slice(0, 3);
  const newArrivals = [...products]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 3);
  const trendingCrafts = crafts.slice(0, 4);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateUserProfile({ fullName, phone, district });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleComplaintSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSendingTicket(true);
    try {
      await submitComplaint(complaintSubject, complaintMessage);
      setComplaintSubject('');
      setComplaintMessage('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit ticket.', 'error');
    } finally {
      setSendingTicket(false);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#29251F]/12 pb-6">
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-[0.22em] text-[#A64B35]">
            Personalized Buyer Home · {user?.email}
          </p>
          <h1 className="font-serif text-4xl text-[#29251F]">
            Namaskar, {user?.fullName}
          </h1>
          <p className="text-xs text-[#665D52]">
            Explore personalized Odisha craft picks, launch AI-assisted custom creations, and track your handmade orders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/saathi"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-xs font-medium hover:bg-[#8A3B28] transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Ask SAATHI
          </Link>
          <Link
            to="/customize"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#EFE7D8] border border-[#A64B35]/30 text-[#692C36] text-xs font-medium hover:border-[#A64B35] transition-colors"
          >
            KalaMorph Studio
          </Link>
          <Link
            to="/help"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#FBF8F2] border border-[#29251F]/20 text-xs font-medium text-[#29251F] hover:border-[#A64B35]"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#A64B35]" />
            Help Centre
          </Link>
          <Link
            to="/cart"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#FBF8F2] border border-[#29251F]/20 text-xs font-medium text-[#29251F]"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Cart ({cart.reduce((s, i) => s + i.quantity, 0)})
          </Link>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#FBF8F2] border border-[#692C36]/30 text-[#692C36] text-xs font-medium hover:bg-[#692C36] hover:text-[#FBF8F2] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: 'My Orders', value: myOrders.length, tabId: 'orders' },
          { label: 'Custom Requests', value: myCustomizationRequests.length, tabId: 'designs' },
          { label: 'Saved Designs', value: savedCustomizations.length, tabId: 'designs' },
          { label: 'Wishlist Items', value: wishlistedProducts.length, tabId: 'wishlist' },
          { label: 'Unread Alerts', value: unreadNotificationCount, tabId: 'notifications' },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => selectTab(kpi.tabId)}
            className="text-left bg-[#FBF8F2] border border-[#29251F]/10 hover:border-[#A64B35]/50 p-5 transition-colors"
          >
            <p className="text-xs text-[#665D52]">{kpi.label}</p>
            <p className="font-mono text-2xl font-medium tabular-nums text-[#29251F] mt-1">
              {kpi.value}
            </p>
          </button>
        ))}
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-[#29251F]/10">
        {[
          { id: 'home', label: 'Personalized Home' },
          { id: 'orders', label: `My Orders (${myOrders.length})` },
          {
            id: 'designs',
            label: `Saved Designs & Requests (${savedCustomizations.length + myCustomizationRequests.length})`,
          },
          {
            id: 'notifications',
            label:
              unreadNotificationCount > 0
                ? `Notifications (${unreadNotificationCount} new)`
                : `Notifications (${notifications.length})`,
          },
          { id: 'wishlist', label: `Wishlist (${wishlistedProducts.length})` },
          { id: 'settings', label: 'Profile & Support' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => selectTab(item.id)}
            className={`px-4 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              tab === item.id
                ? 'bg-[#A64B35] text-[#FBF8F2]'
                : 'bg-[#FBF8F2] text-[#665D52] border border-[#29251F]/12 hover:text-[#29251F]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB: PERSONALIZED BUYER HOMEPAGE */}
      {tab === 'home' && (
        <div className="space-y-12">
          {/* Suggested AI Design Ideas */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-[#A64B35]">
                  KALA-MORPH AI Inspiration
                </p>
                <h2 className="font-serif text-3xl text-[#29251F]">Suggested AI Design Ideas</h2>
              </div>
              <Link
                to="/customize"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#692C36] hover:text-[#A64B35]"
              >
                Open KalaMorph Studio <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {SUGGESTED_AI_IDEAS.map((idea) => (
                <div
                  key={idea.title}
                  className="bg-[#FBF8F2] border border-[#29251F]/12 p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#A64B35]">
                      <Sparkles className="w-3 h-3" />
                      {idea.craft}
                    </span>
                    <h3 className="font-serif text-xl text-[#29251F]">{idea.title}</h3>
                    <p className="text-xs text-[#665D52] leading-relaxed">{idea.prompt}</p>
                  </div>
                  <Link
                    to={`/customize?prompt=${encodeURIComponent(idea.prompt)}`}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#692C36] hover:text-[#A64B35]"
                  >
                    Create in KALA-MORPH <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              ))}
            </div>
          </section>

          {/* Saved Designs Preview */}
          {savedCustomizations.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-end justify-between">
                <h2 className="font-serif text-3xl text-[#29251F]">Your Saved Designs</h2>
                <button
                  type="button"
                  onClick={() => selectTab('designs')}
                  className="text-xs font-medium text-[#692C36] hover:text-[#A64B35]"
                >
                  View All Saved Designs →
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {savedCustomizations.slice(0, 3).map((cfg) => (
                  <div
                    key={cfg.id}
                    className="bg-[#FBF8F2] border border-[#29251F]/12 p-5 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      {cfg.generatedImageUrl && (
                        <div className="aspect-[4/3] bg-[#EFE7D8] overflow-hidden border border-[#29251F]/10">
                          <img
                            src={cfg.generatedImageUrl}
                            alt={cfg.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <p className="text-xs text-[#A64B35]">
                        {cfg.productType} · {cfg.craftInspiration || cfg.artStyle}
                      </p>
                      <h3 className="font-serif text-xl text-[#29251F]">{cfg.name}</h3>
                      <p className="text-xs text-[#665D52] line-clamp-2">
                        {cfg.designPrompt || `${cfg.artStyle} · ${cfg.colorCombination}`}
                      </p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#29251F]/10">
                      <span className="font-mono text-sm tabular-nums text-[#29251F]">
                        ₹{cfg.finalPrice.toLocaleString('en-IN')}
                      </span>
                      <Link
                        to={`/customize?edit=${cfg.id}`}
                        className="text-xs font-medium text-[#A64B35] hover:underline"
                      >
                        Continue Editing →
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Recently Viewed */}
          {recentProducts.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-serif text-3xl text-[#29251F]">Recently Viewed Creations</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {recentProducts.slice(0, 3).map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            </section>
          )}

          {/* Personalized Recommendations */}
          <section className="space-y-4">
            <div className="flex items-end justify-between">
              <h2 className="font-serif text-3xl text-[#29251F]">Recommended for You</h2>
              <Link
                to="/marketplace"
                className="text-xs font-medium text-[#692C36] hover:text-[#A64B35]"
              >
                Shop All Creations →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {recommended.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>

          {/* New Arrivals */}
          <section className="space-y-4">
            <div className="flex items-end justify-between">
              <h2 className="font-serif text-3xl text-[#29251F]">New Craft Arrivals</h2>
              <Link
                to="/marketplace"
                className="text-xs font-medium text-[#692C36] hover:text-[#A64B35]"
              >
                Explore Latest Listings →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {newArrivals.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>

          {/* Trending Craft Collections */}
          <section className="space-y-4">
            <div className="flex items-end justify-between">
              <h2 className="font-serif text-3xl text-[#29251F]">Trending Odisha Craft Collections</h2>
              <Link
                to="/heritage"
                className="text-xs font-medium text-[#692C36] hover:text-[#A64B35]"
              >
                Explore All {crafts.length} Crafts →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {trendingCrafts.map((craft) => (
                <Link
                  key={craft.id}
                  to={`/heritage/${craft.id}`}
                  className="group bg-[#FBF8F2] border border-[#29251F]/10 overflow-hidden hover:border-[#A64B35]/50 transition-colors"
                >
                  <div className="aspect-[4/3] bg-[#EFE7D8] overflow-hidden">
                    <SafeImage
                      src={craft.image}
                      alt={craft.name}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                  <div className="p-4 space-y-1">
                    <p className="text-[11px] text-[#A64B35]">{craft.district}</p>
                    <h3 className="font-serif text-lg text-[#29251F]">{craft.name}</h3>
                    <p className="text-xs text-[#665D52] line-clamp-2">{craft.subtitle}</p>
                  </div>
                </Link>
              ))}
            </div>
          </section>

          {/* Featured Artisans */}
          <section className="space-y-4">
            <h2 className="font-serif text-3xl text-[#29251F]">Featured Odisha Artisan Collectives</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {artisans.slice(0, 3).map((art) => (
                <div
                  key={art.id}
                  className="bg-[#FBF8F2] border border-[#29251F]/10 p-5 flex gap-4 items-start"
                >
                  <div className="w-16 h-16 shrink-0 bg-[#EFE7D8] overflow-hidden border border-[#29251F]/10">
                    <SafeImage src={art.image} alt={art.studioName} className="w-full h-full object-cover" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-[11px] text-[#A64B35]">
                      {art.district} · {art.craftSpecialty}
                    </p>
                    <h3 className="font-serif text-lg text-[#29251F]">{art.studioName}</h3>
                    <p className="text-xs text-[#665D52] line-clamp-2">{art.story}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB: ORDERS & TRACKING */}
      {tab === 'orders' && (
        <div className="space-y-5">
          {myOrders.length === 0 ? (
            <div className="bg-[#FBF8F2] border border-[#29251F]/10 p-10 text-center space-y-3">
              <Package className="w-8 h-8 text-[#A64B35] mx-auto" />
              <p className="font-serif text-2xl">No demonstration orders yet</p>
              <Link to="/marketplace" className="inline-block px-5 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-sm">
                Explore Marketplace
              </Link>
            </div>
          ) : (
            myOrders.map((order) => {
              const stepIndex = ORDER_STEPS.indexOf(order.status);
              return (
                <div key={order.id} className="bg-[#FBF8F2] border border-[#29251F]/12 p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#29251F]/10 pb-4">
                    <div>
                      <p className="font-mono text-sm font-semibold text-[#29251F]">
                        {order.orderNumber}
                      </p>
                      <p className="text-xs text-[#665D52]">
                        Placed {new Date(order.createdAt).toLocaleDateString()} · {order.paymentMethod}
                      </p>
                    </div>
                    <div className="text-right space-y-1">
                      <p className="font-mono text-lg font-medium tabular-nums text-[#A64B35]">
                        ₹{order.totalAmount.toLocaleString('en-IN')}
                      </p>
                      <p className="text-xs font-medium text-[#53634A]">Status: {order.status}</p>
                      {(order.status === 'Placed' || order.status === 'Accepted') && (
                        <button
                          type="button"
                          disabled={busyActionId === order.id}
                          onClick={() => void handleCancelOrder(order.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] text-[#8C2D2D] border border-[#8C2D2D]/30 hover:bg-[#8C2D2D] hover:text-white transition-colors"
                        >
                          <XCircle className="w-3 h-3" />
                          {busyActionId === order.id ? 'Cancelling...' : 'Cancel Order'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Order Tracking Stepper */}
                  {order.status !== 'Cancelled' && (
                    <div className="grid grid-cols-5 gap-2">
                      {ORDER_STEPS.map((st, idx) => {
                        const completed = idx <= stepIndex;
                        return (
                          <div key={st} className="space-y-1.5">
                            <div
                              className={`h-1.5 w-full ${
                                completed ? 'bg-[#A64B35]' : 'bg-[#29251F]/12'
                              }`}
                            />
                            <p
                              className={`text-[11px] ${
                                completed ? 'text-[#29251F] font-medium' : 'text-[#665D52]'
                              }`}
                            >
                              {st}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Line Items */}
                  <div className="divide-y divide-[#29251F]/8">
                    {order.items.map((item, idx) => (
                      <div key={`${item.productId}-${idx}`} className="py-3 flex items-start justify-between gap-4 text-sm">
                        <div>
                          <p className="font-medium text-[#29251F]">
                            {item.name} × {item.quantity}
                          </p>
                          <p className="text-xs text-[#665D52]">
                            {item.artisanName} · {item.craftName}
                          </p>
                          {item.customization && (
                            <p className="text-xs text-[#692C36] mt-1">
                              Customized: {item.customization.artStyle} · {item.customization.colorCombination} ·{' '}
                              {item.customization.placement}
                            </p>
                          )}
                        </div>
                        <span className="font-mono tabular-nums">
                          ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB: SAVED DESIGNS & ARTISAN CUSTOMIZATION REQUESTS */}
      {tab === 'designs' && (
        <div className="space-y-10">
          {savedCustomizations.length === 0 ? (
            <div className="bg-[#FBF8F2] border border-[#29251F]/10 p-10 text-center space-y-3">
              <p className="font-serif text-2xl">No saved AI designs yet</p>
              <Link to="/customize" className="inline-block px-5 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-sm">
                Open AI Customize Studio
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {savedCustomizations.map((cfg) => (
                <div key={cfg.id} className="bg-[#FBF8F2] border border-[#29251F]/12 p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    {cfg.generatedImageUrl && (
                      <div className="aspect-[4/3] bg-[#EFE7D8] overflow-hidden border border-[#29251F]/10">
                        <img
                          src={cfg.generatedImageUrl}
                          alt={cfg.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <p className="text-xs text-[#A64B35]">
                      {cfg.productType} · {cfg.craftInspiration || cfg.artStyle}
                    </p>
                    <h3 className="font-serif text-2xl text-[#29251F]">{cfg.name}</h3>
                    <p className="text-xs text-[#665D52] line-clamp-3">
                      {cfg.designPrompt || `${cfg.artStyle} · ${cfg.colorCombination} · ${cfg.placement}`}
                    </p>
                    <p className="font-mono text-base tabular-nums text-[#29251F] pt-1">
                      Est. ₹{cfg.finalPrice.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#29251F]/10">
                    <Link
                      to={`/customize?edit=${cfg.id}`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-[#EFE7D8] border border-[#29251F]/25 text-[#29251F] text-xs font-medium hover:border-[#A64B35] hover:text-[#A64B35] whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Refine in Studio
                    </Link>
                    {cfg.baseProductId && (
                      <button
                        type="button"
                        onClick={() => {
                          attachDesignToProduct(cfg.baseProductId!, cfg);
                          navigate(`/product/${cfg.baseProductId}?customDesignId=${cfg.id || ''}`);
                        }}
                        className="py-2 px-3 border border-[#A64B35]/50 text-[#A64B35] text-xs font-medium hover:bg-[#A64B35] hover:text-[#FBF8F2] transition-colors whitespace-nowrap"
                      >
                        View on Product
                      </button>
                    )}
                    {cfg.id && (
                      <button
                        type="button"
                        onClick={() => void deleteCustomization(cfg.id!)}
                        className="p-2 border border-[#29251F]/20 text-[#665D52] hover:text-[#692C36]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {myCustomizationRequests.length > 0 && (
            <div className="space-y-5 border-t border-[#29251F]/12 pt-8">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-[#692C36]">
                  Mayurbhanj Artisan Review &amp; Deadline Tracking
                </p>
                <h2 className="font-serif text-3xl text-[#29251F]">
                  My Customization Requests ({myCustomizationRequests.length})
                </h2>
              </div>
              <div className="space-y-5">
                {myCustomizationRequests.map((reqItem) => {
                  const deadlineBadge = getDaysRemainingBadge(
                    reqItem.committedCompletionDate || reqItem.preferredCompletionDate,
                    reqItem.status
                  );
                  const isCompleted = reqItem.status === 'Completed' || reqItem.status === 'COMPLETED';
                  const isClosed =
                    isCompleted || reqItem.status === 'Rejected' || reqItem.status === 'Cancelled';
                  const historyOpen = Boolean(expandedHistory[reqItem.id]);

                  return (
                    <div
                      key={reqItem.id}
                      className="bg-[#FBF8F2] border border-[#29251F]/15 p-5 flex flex-col md:flex-row gap-5"
                    >
                      {reqItem.generatedImageUrl && (
                        <div className="relative w-full md:w-44 h-44 shrink-0 bg-[#EFE7D8] border border-[#29251F]/15 group overflow-hidden">
                          <img
                            src={reqItem.generatedImageUrl}
                            alt={reqItem.designTitle}
                            onClick={() => setLightboxImage(reqItem.generatedImageUrl || null)}
                            className="w-full h-full object-cover cursor-zoom-in"
                          />
                          <button
                            type="button"
                            onClick={() => setLightboxImage(reqItem.generatedImageUrl || null)}
                            className="absolute bottom-2 right-2 p-1.5 bg-[#1B3B2F]/85 text-white text-[10px] inline-flex items-center gap-1"
                          >
                            <Maximize2 className="w-3 h-3" /> Zoom
                          </button>
                        </div>
                      )}

                      <div className="space-y-3 min-w-0 flex-1 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-semibold text-[#29251F]">
                                {reqItem.requestNumber}
                              </span>
                              <span className="px-2 py-0.5 bg-[#1B3B2F]/10 text-[#1B3B2F] font-semibold">
                                {reqItem.status.replace(/_/g, ' ')}
                              </span>
                              {deadlineBadge && (
                                <span className={`px-2 py-0.5 font-medium ${deadlineBadge.tone}`}>
                                  {deadlineBadge.label}
                                </span>
                              )}
                            </div>
                            <h3 className="font-serif text-2xl text-[#29251F] mt-1">
                              {reqItem.designTitle}
                            </h3>
                            <p className="text-[#A64B35]">
                              {reqItem.artisanName} · {reqItem.productType}
                              {reqItem.craftInspiration ? ` · ${reqItem.craftInspiration}` : ''}
                            </p>
                          </div>

                          <div className="text-right font-mono">
                            <p className="text-sm font-semibold text-[#29251F]">
                              ₹
                              {(
                                reqItem.proposedPrice ||
                                reqItem.requestedBudget ||
                                reqItem.estimatedPrice ||
                                0
                              ).toLocaleString('en-IN')}
                            </p>
                            <p className="text-[10px] text-[#665D52]">
                              {reqItem.proposedPrice ? 'Artisan Quote' : 'Target Budget'}
                            </p>
                          </div>
                        </div>

                        <p className="text-[#665D52] leading-relaxed">{reqItem.designDescription}</p>

                        {/* Specs & Dates Strip */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 bg-[#F7F1E6] border border-[#29251F]/10">
                          <div>
                            <span className="text-[10px] uppercase tracking-wider text-[#665D52] block">
                              Preferred Date
                            </span>
                            <span className="font-mono text-[#29251F] inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-[#A64B35]" />
                              {reqItem.preferredCompletionDate || 'Flexible'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] uppercase tracking-wider text-[#665D52] block">
                              Artisan Committed Date
                            </span>
                            <span className="font-mono text-[#1B3B2F] font-semibold inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 text-[#1B3B2F]" />
                              {reqItem.committedCompletionDate || 'Pending artisan confirmation'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] uppercase tracking-wider text-[#665D52] block">
                              Specs / Materials
                            </span>
                            <span className="text-[#29251F]">
                              {[reqItem.materialPreferences, reqItem.colorPreferences, reqItem.sizeSpecifications]
                                .filter(Boolean)
                                .join(' · ') || 'As per AI visual'}
                            </span>
                          </div>
                        </div>

                        {reqItem.artisanReply && (
                          <div className="p-3 bg-[#53634A]/10 border border-[#53634A]/30 text-[#29251F]">
                            <strong className="text-[#53634A]">Artisan Studio Update: </strong>
                            {reqItem.artisanReply}
                          </div>
                        )}
                        {reqItem.rejectionReason && (
                          <div className="p-3 bg-[#8C2D2D]/10 border border-[#8C2D2D]/30 text-[#8C2D2D]">
                            <strong>Decline Reason: </strong>
                            {reqItem.rejectionReason}
                          </div>
                        )}

                        {/* Buyer Interactive Actions */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {reqItem.status === 'Awaiting Buyer Approval' && (
                            <button
                              type="button"
                              disabled={busyActionId === reqItem.id}
                              onClick={() => void handleBuyerCustomizationAction(reqItem, 'approve_terms')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1B3B2F] text-white font-semibold hover:bg-[#132920] disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Approve Timeline &amp; Quote
                            </button>
                          )}

                          {!isClosed && (
                            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                              <input
                                type="text"
                                value={modDrafts[reqItem.id] || ''}
                                onChange={(e) =>
                                  setModDrafts((prev) => ({ ...prev, [reqItem.id]: e.target.value }))
                                }
                                placeholder="Optional change note or message..."
                                className="flex-1 min-w-[160px] px-3 py-1.5 bg-[#F7F1E6] border border-[#29251F]/20"
                              />
                              <button
                                type="button"
                                disabled={busyActionId === reqItem.id}
                                onClick={() =>
                                  void handleBuyerCustomizationAction(reqItem, 'request_modification')
                                }
                                className="px-3 py-1.5 border border-[#A64B35]/50 text-[#A64B35] hover:bg-[#A64B35] hover:text-white"
                              >
                                Request Modification
                              </button>
                              <button
                                type="button"
                                disabled={busyActionId === reqItem.id}
                                onClick={() => void handleBuyerCustomizationAction(reqItem, 'cancel')}
                                className="px-3 py-1.5 border border-[#8C2D2D]/40 text-[#8C2D2D] hover:bg-[#8C2D2D] hover:text-white"
                              >
                                Cancel
                              </button>
                            </div>
                          )}

                          {isCompleted && reqItem.passportId && (
                            <Link
                              to={`/passport/${encodeURIComponent(reqItem.passportId)}`}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1B3B2F] text-white font-semibold hover:bg-[#132920]"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 text-[#C8A253]" />
                              View Verified Kala Passport
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                          )}

                          {isCompleted && !reqItem.passportId && (
                            <button
                              type="button"
                              disabled={busyActionId === reqItem.id || reqItem.passportRequested}
                              onClick={() => void handleBuyerCustomizationAction(reqItem, 'request_passport')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#53634A] text-white font-medium hover:bg-[#3F4D37] disabled:opacity-60"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              {reqItem.passportRequested
                                ? 'Kala Passport Requested ✓'
                                : 'Request Verified Kala Passport'}
                            </button>
                          )}

                          {reqItem.history && reqItem.history.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedHistory((prev) => ({
                                  ...prev,
                                  [reqItem.id]: !prev[reqItem.id],
                                }))
                              }
                              className="text-[11px] text-[#665D52] underline ml-auto"
                            >
                              {historyOpen ? 'Hide Timeline' : `History (${reqItem.history.length})`}
                            </button>
                          )}
                        </div>

                        {historyOpen && reqItem.history && (
                          <div className="pt-2 border-t border-[#29251F]/10 space-y-1.5">
                            {reqItem.history.map((h) => (
                              <div key={h.id} className="flex flex-wrap items-baseline gap-2 text-[11px]">
                                <span className="font-mono text-[#665D52]">
                                  {new Date(h.timestamp).toLocaleString()}
                                </span>
                                <span className="font-semibold text-[#29251F]">{h.actorName}:</span>
                                <span className="text-[#58635D]">
                                  {h.action}
                                  {h.note ? ` — "${h.note}"` : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: NOTIFICATIONS */}
      {tab === 'notifications' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-3xl text-[#29251F] inline-flex items-center gap-2">
                <Bell className="w-6 h-6 text-[#A64B35]" />
                Your Notifications ({notifications.length})
              </h2>
              <p className="text-xs text-[#665D52]">
                Real-time alerts for orders, customization proposals, deadline updates, Kala Passports, and support replies.
              </p>
            </div>
            {unreadNotificationCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllNotificationsRead()}
                className="px-4 py-2 bg-[#1B3B2F] text-white text-xs font-medium hover:bg-[#132920]"
              >
                Mark All Read
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <div className="bg-[#FBF8F2] border border-[#29251F]/10 p-10 text-center text-sm text-[#665D52]">
              No notifications yet. Order updates and artisan responses will appear here.
            </div>
          ) : (
            <div className="space-y-2.5">
              {notifications.map((n) => {
                const isRead = Boolean(n.isRead ?? n.read);
                const destUrl = n.relatedUrl;
                return (
                  <div
                    key={n.id}
                    className={`p-4 border flex flex-wrap items-start justify-between gap-3 ${
                      isRead
                        ? 'bg-[#FBF8F2] border-[#29251F]/10'
                        : 'bg-[#FFFDF9] border-[#B85A3F]/50'
                    }`}
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center gap-2">
                        {!isRead && <span className="w-2 h-2 rounded-full bg-[#B85A3F]" />}
                        <span className="font-semibold text-[#29251F]">{n.title}</span>
                        <span className="font-mono text-[10px] text-[#665D52]">
                          {new Date(n.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-[#665D52]">{n.message}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {destUrl && (
                        <Link
                          to={destUrl}
                          onClick={() => {
                            if (!isRead) void markNotificationRead(n.id);
                          }}
                          className="px-3 py-1.5 bg-[#A64B35] text-white text-[11px] font-medium hover:bg-[#8A3B28]"
                        >
                          Open →
                        </Link>
                      )}
                      {!isRead && (
                        <button
                          type="button"
                          onClick={() => void markNotificationRead(n.id)}
                          className="px-2.5 py-1.5 border border-[#29251F]/20 text-[11px] text-[#665D52]"
                        >
                          Mark Read
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: WISHLIST */}
      {tab === 'wishlist' && (
        <div>
          {wishlistedProducts.length === 0 ? (
            <div className="bg-[#FBF8F2] border border-[#29251F]/10 p-10 text-center space-y-3">
              <p className="font-serif text-2xl">Your wishlist is empty</p>
              <Link to="/marketplace" className="inline-block px-5 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-sm">
                Browse Handcrafted Creations
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {wishlistedProducts.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: RECENT & RECOMMENDED */}
      {tab === 'discover' && (
        <div className="space-y-10">
          {recentProducts.length > 0 && (
            <div className="space-y-4">
              <h2 className="font-serif text-2xl text-[#29251F]">Recently Viewed</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {recentProducts.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            </div>
          )}
          <div className="space-y-4">
            <h2 className="font-serif text-2xl text-[#29251F]">Curated Recommendations</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {recommended.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: PROFILE & SUPPORT */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-6 bg-[#FBF8F2] border border-[#29251F]/12 p-6 space-y-4"
          >
            <h2 className="font-serif text-2xl text-[#29251F]">Account Details</h2>
            <label className="block space-y-1">
              <span className="text-xs text-[#665D52]">Full Name</span>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#665D52]">Phone Number</span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#665D52]">City / District</span>
              <input
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-sm font-medium"
            >
              {savingProfile ? 'Saving...' : 'Save Account Settings'}
            </button>
          </form>

          <div className="lg:col-span-6 bg-[#FBF8F2] border border-[#29251F]/12 p-6 space-y-5">
            <h2 className="font-serif text-2xl text-[#29251F]">Support & Feedback</h2>
            <form onSubmit={handleComplaintSubmit} className="space-y-3">
              <input
                type="text"
                required
                value={complaintSubject}
                onChange={(e) => setComplaintSubject(e.target.value)}
                placeholder="Subject (e.g. Order question, customization care)"
                className="w-full px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-sm"
              />
              <textarea
                required
                rows={3}
                value={complaintMessage}
                onChange={(e) => setComplaintMessage(e.target.value)}
                placeholder="Describe how we can help..."
                className="w-full px-3.5 py-2.5 bg-[#F7F1E6] border border-[#29251F]/20 text-sm"
              />
              <button
                type="submit"
                disabled={sendingTicket}
                className="px-5 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-sm font-medium hover:bg-[#8A3B28]"
              >
                {sendingTicket ? 'Submitting...' : 'Submit Support Request'}
              </button>
            </form>

            {myComplaints.length > 0 && (
              <div className="pt-4 border-t border-[#29251F]/10 space-y-2.5">
                <p className="text-xs uppercase tracking-widest text-[#665D52]">Your Tickets</p>
                {myComplaints.map((c) => (
                  <div key={c.id} className="p-3 bg-[#F7F1E6] text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="font-medium text-[#29251F]">{c.subject}</span>
                      <span className="text-[#A64B35]">{c.status}</span>
                    </div>
                    {c.adminNote && <p className="text-[#53634A]">Admin note: {c.adminNote}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      <ImageLightboxModal
        isOpen={Boolean(lightboxImage)}
        imageUrl={lightboxImage}
        title="Custom Design Reference"
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
}
