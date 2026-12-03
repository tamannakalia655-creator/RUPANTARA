import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Headphones,
  HelpCircle,
  LogOut,
  Maximize2,
  Package,
  Plus,
  Recycle,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useApp } from '../context/AppContext';
import { PRODUCT_CATEGORIES } from '../data/seedData';
import type {
  AiChatMessage,
  AppNotification,
  ArtisanCustomizationRequest,
  ArtisanProfile,
  ArtisanVoiceArtifact,
  CraftLoopPlan,
  CraftPassport,
  Enquiry,
  Order,
  OrderStatus,
  Product,
  ProductCategory,
  Review,
} from '../types';
import { SafeImage } from '../components/SafeImage';
import { ImageLightboxModal } from '../components/ImageLightboxModal';
import {
  ArtisanVoiceWorkspace,
  type NotebookSourcePreset,
} from '../components/ai/ArtisanVoiceWorkspace';
import { CraftLoopWorkspace } from '../components/ai/CraftLoopWorkspace';
import {
  deleteProductFromFirestore,
  syncProductGalleryToFirestore,
} from '../lib/firebase';

const CRAFT_ID_TO_CATEGORY: Record<string, ProductCategory> = {
  'sabai-grass': 'Sabai Grass Craft',
  'dhokra-craft': 'Dhokra Metal Craft',
  'terracotta-craft': 'Terracotta & Clay Art',
  'stone-carving': 'Stone Carving',
  'cane-bamboo': 'Cane & Bamboo Craft',
  'sal-leaf-craft': 'Sal Leaf Craft',
  'tribal-jewellery': 'Tribal Jewellery',
  'tassar-textiles': 'Tassar Textiles',
  'wooden-crafts': 'Wooden Crafts',
  'traditional-folk-art': 'Traditional Folk Art',
  'brass-bell-metal': 'Brass & Bell Metal',
  'lacquered-toys': 'Lacquered Toys & Local Crafts',
};

function getDefaultCategoryForCraft(craftId?: string): ProductCategory {
  if (craftId && CRAFT_ID_TO_CATEGORY[craftId]) {
    return CRAFT_ID_TO_CATEGORY[craftId];
  }
  return PRODUCT_CATEGORIES[0];
}

interface ArtisanDashboardData {
  profile: ArtisanProfile;
  products: Product[];
  orders: Order[];
  enquiries: Enquiry[];
  customizationRequests: ArtisanCustomizationRequest[];
  reviews: Review[];
  passports: CraftPassport[];
  notifications: AppNotification[];
  unreadNotificationCount: number;
}

type ArtisanTab =
  | 'products'
  | 'customizations'
  | 'orders'
  | 'notifications'
  | 'voice'
  | 'craftloop'
  | 'passports'
  | 'profile';

interface ReqActionDraft {
  feasibilityConfirmed: boolean;
  expectedProductionDays: string;
  committedCompletionDate: string;
  proposedPrice: string;
  artisanReply: string;
  rejectionReason: string;
}

function getDeadlineBadge(targetDate?: string, status?: string) {
  if (!targetDate) return null;
  if (
    status === 'Completed' ||
    status === 'COMPLETED' ||
    status === 'Rejected' ||
    status === 'Cancelled'
  ) {
    return null;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${targetDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(due.getTime())) return null;
  const diffDays = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return {
      label: `Overdue by ${Math.abs(diffDays)}d`,
      cls: 'bg-[#8C2D2D]/12 text-[#8C2D2D] border-[#8C2D2D]/30',
    };
  }
  if (diffDays === 0) {
    return {
      label: 'Due Today',
      cls: 'bg-[#B85A3F]/15 text-[#B85A3F] border-[#B85A3F]/30',
    };
  }
  if (diffDays <= 3) {
    return {
      label: `Urgent · ${diffDays}d left`,
      cls: 'bg-[#C8A253]/20 text-[#8A5D12] border-[#C8A253]/50',
    };
  }
  return {
    label: `${diffDays}d remaining`,
    cls: 'bg-[#1B3B2F]/10 text-[#1B3B2F] border-[#1B3B2F]/20',
  };
}

export function ArtisanDashboardPage() {
  const {
    user,
    crafts,
    apiFetch,
    logout,
    refreshCatalog,
    refreshNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    showToast,
  } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTabParam = searchParams.get('tab') as ArtisanTab | null;
  const [tab, setTab] = useState<ArtisanTab>(() => {
    if (searchParams.get('prefillTitle')) return 'products';
    if (
      initialTabParam &&
      [
        'products',
        'customizations',
        'orders',
        'notifications',
        'voice',
        'craftloop',
        'passports',
        'profile',
      ].includes(initialTabParam)
    ) {
      return initialTabParam;
    }
    return 'products';
  });

  function switchTab(next: ArtisanTab) {
    setTab(next);
    setSearchParams(next === 'products' ? {} : { tab: next }, { replace: true });
  }

  const [data, setData] = useState<ArtisanDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [showBellDropdown, setShowBellDropdown] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread'>('all');
  const [orderFilter, setOrderFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Add Product Form
  const [newName, setNewName] = useState(() => searchParams.get('prefillTitle') || '');
  const [newPrice, setNewPrice] = useState('1250');
  const [newStock, setNewStock] = useState('10');
  const [newCategory, setNewCategory] = useState<ProductCategory>(() => {
    const incoming = searchParams.get('prefillCategory') as ProductCategory | null;
    return incoming && PRODUCT_CATEGORIES.includes(incoming) ? incoming : PRODUCT_CATEGORIES[0];
  });
  const [newCraftId, setNewCraftId] = useState('sabai-grass');
  const [newDescription, setNewDescription] = useState(() => searchParams.get('prefillDesc') || '');
  const [newMaterials, setNewMaterials] = useState('Hand-harvested Mayurbhanj natural fibres');
  const [newCustomizable, setNewCustomizable] = useState(true);
  const [newImageData, setNewImageData] = useState('');
  const [creatingProduct, setCreatingProduct] = useState(false);

  // Edit Product Modal State
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editName, setEditName] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editStock, setEditStock] = useState('');
  const [editCategory, setEditCategory] = useState<ProductCategory>(PRODUCT_CATEGORIES[0]);
  const [editCraftId, setEditCraftId] = useState('sabai-grass');
  const [editMaterials, setEditMaterials] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCustomizable, setEditCustomizable] = useState(true);
  const [editImageData, setEditImageData] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Customization Requests Drafts & Timeline Toggles
  const [reqDrafts, setReqDrafts] = useState<Record<string, ReqActionDraft>>({});
  const [expandedHistory, setExpandedHistory] = useState<Record<string, boolean>>({});
  const [busyReqId, setBusyReqId] = useState<string | null>(null);

  // Issue Verified Kala Passport Modal (STRICTLY for Completed custom requests or Delivered orders)
  const [passportTarget, setPassportTarget] = useState<{
    type: 'request' | 'order';
    id: string;
    title: string;
    defaultPhoto?: string;
  } | null>(null);
  const [ppTitle, setPpTitle] = useState('');
  const [ppMaterials, setPpMaterials] = useState('');
  const [ppMethods, setPpMethods] = useState('');
  const [ppCompletionDate, setPpCompletionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [ppPhotoDataUrl, setPpPhotoDataUrl] = useState('');
  const [ppPhysicalVerified, setPpPhysicalVerified] = useState(false);
  const [issuingPassport, setIssuingPassport] = useState(false);

  // Profile Edit State
  const [studioName, setStudioName] = useState('');
  const [district, setDistrict] = useState('');
  const [village, setVillage] = useState('');
  const [bio, setBio] = useState('');
  const [story, setStory] = useState('');
  const [availabilityStatus, setAvailabilityStatus] = useState<'Available' | 'Limited Slots' | 'Busy' | 'Unavailable'>('Available');
  const [typicalTurnaroundDays, setTypicalTurnaroundDays] = useState('12');
  const [savingProfile, setSavingProfile] = useState(false);

  // Enquiry Replies
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Embedded AI Modules State
  const [aiMode, setAiMode] = useState<'description' | 'translate' | 'title' | 'caption' | 'enquiry' | 'pricing'>('description');
  const [aiInput, setAiInput] = useState('Hand-coiled Gohaldihi Sabai grass storage basket with terracotta accent band');
  const [aiOutput, setAiOutput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [voiceMessages, setVoiceMessages] = useState<AiChatMessage[]>([
    {
      id: 'art-av-init',
      role: 'assistant',
      text: 'Namaskar! Welcome to ARTISAN VOICE AI inside your Studio. Speak or type in Odia, Hindi, or English to create polished product listings, or use NotebookLM Audio to hear any buyer customization request explained in Odia (ଓଡ଼ିଆ) or Hindi (हिन्दी).',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [voiceArtifact, setVoiceArtifact] = useState<ArtisanVoiceArtifact | null>(null);
  const [notebookPreset, setNotebookPreset] = useState<NotebookSourcePreset | null>(null);

  const [craftLoopMessages, setCraftLoopMessages] = useState<AiChatMessage[]>([
    {
      id: 'art-cl-init',
      role: 'assistant',
      text: 'Namaskar! Share leftover studio materials (Sabai offcuts, Tassar yarn remnants, clay scraps, or brass trimmings) to generate zero-waste product ideas you can list directly in My Products.',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [craftLoopPlan, setCraftLoopPlan] = useState<CraftLoopPlan | null>(null);
  const [craftLoopImageUrl, setCraftLoopImageUrl] = useState<string | null>(null);

  const [imageGenEnabled, setImageGenEnabled] = useState(false);
  const [configuredImageModel, setConfiguredImageModel] = useState('@cf/black-forest-labs/flux-1-schnell');
  const [imageSetupHint, setImageSetupHint] = useState(
    'Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN to enable Cloudflare FLUX image generation.'
  );

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<ArtisanDashboardData>('/api/artisan/dashboard');
      setData(res);
      if (res.profile) {
        setStudioName(res.profile.studioName);
        setDistrict(res.profile.district);
        setVillage(res.profile.village);
        setBio(res.profile.bio);
        setStory(res.profile.story);
        setAvailabilityStatus(res.profile.availabilityStatus || 'Available');
        setTypicalTurnaroundDays(String(res.profile.typicalTurnaroundDays || 12));
        if (res.profile.craftId) {
          setNewCraftId(res.profile.craftId);
          if (!searchParams.get('prefillCategory')) {
            setNewCategory(getDefaultCategoryForCraft(res.profile.craftId));
          }
        }
      }
      // Seed defaults for customization request forms
      const nextDrafts: Record<string, ReqActionDraft> = {};
      for (const req of res.customizationRequests || []) {
        nextDrafts[req.id] = {
          feasibilityConfirmed: Boolean(req.artisanConfirmedFeasibility),
          expectedProductionDays: String(
            req.expectedProductionDays || res.profile?.typicalTurnaroundDays || 12
          ),
          committedCompletionDate:
            req.committedCompletionDate ||
            req.preferredCompletionDate ||
            new Date(Date.now() + 12 * 86400000).toISOString().slice(0, 10),
          proposedPrice: String(req.proposedPrice || req.requestedBudget || req.estimatedPrice || 1500),
          artisanReply: req.artisanReply || '',
          rejectionReason: req.rejectionReason || '',
        };
      }
      setReqDrafts((prev) => ({ ...nextDrafts, ...prev }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load artisan workspace.', 'error');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, showToast]);

  useEffect(() => {
    void loadDashboard();
    apiFetch<{
      imageGenerationEnabled?: boolean;
      imageModel?: string;
      imageSetupHint?: string;
    }>('/api/ai/capabilities')
      .then((cap) => {
        setImageGenEnabled(Boolean(cap.imageGenerationEnabled));
        if (cap.imageModel) setConfiguredImageModel(cap.imageModel);
        if (cap.imageSetupHint) setImageSetupHint(cap.imageSetupHint);
      })
      .catch(() => {});
  }, [loadDashboard, apiFetch]);

  function getReqDraft(reqItem: ArtisanCustomizationRequest): ReqActionDraft {
    return (
      reqDrafts[reqItem.id] || {
        feasibilityConfirmed: Boolean(reqItem.artisanConfirmedFeasibility),
        expectedProductionDays: String(
          reqItem.expectedProductionDays || data?.profile?.typicalTurnaroundDays || 12
        ),
        committedCompletionDate:
          reqItem.committedCompletionDate ||
          reqItem.preferredCompletionDate ||
          new Date(Date.now() + 12 * 86400000).toISOString().slice(0, 10),
        proposedPrice: String(
          reqItem.proposedPrice || reqItem.requestedBudget || reqItem.estimatedPrice || 1500
        ),
        artisanReply: reqItem.artisanReply || '',
        rejectionReason: reqItem.rejectionReason || '',
      }
    );
  }

  function updateReqDraft(reqId: string, patch: Partial<ReqActionDraft>) {
    setReqDrafts((prev) => {
      const existing = prev[reqId] || {
        feasibilityConfirmed: false,
        expectedProductionDays: '12',
        committedCompletionDate: new Date(Date.now() + 12 * 86400000).toISOString().slice(0, 10),
        proposedPrice: '1500',
        artisanReply: '',
        rejectionReason: '',
      };
      return { ...prev, [reqId]: { ...existing, ...patch } };
    });
  }

  function readFileAsDataUrl(file: File, onReady: (dataUrl: string) => void) {
    if (file.size > 4_000_000) {
      showToast('Please select an image under 4 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') onReady(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleAddProduct(e: React.FormEvent) {
    e.preventDefault();
    setCreatingProduct(true);
    try {
      const res = await apiFetch<{ product: Product; persisted?: boolean; supabaseSynced?: boolean }>(
        '/api/artisan/products',
        {
          method: 'POST',
          body: JSON.stringify({
            name: newName,
            price: Number(newPrice),
            stock: Number(newStock),
            category: newCategory,
            craftId: newCraftId,
            description: newDescription,
            materials: newMaterials,
            customizable: newCustomizable,
            image: newImageData || undefined,
          }),
        }
      );
      if (res?.product) {
        void syncProductGalleryToFirestore(res.product);
      }
      showToast('Product saved permanently to your studio catalog.');
      setNewName('');
      setNewDescription('');
      setNewImageData('');
      await loadDashboard();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add product.', 'error');
    } finally {
      setCreatingProduct(false);
    }
  }

  function openEditProduct(prod: Product) {
    setEditingProduct(prod);
    setEditName(prod.name);
    setEditPrice(String(prod.price));
    setEditStock(String(prod.stock));
    setEditCategory(
      PRODUCT_CATEGORIES.includes(prod.category) ? prod.category : getDefaultCategoryForCraft(prod.craftId)
    );
    setEditCraftId(prod.craftId || data?.profile?.craftId || 'sabai-grass');
    setEditMaterials(prod.materials);
    setEditDescription(prod.description);
    setEditCustomizable(prod.customizable);
    setEditImageData('');
  }

  async function handleSaveProductEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProduct) return;
    setSavingEdit(true);
    try {
      const res = await apiFetch<{ product: Product }>(`/api/artisan/products/${editingProduct.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          price: Number(editPrice),
          stock: Number(editStock),
          category: editCategory,
          craftId: editCraftId,
          materials: editMaterials.trim(),
          description: editDescription.trim(),
          customizable: editCustomizable,
          image: editImageData || undefined,
        }),
      });
      if (res?.product) {
        void syncProductGalleryToFirestore(res.product);
      }
      showToast(`Saved permanent changes to "${editName.trim()}".`);
      setEditingProduct(null);
      await loadDashboard();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save product edits.', 'error');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleStockDelta(product: Product, delta: number) {
    const nextStock = Math.max(0, product.stock + delta);
    try {
      const res = await apiFetch<{ product: Product }>(`/api/artisan/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stock: nextStock }),
      });
      if (res?.product) {
        void syncProductGalleryToFirestore(res.product);
      }
      await loadDashboard();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Stock update failed.', 'error');
    }
  }

  async function handleToggleOutOfStock(product: Product) {
    const nextStock = product.stock === 0 ? 5 : 0;
    try {
      const res = await apiFetch<{ product: Product }>(`/api/artisan/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stock: nextStock }),
      });
      if (res?.product) {
        void syncProductGalleryToFirestore(res.product);
      }
      showToast(
        nextStock === 0
          ? `"${product.name}" marked Out of Stock (saved permanently).`
          : `"${product.name}" restocked to ${nextStock} units (saved permanently).`
      );
      await loadDashboard();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update stock status.', 'error');
    }
  }

  async function handleToggleCustomizable(product: Product) {
    try {
      const res = await apiFetch<{ product: Product }>(`/api/artisan/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ customizable: !product.customizable }),
      });
      if (res?.product) {
        void syncProductGalleryToFirestore(res.product);
      }
      await loadDashboard();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not toggle customization.', 'error');
    }
  }

  async function handleDeleteProduct(productId: string) {
    try {
      await apiFetch(`/api/artisan/products/${productId}`, { method: 'DELETE' });
      void deleteProductFromFirestore(productId);
      setConfirmDeleteId(null);
      showToast('Listing permanently deleted from your studio.', 'info');
      await loadDashboard();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  }

  async function handleAcceptOrProposeRequest(
    reqItem: ArtisanCustomizationRequest,
    requiresBuyerApproval: boolean
  ) {
    const draft = getReqDraft(reqItem);
    if (!draft.feasibilityConfirmed) {
      showToast('Please tick the feasibility confirmation checkbox first.', 'error');
      return;
    }
    setBusyReqId(reqItem.id);
    try {
      await apiFetch(`/api/artisan/customization-requests/${reqItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: requiresBuyerApproval ? 'Awaiting Buyer Approval' : 'Accepted',
          artisanConfirmedFeasibility: true,
          expectedProductionDays: Number(draft.expectedProductionDays),
          committedCompletionDate: draft.committedCompletionDate,
          proposedPrice: Number(draft.proposedPrice),
          requiresBuyerApproval,
          artisanReply: draft.artisanReply.trim() || undefined,
        }),
      });
      showToast(
        requiresBuyerApproval
          ? 'Revised timeline & quote sent to buyer for approval.'
          : 'Customization request accepted with committed deadline!'
      );
      await loadDashboard();
      await refreshNotifications();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusyReqId(null);
    }
  }

  async function handleDeclineRequest(reqItem: ArtisanCustomizationRequest) {
    const draft = getReqDraft(reqItem);
    const reason = (draft.rejectionReason || draft.artisanReply).trim();
    if (reason.length < 4) {
      showToast('Please enter a clear reason before declining this customization request.', 'error');
      return;
    }
    setBusyReqId(reqItem.id);
    try {
      await apiFetch(`/api/artisan/customization-requests/${reqItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'Rejected',
          rejectionReason: reason,
          artisanReply: reason,
        }),
      });
      showToast('Customization request declined and buyer notified.', 'info');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not decline request.', 'error');
    } finally {
      setBusyReqId(null);
    }
  }

  async function handleModificationRequest(reqItem: ArtisanCustomizationRequest) {
    const draft = getReqDraft(reqItem);
    if (draft.artisanReply.trim().length < 4) {
      showToast('Describe the modification you are requesting in the Studio Note box.', 'error');
      return;
    }
    setBusyReqId(reqItem.id);
    try {
      await apiFetch(`/api/artisan/customization-requests/${reqItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'Modification Requested',
          artisanReply: draft.artisanReply.trim(),
          committedCompletionDate: draft.committedCompletionDate,
          proposedPrice: Number(draft.proposedPrice) || undefined,
        }),
      });
      showToast('Modification request sent to the buyer.');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not request modification.', 'error');
    } finally {
      setBusyReqId(null);
    }
  }

  async function handleProgressStatus(
    reqItem: ArtisanCustomizationRequest,
    nextStatus: 'In Production' | 'Ready for Dispatch' | 'Completed'
  ) {
    const draft = getReqDraft(reqItem);
    setBusyReqId(reqItem.id);
    try {
      await apiFetch(`/api/artisan/customization-requests/${reqItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          artisanReply: draft.artisanReply.trim() || undefined,
        }),
      });
      showToast(`Customization marked "${nextStatus}". Buyer notified.`);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Progress update failed.', 'error');
    } finally {
      setBusyReqId(null);
    }
  }

  function openPassportModal(target: {
    type: 'request' | 'order';
    id: string;
    title: string;
    defaultPhoto?: string;
  }) {
    setPassportTarget(target);
    setPpTitle(target.title);
    setPpMaterials(data?.profile?.craftSpecialty ? `Authentic ${data.profile.craftSpecialty} materials` : '');
    setPpMethods('Handcrafted using traditional Mayurbhanj cluster methods');
    setPpCompletionDate(new Date().toISOString().slice(0, 10));
    setPpPhotoDataUrl('');
    setPpPhysicalVerified(false);
  }

  async function handleIssuePassport(e: React.FormEvent) {
    e.preventDefault();
    if (!passportTarget) return;
    if (!ppPhysicalVerified) {
      showToast(
        'You must confirm the physical handcrafted product is completed before issuing a Kala Passport.',
        'error'
      );
      return;
    }
    setIssuingPassport(true);
    try {
      const res = await apiFetch<{ passport: CraftPassport }>('/api/artisan/passports', {
        method: 'POST',
        body: JSON.stringify({
          physicalProductVerified: true,
          customizationRequestId: passportTarget.type === 'request' ? passportTarget.id : undefined,
          orderId: passportTarget.type === 'order' ? passportTarget.id : undefined,
          craftId: data?.profile?.craftId,
          productTitle: ppTitle.trim(),
          materials: ppMaterials
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          traditionalMethods: ppMethods
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          completionDate: ppCompletionDate,
          productPhotoUrl: ppPhotoDataUrl || passportTarget.defaultPhoto,
        }),
      });
      showToast(`Verified Kala Passport ${res.passport.accessionCode} issued with scannable QR!`);
      setPassportTarget(null);
      await loadDashboard();
      await refreshCatalog();
      switchTab('passports');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to issue Kala Passport.', 'error');
    } finally {
      setIssuingPassport(false);
    }
  }

  async function handleOrderStatus(orderId: string, status: OrderStatus) {
    try {
      await apiFetch(`/api/artisan/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast(`Order updated to ${status}.`);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  }

  async function handleReplyEnquiry(enqId: string) {
    const reply = (replyDrafts[enqId] || '').trim();
    if (!reply) return;
    try {
      await apiFetch(`/api/artisan/enquiries/${enqId}/reply`, {
        method: 'POST',
        body: JSON.stringify({ reply }),
      });
      showToast('Reply sent to buyer.');
      setReplyDrafts((prev) => ({ ...prev, [enqId]: '' }));
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send reply.', 'error');
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch('/api/artisan/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          studioName,
          district,
          village,
          bio,
          story,
          availabilityStatus,
          typicalTurnaroundDays: Number(typicalTurnaroundDays) || 12,
        }),
      });
      showToast('Artisan studio profile & availability updated.');
      await loadDashboard();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Profile update failed.', 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleRunArtisanAI(e: React.FormEvent) {
    e.preventDefault();
    setAiLoading(true);
    try {
      const res = await apiFetch<{ output: string }>('/api/ai/artisan-assist', {
        method: 'POST',
        body: JSON.stringify({
          mode: aiMode,
          input: aiInput,
          craftName: data?.profile?.craftSpecialty || 'Mayurbhanj Sabai Grass Craft',
        }),
      });
      setAiOutput(res.output);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Artisan AI unavailable.', 'error');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleNotifClick(n: AppNotification) {
    const alreadyRead = Boolean(n.isRead ?? n.read);
    if (!alreadyRead) {
      await markNotificationRead(n.id);
      await loadDashboard();
    }
    setShowBellDropdown(false);
    if (
      n.type === 'CUSTOMIZATION_REQUEST' ||
      n.type === 'CUSTOMIZATION_STATUS_UPDATED' ||
      n.type === 'CUSTOMIZATION_APPROVED' ||
      n.type === 'DEADLINE_REMINDER'
    ) {
      switchTab('customizations');
    } else if (n.type === 'ORDER_PLACED' || n.type === 'ORDER_CANCELLED' || n.type === 'ENQUIRY_RECEIVED') {
      switchTab('orders');
    } else if (n.type === 'PASSPORT_ISSUED') {
      switchTab('passports');
    } else if (n.relatedUrl && n.relatedUrl.startsWith('/')) {
      navigate(n.relatedUrl);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  if (loading || !data) {
    return (
      <div className="min-h-screen bg-[#F6F4EF] flex items-center justify-center p-10 text-sm text-[#58635D]">
        Loading Mayurbhanj Artisan Workspace...
      </div>
    );
  }

  const incomingRequests = data.customizationRequests || [];
  const pendingReqCount = incomingRequests.filter((r) =>
    ['Pending', 'PENDING_REVIEW', 'Modification Requested'].includes(r.status)
  ).length;
  const activeOrders = data.orders.filter(
    (o) => o.status !== 'Delivered' && o.status !== 'Cancelled'
  );
  const filteredOrders =
    orderFilter === 'active'
      ? activeOrders
      : orderFilter === 'completed'
        ? data.orders.filter((o) => o.status === 'Delivered' || o.status === 'Cancelled')
        : data.orders;
  const demoRevenue = data.orders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((sum, o) => {
      const myItemsTotal = o.items
        .filter((i) => i.artisanId === data.profile?.id)
        .reduce((s, i) => s + i.price * i.quantity, 0);
      return sum + myItemsTotal;
    }, 0);

  const allNotifications = data.notifications || [];
  const unreadCount = allNotifications.filter((n) => !(n.isRead ?? n.read)).length;
  const visibleNotifications =
    notifFilter === 'unread'
      ? allNotifications.filter((n) => !(n.isRead ?? n.read))
      : allNotifications;

  const availDot =
    availabilityStatus === 'Available'
      ? 'bg-[#2E7D54]'
      : availabilityStatus === 'Busy'
        ? 'bg-[#C8A253]'
        : 'bg-[#8C2D2D]';

  return (
    <div className="min-h-screen bg-[#F6F4EF] text-[#1C2420] flex flex-col">
      {/* DEDICATED ARTISAN WORKSPACE HEADER (NO BUYER NAVBAR) */}
      <header className="sticky top-0 z-30 bg-[#FFFFFF] border-b border-[#1C2420]/10 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#1B3B2F] text-[#C8A253] font-serif text-xl font-bold flex items-center justify-center shrink-0">
              R
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-serif text-xl font-semibold tracking-wide text-[#1B3B2F]">
                  RUPANTARA
                </span>
                <span className="px-2 py-0.5 rounded bg-[#B85A3F]/12 text-[#B85A3F] text-[10px] font-semibold uppercase tracking-wider whitespace-nowrap">
                  Artisan Workspace
                </span>
              </div>
              <p className="text-[11px] text-[#58635D] truncate flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${availDot}`} />
                {data.profile?.studioName || user?.fullName} · {data.profile?.village},{' '}
                {data.profile?.district}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Live Notification Bell Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowBellDropdown((v) => !v)}
                className="relative p-2 rounded-lg border border-[#1C2420]/15 bg-[#F8F7F4] hover:border-[#B85A3F] text-[#1C2420] transition-colors"
                aria-label="Studio notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#B85A3F] text-white text-[10px] font-mono font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showBellDropdown && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-[#FFFFFF] border border-[#1C2420]/15 rounded-xl shadow-xl overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-[#1C2420]/10 flex items-center justify-between bg-[#F8F7F4]">
                    <span className="text-xs font-semibold text-[#1C2420]">
                      Studio Alerts ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await markAllNotificationsRead();
                          await loadDashboard();
                        }}
                        className="text-[11px] text-[#B85A3F] hover:underline font-medium"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#1C2420]/8">
                    {allNotifications.length === 0 ? (
                      <p className="p-5 text-xs text-[#58635D] text-center">
                        No studio notifications yet.
                      </p>
                    ) : (
                      allNotifications.slice(0, 8).map((n) => {
                        const isRead = Boolean(n.isRead ?? n.read);
                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => void handleNotifClick(n)}
                            className={`w-full text-left px-4 py-3 text-xs hover:bg-[#F8F7F4] transition-colors ${
                              isRead ? 'bg-white' : 'bg-[#B85A3F]/5'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#1C2420] flex items-center gap-1.5">
                                {!isRead && <span className="w-1.5 h-1.5 rounded-full bg-[#B85A3F]" />}
                                {n.title}
                              </span>
                            </div>
                            <p className="text-[#58635D] mt-0.5 line-clamp-2">{n.message}</p>
                            <p className="font-mono text-[10px] text-[#58635D]/80 mt-1">
                              {new Date(n.createdAt).toLocaleString()}
                            </p>
                          </button>
                        );
                      })
                    )}
                  </div>
                  <div className="px-4 py-2.5 border-t border-[#1C2420]/10 bg-[#F8F7F4] text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setShowBellDropdown(false);
                        switchTab('notifications');
                      }}
                      className="text-xs font-medium text-[#1B3B2F] hover:underline"
                    >
                      Open All Notifications →
                    </button>
                  </div>
                </div>
              )}
            </div>

            <Link
              to="/help"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#1C2420]/15 bg-[#F8F7F4] text-xs font-medium text-[#1C2420] hover:border-[#B85A3F]"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[#B85A3F]" />
              Help Centre
            </Link>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B3B2F] text-white text-xs font-medium hover:bg-[#132920] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* CLEAN HORIZONTAL WORKSPACE NAVIGATION (NO SIDEBAR) */}
        <div className="border-t border-[#1C2420]/8 bg-[#FAF9F6]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1.5 overflow-x-auto py-2">
            {(
              [
                { id: 'products', label: `My Products (${data.products.length})`, icon: Store },
                {
                  id: 'customizations',
                  label: `Customizations (${incomingRequests.length})`,
                  badge: pendingReqCount,
                  icon: Sparkles,
                },
                {
                  id: 'orders',
                  label: `Orders (${data.orders.length})`,
                  badge: activeOrders.length,
                  icon: Package,
                },
                {
                  id: 'notifications',
                  label: 'Notifications',
                  badge: unreadCount,
                  icon: Bell,
                },
                { id: 'voice', label: 'Artisan Voice AI', icon: Headphones },
                { id: 'craftloop', label: 'CraftLoop', icon: Recycle },
                { id: 'passports', label: `Kala Passports (${data.passports.length})`, icon: ShieldCheck },
                { id: 'profile', label: 'Studio Profile', icon: UserCheck },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                    active
                      ? 'bg-[#1B3B2F] text-[#FFFFFF] shadow-xs'
                      : 'text-[#58635D] hover:bg-[#FFFFFF] hover:text-[#1C2420]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#C8A253]' : 'text-[#B85A3F]'}`} />
                  <span>{item.label}</span>
                  {'badge' in item && item.badge > 0 && (
                    <span
                      className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                        active ? 'bg-[#C8A253] text-[#10231C]' : 'bg-[#B85A3F] text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* MAIN WORKSPACE CONTENT */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 pb-24">
        {/* STUDIO KPI SUMMARY BAR */}
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[
            { label: 'My Studio Listings', value: data.products.length, target: 'products' as ArtisanTab },
            {
              label: 'Customization Requests',
              value: incomingRequests.length,
              sub: pendingReqCount > 0 ? `${pendingReqCount} awaiting reply` : 'All responded',
              target: 'customizations' as ArtisanTab,
            },
            {
              label: 'Active Orders',
              value: activeOrders.length,
              sub: `${data.orders.length} total`,
              target: 'orders' as ArtisanTab,
            },
            {
              label: 'Verified Passports',
              value: data.passports.length,
              target: 'passports' as ArtisanTab,
            },
            {
              label: 'Demo Studio Earnings',
              value: `₹${demoRevenue.toLocaleString('en-IN')}`,
              target: 'orders' as ArtisanTab,
            },
          ].map((kpi) => (
            <button
              key={kpi.label}
              type="button"
              onClick={() => switchTab(kpi.target)}
              className="text-left bg-[#FFFFFF] border border-[#1C2420]/10 hover:border-[#B85A3F]/50 rounded-xl p-4 transition-colors"
            >
              <p className="text-[11px] uppercase tracking-wider text-[#58635D]">{kpi.label}</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-[#1C2420] mt-1">
                {kpi.value}
              </p>
              {kpi.sub && <p className="text-[11px] text-[#B85A3F] mt-0.5">{kpi.sub}</p>}
            </button>
          ))}
        </section>

        {/* TAB 1: MY PRODUCTS (DEFAULT PRIMARY VIEW) */}
        {tab === 'products' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <form
              onSubmit={(e) => void handleAddProduct(e)}
              className="lg:col-span-5 bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl p-6 space-y-3.5"
            >
              <div className="space-y-0.5">
                <p className="text-[11px] uppercase tracking-widest text-[#B85A3F] font-semibold">
                  Studio Catalog
                </p>
                <h2 className="font-serif text-2xl text-[#1C2420] flex items-center gap-2">
                  <Plus className="w-4 h-4 text-[#B85A3F]" />
                  Add New Handcrafted Product
                </h2>
              </div>

              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Product Title (e.g., Hand-Coiled Sabai Fruit Basket)"
                className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#58635D]">Price (₹ INR)</span>
                  <input
                    type="number"
                    required
                    min={50}
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    className="w-full px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm font-mono"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#58635D]">Available Stock</span>
                  <input
                    type="number"
                    required
                    min={0}
                    value={newStock}
                    onChange={(e) => setNewStock(e.target.value)}
                    className="w-full px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm font-mono"
                  />
                </label>
              </div>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as ProductCategory)}
                className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={newCraftId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setNewCraftId(nextId);
                  setNewCategory(getDefaultCategoryForCraft(nextId));
                }}
                className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              >
                {crafts.map((c) => (
                  <option key={c.id} value={c.id}>
                    Mayurbhanj Craft: {c.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newMaterials}
                onChange={(e) => setNewMaterials(e.target.value)}
                placeholder="Materials used (e.g., Wild Sabai grass, organic cotton thread)"
                className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              />
              <textarea
                required
                rows={3}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Describe craftsmanship, dimensions, care instructions, and Mayurbhanj heritage story..."
                className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              />
              <label className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#F8F7F4] border border-dashed border-[#1C2420]/25 rounded-lg text-xs cursor-pointer hover:border-[#B85A3F]">
                <span className="inline-flex items-center gap-2 text-[#1C2420]">
                  <Upload className="w-4 h-4 text-[#B85A3F]" />
                  {newImageData ? 'Product Photo Selected ✓' : 'Upload Product Photo (optional)'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) readFileAsDataUrl(f, setNewImageData);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-[#1C2420]">
                <input
                  type="checkbox"
                  checked={newCustomizable}
                  onChange={(e) => setNewCustomizable(e.target.checked)}
                  className="accent-[#1B3B2F]"
                />
                Accept Custom Orders on this Product
              </label>
              <button
                type="submit"
                disabled={creatingProduct}
                className="w-full py-2.5 rounded-lg bg-[#1B3B2F] text-white text-sm font-semibold hover:bg-[#132920] disabled:opacity-50"
              >
                {creatingProduct ? 'Saving Listing...' : 'Save & Publish Listing'}
              </button>
            </form>

            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-2xl text-[#1C2420]">
                  Your Studio Listings ({data.products.length})
                </h2>
                <span className="text-xs text-[#58635D]">
                  Live stock &amp; edit controls sync immediately
                </span>
              </div>
              {data.products.length === 0 ? (
                <div className="bg-[#FFFFFF] border border-[#1C2420]/10 rounded-xl p-8 text-center text-sm text-[#58635D]">
                  No studio listings yet. Add your first handcrafted piece on the left.
                </div>
              ) : (
                data.products.map((prod) => (
                  <div
                    key={prod.id}
                    className="bg-[#FFFFFF] border border-[#1C2420]/12 rounded-xl p-4 flex flex-col sm:flex-row gap-4"
                  >
                    <div className="w-full sm:w-32 shrink-0 space-y-1.5">
                      <div className="relative w-full h-28 rounded-lg bg-[#EFE7D8] overflow-hidden border border-[#1C2420]/10">
                        <SafeImage
                          src={prod.images[0]}
                          alt={prod.imageAlt || prod.name}
                          className="w-full h-full object-cover"
                        />
                        {prod.images.length > 1 && (
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-[#10231C]/85 text-[#F8F7F4] text-[10px] font-medium tabular-nums">
                            {prod.images.length} photos
                          </span>
                        )}
                      </div>
                      {prod.images.length > 1 && (
                        <div className="flex items-center gap-1 overflow-x-auto">
                          {prod.images.slice(1, 5).map((imgUrl, idx) => (
                            <div
                              key={`${prod.id}-thumb-${idx}`}
                              className="w-7 h-7 rounded overflow-hidden border border-[#1C2420]/12 bg-[#EFE7D8] shrink-0"
                            >
                              <SafeImage
                                src={imgUrl}
                                alt={`${prod.name} photo ${idx + 2}`}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          ))}
                          {prod.images.length > 5 && (
                            <span className="text-[10px] text-[#58635D] pl-0.5 font-medium">
                              +{prod.images.length - 5}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="flex-1 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-serif text-xl text-[#1C2420] leading-snug">
                            {prod.name}
                          </h3>
                          <p className="text-xs text-[#58635D] mt-0.5">
                            {prod.craftName || crafts.find((c) => c.id === prod.craftId)?.name || prod.category}
                            {prod.craftName && prod.craftName !== prod.category ? ` · ${prod.category}` : ''} ·{' '}
                            <strong
                              className={
                                prod.approvalStatus === 'APPROVED'
                                  ? 'text-[#1B3B2F]'
                                  : prod.approvalStatus === 'REJECTED'
                                    ? 'text-[#8C2D2D]'
                                    : 'text-[#B85A3F]'
                              }
                            >
                              {prod.approvalStatus}
                            </strong>
                            {prod.stock === 0 && (
                              <span className="ml-2 text-[#8C2D2D] font-semibold">· Out of Stock</span>
                            )}
                          </p>
                        </div>
                        <span className="font-mono text-base font-semibold tabular-nums text-[#1C2420]">
                          ₹{prod.price.toLocaleString('en-IN')}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1C2420]/8">
                        <div className="flex flex-wrap items-center gap-2.5 text-xs">
                          <div className="inline-flex items-center gap-1.5">
                            <span className="text-[#58635D]">Stock:</span>
                            <button
                              type="button"
                              onClick={() => void handleStockDelta(prod, -1)}
                              className="w-6 h-6 rounded border border-[#1C2420]/20 bg-[#F8F7F4] hover:border-[#B85A3F]"
                            >
                              −
                            </button>
                            <span className="font-mono tabular-nums min-w-[20px] text-center">
                              {prod.stock}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleStockDelta(prod, 1)}
                              className="w-6 h-6 rounded border border-[#1C2420]/20 bg-[#F8F7F4] hover:border-[#B85A3F]"
                            >
                              +
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => void handleToggleOutOfStock(prod)}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                              prod.stock === 0
                                ? 'bg-[#1B3B2F] border-[#1B3B2F] text-white hover:bg-[#132920]'
                                : 'bg-[#8C2D2D]/8 border-[#8C2D2D]/30 text-[#8C2D2D] hover:bg-[#8C2D2D]/15'
                            }`}
                          >
                            {prod.stock === 0 ? 'Restock (+5)' : 'Mark Out of Stock'}
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleToggleCustomizable(prod)}
                            className={`px-2.5 py-1 rounded text-[11px] border ${
                              prod.customizable
                                ? 'bg-[#1B3B2F]/10 border-[#1B3B2F]/30 text-[#1B3B2F]'
                                : 'bg-[#F8F7F4] border-[#1C2420]/15 text-[#58635D]'
                            }`}
                          >
                            {prod.customizable ? 'Customizable ✓' : 'Standard Only'}
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditProduct(prod)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1C2420]/20 text-xs font-medium text-[#1C2420] hover:border-[#B85A3F]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          {confirmDeleteId === prod.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDeleteProduct(prod.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#8C2D2D] text-white text-xs font-semibold hover:bg-[#722222]"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1.5 rounded-lg border border-[#1C2420]/20 text-xs text-[#58635D]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(prod.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-[#8C2D2D] hover:bg-[#8C2D2D]/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 2: CUSTOMIZATION REQUESTS & DEADLINE WORKFLOW */}
        {tab === 'customizations' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-[#B85A3F] font-semibold">
                  Bespoke Commissions &amp; Deadline Tracker
                </p>
                <h2 className="font-serif text-3xl text-[#1C2420]">
                  Incoming Customization Requests ({incomingRequests.length})
                </h2>
                <p className="text-xs text-[#58635D] mt-1">
                  Review each buyer’s AI-generated concept, verify feasibility, confirm your committed completion date, and issue a Verified Kala Passport only after physical completion.
                </p>
              </div>
            </div>

            {incomingRequests.length === 0 ? (
              <div className="bg-[#FFFFFF] border border-[#1C2420]/10 rounded-xl p-10 text-center text-sm text-[#58635D]">
                No bespoke customization requests routed to your studio yet.
              </div>
            ) : (
              incomingRequests.map((reqItem) => {
                const draft = getReqDraft(reqItem);
                const deadlineBadge = getDeadlineBadge(
                  reqItem.committedCompletionDate || reqItem.preferredCompletionDate,
                  reqItem.status
                );
                const isCompleted =
                  reqItem.status === 'Completed' || reqItem.status === 'COMPLETED';
                const isClosed =
                  isCompleted || reqItem.status === 'Rejected' || reqItem.status === 'Cancelled';
                const canProgress =
                  reqItem.status === 'Accepted' ||
                  reqItem.status === 'ACCEPTED' ||
                  reqItem.status === 'In Production' ||
                  reqItem.status === 'Ready for Dispatch';
                const historyOpen = Boolean(expandedHistory[reqItem.id]);

                return (
                  <div
                    key={reqItem.id}
                    className="bg-[#FFFFFF] border border-[#1C2420]/14 rounded-2xl p-5 sm:p-6 space-y-5"
                  >
                    <div className="flex flex-col lg:flex-row gap-6">
                      {/* Exact Buyer-Generated Visual */}
                      <div className="w-full lg:w-56 shrink-0 space-y-2">
                        {reqItem.generatedImageUrl ? (
                          <div className="relative aspect-square rounded-xl overflow-hidden border border-[#1C2420]/15 bg-[#EFE7D8]">
                            <img
                              src={reqItem.generatedImageUrl}
                              alt={reqItem.designTitle}
                              onClick={() => setLightboxImage(reqItem.generatedImageUrl || null)}
                              className="w-full h-full object-cover cursor-zoom-in"
                            />
                            <button
                              type="button"
                              onClick={() => setLightboxImage(reqItem.generatedImageUrl || null)}
                              className="absolute bottom-2 right-2 px-2.5 py-1 rounded bg-[#1B3B2F]/90 text-white text-[11px] inline-flex items-center gap-1"
                            >
                              <Maximize2 className="w-3 h-3" /> Inspect Full
                            </button>
                          </div>
                        ) : (
                          <div className="aspect-square rounded-xl border border-dashed border-[#1C2420]/20 bg-[#F8F7F4] flex items-center justify-center text-xs text-[#58635D] p-4 text-center">
                            No AI visual image attached
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setNotebookPreset({
                              title: reqItem.designTitle,
                              description: `${reqItem.productType} (${reqItem.craftInspiration}): ${reqItem.designDescription}${
                                reqItem.materialPreferences
                                  ? ` Materials: ${reqItem.materialPreferences}.`
                                  : ''
                              }${reqItem.buyerNotes ? ` Buyer Note: ${reqItem.buyerNotes}` : ''}`,
                              imageUrl: reqItem.generatedImageUrl,
                            });
                            switchTab('voice');
                            showToast(
                              'Loaded customization brief into NotebookLM Odia / Hindi Audio Studio.',
                              'info'
                            );
                          }}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#692C36] text-white text-xs font-medium hover:bg-[#522029]"
                        >
                          <Headphones className="w-3.5 h-3.5" />
                          Explain in Odia / Hindi Audio
                        </button>
                      </div>

                      {/* Details & Controls */}
                      <div className="flex-1 space-y-4 text-xs">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-semibold text-[#B85A3F]">
                                {reqItem.requestNumber}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-[#1B3B2F]/10 text-[#1B3B2F] font-semibold">
                                {reqItem.status.replace(/_/g, ' ')}
                              </span>
                              {deadlineBadge && (
                                <span
                                  className={`px-2.5 py-0.5 rounded-full border font-semibold ${deadlineBadge.cls}`}
                                >
                                  {deadlineBadge.label}
                                </span>
                              )}
                              {reqItem.passportRequested && !reqItem.passportId && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#B85A3F]/12 text-[#B85A3F] border border-[#B85A3F]/30 font-semibold">
                                  <ShieldCheck className="w-3 h-3" />
                                  Kala Passport Requested
                                </span>
                              )}
                            </div>
                            <h3 className="font-serif text-2xl text-[#1C2420] mt-1">
                              {reqItem.designTitle}
                            </h3>
                            <p className="text-[#58635D]">
                              Buyer: <strong className="text-[#1C2420]">{reqItem.buyerName}</strong> (
                              {reqItem.buyerEmail}) · {reqItem.productType} · {reqItem.craftInspiration}
                            </p>
                          </div>

                          <div className="text-right font-mono">
                            <p className="text-base font-semibold text-[#1C2420]">
                              ₹
                              {(
                                reqItem.proposedPrice ||
                                reqItem.requestedBudget ||
                                reqItem.estimatedPrice ||
                                0
                              ).toLocaleString('en-IN')}
                            </p>
                            <p className="text-[11px] text-[#58635D]">
                              {reqItem.proposedPrice ? 'Proposed Quote' : 'Buyer Target Budget'}
                            </p>
                          </div>
                        </div>

                        {/* Brief & Specs Grid */}
                        <div className="p-3.5 rounded-xl bg-[#F8F7F4] border border-[#1C2420]/10 space-y-2">
                          <p className="text-[#1C2420] leading-relaxed">
                            <strong>Design Brief: </strong>
                            {reqItem.designDescription}
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[#1C2420]/8">
                            <div>
                              <span className="text-[10px] uppercase text-[#58635D] block">
                                Buyer Preferred Date
                              </span>
                              <span className="font-mono font-medium text-[#1C2420] inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-[#B85A3F]" />
                                {reqItem.preferredCompletionDate || 'Flexible'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] uppercase text-[#58635D] block">
                                Committed Date
                              </span>
                              <span className="font-mono font-semibold text-[#1B3B2F] inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {reqItem.committedCompletionDate || 'Not committed yet'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] uppercase text-[#58635D] block">
                                Materials / Colours / Size
                              </span>
                              <span className="text-[#1C2420]">
                                {[
                                  reqItem.materialPreferences,
                                  reqItem.colorPreferences,
                                  reqItem.sizeSpecifications,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || 'Follow AI visual'}
                              </span>
                            </div>
                          </div>
                          {reqItem.buyerNotes && (
                            <p className="text-[#B85A3F] pt-1">
                              <strong>Buyer Note:</strong> “{reqItem.buyerNotes}”
                            </p>
                          )}
                        </div>

                        {/* Feasibility, Timeline & Price Negotiation Form (When not closed) */}
                        {!isClosed && !canProgress && (
                          <div className="p-4 rounded-xl bg-[#FAF6EE] border border-[#C8A253]/40 space-y-3">
                            <p className="font-semibold text-[#1B3B2F] uppercase tracking-wider text-[11px]">
                              Feasibility Review &amp; Deadline Commitment
                            </p>
                            <label className="flex items-start gap-2 text-xs text-[#1C2420] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={draft.feasibilityConfirmed}
                                onChange={(e) =>
                                  updateReqDraft(reqItem.id, {
                                    feasibilityConfirmed: e.target.checked,
                                  })
                                }
                                className="mt-0.5 accent-[#1B3B2F]"
                              />
                              <span>
                                <strong>Feasibility Confirmation (Required):</strong> I confirm our studio has the materials, tools, and artisan capacity to handcraft this custom design faithfully.
                              </span>
                            </label>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <label className="block space-y-1">
                                <span className="text-[11px] text-[#58635D]">
                                  Expected Crafting Days
                                </span>
                                <input
                                  type="number"
                                  min={1}
                                  max={180}
                                  value={draft.expectedProductionDays}
                                  onChange={(e) =>
                                    updateReqDraft(reqItem.id, {
                                      expectedProductionDays: e.target.value,
                                    })
                                  }
                                  className="w-full px-3 py-2 bg-white border border-[#1C2420]/15 rounded-lg font-mono"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[11px] text-[#58635D]">
                                  Committed Completion Date
                                </span>
                                <input
                                  type="date"
                                  value={draft.committedCompletionDate}
                                  onChange={(e) =>
                                    updateReqDraft(reqItem.id, {
                                      committedCompletionDate: e.target.value,
                                    })
                                  }
                                  className="w-full px-3 py-2 bg-white border border-[#1C2420]/15 rounded-lg font-mono"
                                />
                              </label>
                              <label className="block space-y-1">
                                <span className="text-[11px] text-[#58635D]">
                                  Final / Proposed Price (₹)
                                </span>
                                <input
                                  type="number"
                                  min={100}
                                  value={draft.proposedPrice}
                                  onChange={(e) =>
                                    updateReqDraft(reqItem.id, { proposedPrice: e.target.value })
                                  }
                                  className="w-full px-3 py-2 bg-white border border-[#1C2420]/15 rounded-lg font-mono"
                                />
                              </label>
                            </div>

                            <input
                              type="text"
                              value={draft.artisanReply}
                              onChange={(e) =>
                                updateReqDraft(reqItem.id, { artisanReply: e.target.value })
                              }
                              placeholder="Studio message to buyer (materials, motif feasibility, or modification note)..."
                              className="w-full px-3 py-2 bg-white border border-[#1C2420]/15 rounded-lg"
                            />

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={busyReqId === reqItem.id}
                                onClick={() => void handleAcceptOrProposeRequest(reqItem, false)}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B3B2F] text-white font-semibold hover:bg-[#132920] disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Accept &amp; Commit Deadline
                              </button>
                              <button
                                type="button"
                                disabled={busyReqId === reqItem.id}
                                onClick={() => void handleAcceptOrProposeRequest(reqItem, true)}
                                className="px-3.5 py-2 rounded-lg bg-[#C8A253]/25 border border-[#C8A253] text-[#1C2420] font-semibold hover:bg-[#C8A253]/40 disabled:opacity-50"
                              >
                                Propose Revised Date / Price
                              </button>
                              <button
                                type="button"
                                disabled={busyReqId === reqItem.id}
                                onClick={() => void handleModificationRequest(reqItem)}
                                className="px-3.5 py-2 rounded-lg border border-[#B85A3F] text-[#B85A3F] font-medium hover:bg-[#B85A3F] hover:text-white disabled:opacity-50"
                              >
                                Request Modification
                              </button>
                              <button
                                type="button"
                                disabled={busyReqId === reqItem.id}
                                onClick={() => void handleDeclineRequest(reqItem)}
                                className="px-3.5 py-2 rounded-lg border border-[#8C2D2D]/40 text-[#8C2D2D] hover:bg-[#8C2D2D] hover:text-white disabled:opacity-50 ml-auto"
                              >
                                Decline with Reason
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Production Stage Controls (Once Accepted) */}
                        {canProgress && (
                          <div className="p-4 rounded-xl bg-[#1B3B2F]/6 border border-[#1B3B2F]/20 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-[#1B3B2F]">
                                Active Production Progress ({reqItem.productionProgress || 25}%)
                              </span>
                              <span className="font-mono text-[#58635D]">
                                Target: {reqItem.committedCompletionDate || reqItem.preferredCompletionDate}
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-[#1C2420]/10 overflow-hidden">
                              <div
                                className="h-full bg-[#1B3B2F] transition-all"
                                style={{ width: `${reqItem.productionProgress || 25}%` }}
                              />
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={draft.artisanReply}
                                onChange={(e) =>
                                  updateReqDraft(reqItem.id, { artisanReply: e.target.value })
                                }
                                placeholder="Optional progress update note for buyer..."
                                className="flex-1 min-w-[200px] px-3 py-1.5 bg-white border border-[#1C2420]/15 rounded-lg"
                              />
                              {(['In Production', 'Ready for Dispatch', 'Completed'] as const).map(
                                (stage) => (
                                  <button
                                    key={stage}
                                    type="button"
                                    disabled={busyReqId === reqItem.id || reqItem.status === stage}
                                    onClick={() => void handleProgressStatus(reqItem, stage)}
                                    className={`px-3.5 py-1.5 rounded-lg font-medium border transition-colors ${
                                      reqItem.status === stage
                                        ? 'bg-[#1B3B2F] text-white border-[#1B3B2F]'
                                        : 'bg-white text-[#1C2420] border-[#1C2420]/20 hover:border-[#B85A3F]'
                                    }`}
                                  >
                                    {stage}
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        )}

                        {/* Completed Piece -> STRICT Physical Kala Passport Issuance */}
                        {isCompleted && (
                          <div className="p-4 rounded-xl bg-[#1B3B2F]/8 border border-[#1B3B2F]/25 flex flex-wrap items-center justify-between gap-3">
                            <div className="space-y-0.5">
                              <p className="font-semibold text-[#1B3B2F] inline-flex items-center gap-1.5">
                                <ShieldCheck className="w-4 h-4 text-[#B85A3F]" />
                                Physical Piece Completed
                              </p>
                              <p className="text-[#58635D]">
                                {reqItem.passportId
                                  ? 'Verified Kala Passport has been issued with a scannable QR code.'
                                  : reqItem.passportRequested
                                    ? 'The buyer requested a Verified Kala Passport for this completed piece.'
                                    : 'Now that this physical piece is finished, you can issue its Verified Kala Passport.'}
                              </p>
                            </div>
                            {reqItem.passportId ? (
                              <Link
                                to={`/passport/${encodeURIComponent(reqItem.passportId)}`}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B3B2F] text-white font-semibold hover:bg-[#132920]"
                              >
                                View Kala Passport <ExternalLink className="w-3.5 h-3.5" />
                              </Link>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  openPassportModal({
                                    type: 'request',
                                    id: reqItem.id,
                                    title: reqItem.designTitle,
                                    defaultPhoto: reqItem.generatedImageUrl,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#B85A3F] text-white font-semibold hover:bg-[#99462E]"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                                Issue Verified Kala Passport
                              </button>
                            )}
                          </div>
                        )}

                        {/* History Toggle */}
                        {reqItem.history && reqItem.history.length > 0 && (
                          <div>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedHistory((prev) => ({
                                  ...prev,
                                  [reqItem.id]: !prev[reqItem.id],
                                }))
                              }
                              className="text-[11px] font-medium text-[#58635D] underline"
                            >
                              {historyOpen
                                ? 'Hide Activity Timeline'
                                : `View Activity Timeline (${reqItem.history.length})`}
                            </button>
                            {historyOpen && (
                              <div className="mt-2 pt-2 border-t border-[#1C2420]/10 space-y-1">
                                {reqItem.history.map((h) => (
                                  <p key={h.id} className="text-[11px] text-[#58635D]">
                                    <span className="font-mono text-[#1C2420]">
                                      {new Date(h.timestamp).toLocaleString()}
                                    </span>{' '}
                                    · <strong>{h.actorName}</strong>: {h.action}
                                    {h.note ? ` — "${h.note}"` : ''}
                                  </p>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 3: ORDERS, ENQUIRIES & REVIEWS */}
        {tab === 'orders' && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-3xl text-[#1C2420]">
                  Studio Orders ({filteredOrders.length})
                </h2>
                <p className="text-xs text-[#58635D]">
                  Update fulfillment stages and issue Verified Kala Passports for Delivered pieces.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {(['all', 'active', 'completed'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setOrderFilter(f)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize border ${
                      orderFilter === f
                        ? 'bg-[#1B3B2F] text-white border-[#1B3B2F]'
                        : 'bg-white text-[#58635D] border-[#1C2420]/15'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="bg-[#FFFFFF] border border-[#1C2420]/10 rounded-xl p-10 text-center text-sm text-[#58635D]">
                No orders in this filter.
              </div>
            ) : (
              filteredOrders.map((order) => {
                const existingPassport = data.passports.find(
                  (p) => p.linkedOrderId === order.id || p.relatedOrderId === order.id
                );
                return (
                  <div
                    key={order.id}
                    className="bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1C2420]/10 pb-4">
                      <div>
                        <p className="font-mono text-sm font-semibold text-[#1C2420]">
                          {order.orderNumber} · Buyer: {order.buyerName}
                        </p>
                        <p className="text-xs text-[#58635D]">
                          Ship to: {order.shippingAddress.city}, {order.shippingAddress.state} ·{' '}
                          {new Date(order.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="px-2.5 py-1 rounded-full bg-[#1B3B2F]/10 text-[#1B3B2F] text-xs font-semibold">
                          {order.status}
                        </span>
                        <p className="font-mono text-base font-semibold tabular-nums text-[#B85A3F] mt-1">
                          ₹{order.totalAmount.toLocaleString('en-IN')}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {order.items
                        .filter((item) => item.artisanId === data.profile?.id)
                        .map((item, idx) => (
                          <div
                            key={`${item.productId}-${idx}`}
                            className="p-3.5 rounded-xl bg-[#F8F7F4] border border-[#1C2420]/8 text-sm flex items-start justify-between gap-4"
                          >
                            <div>
                              <p className="font-medium text-[#1C2420]">
                                {item.name} × {item.quantity}
                              </p>
                              {item.customization && (
                                <p className="text-xs text-[#B85A3F] mt-0.5">
                                  Customized: {item.customization.productType} ·{' '}
                                  {item.customization.colorCombination} · {item.customization.placement}
                                </p>
                              )}
                            </div>
                            <span className="font-mono tabular-nums">
                              ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      {order.status !== 'Delivered' && order.status !== 'Cancelled' ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs text-[#58635D]">Update Stage:</span>
                          {(['Accepted', 'Crafting', 'Shipped', 'Delivered'] as OrderStatus[]).map(
                            (st) => (
                              <button
                                key={st}
                                type="button"
                                disabled={order.status === st}
                                onClick={() => void handleOrderStatus(order.id, st)}
                                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border ${
                                  order.status === st
                                    ? 'bg-[#1B3B2F] text-white border-[#1B3B2F]'
                                    : 'bg-[#F8F7F4] text-[#1C2420] border-[#1C2420]/15 hover:border-[#B85A3F]'
                                }`}
                              >
                                {st}
                              </button>
                            )
                          )}
                        </div>
                      ) : order.status === 'Delivered' ? (
                        existingPassport ? (
                          <Link
                            to={`/passport/${encodeURIComponent(existingPassport.id)}`}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B3B2F] text-white text-xs font-medium"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 text-[#C8A253]" />
                            Verified Passport Issued ({existingPassport.accessionCode})
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              openPassportModal({
                                type: 'order',
                                id: order.id,
                                title: order.items[0]?.name || `Order ${order.orderNumber}`,
                                defaultPhoto: order.items[0]?.image,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#B85A3F] text-white text-xs font-semibold hover:bg-[#99462E]"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Issue Verified Kala Passport
                          </button>
                        )
                      ) : (
                        <span className="text-xs text-[#8C2D2D]">Order cancelled</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {/* Customer Enquiries & Reviews */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4 border-t border-[#1C2420]/10">
              <div className="lg:col-span-7 space-y-3">
                <h3 className="font-serif text-2xl text-[#1C2420]">
                  Buyer Enquiries ({data.enquiries.length})
                </h3>
                {data.enquiries.length === 0 ? (
                  <p className="text-xs text-[#58635D]">No buyer enquiries yet.</p>
                ) : (
                  data.enquiries.map((enq) => (
                    <div
                      key={enq.id}
                      className="bg-[#FFFFFF] border border-[#1C2420]/10 rounded-xl p-4 space-y-2.5 text-xs"
                    >
                      <div className="flex justify-between text-[#58635D]">
                        <span>
                          <strong className="text-[#1C2420]">{enq.buyerName}</strong> ·{' '}
                          {enq.productName}
                        </span>
                        <span className="text-[#B85A3F] font-semibold">{enq.status}</span>
                      </div>
                      <p className="text-sm text-[#1C2420]">{enq.message}</p>
                      {enq.reply ? (
                        <p className="p-2.5 rounded-lg bg-[#1B3B2F]/8 text-[#1B3B2F]">
                          <strong>Your Reply:</strong> {enq.reply}
                        </p>
                      ) : (
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={replyDrafts[enq.id] || ''}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [enq.id]: e.target.value }))
                            }
                            placeholder="Write a reply to the buyer..."
                            className="flex-1 px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() => void handleReplyEnquiry(enq.id)}
                            className="px-4 py-2 rounded-lg bg-[#1B3B2F] text-white font-medium"
                          >
                            Reply
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="lg:col-span-5 space-y-3">
                <h3 className="font-serif text-2xl text-[#1C2420]">
                  Buyer Feedback ({data.reviews.length})
                </h3>
                {data.reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="bg-[#FFFFFF] border border-[#1C2420]/10 rounded-xl p-4 space-y-1 text-xs"
                  >
                    <div className="flex justify-between">
                      <span className="font-semibold text-[#1C2420]">{rev.authorName}</span>
                      <span className="font-mono text-[#B85A3F]">{rev.rating} / 5</span>
                    </div>
                    <p className="text-[#58635D]">{rev.comment}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: NOTIFICATIONS CENTER */}
        {tab === 'notifications' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-3xl text-[#1C2420]">
                  Studio Notifications ({allNotifications.length})
                </h2>
                <p className="text-xs text-[#58635D]">
                  Instant alerts for new orders, bespoke customization requests, buyer approvals, and upcoming deadlines.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {(['all', 'unread'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setNotifFilter(f)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize border ${
                      notifFilter === f
                        ? 'bg-[#1B3B2F] text-white border-[#1B3B2F]'
                        : 'bg-white text-[#58635D] border-[#1C2420]/15'
                    }`}
                  >
                    {f}
                  </button>
                ))}
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      await markAllNotificationsRead();
                      await loadDashboard();
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-[#B85A3F] text-white text-xs font-semibold"
                  >
                    Mark All Read
                  </button>
                )}
              </div>
            </div>

            {visibleNotifications.length === 0 ? (
              <div className="bg-[#FFFFFF] border border-[#1C2420]/10 rounded-xl p-10 text-center text-sm text-[#58635D]">
                No notifications to show here.
              </div>
            ) : (
              <div className="space-y-2.5">
                {visibleNotifications.map((n) => {
                  const isRead = Boolean(n.isRead ?? n.read);
                  return (
                    <div
                      key={n.id}
                      className={`p-4 rounded-xl border flex flex-wrap items-start justify-between gap-3 ${
                        isRead
                          ? 'bg-[#FFFFFF] border-[#1C2420]/10'
                          : 'bg-[#FFFDF8] border-[#B85A3F]/50'
                      }`}
                    >
                      <div className="space-y-1 text-xs">
                        <div className="flex items-center gap-2">
                          {!isRead && <span className="w-2 h-2 rounded-full bg-[#B85A3F]" />}
                          <span className="font-semibold text-[#1C2420]">{n.title}</span>
                          <span className="font-mono text-[10px] text-[#58635D]">
                            {new Date(n.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-[#58635D]">{n.message}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleNotifClick(n)}
                        className="px-3.5 py-1.5 rounded-lg bg-[#1B3B2F] text-white text-xs font-medium shrink-0"
                      >
                        {n.relatedLabel || 'View Item'} →
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: ARTISAN VOICE AI */}
        {tab === 'voice' && (
          <div className="space-y-8">
            <ArtisanVoiceWorkspace
              messages={voiceMessages}
              setMessages={setVoiceMessages}
              artifact={voiceArtifact}
              setArtifact={setVoiceArtifact}
              initialNotebookSource={notebookPreset}
              onNotebookSourceConsumed={() => setNotebookPreset(null)}
              artisanRequests={incomingRequests}
              onUseListingDraft={(draft) => {
                setNewName(draft.title);
                setNewDescription(draft.description);
                if (
                  draft.category &&
                  PRODUCT_CATEGORIES.includes(draft.category as ProductCategory)
                ) {
                  setNewCategory(draft.category as ProductCategory);
                }
                switchTab('products');
                showToast('Copied voice listing draft into Add New Product form.');
              }}
            />

            <div className="pt-6 border-t border-[#1C2420]/10 grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={(e) => void handleRunArtisanAI(e)}
                className="lg:col-span-5 bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl p-6 space-y-4"
              >
                <div>
                  <p className="text-xs uppercase tracking-widest text-[#B85A3F] font-semibold">
                    Quick Multilingual Text Helper
                  </p>
                  <h3 className="font-serif text-2xl text-[#1C2420]">
                    Write, Translate (EN / HI / Odia) &amp; Price
                  </h3>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'description', label: 'Product Description' },
                    { id: 'translate', label: 'EN / HI / Odia Translate' },
                    { id: 'title', label: 'Titles & Category' },
                    { id: 'caption', label: 'Social Captions' },
                    { id: 'enquiry', label: 'Buyer Reply' },
                    { id: 'pricing', label: 'Fair Pricing Guide' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setAiMode(m.id as typeof aiMode)}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border text-left ${
                        aiMode === m.id
                          ? 'bg-[#1B3B2F] text-white border-[#1B3B2F]'
                          : 'bg-[#F8F7F4] text-[#1C2420] border-[#1C2420]/15'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <textarea
                  required
                  rows={3}
                  value={aiInput}
                  onChange={(e) => setAiInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
                />
                <button
                  type="submit"
                  disabled={aiLoading}
                  className="w-full py-2.5 rounded-lg bg-[#B85A3F] text-white text-sm font-semibold hover:bg-[#99462E]"
                >
                  {aiLoading ? 'Generating...' : 'Generate Artisan Assistance'}
                </button>
              </form>

              <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs uppercase tracking-widest text-[#58635D]">Generated Output</p>
                  {aiOutput && (
                    <button
                      type="button"
                      onClick={() => {
                        setNewDescription(aiOutput);
                        switchTab('products');
                        showToast('Copied output into Add Product description.');
                      }}
                      className="text-xs font-medium text-[#B85A3F] underline"
                    >
                      Use in New Listing →
                    </button>
                  )}
                </div>
                <div className="min-h-[200px] p-4 rounded-xl bg-[#F8F7F4] border border-[#1C2420]/10 text-sm whitespace-pre-wrap leading-relaxed">
                  {aiOutput || 'Run any quick multilingual task on the left to generate copy.'}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 7: CRAFTLOOP SUSTAINABILITY */}
        {tab === 'craftloop' && (
          <CraftLoopWorkspace
            messages={craftLoopMessages}
            setMessages={setCraftLoopMessages}
            plan={craftLoopPlan}
            setPlan={setCraftLoopPlan}
            conceptImageUrl={craftLoopImageUrl}
            setConceptImageUrl={setCraftLoopImageUrl}
            imageGenerationEnabled={imageGenEnabled}
            configuredImageModel={configuredImageModel}
            imageSetupHint={imageSetupHint}
            artisanContext={
              data.profile
                ? {
                    studioName: data.profile.studioName,
                    craftSpecialty: data.profile.craftSpecialty,
                    district: data.profile.district,
                  }
                : undefined
            }
            onUseAsListing={(draft) => {
              setNewName(draft.title);
              setNewDescription(draft.description);
              if (draft.materials) setNewMaterials(draft.materials);
              if (draft.imageUrl) setNewImageData(draft.imageUrl);
              switchTab('products');
              showToast('Upcycling blueprint copied into Add New Product form.');
            }}
          />
        )}

        {/* TAB 7: KALA PASSPORTS (ISSUED VERIFIED CERTIFICATES) */}
        {tab === 'passports' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-[#B85A3F] font-semibold">
                  Physical Craft Authenticity Registry
                </p>
                <h2 className="font-serif text-3xl text-[#1C2420]">
                  Issued Studio Kala Passports ({data.passports.length})
                </h2>
                <p className="text-xs text-[#58635D] mt-1">
                  Kala Passports are issued strictly from Completed customization requests or Delivered orders after physical verification. Scan any QR code to open the public verification page.
                </p>
              </div>
            </div>

            {data.passports.length === 0 ? (
              <div className="bg-[#FFFFFF] border border-[#1C2420]/10 rounded-xl p-10 text-center text-sm text-[#58635D]">
                No Kala Passports issued by your studio yet. Complete a bespoke customization request or mark an order Delivered to issue a Verified Kala Passport.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {data.passports.map((pp) => {
                  const verifyUrl = `${window.location.origin}/passport/${encodeURIComponent(pp.id)}`;
                  return (
                    <div
                      key={pp.id}
                      className="bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl p-5 flex gap-4 items-start"
                    >
                      <div className="p-2.5 bg-[#F8F7F4] border border-[#1C2420]/12 rounded-xl shrink-0 text-center">
                        <QRCodeSVG
                          value={verifyUrl}
                          size={80}
                          bgColor="#F8F7F4"
                          fgColor="#1B3B2F"
                          level="M"
                        />
                        <p className="font-mono text-[9px] text-[#58635D] mt-1">
                          {pp.accessionCode}
                        </p>
                      </div>
                      <div className="space-y-1.5 flex-1 text-xs min-w-0">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1B3B2F]/10 text-[#1B3B2F] font-semibold text-[10px]">
                          <ShieldCheck className="w-3 h-3" />
                          {pp.recordClassification}
                        </span>
                        <h3 className="font-serif text-xl text-[#1C2420]">
                          {pp.productTitle || pp.productName || pp.craftName}
                        </h3>
                        <p className="text-[#58635D]">
                          {pp.craftName} · {pp.originDistrict}, {pp.state}
                        </p>
                        {pp.completionDate && (
                          <p className="font-mono text-[11px] text-[#58635D]">
                            Completed: {pp.completionDate}
                          </p>
                        )}
                        <div className="pt-2">
                          <Link
                            to={`/passport/${encodeURIComponent(pp.id)}`}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1B3B2F] text-white font-medium hover:bg-[#132920]"
                          >
                            Open Public Verification Page <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 10: STUDIO PROFILE & AVAILABILITY */}
        {tab === 'profile' && (
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            className="max-w-2xl bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl p-6 space-y-4"
          >
            <div>
              <p className="text-xs uppercase tracking-widest text-[#B85A3F] font-semibold">
                Studio Identity &amp; Capacity
              </p>
              <h2 className="font-serif text-3xl text-[#1C2420]">Update Artisan Studio Profile</h2>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="text-[#58635D]">Studio / Collective Name</span>
              <input
                type="text"
                required
                value={studioName}
                onChange={(e) => setStudioName(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="block space-y-1">
                <span className="text-[#58635D]">Village / Cluster</span>
                <input
                  type="text"
                  value={village}
                  onChange={(e) => setVillage(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[#58635D]">District</span>
                <input
                  type="text"
                  required
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="block space-y-1">
                <span className="text-[#58635D]">Custom Order Availability</span>
                <select
                  value={availabilityStatus}
                  onChange={(e) =>
                    setAvailabilityStatus(e.target.value as 'Available' | 'Busy' | 'Unavailable')
                  }
                  className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
                >
                  <option value="Available">Available — Accepting Custom Requests</option>
                  <option value="Busy">Busy — Longer Turnaround</option>
                  <option value="Unavailable">Unavailable — Temporarily Paused</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[#58635D]">Typical Turnaround (Days)</span>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={typicalTurnaroundDays}
                  onChange={(e) => setTypicalTurnaroundDays(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm font-mono"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="text-[#58635D]">Studio Bio</span>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-[#58635D]">Craft Heritage Story</span>
              <textarea
                rows={3}
                value={story}
                onChange={(e) => setStory(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              />
            </label>

            <button
              type="submit"
              disabled={savingProfile}
              className="px-6 py-2.5 rounded-lg bg-[#1B3B2F] text-white text-sm font-semibold hover:bg-[#132920] disabled:opacity-50"
            >
              {savingProfile ? 'Saving Studio Profile...' : 'Save Studio Profile'}
            </button>
          </form>
        )}
      </main>

      {/* EDIT PRODUCT MODAL */}
      {editingProduct && (
        <div
          className="fixed inset-0 z-50 bg-[#10231C]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleSaveProductEdit(e)}
            className="bg-[#FFFFFF] border border-[#1C2420]/15 rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#1C2420]/10 pb-3">
              <h3 className="font-serif text-2xl text-[#1C2420]">Edit Product Listing</h3>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="text-[#58635D] hover:text-[#1C2420]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                required
                min={50}
                value={editPrice}
                onChange={(e) => setEditPrice(e.target.value)}
                placeholder="Price (₹)"
                className="px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm font-mono"
              />
              <input
                type="number"
                required
                min={0}
                value={editStock}
                onChange={(e) => setEditStock(e.target.value)}
                placeholder="Stock"
                className="px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm font-mono"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value as ProductCategory)}
                className="w-full px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={editCraftId}
                onChange={(e) => setEditCraftId(e.target.value)}
                className="w-full px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              >
                {crafts.map((c) => (
                  <option key={c.id} value={c.id}>
                    Craft: {c.name}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              value={editMaterials}
              onChange={(e) => setEditMaterials(e.target.value)}
              placeholder="Materials"
              className="w-full px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
            />
            <textarea
              rows={3}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              className="w-full px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
            />
            <label className="flex items-center justify-between gap-2 px-3 py-2 bg-[#F8F7F4] border border-dashed border-[#1C2420]/20 rounded-lg text-xs cursor-pointer">
              <span>{editImageData ? 'New Photo Ready ✓' : 'Replace Product Photo (optional)'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) readFileAsDataUrl(f, setEditImageData);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
            <label className="inline-flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={editCustomizable}
                onChange={(e) => setEditCustomizable(e.target.checked)}
                className="accent-[#1B3B2F]"
              />
              Allow Studio Customization
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="px-4 py-2 rounded-lg border border-[#1C2420]/20 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 rounded-lg bg-[#1B3B2F] text-white text-xs font-semibold"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ISSUE VERIFIED KALA PASSPORT MODAL */}
      {passportTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#10231C]/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleIssuePassport(e)}
            className="bg-[#FFFFFF] border border-[#1C2420]/15 rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-4 text-xs"
          >
            <div className="flex items-start justify-between border-b border-[#1C2420]/10 pb-3">
              <div>
                <p className="uppercase tracking-widest text-[10px] text-[#B85A3F] font-semibold">
                  Verified Physical Craft Certificate
                </p>
                <h3 className="font-serif text-2xl text-[#1C2420]">Issue Verified Kala Passport</h3>
              </div>
              <button
                type="button"
                onClick={() => setPassportTarget(null)}
                className="text-[#58635D] hover:text-[#1C2420]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-[#58635D]">Finished Product Title *</span>
              <input
                type="text"
                required
                value={ppTitle}
                onChange={(e) => setPpTitle(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[#58635D]">Materials Used (comma-separated)</span>
              <input
                type="text"
                value={ppMaterials}
                onChange={(e) => setPpMaterials(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[#58635D]">Traditional Crafting Methods (comma-separated)</span>
              <input
                type="text"
                value={ppMethods}
                onChange={(e) => setPpMethods(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[#58635D]">Physical Completion Date</span>
              <input
                type="date"
                required
                value={ppCompletionDate}
                onChange={(e) => setPpCompletionDate(e.target.value)}
                className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg font-mono"
              />
            </label>

            <label className="flex items-center justify-between gap-2 px-3 py-2 bg-[#F8F7F4] border border-dashed border-[#1C2420]/25 rounded-lg cursor-pointer">
              <span className="inline-flex items-center gap-2">
                <Upload className="w-3.5 h-3.5 text-[#B85A3F]" />
                {ppPhotoDataUrl
                  ? 'Finished Physical Piece Photo Attached ✓'
                  : 'Upload Finished Physical Product Photo (Recommended)'}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) readFileAsDataUrl(f, setPpPhotoDataUrl);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>

            <label className="flex items-start gap-2 p-3 rounded-xl bg-[#1B3B2F]/8 border border-[#1B3B2F]/25 cursor-pointer">
              <input
                type="checkbox"
                required
                checked={ppPhysicalVerified}
                onChange={(e) => setPpPhysicalVerified(e.target.checked)}
                className="mt-0.5 accent-[#1B3B2F]"
              />
              <span className="text-[#1C2420] leading-relaxed">
                <strong>Mandatory Physical Verification:</strong> I certify that this actual physical handcrafted piece has been completed by our studio — this is NOT an unmade AI concept.
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPassportTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#1C2420]/20"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={issuingPassport || !ppPhysicalVerified}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#1B3B2F] text-white font-semibold disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4 text-[#C8A253]" />
                {issuingPassport ? 'Issuing Passport...' : 'Issue QR Kala Passport'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ImageLightboxModal
        isOpen={Boolean(lightboxImage)}
        imageUrl={lightboxImage}
        title="Buyer Customization Design"
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
}
