import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Check,
  Cpu,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  GraduationCap,
  HelpCircle,
  Image as ImageIcon,
  KeyRound,
  Layers,
  LogOut,
  Package,
  Plus,
  PlusCircle,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Star,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CRAFTPULSE_ANALYTICS } from '../data/seedData';
import { CraftPulseWorkspace } from '../components/ai/CraftPulseWorkspace';
import { SafeImage } from '../components/SafeImage';
import {
  auth,
  fetchFirestoreAccountsForAdminSync,
  linkArtisanCredentialsInFirestore,
  syncCraftGalleryToFirestore,
  syncProductGalleryToFirestore,
  updateAccountStatusInFirestore,
  writeAdminProvisionedArtisanToFirestore,
} from '../lib/firebase';
import { isSupabaseConfigured, updateSupabaseAccountStatus } from '../lib/supabase';
import type {
  AccountStatus,
  AiChatMessage,
  ApprovalStatus,
  ArtisanCustomizationRequest,
  ArtisanProfile,
  AuthUser,
  Complaint,
  CraftHeritage,
  CraftPassport,
  CraftPulseReport,
  MediaImageItem,
  Order,
  OrderStatus,
  Product,
  StudentProfile,
  SupportTicket,
  TeamMemberInfo,
  VoiceLanguage,
} from '../types';

interface AdminAiConfig {
  chatReady: boolean;
  activeTextProvider: 'cloudflare' | 'openrouter' | 'unconfigured';
  preferredTextProvider: 'cloudflare' | 'openrouter';
  chatModel: string;
  visionModel: string;
  imageGenerationEnabled: boolean;
  imageProvider: 'cloudflare' | 'unconfigured';
  imageModel: string;
  cloudflareConfigured: boolean;
  openRouterConfigured: boolean;
  openRouterModel: string;
  availableFreeModels: Array<{ id: string; label: string }>;
  chatSetupHint: string;
  imageSetupHint: string;
}

interface AdminOverviewData {
  stats: {
    totalBuyers: number;
    realBuyers?: number;
    totalArtisans: number;
    realArtisans?: number;
    totalStudents: number;
    realStudents?: number;
    totalProducts: number;
    totalOrders: number;
    totalSales: number;
    totalCustomizationRequests: number;
    totalPassports: number;
    openSupportTickets: number;
    pendingArtisans: number;
    pendingProducts: number;
    pendingMotifs: number;
  };
  buyers: AuthUser[];
  studentUsers: AuthUser[];
  studentProfiles: StudentProfile[];
  artisans: ArtisanProfile[];
  products: Product[];
  orders: Order[];
  crafts: CraftHeritage[];
  complaints: Complaint[];
  supportTickets: SupportTicket[];
  customizationRequests: ArtisanCustomizationRequest[];
  passports: CraftPassport[];
  teamMembers: TeamMemberInfo[];
  analytics: {
    productViews: Record<string, number>;
    searches: Record<string, number>;
    categoryStats: Array<{ category: string; products: number; views: number; orders: number }>;
  };
}

type AdminTab =
  | 'overview'
  | 'users'
  | 'artisans'
  | 'students'
  | 'products'
  | 'orders'
  | 'passports'
  | 'support'
  | 'settings';

export function AdminDashboardPage() {
  const { user, apiFetch, logout, refreshCatalog, showToast } = useApp();
  const navigate = useNavigate();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [aiConfig, setAiConfig] = useState<AdminAiConfig | null>(null);
  const [selectedTextProvider, setSelectedTextProvider] = useState<'openrouter' | 'cloudflare'>('openrouter');
  const [selectedFreeModel, setSelectedFreeModel] = useState('openrouter/free');
  const [savingAiConfig, setSavingAiConfig] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Embedded Admin CraftPulse AI
  const [pulseMessages, setPulseMessages] = useState<AiChatMessage[]>([
    {
      id: 'adm-cp-init',
      role: 'assistant',
      text: 'Welcome to Admin CRAFTPULSE. Ask about platform demand, Mayurbhanj category views, buyer search gaps, or studio inventory health.',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [pulseReport, setPulseReport] = useState<CraftPulseReport | null>(null);

  // Create Artisan Account Form (Admin-only provisioning)
  const [artName, setArtName] = useState('');
  const [artStudio, setArtStudio] = useState('');
  const [artEmail, setArtEmail] = useState('');
  const [artPassword, setArtPassword] = useState('');
  const [showArtPassword, setShowArtPassword] = useState(false);
  const [artDistrict, setArtDistrict] = useState('Mayurbhanj');
  const [artVillage, setArtVillage] = useState('Baripada');
  const [artCraftId, setArtCraftId] = useState('sabai-grass');
  const [artBio, setArtBio] = useState('');
  const [creatingArtisan, setCreatingArtisan] = useState(false);
  const [lastProvisionedNotice, setLastProvisionedNotice] = useState<{
    artisanId: string;
    firebaseUid?: string;
    studio: string;
    email: string;
    firestorePersisted?: boolean;
  } | null>(null);

  // Edit Artisan Modal State
  const [editingArtisan, setEditingArtisan] = useState<{
    id: string;
    name: string;
    studioName: string;
    district: string;
    village: string;
    craftId: string;
    bio: string;
  } | null>(null);
  const [savingArtisanEdit, setSavingArtisanEdit] = useState(false);

  // Set / Link Firebase Login Credentials for an Existing Artisan Studio
  const [credTargetArtisan, setCredTargetArtisan] = useState<{
    id: string;
    name: string;
    studioName: string;
    district: string;
    village: string;
    craftId: string;
    phone?: string;
    email: string;
    password: string;
  } | null>(null);
  const [showLinkPassword, setShowLinkPassword] = useState(false);
  const [savingArtisanCreds, setSavingArtisanCreds] = useState(false);

  // Edit Product / Craft Details & Multilingual Voice Description Modal State
  const [contentTarget, setContentTarget] = useState<
    | {
        kind: 'product';
        id: string;
        name: string;
        description: string;
        materials: string;
        manufacturingDetails: string;
        culturalStory: string;
        artisanId: string;
        overrideEn: string;
        overrideOr: string;
        overrideHi: string;
        voiceDescriptions?: Product['voiceDescriptions'];
      }
    | {
        kind: 'craft';
        id: string;
        name: string;
        summary: string;
        historicalBackground: string;
        culturalSignificance: string;
        communityContext: string;
        overrideEn: string;
        overrideOr: string;
        overrideHi: string;
        voiceDescriptions?: CraftHeritage['voiceDescriptions'];
      }
    | null
  >(null);
  const [savingContentEdit, setSavingContentEdit] = useState(false);
  const [regeneratingVoiceLang, setRegeneratingVoiceLang] = useState<VoiceLanguage | 'all' | null>(null);

  // Admin Product & Craft Additive Multi-Image Gallery Modal State
  const [imageTarget, setImageTarget] = useState<{
    kind: 'product' | 'craft';
    id: string;
    name: string;
    subtitle: string;
  } | null>(null);
  const [stagedUploads, setStagedUploads] = useState<
    Array<{ id: string; fileName: string; dataUrl: string; alt: string }>
  >([]);
  const [setUploadedAsPrimary, setSetUploadedAsPrimary] = useState(false);
  const [imgError, setImgError] = useState('');
  const [savingImage, setSavingImage] = useState(false);
  const [galleryBusyId, setGalleryBusyId] = useState<string | null>(null);
  const [pendingDeleteImage, setPendingDeleteImage] = useState<MediaImageItem | null>(null);
  const [editingAltImageId, setEditingAltImageId] = useState<string | null>(null);
  const [editingAltText, setEditingAltText] = useState('');

  // Add Documented Craft Category Form
  const [craftName, setCraftName] = useState('');
  const [craftSubtitle, setCraftSubtitle] = useState('');
  const [craftDistrict, setCraftDistrict] = useState('Mayurbhanj');
  const [craftType, setCraftType] = useState<CraftHeritage['craftType']>('Natural Fibre');
  const [craftArtCategory, setCraftArtCategory] = useState<CraftHeritage['artCategory']>('Tribal Art');
  const [craftMaterial, setCraftMaterial] = useState('');
  const [craftSummary, setCraftSummary] = useState('');
  const [creatingCraft, setCreatingCraft] = useState(false);

  // Support Ticket Admin Replies
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});

  // Editable About Our Team State
  const [teamDraft, setTeamDraft] = useState<TeamMemberInfo[]>([]);
  const [savingTeam, setSavingTeam] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [res, aiRes] = await Promise.all([
        apiFetch<AdminOverviewData>('/api/admin/overview'),
        apiFetch<AdminAiConfig>('/api/admin/ai-config'),
      ]);
      setData(res);
      setAiConfig(aiRes);
      setSelectedTextProvider(aiRes.preferredTextProvider);
      setSelectedFreeModel(aiRes.openRouterModel);
      setTeamDraft(res.teamMembers || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load admin portal.', 'error');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, showToast]);

  useEffect(() => {
    void (async () => {
      try {
        const fbAccounts = await fetchFirestoreAccountsForAdminSync();
        if (
          fbAccounts.artisans.length > 0 ||
          fbAccounts.users.length > 0 ||
          fbAccounts.studentProfiles.length > 0
        ) {
          await apiFetch('/api/admin/sync-firestore-accounts', {
            method: 'POST',
            body: JSON.stringify(fbAccounts),
          });
        }
      } catch {
        // Non-blocking Firestore sync when signed in
      }
      await loadOverview();
    })();
  }, [apiFetch, loadOverview]);

  async function handleCreateArtisan(e: React.FormEvent) {
    e.preventDefault();
    setCreatingArtisan(true);
    try {
      const adminFirebaseIdToken = await auth.currentUser?.getIdToken().catch(() => '');
      const res = await apiFetch<{
        artisan: ArtisanProfile;
        user: AuthUser;
        firebaseUid: string;
        firestorePersisted?: boolean;
      }>('/api/admin/artisans', {
        method: 'POST',
        headers: adminFirebaseIdToken ? { 'X-Firebase-Id-Token': adminFirebaseIdToken } : undefined,
        body: JSON.stringify({
          name: artName,
          studioName: artStudio,
          email: artEmail,
          password: artPassword,
          district: artDistrict,
          village: artVillage,
          craftId: artCraftId,
          bio: artBio,
          verified: true,
        }),
      });

      let firestorePersisted = Boolean(res.firestorePersisted);
      if (!firestorePersisted && auth.currentUser) {
        firestorePersisted = await writeAdminProvisionedArtisanToFirestore({
          uid: res.firebaseUid || res.user.id,
          artisanId: res.artisan.id,
          name: res.artisan.name,
          studioName: res.artisan.studioName,
          email: res.user.email,
          phone: res.user.phone,
          district: res.artisan.district,
          village: res.artisan.village,
          craftId: res.artisan.craftId,
          craftSpecialty: res.artisan.craftSpecialty,
          bio: res.artisan.bio,
          image: res.artisan.image,
          experienceYears: res.artisan.experienceYears,
          verified: res.artisan.verified,
        });
      }

      setLastProvisionedNotice({
        artisanId: res.artisan.id,
        firebaseUid: res.firebaseUid || res.user.id,
        studio: res.artisan.studioName,
        email: res.user.email,
        firestorePersisted,
      });
      showToast(
        firestorePersisted
          ? `Permanent artisan account "${res.artisan.studioName}" saved to Firebase Auth & Cloud Firestore.`
          : `Artisan account "${res.artisan.studioName}" created in Firebase Auth.`
      );
      setArtName('');
      setArtStudio('');
      setArtEmail('');
      setArtPassword('');
      setArtBio('');
      await loadOverview();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not provision artisan.', 'error');
    } finally {
      setCreatingArtisan(false);
    }
  }

  async function handleVerifyArtisan(id: string, verified: boolean) {
    await apiFetch(`/api/admin/artisans/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ verified }),
    });
    showToast(verified ? 'Artisan verified.' : 'Verification paused.', 'info');
    await loadOverview();
    await refreshCatalog();
  }

  async function handleToggleAccountStatus(
    userId: string,
    currentStatus?: AccountStatus,
    artisanId?: string
  ) {
    const nextStatus: AccountStatus = currentStatus === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ accountStatus: nextStatus }),
      });
      if (isSupabaseConfigured) {
        await updateSupabaseAccountStatus(userId, nextStatus);
      } else {
        await updateAccountStatusInFirestore(userId, nextStatus, artisanId);
      }
      showToast(
        nextStatus === 'SUSPENDED' ? 'Account suspended permanently.' : 'Account reactivated.',
        'info'
      );
      await loadOverview();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update account status.', 'error');
    }
  }

  async function handleSaveArtisanEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingArtisan) return;
    setSavingArtisanEdit(true);
    try {
      await apiFetch(`/api/admin/artisans/${encodeURIComponent(editingArtisan.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editingArtisan.name,
          studioName: editingArtisan.studioName,
          district: editingArtisan.district,
          village: editingArtisan.village,
          craftId: editingArtisan.craftId,
          bio: editingArtisan.bio,
        }),
      });
      showToast('Artisan profile updated and linked voice narrations refreshed.');
      setEditingArtisan(null);
      await loadOverview();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save artisan changes.', 'error');
    } finally {
      setSavingArtisanEdit(false);
    }
  }

  async function handleSaveArtisanCredentials(e: React.FormEvent) {
    e.preventDefault();
    if (!credTargetArtisan) return;
    setSavingArtisanCreds(true);
    try {
      const adminFirebaseIdToken = await auth.currentUser?.getIdToken().catch(() => '');
      const res = await apiFetch<{
        artisan: ArtisanProfile;
        user: AuthUser;
        firebaseUid: string;
        firestorePersisted?: boolean;
      }>(`/api/admin/artisans/${encodeURIComponent(credTargetArtisan.id)}/credentials`, {
        method: 'POST',
        headers: adminFirebaseIdToken ? { 'X-Firebase-Id-Token': adminFirebaseIdToken } : undefined,
        body: JSON.stringify({
          email: credTargetArtisan.email,
          password: credTargetArtisan.password,
        }),
      });

      let firestorePersisted = Boolean(res.firestorePersisted);
      if (!firestorePersisted && auth.currentUser) {
        firestorePersisted = await linkArtisanCredentialsInFirestore({
          uid: res.firebaseUid || res.user.id,
          artisanId: credTargetArtisan.id,
          name: credTargetArtisan.name,
          studioName: credTargetArtisan.studioName,
          email: res.user.email,
          phone: credTargetArtisan.phone,
          district: credTargetArtisan.district,
          village: credTargetArtisan.village,
          craftId: credTargetArtisan.craftId,
        });
      }

      setLastProvisionedNotice({
        artisanId: res.artisan.id,
        firebaseUid: res.firebaseUid || res.user.id,
        studio: res.artisan.studioName,
        email: res.user.email,
        firestorePersisted,
      });
      showToast(
        firestorePersisted
          ? `Permanent Firebase login (${res.user.email}) linked to "${res.artisan.studioName}".`
          : `Firebase login created for "${res.artisan.studioName}".`
      );
      setCredTargetArtisan(null);
      setShowLinkPassword(false);
      await loadOverview();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not link artisan login credentials.', 'error');
    } finally {
      setSavingArtisanCreds(false);
    }
  }

  async function handleSaveContentAndVoice(e: React.FormEvent) {
    e.preventDefault();
    if (!contentTarget) return;
    setSavingContentEdit(true);
    try {
      const voiceScriptOverrides = {
        en: contentTarget.overrideEn.trim(),
        or: contentTarget.overrideOr.trim(),
        hi: contentTarget.overrideHi.trim(),
      };
      if (contentTarget.kind === 'product') {
        await apiFetch(`/api/admin/products/${encodeURIComponent(contentTarget.id)}/details`, {
          method: 'PATCH',
          body: JSON.stringify({
            description: contentTarget.description,
            materials: contentTarget.materials,
            manufacturingDetails: contentTarget.manufacturingDetails,
            culturalStory: contentTarget.culturalStory,
            artisanId: contentTarget.artisanId || 'UNASSIGNED',
            voiceScriptOverrides,
          }),
        });
      } else {
        await apiFetch(`/api/admin/crafts/${encodeURIComponent(contentTarget.id)}/details`, {
          method: 'PATCH',
          body: JSON.stringify({
            summary: contentTarget.summary,
            historicalBackground: contentTarget.historicalBackground,
            culturalSignificance: contentTarget.culturalSignificance,
            communityContext: contentTarget.communityContext,
            voiceScriptOverrides,
          }),
        });
      }
      showToast('Details saved & stale voice audio cache cleared for fresh playback.');
      setContentTarget(null);
      await loadOverview();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update content details.', 'error');
    } finally {
      setSavingContentEdit(false);
    }
  }

  async function handleRegenerateVoice(lang: VoiceLanguage | 'all') {
    if (!contentTarget) return;
    setRegeneratingVoiceLang(lang);
    try {
      const res = await apiFetch<{ ok: boolean; entry?: Product['voiceDescriptions'] extends Partial<Record<VoiceLanguage, infer V>> ? V : never }>(
        '/api/admin/voice-description/refresh',
        {
          method: 'POST',
          body: JSON.stringify({
            targetType: contentTarget.kind,
            targetId: contentTarget.id,
            language: lang,
          }),
        }
      );
      if (lang === 'all') {
        setContentTarget((prev) => (prev ? { ...prev, voiceDescriptions: {} } : null));
        showToast('All cached voice audio cleared; fresh audio will generate on next listen.');
      } else if (res.entry) {
        const entry = res.entry;
        setContentTarget((prev) =>
          prev
            ? {
                ...prev,
                voiceDescriptions: { ...(prev.voiceDescriptions || {}), [lang]: entry },
              }
            : null
        );
        showToast(
          `Fresh ${lang === 'en' ? 'English' : lang === 'or' ? 'Odia' : 'Hindi'} audio generated and cached.`
        );
      }
      await loadOverview();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not regenerate voice audio.', 'error');
    } finally {
      setRegeneratingVoiceLang(null);
    }
  }

  async function handleProductModeration(
    id: string,
    patch: { approvalStatus?: ApprovalStatus; featured?: boolean }
  ) {
    await apiFetch(`/api/admin/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    showToast('Product listing updated.');
    await loadOverview();
    await refreshCatalog();
  }

  async function handleDeleteProduct(id: string) {
    await apiFetch(`/api/admin/products/${id}`, { method: 'DELETE' });
    showToast('Product listing deleted.', 'info');
    await loadOverview();
    await refreshCatalog();
  }

  async function handleCreateCraft(e: React.FormEvent) {
    e.preventDefault();
    setCreatingCraft(true);
    try {
      await apiFetch('/api/admin/crafts', {
        method: 'POST',
        body: JSON.stringify({
          name: craftName,
          subtitle: craftSubtitle,
          district: craftDistrict,
          craftType,
          artCategory: craftArtCategory,
          material: craftMaterial,
          summary: craftSummary,
        }),
      });
      showToast(`Craft "${craftName}" added to RUPANTARA Heritage Explorer.`);
      setCraftName('');
      setCraftSubtitle('');
      setCraftMaterial('');
      setCraftSummary('');
      await loadOverview();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add craft.', 'error');
    } finally {
      setCreatingCraft(false);
    }
  }

  function openImageManager(target: {
    kind: 'product' | 'craft';
    id: string;
    name: string;
    subtitle: string;
  }) {
    setImageTarget(target);
    setStagedUploads([]);
    setSetUploadedAsPrimary(false);
    setImgError('');
    setPendingDeleteImage(null);
    setEditingAltImageId(null);
    setEditingAltText('');
  }

  function resolveLiveGalleryTarget(): {
    gallery: MediaImageItem[];
    liveProduct?: Product;
    liveCraft?: CraftHeritage;
  } {
    if (!imageTarget || !data) return { gallery: [] };
    if (imageTarget.kind === 'product') {
      const prod = data.products.find((p) => p.id === imageTarget.id);
      if (!prod) return { gallery: [] };
      const gallery: MediaImageItem[] =
        prod.imageGallery && prod.imageGallery.length > 0
          ? prod.imageGallery
          : (prod.images || []).map((url, idx) => ({
              id: `${prod.id}-img-${idx}`,
              url,
              alt: idx === 0 ? prod.imageAlt : undefined,
              isPrimary: idx === 0,
            }));
      return { gallery, liveProduct: prod };
    }
    const craft = data.crafts.find((c) => c.id === imageTarget.id);
    if (!craft) return { gallery: [] };
    const gallery: MediaImageItem[] =
      craft.imageGallery && craft.imageGallery.length > 0
        ? craft.imageGallery
        : (craft.images && craft.images.length > 0 ? craft.images : [craft.image]).map((url, idx) => ({
            id: `${craft.id}-img-${idx}`,
            url,
            alt: idx === 0 ? craft.imageAlt : undefined,
            isPrimary: idx === 0,
          }));
    return { gallery, liveCraft: craft };
  }

  function handleAdminImageFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0) return;
    setImgError('');

    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const errors: string[] = [];

    fileList.slice(0, 10).forEach((file) => {
      const lowerName = file.name.toLowerCase();
      const hasAllowedExt =
        lowerName.endsWith('.jpg') ||
        lowerName.endsWith('.jpeg') ||
        lowerName.endsWith('.png') ||
        lowerName.endsWith('.webp');
      if (!allowedMimes.includes(file.type.toLowerCase()) && !hasAllowedExt) {
        errors.push(`"${file.name}" has an unsupported format (use JPG, JPEG, PNG, or WEBP).`);
        return;
      }
      if (file.size > 6 * 1024 * 1024) {
        errors.push(`"${file.name}" exceeds the 6 MB limit.`);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          const dataUrl = reader.result;
          setStagedUploads((prev) => [
            ...prev,
            {
              id: `stage-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              fileName: file.name,
              dataUrl,
              alt: '',
            },
          ]);
        }
      };
      reader.onerror = () => {
        setImgError(`Could not read "${file.name}". Existing saved images remain unchanged.`);
      };
      reader.readAsDataURL(file);
    });

    if (errors.length > 0) {
      setImgError(errors.join(' '));
    }
  }

  async function mirrorGalleryEntityToFirestore(res: { product?: Product; craft?: CraftHeritage }) {
    if (res.product) {
      void syncProductGalleryToFirestore(res.product);
    }
    if (res.craft) {
      void syncCraftGalleryToFirestore(res.craft);
    }
  }

  async function handleAddStagedImages(e: React.FormEvent) {
    e.preventDefault();
    if (!imageTarget) return;
    if (stagedUploads.length === 0) {
      setImgError('Please select one or more images to add to the gallery.');
      return;
    }
    setSavingImage(true);
    setImgError('');
    let uploadedCount = 0;
    try {
      const endpoint =
        imageTarget.kind === 'product'
          ? `/api/admin/products/${encodeURIComponent(imageTarget.id)}/images`
          : `/api/admin/crafts/${encodeURIComponent(imageTarget.id)}/images`;

      let latestRes: { product?: Product; craft?: CraftHeritage } = {};
      // Upload one file per request so multi-file uploads stay lightweight, reliable, and strictly additive
      for (let i = 0; i < stagedUploads.length; i++) {
        const item = stagedUploads[i];
        latestRes = await apiFetch<{ product?: Product; craft?: CraftHeritage }>(endpoint, {
          method: 'POST',
          body: JSON.stringify({
            images: [{ imageDataUrl: item.dataUrl, alt: item.alt.trim() || undefined }],
            setFirstAsPrimary: i === 0 && setUploadedAsPrimary,
          }),
        });
        uploadedCount += 1;
      }

      await mirrorGalleryEntityToFirestore(latestRes);
      await Promise.all([loadOverview(), refreshCatalog()]);
      showToast(
        `Added ${uploadedCount} image${uploadedCount === 1 ? '' : 's'} to "${imageTarget.name}". All existing images were preserved.`
      );
      setStagedUploads([]);
      setSetUploadedAsPrimary(false);
    } catch (err) {
      if (uploadedCount > 0) {
        await Promise.all([loadOverview(), refreshCatalog()]);
        setStagedUploads((prev) => prev.slice(uploadedCount));
      }
      setImgError(
        err instanceof Error
          ? err.message
          : 'Unable to add selected image(s). All existing saved images have been preserved.'
      );
    } finally {
      setSavingImage(false);
    }
  }

  async function handleSetPrimaryImage(imageItem: MediaImageItem) {
    if (!imageTarget) return;
    setGalleryBusyId(imageItem.id);
    setImgError('');
    try {
      const endpoint =
        imageTarget.kind === 'product'
          ? `/api/admin/products/${encodeURIComponent(imageTarget.id)}/images/primary`
          : `/api/admin/crafts/${encodeURIComponent(imageTarget.id)}/images/primary`;
      const res = await apiFetch<{ product?: Product; craft?: CraftHeritage }>(endpoint, {
        method: 'PATCH',
        body: JSON.stringify({ imageId: imageItem.id, url: imageItem.url }),
      });
      await mirrorGalleryEntityToFirestore(res);
      await Promise.all([loadOverview(), refreshCatalog()]);
      showToast(`Primary display image updated for "${imageTarget.name}". All other images remain saved.`);
    } catch (err) {
      setImgError(err instanceof Error ? err.message : 'Unable to change primary display image.');
    } finally {
      setGalleryBusyId(null);
    }
  }

  async function handleSaveImageAlt(imageId: string) {
    if (!imageTarget) return;
    setGalleryBusyId(imageId);
    setImgError('');
    try {
      const endpoint =
        imageTarget.kind === 'product'
          ? `/api/admin/products/${encodeURIComponent(imageTarget.id)}/images/meta`
          : `/api/admin/crafts/${encodeURIComponent(imageTarget.id)}/images/meta`;
      await apiFetch(endpoint, {
        method: 'PATCH',
        body: JSON.stringify({ imageId, alt: editingAltText.trim() }),
      });
      await Promise.all([loadOverview(), refreshCatalog()]);
      setEditingAltImageId(null);
      setEditingAltText('');
      showToast('Image caption / alt text saved.');
    } catch (err) {
      setImgError(err instanceof Error ? err.message : 'Unable to save image alt text.');
    } finally {
      setGalleryBusyId(null);
    }
  }

  async function handleConfirmRemoveImage() {
    if (!imageTarget || !pendingDeleteImage) return;
    setGalleryBusyId(pendingDeleteImage.id);
    setImgError('');
    try {
      const endpoint =
        imageTarget.kind === 'product'
          ? `/api/admin/products/${encodeURIComponent(imageTarget.id)}/images/${encodeURIComponent(pendingDeleteImage.id)}?confirmed=true`
          : `/api/admin/crafts/${encodeURIComponent(imageTarget.id)}/images/${encodeURIComponent(pendingDeleteImage.id)}?confirmed=true`;
      const res = await apiFetch<{ product?: Product; craft?: CraftHeritage }>(endpoint, {
        method: 'DELETE',
        body: JSON.stringify({ confirmed: true }),
      });
      await mirrorGalleryEntityToFirestore(res);
      await Promise.all([loadOverview(), refreshCatalog()]);
      setPendingDeleteImage(null);
      showToast(`Image removed from "${imageTarget.name}". Remaining gallery images are intact.`);
    } catch (err) {
      setImgError(err instanceof Error ? err.message : 'Unable to remove image.');
    } finally {
      setGalleryBusyId(null);
    }
  }

  async function handleOrderStatus(id: string, status: OrderStatus) {
    await apiFetch(`/api/admin/orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    showToast(`Order status set to ${status}.`);
    await loadOverview();
  }

  async function handleUpdateSupportTicket(id: string, status: SupportTicket['status']) {
    const adminResponse = (ticketReplies[id] || '').trim();
    await apiFetch(`/api/admin/support-tickets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        adminResponse: adminResponse || undefined,
      }),
    });
    showToast(`Support ticket updated to ${status}.`);
    setTicketReplies((prev) => ({ ...prev, [id]: '' }));
    await loadOverview();
  }

  async function handleResolveComplaint(id: string, status: Complaint['status']) {
    await apiFetch(`/api/admin/complaints/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        adminNote: status === 'RESOLVED' ? 'Resolved by RUPANTARA Admin Desk.' : 'Under active review.',
      }),
    });
    showToast(`Complaint marked ${status}.`);
    await loadOverview();
  }

  async function handleSaveAiConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingAiConfig(true);
    try {
      const updated = await apiFetch<AdminAiConfig>('/api/admin/ai-config', {
        method: 'PATCH',
        body: JSON.stringify({
          preferredTextProvider: selectedTextProvider,
          openRouterModel: selectedFreeModel,
        }),
      });
      setAiConfig(updated);
      showToast(`AI free-tier routing saved (${updated.preferredTextProvider}).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update AI configuration.', 'error');
    } finally {
      setSavingAiConfig(false);
    }
  }

  async function handleSaveTeam(e: React.FormEvent) {
    e.preventDefault();
    setSavingTeam(true);
    try {
      await apiFetch('/api/admin/team', {
        method: 'PATCH',
        body: JSON.stringify({
          teamMembers: teamDraft.map((m) => ({
            id: m.id,
            name: m.name,
            role: m.role,
            bio: m.bio || m.focus || '',
          })),
        }),
      });
      showToast('About Our Team section updated live on /about.');
      await loadOverview();
      await refreshCatalog();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save team list.', 'error');
    } finally {
      setSavingTeam(false);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  if (loading || !data) {
    return (
      <div className="min-h-screen bg-[#F2F4F3] flex items-center justify-center p-10 text-sm text-[#58635D]">
        Loading RUPANTARA Administration Portal...
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const filteredProducts = data.products.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.artisanName.toLowerCase().includes(q) ||
      p.craftName.toLowerCase().includes(q)
  );
  const filteredArtisans = data.artisans.filter(
    (a) =>
      !q ||
      a.studioName.toLowerCase().includes(q) ||
      a.name.toLowerCase().includes(q) ||
      (a.email || '').toLowerCase().includes(q) ||
      a.id.toLowerCase().includes(q) ||
      a.craftSpecialty.toLowerCase().includes(q) ||
      a.district.toLowerCase().includes(q) ||
      a.village.toLowerCase().includes(q)
  );
  const filteredBuyers = data.buyers.filter(
    (b) =>
      !q ||
      b.fullName.toLowerCase().includes(q) ||
      b.email.toLowerCase().includes(q) ||
      b.id.toLowerCase().includes(q) ||
      (b.district || '').toLowerCase().includes(q)
  );
  const filteredStudents = data.studentProfiles.filter(
    (s) =>
      !q ||
      s.fullName.toLowerCase().includes(q) ||
      (s.email || '').toLowerCase().includes(q) ||
      s.id.toLowerCase().includes(q) ||
      s.college.toLowerCase().includes(q) ||
      s.craftFocus.toLowerCase().includes(q)
  );
  const studentProducts = data.products.filter((p) => p.creatorType === 'STUDENT');
  const topSearches = Object.entries(data.analytics?.searches || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  const chartSeries =
    data.analytics?.categoryStats && data.analytics.categoryStats.length > 0
      ? data.analytics.categoryStats
      : CRAFTPULSE_ANALYTICS.categoryDemand.map((d) => ({
          category: d.category,
          views: d.orders * 4,
          orders: d.orders,
          products: 2,
        }));

  return (
    <div className="min-h-screen bg-[#F2F4F3] text-[#1C2420] flex flex-col">
      {/* SEPARATE EXECUTIVE ADMIN PORTAL HEADER (NO BUYER NAVBAR, NO SAATHI) */}
      <header className="sticky top-0 z-30 bg-[#10231C] text-[#F8F7F4] border-b border-[#C8A253]/25 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#C8A253] text-[#10231C] font-serif text-xl font-bold flex items-center justify-center shrink-0">
              R
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-serif text-xl font-semibold tracking-wide text-white">
                  RUPANTARA
                </span>
                <span className="px-2 py-0.5 rounded bg-[#C8A253]/20 border border-[#C8A253]/40 text-[#E7C986] text-[10px] font-mono uppercase tracking-wider whitespace-nowrap">
                  Administration Portal
                </span>
              </div>
              <p className="text-[11px] text-[#F8F7F4]/70 truncate">
                Platform Governance · Mayurbhanj Cultural Marketplace · {user?.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to="/help"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 text-xs text-[#F8F7F4]/85 hover:bg-white/10"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[#C8A253]" />
              Help Centre
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#B85A3F] text-white text-xs font-semibold hover:bg-[#9E4930] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* CLEAN HORIZONTAL GOVERNANCE TABS (NO SIDEBAR) */}
        <div className="bg-[#163026] border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1.5 overflow-x-auto py-2">
            {(
              [
                { id: 'overview', label: 'Overview & CraftPulse', icon: BarChart3 },
                { id: 'users', label: `Buyers (${data.buyers.length})`, icon: Users },
                { id: 'artisans', label: `Artisans (${data.artisans.length})`, icon: UserPlus },
                {
                  id: 'students',
                  label: `Student Collection (${data.studentProfiles.length})`,
                  icon: GraduationCap,
                },
                {
                  id: 'products',
                  label: `Products & Motifs (${data.products.length})`,
                  badge: data.stats.pendingProducts + data.stats.pendingMotifs,
                  icon: ShoppingBag,
                },
                {
                  id: 'orders',
                  label: `Orders & Custom (${data.orders.length + data.customizationRequests.length})`,
                  icon: Package,
                },
                { id: 'passports', label: `Kala Passports (${data.passports.length})`, icon: ShieldCheck },
                {
                  id: 'support',
                  label: 'Help Centre Tickets',
                  badge: data.stats.openSupportTickets,
                  icon: HelpCircle,
                },
                { id: 'settings', label: 'Platform Settings', icon: Settings },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setSearch('');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#C8A253] text-[#10231C] font-semibold'
                      : 'text-[#F8F7F4]/80 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                  {'badge' in t && t.badge > 0 && (
                    <span
                      className={`ml-0.5 px-1.5 rounded-full text-[10px] font-mono font-bold ${
                        active ? 'bg-[#10231C] text-[#E7C986]' : 'bg-[#B85A3F] text-white'
                      }`}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* EXECUTIVE KPI STRIP */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {[
            { label: 'Buyers', value: data.stats.totalBuyers },
            { label: 'Mayurbhanj Artisans', value: data.stats.totalArtisans },
            { label: 'Products Listed', value: data.stats.totalProducts },
            { label: 'Orders / Custom', value: `${data.stats.totalOrders} / ${data.stats.totalCustomizationRequests}` },
            { label: 'Kala Passports', value: data.stats.totalPassports },
            { label: 'Demo Sales', value: `₹${data.stats.totalSales.toLocaleString('en-IN')}` },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="bg-[#FFFFFF] border border-[#1C2420]/10 rounded-xl p-4"
            >
              <p className="text-[11px] uppercase tracking-wider text-[#58635D]">{kpi.label}</p>
              <p className="font-mono text-xl font-semibold tabular-nums text-[#10231C] mt-1">
                {kpi.value}
              </p>
            </div>
          ))}
        </section>

        {/* FILTER INPUT FOR TABLE TABS */}
        {(tab === 'users' || tab === 'artisans' || tab === 'students' || tab === 'products') && (
          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FFFFFF] border border-[#1C2420]/15 text-xs font-medium text-[#10231C] hover:border-[#1B3B2F]"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#1B3B2F]" />
              Refresh Database
            </button>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${tab} by name, email, or ID...`}
              className="px-4 py-2 bg-[#FFFFFF] border border-[#1C2420]/15 rounded-lg text-xs w-full sm:w-80"
            />
          </div>
        )}

        {/* TAB 1: OVERVIEW & CRAFTPULSE */}
        {tab === 'overview' && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl p-6 space-y-4">
                <div>
                  <p className="text-xs uppercase tracking-widest text-[#B85A3F] font-semibold">
                    Live Marketplace Telemetry
                  </p>
                  <h2 className="font-serif text-2xl text-[#10231C]">
                    Category Views &amp; Order Demand
                  </h2>
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(16,35,28,0.08)" />
                      <XAxis dataKey="category" tick={{ fontSize: 10, fill: '#58635D' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#58635D' }} />
                      <Tooltip />
                      <Bar dataKey="views" name="Views" fill="#1B3B2F" />
                      <Bar dataKey="orders" name="Units Ordered" fill="#B85A3F" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-4 bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl p-6 space-y-4">
                <h2 className="font-serif text-2xl text-[#10231C]">Top Buyer Searches</h2>
                {topSearches.length === 0 ? (
                  <p className="text-xs text-[#58635D]">No buyer search terms logged yet.</p>
                ) : (
                  <div className="divide-y divide-[#1C2420]/8 text-xs">
                    {topSearches.map(([term, count]) => (
                      <div key={term} className="py-2.5 flex items-center justify-between">
                        <span className="font-medium text-[#1C2420] capitalize">{term}</span>
                        <span className="font-mono text-[#B85A3F]">{count} searches</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-3 border-t border-[#1C2420]/10 space-y-1.5 text-xs">
                  <p className="font-semibold text-[#10231C]">Moderation Queue</p>
                  <p className="text-[#58635D]">
                    Pending Products: <strong>{data.stats.pendingProducts}</strong> · Pending Motifs:{' '}
                    <strong>{data.stats.pendingMotifs}</strong> · Open Tickets:{' '}
                    <strong>{data.stats.openSupportTickets}</strong>
                  </p>
                </div>
              </div>
            </div>

            <CraftPulseWorkspace
              messages={pulseMessages}
              setMessages={setPulseMessages}
              report={pulseReport}
              setReport={setPulseReport}
            />
          </div>
        )}

        {/* TAB 2: USERS & BUYERS */}
        {tab === 'users' && (
          <div className="bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#1C2420]/10 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-serif text-2xl text-[#10231C]">
                  Registered Buyers ({filteredBuyers.length})
                </h2>
                <p className="text-xs text-[#58635D]">
                  Live database accounts: <strong>{data.buyers.filter((b) => !b.isDemo).length} Real Registered</strong> ·{' '}
                  <strong>{data.buyers.filter((b) => b.isDemo).length} Demo</strong> (Passwords are never displayed)
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8F7F4] border-b border-[#1C2420]/10 text-[#58635D] uppercase">
                  <tr>
                    <th className="p-4">Buyer Name &amp; Type</th>
                    <th className="p-4">Assigned ID</th>
                    <th className="p-4">Email</th>
                    <th className="p-4">Location</th>
                    <th className="p-4">Status</th>
                    <th className="p-4">Registered</th>
                    <th className="p-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1C2420]/8">
                  {filteredBuyers.map((b) => (
                    <tr key={b.id}>
                      <td className="p-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-[#1C2420]">{b.fullName}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                              b.isDemo
                                ? 'bg-[#C8A253]/20 text-[#8A5D12]'
                                : 'bg-[#1B3B2F]/12 text-[#1B3B2F]'
                            }`}
                          >
                            {b.isDemo ? 'Demo' : 'Real Account'}
                          </span>
                        </div>
                      </td>
                      <td className="p-4 font-mono text-[11px] text-[#58635D]">{b.id}</td>
                      <td className="p-4 font-mono">{b.email}</td>
                      <td className="p-4">{b.district || 'Mayurbhanj'}</td>
                      <td className="p-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            b.accountStatus === 'SUSPENDED'
                              ? 'bg-[#8C2D2D]/12 text-[#8C2D2D]'
                              : 'bg-[#1B3B2F]/12 text-[#1B3B2F]'
                          }`}
                        >
                          {b.accountStatus || 'ACTIVE'}
                        </span>
                      </td>
                      <td className="p-4 font-mono">
                        {new Date(b.createdAt).toLocaleDateString()}
                      </td>
                      <td className="p-4 text-right">
                        <button
                          type="button"
                          onClick={() => void handleToggleAccountStatus(b.id, b.accountStatus)}
                          className={`px-2.5 py-1 rounded border text-[11px] font-medium ${
                            b.accountStatus === 'SUSPENDED'
                              ? 'border-[#1B3B2F] text-[#1B3B2F] hover:bg-[#1B3B2F] hover:text-white'
                              : 'border-[#8C2D2D]/40 text-[#8C2D2D] hover:bg-[#8C2D2D] hover:text-white'
                          }`}
                        >
                          {b.accountStatus === 'SUSPENDED' ? 'Activate' : 'Suspend'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: ARTISANS & CREDENTIAL PROVISIONING */}
        {tab === 'artisans' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <form
              onSubmit={(e) => void handleCreateArtisan(e)}
              className="lg:col-span-5 bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl p-6 space-y-3.5"
            >
              <div>
                <p className="text-[11px] uppercase tracking-widest text-[#B85A3F] font-semibold">
                  Admin-Only Provisioning
                </p>
                <h2 className="font-serif text-2xl text-[#10231C] flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-[#B85A3F]" />
                  Create Artisan Studio Account
                </h2>
                <p className="text-xs text-[#58635D] mt-1">
                  Artisans sign in through the unified /login screen and are routed straight into the dedicated Artisan Workspace.
                </p>
              </div>
              <input
                type="text"
                required
                value={artName}
                onChange={(e) => setArtName(e.target.value)}
                placeholder="Master Artisan Full Name"
                className="w-full px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              />
              <input
                type="text"
                required
                value={artStudio}
                onChange={(e) => setArtStudio(e.target.value)}
                placeholder="Studio / Cluster Collective Name"
                className="w-full px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              />
              <input
                type="email"
                required
                value={artEmail}
                onChange={(e) => setArtEmail(e.target.value)}
                placeholder="Assigned Login Email"
                className="w-full px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              />
              <div className="relative">
                <input
                  type={showArtPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={artPassword}
                  onChange={(e) => setArtPassword(e.target.value)}
                  placeholder="Assigned Initial Password (6+ chars)"
                  className="w-full pl-3.5 pr-10 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowArtPassword((prev) => !prev)}
                  aria-label={showArtPassword ? 'Hide password' : 'Show password'}
                  title={showArtPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#58635D] hover:text-[#10231C] transition-colors"
                >
                  {showArtPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={artDistrict}
                  onChange={(e) => setArtDistrict(e.target.value)}
                  placeholder="District (Mayurbhanj)"
                  className="px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
                />
                <input
                  type="text"
                  value={artVillage}
                  onChange={(e) => setArtVillage(e.target.value)}
                  placeholder="Village / Cluster"
                  className="px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
                />
              </div>
              <select
                value={artCraftId}
                onChange={(e) => setArtCraftId(e.target.value)}
                className="w-full px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
              >
                {data.crafts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <textarea
                rows={2}
                value={artBio}
                onChange={(e) => setArtBio(e.target.value)}
                placeholder="Short artisan bio / craft contribution (optional — used in product voice descriptions)"
                className="w-full px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-xs"
              />
              <button
                type="submit"
                disabled={creatingArtisan}
                className="w-full py-2.5 rounded-lg bg-[#10231C] text-white text-sm font-semibold hover:bg-[#1B3B2F]"
              >
                {creatingArtisan ? 'Saving to Database...' : 'Create Real Artisan Account'}
              </button>

                {lastProvisionedNotice && (
                <div className="p-3.5 rounded-xl bg-[#1B3B2F]/10 border border-[#1B3B2F]/25 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-[#1B3B2F]">
                      Saved Permanently: {lastProvisionedNotice.studio}
                    </p>
                    <button
                      type="button"
                      onClick={() => setLastProvisionedNotice(null)}
                      className="text-[#58635D] hover:text-[#10231C]"
                      aria-label="Dismiss confirmation"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="font-mono text-[#1C2420]">Studio ID: {lastProvisionedNotice.artisanId}</p>
                  {lastProvisionedNotice.firebaseUid && (
                    <p className="font-mono text-[#1C2420]">Firebase UID: {lastProvisionedNotice.firebaseUid}</p>
                  )}
                  <p className="font-mono text-[#1C2420]">Login Email: {lastProvisionedNotice.email}</p>
                  <p className="text-[11px] text-[#58635D]">
                    {lastProvisionedNotice.firestorePersisted
                      ? 'Registered permanently in Firebase Authentication & Cloud Firestore without affecting your admin session.'
                      : 'Registered in Firebase Authentication. Sign in with your verified Google Admin account to mirror directly to Firestore.'}
                  </p>
                </div>
              )}
            </form>

            <div className="lg:col-span-7 space-y-3">
              <div className="bg-[#FFFFFF] border border-[#1C2420]/12 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#10231C]">
                  Artisan Directory ({filteredArtisans.length})
                </span>
                <span className="text-[#58635D]">
                  <strong className="text-[#1B3B2F]">
                    {data.artisans.filter((a) => !a.isDemo).length} Real Registered
                  </strong>{' '}
                  ·{' '}
                  <strong className="text-[#8A5D12]">
                    {data.artisans.filter((a) => a.isDemo).length} Demo Artisans
                  </strong>
                </span>
              </div>

              {filteredArtisans.map((art) => (
                <div
                  key={art.id}
                  className="bg-[#FFFFFF] border border-[#1C2420]/12 rounded-xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-serif text-xl text-[#10231C]">{art.studioName}</h3>
                      {art.verified && <ShieldCheck className="w-4 h-4 text-[#1B3B2F] shrink-0" />}
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                          art.isDemo
                            ? 'bg-[#C8A253]/20 text-[#8A5D12]'
                            : 'bg-[#1B3B2F]/14 text-[#1B3B2F]'
                        }`}
                      >
                        {art.isDemo ? 'Demo' : 'Real Account'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          art.accountStatus === 'SUSPENDED'
                            ? 'bg-[#8C2D2D]/12 text-[#8C2D2D]'
                            : 'bg-[#F8F7F4] border border-[#1C2420]/12 text-[#1C2420]'
                        }`}
                      >
                        {art.accountStatus || 'ACTIVE'}
                      </span>
                      {!art.isDemo && (!art.email || art.userId?.startsWith('user-art-')) && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#B85A3F]/15 text-[#97462F]">
                          Needs Firebase Login
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#58635D]">
                      <strong className="text-[#1C2420]">{art.name}</strong> · {art.craftSpecialty} ·{' '}
                      {art.village}, {art.district}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-[#58635D]">
                      <span>ID: {art.id}</span>
                      {art.email && <span className="text-[#B85A3F]">{art.email}</span>}
                      {art.createdAt && (
                        <span>Joined: {new Date(art.createdAt).toLocaleDateString()}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!art.isDemo && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowLinkPassword(false);
                          setCredTargetArtisan({
                            id: art.id,
                            name: art.name,
                            studioName: art.studioName,
                            district: art.district,
                            village: art.village,
                            craftId: art.craftId,
                            phone: art.phone,
                            email: art.email || '',
                            password: '',
                          });
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#B85A3F]/40 bg-[#B85A3F]/8 text-xs font-medium text-[#97462F] hover:bg-[#B85A3F]/15"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Set Login
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setEditingArtisan({
                          id: art.id,
                          name: art.name,
                          studioName: art.studioName,
                          district: art.district,
                          village: art.village,
                          craftId: art.craftId,
                          bio: art.bio || '',
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1C2420]/20 text-xs font-medium text-[#1C2420] hover:border-[#1B3B2F]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleVerifyArtisan(art.id, !art.verified)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap ${
                        art.verified
                          ? 'border-[#1B3B2F] text-[#1B3B2F]'
                          : 'bg-[#B85A3F] text-white border-[#B85A3F]'
                      }`}
                    >
                      {art.verified ? 'Verified' : 'Verify'}
                    </button>
                    {art.userId && (
                      <button
                        type="button"
                        onClick={() => void handleToggleAccountStatus(art.userId, art.accountStatus, art.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap ${
                          art.accountStatus === 'SUSPENDED'
                            ? 'border-[#1B3B2F] text-[#1B3B2F]'
                            : 'border-[#8C2D2D]/35 text-[#8C2D2D]'
                        }`}
                      >
                        {art.accountStatus === 'SUSPENDED' ? 'Activate' : 'Suspend'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: STUDENT COLLECTION (0% COMMISSION) */}
        {tab === 'students' && (
          <div className="space-y-6">
            <div className="bg-[#10231C] text-white rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-mono uppercase tracking-widest text-[#E7C986]">
                  RUPANTARA CAMPUS COLLECTIVE · 0% PLATFORM COMMISSION
                </p>
                <h2 className="font-serif text-3xl mt-1">
                  Student Creators &amp; Campus Listings
                </h2>
                <p className="text-xs text-white/75 mt-1">
                  {data.studentProfiles.filter((s) => !s.isDemo).length} Real Registered Student Creators ·{' '}
                  {data.studentProfiles.filter((s) => s.isDemo).length} Demo Student Profiles
                </p>
              </div>
              <Link
                to="/student-collection"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C8A253] text-[#10231C] text-xs font-semibold"
              >
                Open Public Student Collection <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredStudents.map((sp) => (
                <div
                  key={sp.id}
                  className="bg-[#FFFFFF] border border-[#1C2420]/12 rounded-xl p-5 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-serif text-xl text-[#10231C]">{sp.fullName}</h3>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                          sp.isDemo
                            ? 'bg-[#C8A253]/20 text-[#8A5D12]'
                            : 'bg-[#1B3B2F]/14 text-[#1B3B2F]'
                        }`}
                      >
                        {sp.isDemo ? 'Demo' : 'Real Account'}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold text-[10px] ${
                        sp.accountStatus === 'SUSPENDED'
                          ? 'bg-[#8C2D2D]/12 text-[#8C2D2D]'
                          : 'bg-[#1B3B2F]/10 text-[#1B3B2F]'
                      }`}
                    >
                      {sp.accountStatus || 'ACTIVE'} · 0% Commission
                    </span>
                  </div>
                  <p className="text-[#B85A3F] font-medium">
                    {sp.college} · {sp.department} ({sp.yearOfStudy})
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#58635D]">
                    <span>ID: {sp.id}</span>
                    {sp.email && <span>{sp.email}</span>}
                    {sp.joinedAt && <span>Joined: {new Date(sp.joinedAt).toLocaleDateString()}</span>}
                  </div>
                  <p className="text-[#58635D]">{sp.bio}</p>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-[#1C2420]">Craft Focus: {sp.craftFocus}</span>
                    {sp.userId && (
                      <button
                        type="button"
                        onClick={() => void handleToggleAccountStatus(sp.userId, sp.accountStatus)}
                        className={`px-2.5 py-1 rounded border text-[11px] font-medium ${
                          sp.accountStatus === 'SUSPENDED'
                            ? 'border-[#1B3B2F] text-[#1B3B2F]'
                            : 'border-[#8C2D2D]/35 text-[#8C2D2D]'
                        }`}
                      >
                        {sp.accountStatus === 'SUSPENDED' ? 'Activate' : 'Suspend'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#1C2420]/10">
                <h3 className="font-serif text-2xl text-[#10231C]">
                  Student Collection Products ({studentProducts.length})
                </h3>
              </div>
              <div className="divide-y divide-[#1C2420]/8 text-xs">
                {studentProducts.map((p) => (
                  <div key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-lg overflow-hidden border border-[#1C2420]/10 bg-[#EFE7D8] shrink-0">
                        <SafeImage
                          src={p.images[0]}
                          alt={p.imageAlt || p.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-[#1C2420] truncate">{p.name}</p>
                        <p className="text-[#58635D]">
                          {p.studentCreatorName || p.artisanName} · {p.studentCollege || 'Campus Studio'} · ₹
                          {p.price.toLocaleString('en-IN')}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-semibold text-[#1B3B2F]">{p.approvalStatus}</span>
                      <button
                        type="button"
                        onClick={() =>
                          openImageManager({
                            kind: 'product',
                            id: p.id,
                            name: p.name,
                            subtitle: `${p.category} · ${p.studentCreatorName || p.artisanName}`,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#1B3B2F]/25 text-[#1B3B2F] hover:bg-[#1B3B2F] hover:text-white"
                        title="Manage Product Image Gallery"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>Gallery ({p.imageGallery?.length || p.images.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleProductModeration(p.id, { approvalStatus: 'APPROVED' })}
                        className="p-1.5 rounded bg-[#1B3B2F] text-white"
                        title="Approve"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteProduct(p.id)}
                        className="p-1.5 rounded border border-[#8C2D2D]/30 text-[#8C2D2D]"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: PRODUCTS, CRAFTS & IMAGE MANAGEMENT */}
        {tab === 'products' && (
          <div className="space-y-8">
            {/* Products Table with Image Management */}
            <div className="bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#1C2420]/10 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-2xl text-[#10231C]">
                    Marketplace Product &amp; Multi-Image Gallery Management ({filteredProducts.length})
                  </h2>
                  <p className="text-xs text-[#58635D]">
                    Add multiple photographs (JPG, JPEG, PNG, WEBP) to any product gallery, choose the primary display image, and keep all previously saved images intact.
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8F7F4] border-b border-[#1C2420]/10 text-[#58635D] uppercase">
                    <tr>
                      <th className="p-4">Product &amp; Image</th>
                      <th className="p-4">Studio &amp; Craft</th>
                      <th className="p-4">Price</th>
                      <th className="p-4">Status</th>
                      <th className="p-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1C2420]/8">
                    {filteredProducts.map((p) => (
                      <tr key={p.id}>
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            <div className="w-12 h-12 rounded-lg overflow-hidden border border-[#1C2420]/12 bg-[#EFE7D8] shrink-0">
                              <SafeImage
                                src={p.images[0]}
                                alt={p.imageAlt || p.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div>
                              <p className="font-medium text-[#1C2420]">{p.name}</p>
                              <p className="text-[#58635D]">{p.category}</p>
                              {p.imageAlt && (
                                <p className="text-[10px] text-[#1B3B2F] truncate max-w-[220px]">
                                  Alt: {p.imageAlt}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="p-4">
                          <p className="text-[#1C2420]">{p.artisanName}</p>
                          <p className="text-[#58635D]">{p.craftName}</p>
                        </td>
                        <td className="p-4 font-mono tabular-nums">
                          ₹{p.price.toLocaleString('en-IN')}
                        </td>
                        <td className="p-4 font-semibold">
                          <span
                            className={
                              p.approvalStatus === 'APPROVED'
                                ? 'text-[#1B3B2F]'
                                : p.approvalStatus === 'REJECTED'
                                  ? 'text-[#8C2D2D]'
                                  : 'text-[#B85A3F]'
                            }
                          >
                            {p.approvalStatus}
                          </span>
                        </td>
                        <td className="p-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setContentTarget({
                                  kind: 'product',
                                  id: p.id,
                                  name: p.name,
                                  description: p.description,
                                  materials: p.materials,
                                  manufacturingDetails: p.manufacturingDetails,
                                  culturalStory: p.culturalStory,
                                  artisanId: p.artisanId || 'UNASSIGNED',
                                  overrideEn: p.voiceScriptOverrides?.en || '',
                                  overrideOr: p.voiceScriptOverrides?.or || '',
                                  overrideHi: p.voiceScriptOverrides?.hi || '',
                                  voiceDescriptions: p.voiceDescriptions,
                                })
                              }
                              title="Edit Description, Assigned Artisan & Voice Audio"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#B85A3F]/30 text-[#B85A3F] hover:bg-[#B85A3F] hover:text-white font-medium"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                              <span>Voice &amp; Info</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openImageManager({
                                  kind: 'product',
                                  id: p.id,
                                  name: p.name,
                                  subtitle: `${p.category} · ${p.artisanName}`,
                                })
                              }
                              title="Manage Additive Multi-Image Gallery"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#1B3B2F]/25 text-[#1B3B2F] hover:bg-[#1B3B2F] hover:text-white font-medium"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              <span>Gallery ({p.imageGallery?.length || p.images.length})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleProductModeration(p.id, { approvalStatus: 'APPROVED' })
                              }
                              title="Approve"
                              className="p-1.5 rounded bg-[#1B3B2F] text-white"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleProductModeration(p.id, { approvalStatus: 'REJECTED' })
                              }
                              title="Reject"
                              className="p-1.5 rounded bg-[#8C2D2D] text-white"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleProductModeration(p.id, { featured: !p.featured })
                              }
                              title="Toggle Featured"
                              className={`p-1.5 rounded border ${
                                p.featured
                                  ? 'bg-[#C8A253] text-[#10231C] border-[#C8A253]'
                                  : 'border-[#1C2420]/20 text-[#58635D]'
                              }`}
                            >
                              <Star className="w-3.5 h-3.5" fill={p.featured ? 'currentColor' : 'none'} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteProduct(p.id)}
                              title="Delete Product"
                              className="p-1.5 rounded border border-[#8C2D2D]/30 text-[#8C2D2D] hover:bg-[#8C2D2D] hover:text-white"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mayurbhanj Craft Listings Image Management + Add Craft */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl p-6 space-y-4">
                <div>
                  <h3 className="font-serif text-2xl text-[#10231C] inline-flex items-center gap-2">
                    <ImageIcon className="w-5 h-5 text-[#B85A3F]" />
                    Mayurbhanj Craft Multi-Image Gallery Manager ({data.crafts.length})
                  </h3>
                  <p className="text-xs text-[#58635D] mt-0.5">
                    Add multiple photographs to each craft’s gallery and pick the primary display image without overwriting saved images or cultural metadata.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {data.crafts.map((craft) => {
                    const craftImgCount = craft.imageGallery?.length || craft.images?.length || 1;
                    return (
                      <div
                        key={craft.id}
                        className="p-3 rounded-xl bg-[#F8F7F4] border border-[#1C2420]/10 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative w-14 h-12 rounded-lg overflow-hidden border border-[#1C2420]/12 bg-[#EFE7D8] shrink-0">
                            <SafeImage
                              src={craft.image}
                              alt={craft.imageAlt || craft.name}
                              className="w-full h-full object-cover"
                            />
                            {craftImgCount > 1 && (
                              <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-[#10231C]/85 text-[#C8A253] text-[9px] font-semibold tabular-nums">
                                {craftImgCount}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#10231C] truncate">{craft.name}</p>
                            <p className="text-[11px] text-[#58635D] truncate">
                              {craft.district} · {craftImgCount} {craftImgCount === 1 ? 'photo' : 'photos'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setContentTarget({
                                kind: 'craft',
                                id: craft.id,
                                name: craft.name,
                                summary: craft.summary,
                                historicalBackground: craft.historicalBackground,
                                culturalSignificance: craft.culturalSignificance,
                                communityContext: craft.communityContext,
                                overrideEn: craft.voiceScriptOverrides?.en || '',
                                overrideOr: craft.voiceScriptOverrides?.or || '',
                                overrideHi: craft.voiceScriptOverrides?.hi || '',
                                voiceDescriptions: craft.voiceDescriptions,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#B85A3F]/30 text-[#B85A3F] hover:bg-[#B85A3F] hover:text-white font-medium"
                            title="Edit Craft Description & Voice Audio"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>Voice</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openImageManager({
                                kind: 'craft',
                                id: craft.id,
                                name: craft.name,
                                subtitle: `${craft.district} · ${craft.craftType}`,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#1B3B2F]/25 text-[#1B3B2F] hover:bg-[#1B3B2F] hover:text-white font-medium"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            <span>Gallery ({craftImgCount})</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <form
                onSubmit={(e) => void handleCreateCraft(e)}
                className="lg:col-span-5 bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl p-6 space-y-3"
              >
                <h3 className="font-serif text-2xl text-[#10231C] flex items-center gap-2">
                  <PlusCircle className="w-5 h-5 text-[#B85A3F]" />
                  Add Craft Heritage Category
                </h3>
                <input
                  type="text"
                  required
                  value={craftName}
                  onChange={(e) => setCraftName(e.target.value)}
                  placeholder="Craft Name (e.g., Mayurbhanj Sal Leaf Craft)"
                  className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-xs"
                />
                <input
                  type="text"
                  value={craftSubtitle}
                  onChange={(e) => setCraftSubtitle(e.target.value)}
                  placeholder="Short subtitle"
                  className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={craftDistrict}
                    onChange={(e) => setCraftDistrict(e.target.value)}
                    placeholder="District"
                    className="px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-xs"
                  />
                  <select
                    value={craftType}
                    onChange={(e) => setCraftType(e.target.value as CraftHeritage['craftType'])}
                    className="px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-xs"
                  >
                    {[
                      'Natural Fibre',
                      'Handloom Textile',
                      'Metal Craft',
                      'Clay & Pottery',
                      'Tribal Painting',
                      'Scroll Painting',
                      'Applique & Stitch',
                      'Carving & Engraving',
                      'Eco Leaf & Bamboo',
                      'Tribal Ornament',
                      'Folk Craft & Toys',
                      'Performing & Heritage Craft',
                    ].map((ct) => (
                      <option key={ct} value={ct}>
                        {ct}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={craftArtCategory}
                    onChange={(e) =>
                      setCraftArtCategory(e.target.value as CraftHeritage['artCategory'])
                    }
                    className="px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-xs"
                  >
                    {[
                      'Tribal Art',
                      'Classical Folk',
                      'Handloom Heritage',
                      'Sculptural Craft',
                      'Natural Fibre & Eco',
                    ].map((ac) => (
                      <option key={ac} value={ac}>
                        {ac}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={craftMaterial}
                    onChange={(e) => setCraftMaterial(e.target.value)}
                    placeholder="Primary Materials"
                    className="px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-xs"
                  />
                </div>
                <textarea
                  required
                  rows={2}
                  value={craftSummary}
                  onChange={(e) => setCraftSummary(e.target.value)}
                  placeholder="Documented cultural summary..."
                  className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-xs"
                />
                <button
                  type="submit"
                  disabled={creatingCraft}
                  className="w-full py-2.5 rounded-lg bg-[#10231C] text-white text-xs font-semibold"
                >
                  {creatingCraft ? 'Adding...' : 'Register Craft Heritage'}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* TAB 6: ORDERS & CUSTOMIZATION OVERSIGHT */}
        {tab === 'orders' && (
          <div className="space-y-8">
            <div className="space-y-3">
              <h2 className="font-serif text-2xl text-[#10231C]">
                Platform Orders ({data.orders.length})
              </h2>
              {data.orders.map((ord) => (
                <div
                  key={ord.id}
                  className="bg-[#FFFFFF] border border-[#1C2420]/12 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <p className="font-mono text-sm font-semibold text-[#10231C]">
                      {ord.orderNumber} · {ord.buyerName} ({ord.buyerEmail})
                    </p>
                    <p className="text-xs text-[#58635D]">
                      {ord.items.map((i) => `${i.name} (×${i.quantity})`).join(', ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm font-semibold text-[#B85A3F]">
                      ₹{ord.totalAmount.toLocaleString('en-IN')}
                    </span>
                    <select
                      value={ord.status}
                      onChange={(e) => void handleOrderStatus(ord.id, e.target.value as OrderStatus)}
                      className="px-3 py-1.5 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-xs"
                    >
                      {(['Placed', 'Accepted', 'Crafting', 'Shipped', 'Delivered', 'Cancelled'] as OrderStatus[]).map(
                        (st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        )
                      )}
                    </select>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#1C2420]/10">
                <h2 className="font-serif text-2xl text-[#10231C]">
                  Bespoke Customization Requests &amp; Deadlines ({data.customizationRequests.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8F7F4] border-b border-[#1C2420]/10 text-[#58635D] uppercase">
                    <tr>
                      <th className="p-4">Request</th>
                      <th className="p-4">Buyer → Artisan</th>
                      <th className="p-4">Preferred / Committed</th>
                      <th className="p-4">Quote</th>
                      <th className="p-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1C2420]/8">
                    {data.customizationRequests.map((req) => (
                      <tr key={req.id}>
                        <td className="p-4">
                          <p className="font-mono font-semibold text-[#10231C]">{req.requestNumber}</p>
                          <p className="text-[#58635D]">{req.designTitle}</p>
                        </td>
                        <td className="p-4">
                          <p>{req.buyerName}</p>
                          <p className="text-[#B85A3F]">{req.artisanName}</p>
                        </td>
                        <td className="p-4 font-mono">
                          <p>Pref: {req.preferredCompletionDate || 'Flexible'}</p>
                          <p className="text-[#1B3B2F]">
                            Commit: {req.committedCompletionDate || 'Pending'}
                          </p>
                        </td>
                        <td className="p-4 font-mono">
                          ₹{(req.proposedPrice || req.estimatedPrice || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="p-4 font-semibold text-[#1B3B2F]">
                          {req.status.replace(/_/g, ' ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 7: KALA PASSPORTS REGISTRY */}
        {tab === 'passports' && (
          <div className="bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#1C2420]/10">
              <h2 className="font-serif text-2xl text-[#10231C]">
                Kala Passport Registry ({data.passports.length})
              </h2>
            </div>
            <div className="divide-y divide-[#1C2420]/8 text-xs">
              {data.passports.map((pp) => (
                <div key={pp.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-[#B85A3F]">
                        {pp.accessionCode}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          pp.physicalProductVerified
                            ? 'bg-[#1B3B2F]/12 text-[#1B3B2F]'
                            : 'bg-[#C8A253]/20 text-[#8A5D12]'
                        }`}
                      >
                        {pp.recordClassification}
                      </span>
                    </div>
                    <p className="font-serif text-lg text-[#10231C]">
                      {pp.productTitle || pp.productName || pp.craftName}
                    </p>
                    <p className="text-[#58635D]">
                      {pp.artisanStudioName} · {pp.originDistrict}, {pp.state}
                    </p>
                  </div>
                  <Link
                    to={`/passport/${encodeURIComponent(pp.id)}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#10231C] text-white font-medium"
                  >
                    Inspect QR Verification <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 8: HELP CENTRE SUPPORT TICKETS & COMPLAINTS */}
        {tab === 'support' && (
          <div className="space-y-8">
            <div className="space-y-4">
              <h2 className="font-serif text-2xl text-[#10231C]">
                Help Centre Support Tickets ({data.supportTickets.length})
              </h2>
              {data.supportTickets.length === 0 ? (
                <p className="text-xs text-[#58635D]">No Help Centre tickets submitted yet.</p>
              ) : (
                data.supportTickets.map((t) => (
                  <div
                    key={t.id}
                    className="bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl p-5 space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-[#B85A3F]">
                          {t.ticketNumber}
                        </span>{' '}
                        · <span className="font-semibold text-[#10231C]">{t.category}</span> ·{' '}
                        <span className="text-[#58635D]">
                          {t.submitterName || t.name} ({t.submitterEmail || t.email}) [{t.userRole}]
                        </span>
                        <h3 className="font-serif text-xl text-[#10231C] mt-0.5">{t.subject}</h3>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full font-semibold ${
                          t.status === 'RESOLVED'
                            ? 'bg-[#1B3B2F]/12 text-[#1B3B2F]'
                            : 'bg-[#B85A3F]/15 text-[#B85A3F]'
                        }`}
                      >
                        {t.status}
                      </span>
                    </div>
                    <p className="text-sm text-[#1C2420] bg-[#F8F7F4] p-3.5 rounded-xl">
                      {t.message}
                    </p>
                    {(t.adminResponse || t.adminReply) && (
                      <p className="text-[#1B3B2F] bg-[#1B3B2F]/8 p-3 rounded-xl">
                        <strong>Admin Response: </strong>
                        {t.adminResponse || t.adminReply}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={ticketReplies[t.id] || ''}
                        onChange={(e) =>
                          setTicketReplies((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                        placeholder="Write response to notify user..."
                        className="flex-1 min-w-[220px] px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => void handleUpdateSupportTicket(t.id, 'IN_REVIEW')}
                        className="px-3.5 py-2 rounded-lg border border-[#1C2420]/20 font-medium"
                      >
                        In Review
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleUpdateSupportTicket(t.id, 'RESOLVED')}
                        className="px-4 py-2 rounded-lg bg-[#1B3B2F] text-white font-semibold"
                      >
                        Send &amp; Resolve
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {data.complaints.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-[#1C2420]/10">
                <h3 className="font-serif text-xl text-[#10231C]">
                  Legacy Buyer Complaints ({data.complaints.length})
                </h3>
                {data.complaints.map((c) => (
                  <div
                    key={c.id}
                    className="bg-[#FFFFFF] border border-[#1C2420]/10 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#10231C]">{c.subject}</p>
                      <p className="text-[#58635D]">
                        {c.userName} · {c.message}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleResolveComplaint(c.id, 'IN_REVIEW')}
                        className="px-3 py-1.5 rounded border border-[#1C2420]/20"
                      >
                        In Review
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolveComplaint(c.id, 'RESOLVED')}
                        className="px-3 py-1.5 rounded bg-[#1B3B2F] text-white"
                      >
                        Resolve
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 9: PLATFORM SETTINGS (AI ROUTING + EDITABLE ABOUT OUR TEAM) */}
        {tab === 'settings' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Free-Tier AI Routing */}
            <div className="lg:col-span-6 bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl p-6 space-y-5">
              <div>
                <p className="text-xs uppercase tracking-widest text-[#B85A3F] font-semibold inline-flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5" /> Free-Tier AI Provider Governance
                </p>
                <h2 className="font-serif text-2xl text-[#10231C]">
                  OpenRouter &amp; Cloudflare Workers AI
                </h2>
              </div>

              {aiConfig && (
                <form onSubmit={(e) => void handleSaveAiConfig(e)} className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl bg-[#F8F7F4] border border-[#1C2420]/10 space-y-1">
                      <p className="font-mono text-[10px] uppercase text-[#58635D]">Text Provider</p>
                      <p className="font-semibold text-[#1B3B2F]">
                        {aiConfig.openRouterConfigured ? 'OpenRouter Active' : 'Not Configured'}
                      </p>
                      <p className="font-mono text-[11px] text-[#58635D]">{aiConfig.openRouterModel}</p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#F8F7F4] border border-[#1C2420]/10 space-y-1">
                      <p className="font-mono text-[10px] uppercase text-[#58635D]">Image Provider</p>
                      <p className="font-semibold text-[#1B3B2F]">
                        {aiConfig.cloudflareConfigured ? 'Cloudflare Active' : 'Not Configured'}
                      </p>
                      <p className="font-mono text-[11px] text-[#58635D]">{aiConfig.imageModel}</p>
                    </div>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-[#58635D]">Primary Conversational Provider</span>
                    <select
                      value={selectedTextProvider}
                      onChange={(e) =>
                        setSelectedTextProvider(e.target.value as 'openrouter' | 'cloudflare')
                      }
                      className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                    >
                      <option value="openrouter">OpenRouter Free Models (Primary)</option>
                      <option value="cloudflare">Cloudflare Workers AI Free Chat (Fallback)</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[#58635D]">Approved Free OpenRouter Model</span>
                    <select
                      value={selectedFreeModel}
                      onChange={(e) => setSelectedFreeModel(e.target.value)}
                      className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                    >
                      {aiConfig.availableFreeModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <button
                    type="submit"
                    disabled={savingAiConfig}
                    className="px-5 py-2.5 rounded-lg bg-[#10231C] text-white font-semibold"
                  >
                    {savingAiConfig ? 'Saving...' : 'Save AI Routing'}
                  </button>
                </form>
              )}
            </div>

            {/* Editable About Our Team */}
            <form
              onSubmit={(e) => void handleSaveTeam(e)}
              className="lg:col-span-6 bg-[#FFFFFF] border border-[#1C2420]/12 rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs uppercase tracking-widest text-[#B85A3F] font-semibold inline-flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5" /> Public About Page CMS
                  </p>
                  <h2 className="font-serif text-2xl text-[#10231C]">Edit “About Our Team”</h2>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setTeamDraft((prev) => [
                      ...prev,
                      {
                        id: `team-${Date.now()}`,
                        name: '',
                        role: '',
                        bio: '',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F8F7F4] border border-[#1C2420]/20 text-xs font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Member
                </button>
              </div>

              <div className="space-y-3">
                {teamDraft.map((member, idx) => (
                  <div
                    key={member.id}
                    className="p-3.5 rounded-xl bg-[#F8F7F4] border border-[#1C2420]/10 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-[#58635D]">
                        Member #{idx + 1}
                      </span>
                      {teamDraft.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setTeamDraft((prev) => prev.filter((item) => item.id !== member.id))
                          }
                          className="text-[#8C2D2D] hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        value={member.name}
                        onChange={(e) =>
                          setTeamDraft((prev) =>
                            prev.map((m) => (m.id === member.id ? { ...m, name: e.target.value } : m))
                          )
                        }
                        placeholder="Member Name"
                        className="px-3 py-1.5 bg-white border border-[#1C2420]/15 rounded-lg"
                      />
                      <input
                        type="text"
                        required
                        value={member.role}
                        onChange={(e) =>
                          setTeamDraft((prev) =>
                            prev.map((m) => (m.id === member.id ? { ...m, role: e.target.value } : m))
                          )
                        }
                        placeholder="Role / Title"
                        className="px-3 py-1.5 bg-white border border-[#1C2420]/15 rounded-lg"
                      />
                    </div>
                    <input
                      type="text"
                      value={member.bio || member.focus || ''}
                      onChange={(e) =>
                        setTeamDraft((prev) =>
                          prev.map((m) =>
                            m.id === member.id ? { ...m, bio: e.target.value, focus: e.target.value } : m
                          )
                        )
                      }
                      placeholder="Short contribution bio"
                      className="w-full px-3 py-1.5 bg-white border border-[#1C2420]/15 rounded-lg"
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <Link to="/about" className="text-xs text-[#B85A3F] hover:underline">
                  Preview /about →
                </Link>
                <button
                  type="submit"
                  disabled={savingTeam}
                  className="px-5 py-2.5 rounded-lg bg-[#10231C] text-white text-xs font-semibold"
                >
                  {savingTeam ? 'Saving Team...' : 'Save About Our Team'}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>

      {/* ADDITIVE MULTI-IMAGE GALLERY MANAGER MODAL (PRODUCTS & CRAFTS) */}
      {imageTarget && (() => {
        const { gallery } = resolveLiveGalleryTarget();
        return (
          <div
            className="fixed inset-0 z-50 bg-[#10231C]/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-label={`Manage Image Gallery for ${imageTarget.name}`}
          >
            <div className="bg-[#FFFFFF] border border-[#1C2420]/15 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-[#1C2420]/10 bg-[#F8F7F4] flex items-center justify-between gap-4 shrink-0">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#B85A3F] font-semibold">
                    {imageTarget.kind === 'product'
                      ? 'Product Multi-Image Gallery Manager'
                      : 'Craft Multi-Image Gallery Manager'}
                  </p>
                  <h3 className="font-serif text-2xl text-[#10231C]">{imageTarget.name}</h3>
                  <p className="text-xs text-[#58635D]">
                    {imageTarget.subtitle} · <strong className="text-[#1B3B2F]">{gallery.length} saved {gallery.length === 1 ? 'image' : 'images'}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setImageTarget(null);
                    setPendingDeleteImage(null);
                  }}
                  className="p-2 rounded-lg text-[#58635D] hover:text-[#10231C] hover:bg-white"
                  aria-label="Close image gallery manager"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="p-6 space-y-6 overflow-y-auto text-xs">
                {imgError && (
                  <div className="p-3 rounded-lg bg-[#8C2D2D]/10 border border-[#8C2D2D]/30 text-[#8C2D2D] font-medium">
                    {imgError}
                  </div>
                )}

                {/* Explicit Removal Confirmation Banner (Never Deletes Without Confirmation) */}
                {pendingDeleteImage && (
                  <div className="p-4 rounded-xl bg-[#8C2D2D]/8 border border-[#8C2D2D]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-16 h-12 rounded-lg overflow-hidden border border-[#8C2D2D]/30 bg-[#EFE7D8] shrink-0">
                        <SafeImage
                          src={pendingDeleteImage.url}
                          alt={pendingDeleteImage.alt || 'Image to remove'}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="space-y-0.5">
                        <p className="font-semibold text-[#8C2D2D]">
                          Confirm Removal of This Saved Image?
                        </p>
                        <p className="text-[11px] text-[#58635D]">
                          Only this image will be removed from "{imageTarget.name}". All other saved images will remain intact.
                          {pendingDeleteImage.isPrimary
                            ? ' Because this is currently the primary display image, the next saved photo will automatically become primary.'
                            : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPendingDeleteImage(null)}
                        disabled={galleryBusyId === pendingDeleteImage.id}
                        className="px-3.5 py-2 rounded-lg bg-white border border-[#1C2420]/20 text-[#1C2420] font-medium"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleConfirmRemoveImage()}
                        disabled={galleryBusyId === pendingDeleteImage.id}
                        className="px-3.5 py-2 rounded-lg bg-[#8C2D2D] text-white font-semibold hover:bg-[#6E2222] disabled:opacity-50"
                      >
                        {galleryBusyId === pendingDeleteImage.id ? 'Removing...' : 'Confirm Remove'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Saved Image Gallery Grid */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-serif text-lg text-[#10231C]">
                        Saved Image Gallery ({gallery.length})
                      </h4>
                      <p className="text-[11px] text-[#58635D]">
                        All saved photos display across Explore Crafts, Shop, Product Details, and Artisan Workspace. Select any photo as the Primary Display image.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {gallery.map((imgItem, idx) => {
                      const isPrimary = idx === 0 || Boolean(imgItem.isPrimary);
                      const isBusy = galleryBusyId === imgItem.id;
                      const isEditingAlt = editingAltImageId === imgItem.id;
                      const canRemove = gallery.length > 1;
                      return (
                        <div
                          key={imgItem.id}
                          className={`rounded-xl overflow-hidden border bg-[#F8F7F4] flex flex-col justify-between transition-all ${
                            isPrimary
                              ? 'border-[#1B3B2F] ring-2 ring-[#C8A253]/40'
                              : 'border-[#1C2420]/12'
                          }`}
                        >
                          <div className="relative aspect-[4/3] bg-[#EFE7D8] overflow-hidden">
                            <SafeImage
                              src={imgItem.url}
                              alt={imgItem.alt || `${imageTarget.name} photo ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                            <span
                              className={`absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] uppercase tracking-wider font-semibold ${
                                isPrimary
                                  ? 'bg-[#10231C]/90 text-[#C8A253]'
                                  : 'bg-[#FFFFFF]/90 text-[#1C2420] border border-[#1C2420]/15'
                              }`}
                            >
                              {isPrimary && <Star className="w-3 h-3 fill-[#C8A253] text-[#C8A253]" />}
                              <span>{isPrimary ? 'Primary Display' : `Photo #${idx + 1}`}</span>
                            </span>
                          </div>

                          <div className="p-3 space-y-2.5">
                            {isEditingAlt ? (
                              <div className="space-y-1.5">
                                <input
                                  type="text"
                                  maxLength={200}
                                  value={editingAltText}
                                  onChange={(e) => setEditingAltText(e.target.value)}
                                  placeholder="Optional caption / alt text..."
                                  className="w-full px-2.5 py-1.5 rounded bg-white border border-[#1C2420]/20 text-[11px]"
                                />
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleSaveImageAlt(imgItem.id)}
                                    className="px-2.5 py-1 rounded bg-[#1B3B2F] text-white text-[11px] font-medium"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingAltImageId(null);
                                      setEditingAltText('');
                                    }}
                                    className="px-2.5 py-1 rounded border border-[#1C2420]/20 text-[#58635D] text-[11px]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-[11px] text-[#58635D] truncate">
                                  {imgItem.alt || 'No alt caption set'}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingAltImageId(imgItem.id);
                                    setEditingAltText(imgItem.alt || '');
                                  }}
                                  className="text-[11px] text-[#1B3B2F] hover:underline shrink-0 font-medium"
                                >
                                  Edit Alt
                                </button>
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1C2420]/10">
                              {isPrimary ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B3B2F]">
                                  <Check className="w-3.5 h-3.5" />
                                  Active Primary
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleSetPrimaryImage(imgItem)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#1B3B2F]/30 text-[#1B3B2F] hover:bg-[#1B3B2F] hover:text-white font-medium text-[11px] disabled:opacity-50"
                                >
                                  <Star className="w-3 h-3" />
                                  <span>{isBusy ? 'Setting...' : 'Set as Primary'}</span>
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={!canRemove || isBusy}
                                onClick={() => setPendingDeleteImage(imgItem)}
                                title={
                                  canRemove
                                    ? 'Remove this image (requires confirmation)'
                                    : 'At least one image must stay saved'
                                }
                                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#8C2D2D]/30 text-[#8C2D2D] hover:bg-[#8C2D2D] hover:text-white text-[11px] font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Remove</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Additive Multi-Image Uploader */}
                <form
                  onSubmit={(e) => void handleAddStagedImages(e)}
                  className="p-5 rounded-xl bg-[#F8F7F4] border border-[#1B3B2F]/18 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="font-serif text-lg text-[#10231C] inline-flex items-center gap-2">
                        <PlusCircle className="w-4 h-4 text-[#B85A3F]" />
                        Add New Images to Gallery
                      </h4>
                      <p className="text-[11px] text-[#58635D]">
                        Uploading adds new photos alongside your existing {gallery.length} saved {gallery.length === 1 ? 'image' : 'images'} — existing images are never overwritten or deleted.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#10231C] text-white font-semibold cursor-pointer hover:bg-[#1B3B2F]">
                      <Upload className="w-3.5 h-3.5 text-[#C8A253]" />
                      <span>
                        {stagedUploads.length > 0 ? 'Add More Images' : 'Select Images (Multiple)'}
                      </span>
                      <input
                        type="file"
                        multiple
                        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                        onChange={handleAdminImageFiles}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {stagedUploads.length > 0 ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {stagedUploads.map((item) => (
                          <div
                            key={item.id}
                            className="p-2.5 rounded-xl bg-white border border-[#1B3B2F]/20 space-y-2"
                          >
                            <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-[#EFE7D8]">
                              <img
                                src={item.dataUrl}
                                alt={item.alt || item.fileName}
                                className="w-full h-full object-cover"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setStagedUploads((prev) => prev.filter((s) => s.id !== item.id))
                                }
                                aria-label={`Remove ${item.fileName} from upload queue`}
                                className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/70 text-white hover:bg-[#8C2D2D]"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <p className="text-[11px] text-[#58635D] truncate">{item.fileName}</p>
                            <input
                              type="text"
                              maxLength={200}
                              value={item.alt}
                              onChange={(e) =>
                                setStagedUploads((prev) =>
                                  prev.map((s) =>
                                    s.id === item.id ? { ...s, alt: e.target.value } : s
                                  )
                                )
                              }
                              placeholder="Optional alt text for this photo..."
                              className="w-full px-2.5 py-1.5 rounded bg-[#F8F7F4] border border-[#1C2420]/15 text-[11px]"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#1C2420]/10">
                        <label className="inline-flex items-center gap-2 text-[11px] text-[#1C2420] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={setUploadedAsPrimary}
                            onChange={(e) => setSetUploadedAsPrimary(e.target.checked)}
                            className="accent-[#1B3B2F]"
                          />
                          <span>
                            Also set first newly uploaded image as Primary Display (keeps current primary in gallery)
                          </span>
                        </label>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setStagedUploads([])}
                            className="px-3.5 py-2 rounded-lg border border-[#1C2420]/20 text-[#58635D] font-medium"
                          >
                            Clear Queue
                          </button>
                          <button
                            type="submit"
                            disabled={savingImage}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#B85A3F] text-white font-semibold hover:bg-[#99462E] disabled:opacity-50"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              {savingImage
                                ? 'Adding Images...'
                                : `Add ${stagedUploads.length} ${stagedUploads.length === 1 ? 'Image' : 'Images'} to Gallery`}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#58635D]">
                      Accepted formats: JPG, JPEG, PNG, WEBP · Max 6 MB per image · Up to 24 images per listing.
                    </p>
                  )}
                </form>
              </div>

              {/* Footer */}
              <div className="px-6 py-3.5 border-t border-[#1C2420]/10 bg-[#F8F7F4] flex items-center justify-between gap-3 shrink-0 text-xs">
                <span className="text-[11px] text-[#58635D]">
                  Changes are saved persistently to the database immediately.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setImageTarget(null);
                    setPendingDeleteImage(null);
                  }}
                  className="px-4 py-2 rounded-lg bg-[#10231C] text-white font-semibold hover:bg-[#1B3B2F]"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      {/* EDIT ARTISAN PROFILE MODAL */}
      {editingArtisan && (
        <div
          className="fixed inset-0 z-50 bg-[#10231C]/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Edit Artisan ${editingArtisan.studioName}`}
        >
          <form
            onSubmit={(e) => void handleSaveArtisanEdit(e)}
            className="bg-[#FFFFFF] border border-[#1C2420]/15 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#1C2420]/10 bg-[#F8F7F4] flex items-center justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#B85A3F] font-semibold">
                  Artisan Profile Management
                </p>
                <h3 className="font-serif text-2xl text-[#10231C]">{editingArtisan.studioName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingArtisan(null)}
                className="p-2 rounded-lg text-[#58635D] hover:text-[#10231C]"
                aria-label="Close artisan editor"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-3.5 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-[#10231C]">Master Artisan Full Name</span>
                <input
                  type="text"
                  required
                  value={editingArtisan.name}
                  onChange={(e) => setEditingArtisan({ ...editingArtisan, name: e.target.value })}
                  className="w-full px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-[#10231C]">Studio / Collective Name</span>
                <input
                  type="text"
                  required
                  value={editingArtisan.studioName}
                  onChange={(e) => setEditingArtisan({ ...editingArtisan, studioName: e.target.value })}
                  className="w-full px-3.5 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-semibold text-[#10231C]">District</span>
                  <input
                    type="text"
                    required
                    value={editingArtisan.district}
                    onChange={(e) => setEditingArtisan({ ...editingArtisan, district: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-semibold text-[#10231C]">Village / Cluster</span>
                  <input
                    type="text"
                    value={editingArtisan.village}
                    onChange={(e) => setEditingArtisan({ ...editingArtisan, village: e.target.value })}
                    className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-semibold text-[#10231C]">Craft Category</span>
                <select
                  value={editingArtisan.craftId}
                  onChange={(e) => setEditingArtisan({ ...editingArtisan, craftId: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                >
                  {data.crafts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-semibold text-[#10231C]">Artisan Bio &amp; Work Contribution</span>
                <textarea
                  rows={3}
                  value={editingArtisan.bio}
                  onChange={(e) => setEditingArtisan({ ...editingArtisan, bio: e.target.value })}
                  className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                />
              </label>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#1C2420]/10">
                <button
                  type="button"
                  onClick={() => setEditingArtisan(null)}
                  className="px-4 py-2 rounded-lg border border-[#1C2420]/20 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingArtisanEdit}
                  className="px-5 py-2 rounded-lg bg-[#10231C] text-white font-semibold"
                >
                  {savingArtisanEdit ? 'Saving...' : 'Save Profile & Refresh Voice'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* SET / LINK PERMANENT FIREBASE LOGIN CREDENTIALS FOR EXISTING ARTISAN */}
      {credTargetArtisan && (
        <div
          className="fixed inset-0 z-50 bg-[#10231C]/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Set Login Credentials for ${credTargetArtisan.studioName}`}
        >
          <form
            onSubmit={(e) => void handleSaveArtisanCredentials(e)}
            className="bg-[#FFFFFF] border border-[#1C2420]/15 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-6 py-4 bg-[#10231C] text-[#F8F7F4] flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-widest text-[#C8A253] font-semibold">
                  Permanent Firebase Login
                </p>
                <h3 className="font-serif text-xl">{credTargetArtisan.studioName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setCredTargetArtisan(null)}
                className="p-1.5 rounded-lg text-[#F8F7F4]/70 hover:text-white"
                aria-label="Close credentials modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <p className="text-[#58635D]">
                Assign a permanent Firebase Authentication email and password to{' '}
                <strong className="text-[#10231C]">{credTargetArtisan.studioName}</strong> (ID:{' '}
                <span className="font-mono">{credTargetArtisan.id}</span>). Your admin session will
                remain signed in.
              </p>
              <label className="block space-y-1">
                <span className="font-medium text-[#1C2420]">Artisan Login Email *</span>
                <input
                  type="email"
                  required
                  value={credTargetArtisan.email}
                  onChange={(e) =>
                    setCredTargetArtisan({ ...credTargetArtisan, email: e.target.value })
                  }
                  placeholder="artisan@example.com"
                  className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#1C2420]">Permanent Password (6+ chars) *</span>
                <div className="relative">
                  <input
                    type={showLinkPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={credTargetArtisan.password}
                    onChange={(e) =>
                      setCredTargetArtisan({ ...credTargetArtisan, password: e.target.value })
                    }
                    placeholder="Enter password"
                    className="w-full pl-3 pr-10 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLinkPassword((prev) => !prev)}
                    aria-label={showLinkPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#58635D] hover:text-[#10231C]"
                  >
                    {showLinkPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#1C2420]/10">
                <button
                  type="button"
                  onClick={() => setCredTargetArtisan(null)}
                  className="px-4 py-2 rounded-lg border border-[#1C2420]/20 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingArtisanCreds}
                  className="px-5 py-2 rounded-lg bg-[#10231C] text-white font-semibold hover:bg-[#1B3B2F] disabled:opacity-60"
                >
                  {savingArtisanCreds ? 'Linking to Firebase...' : 'Save Permanent Login'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* PRODUCT / CRAFT DESCRIPTION & MULTILINGUAL VOICE MANAGER MODAL */}
      {contentTarget && (
        <div
          className="fixed inset-0 z-50 bg-[#10231C]/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Edit Descriptions and Voice Audio for ${contentTarget.name}`}
        >
          <form
            onSubmit={(e) => void handleSaveContentAndVoice(e)}
            className="bg-[#FFFFFF] border border-[#1C2420]/15 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden my-6"
          >
            <div className="px-6 py-4 border-b border-[#1C2420]/10 bg-[#F8F7F4] flex items-center justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#B85A3F] font-semibold">
                  {contentTarget.kind === 'product'
                    ? 'Product Description, Artisan & Voice Guide'
                    : 'Craft Heritage Description & Voice Guide'}
                </p>
                <h3 className="font-serif text-2xl text-[#10231C]">{contentTarget.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setContentTarget(null)}
                className="p-2 rounded-lg text-[#58635D] hover:text-[#10231C]"
                aria-label="Close voice manager"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              {contentTarget.kind === 'product' ? (
                <>
                  <label className="block space-y-1">
                    <span className="font-semibold text-[#10231C]">Assigned Artisan Studio (Real Attribution)</span>
                    <select
                      value={contentTarget.artisanId}
                      onChange={(e) =>
                        setContentTarget({ ...contentTarget, artisanId: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                    >
                      <option value="UNASSIGNED">Unassigned (Honest Pending Notice)</option>
                      {data.artisans.map((art) => (
                        <option key={art.id} value={art.id}>
                          {art.name} — {art.studioName} ({art.isDemo ? 'Demo' : 'Real Account'})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-[#10231C]">Product Description</span>
                    <textarea
                      rows={3}
                      required
                      value={contentTarget.description}
                      onChange={(e) =>
                        setContentTarget({ ...contentTarget, description: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                    />
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="font-semibold text-[#10231C]">Materials</span>
                      <input
                        type="text"
                        value={contentTarget.materials}
                        onChange={(e) =>
                          setContentTarget({ ...contentTarget, materials: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-semibold text-[#10231C]">Craftsmanship &amp; Techniques</span>
                      <input
                        type="text"
                        value={contentTarget.manufacturingDetails}
                        onChange={(e) =>
                          setContentTarget({ ...contentTarget, manufacturingDetails: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1">
                    <span className="font-semibold text-[#10231C]">Cultural Story</span>
                    <textarea
                      rows={2}
                      value={contentTarget.culturalStory}
                      onChange={(e) =>
                        setContentTarget({ ...contentTarget, culturalStory: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                    />
                  </label>
                </>
              ) : (
                <>
                  <label className="block space-y-1">
                    <span className="font-semibold text-[#10231C]">Craft Summary</span>
                    <textarea
                      rows={2}
                      required
                      value={contentTarget.summary}
                      onChange={(e) =>
                        setContentTarget({ ...contentTarget, summary: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-[#10231C]">Historical Background</span>
                    <textarea
                      rows={2}
                      value={contentTarget.historicalBackground}
                      onChange={(e) =>
                        setContentTarget({ ...contentTarget, historicalBackground: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-[#10231C]">Cultural Significance</span>
                    <textarea
                      rows={2}
                      value={contentTarget.culturalSignificance}
                      onChange={(e) =>
                        setContentTarget({ ...contentTarget, culturalSignificance: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-[#10231C]">Community Context</span>
                    <input
                      type="text"
                      value={contentTarget.communityContext}
                      onChange={(e) =>
                        setContentTarget({ ...contentTarget, communityContext: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-[#F8F7F4] border border-[#1C2420]/15 rounded-lg"
                    />
                  </label>
                </>
              )}

              {/* Multilingual Voice Script Overrides + Regenerate Controls */}
              <div className="p-4 rounded-xl bg-[#F8F7F4] border border-[#1C2420]/12 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#10231C] inline-flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5 text-[#B85A3F]" />
                      Multilingual Voice Scripts &amp; Audio Cache
                    </p>
                    <p className="text-[11px] text-[#58635D]">
                      Leave script overrides empty to auto-generate grounded narrations from the verified fields above.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['en', 'or', 'hi'] as VoiceLanguage[]).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        disabled={regeneratingVoiceLang !== null}
                        onClick={() => void handleRegenerateVoice(lang)}
                        className="px-2.5 py-1 rounded-md bg-[#FFFFFF] border border-[#1B3B2F]/25 text-[#1B3B2F] hover:bg-[#1B3B2F] hover:text-white text-[11px] font-medium disabled:opacity-50"
                      >
                        {regeneratingVoiceLang === lang
                          ? `Generating ${lang.toUpperCase()}...`
                          : `Regenerate ${lang.toUpperCase()}`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#58635D]">
                      English Voice Script Override (Optional){' '}
                      {contentTarget.voiceDescriptions?.en ? '· Audio Cached' : '· Not Cached'}
                    </span>
                    <textarea
                      rows={2}
                      value={contentTarget.overrideEn}
                      onChange={(e) =>
                        setContentTarget({ ...contentTarget, overrideEn: e.target.value })
                      }
                      placeholder="Optional custom English narration script..."
                      className="w-full px-3 py-1.5 bg-white border border-[#1C2420]/15 rounded-lg"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#58635D]">
                      Odia (ଓଡ଼ିଆ) Voice Script Override (Optional){' '}
                      {contentTarget.voiceDescriptions?.or ? '· Audio Cached' : '· Not Cached'}
                    </span>
                    <textarea
                      rows={2}
                      value={contentTarget.overrideOr}
                      onChange={(e) =>
                        setContentTarget({ ...contentTarget, overrideOr: e.target.value })
                      }
                      placeholder="Optional custom Odia (ଓଡ଼ିଆ) narration script..."
                      className="w-full px-3 py-1.5 bg-white border border-[#1C2420]/15 rounded-lg"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-[#58635D]">
                      Hindi (हिन्दी) Voice Script Override (Optional){' '}
                      {contentTarget.voiceDescriptions?.hi ? '· Audio Cached' : '· Not Cached'}
                    </span>
                    <textarea
                      rows={2}
                      value={contentTarget.overrideHi}
                      onChange={(e) =>
                        setContentTarget({ ...contentTarget, overrideHi: e.target.value })
                      }
                      placeholder="Optional custom Hindi (हिन्दी) narration script..."
                      className="w-full px-3 py-1.5 bg-white border border-[#1C2420]/15 rounded-lg"
                    />
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#1C2420]/10">
                <button
                  type="button"
                  onClick={() => setContentTarget(null)}
                  className="px-4 py-2 rounded-lg border border-[#1C2420]/20 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingContentEdit}
                  className="px-5 py-2 rounded-lg bg-[#10231C] text-white font-semibold hover:bg-[#1B3B2F] disabled:opacity-50"
                >
                  {savingContentEdit ? 'Saving...' : 'Save Details & Refresh Audio'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
