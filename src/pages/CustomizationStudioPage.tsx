import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  ImagePlus,
  Loader2,
  Maximize2,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { IMAGES } from '../data/seedData';
import { CustomizationRequestModal } from '../components/CustomizationRequestModal';
import { ImageLightboxModal } from '../components/ImageLightboxModal';
import { ProductPreviewCanvas } from '../components/ProductPreviewCanvas';
import type {
  CustomizableProductType,
  CustomizationConfig,
  ImageStylePreference,
  Product,
} from '../types';

const PROMPT_PLACEHOLDER =
  'Describe the Mayurbhanj-inspired design you imagine... For example, create a natural raw Tassar silk saree inspired by Mayurbhanj Chhau geometry with a deep forest green and terracotta border.';

const PRODUCT_OPTIONS: Array<{
  type: CustomizableProductType;
  basePrice: number;
  artisanId: string;
  artisanName: string;
  productId: string;
  image: string;
  placements: CustomizationConfig['placement'][];
}> = [
  {
    type: 'Saree',
    basePrice: 2450,
    artisanId: 'art-tassar-04',
    artisanName: 'Mayurbhanj Tassar & Folk Collective (Demo)',
    productId: 'prod-tassar-saree-03',
    image: IMAGES.tussarSilk,
    placements: ['Saree Border', 'Saree Pallu', 'Full Fabric Pattern'],
  },
  {
    type: 'Dupatta',
    basePrice: 1290,
    artisanId: 'art-tassar-04',
    artisanName: 'Mayurbhanj Tassar & Folk Collective (Demo)',
    productId: 'prod-chhau-dupatta-10',
    image: IMAGES.tribalDupatta,
    placements: ['Saree Border', 'Saree Pallu', 'Full Fabric Pattern'],
  },
  {
    type: 'Kurti',
    basePrice: 1490,
    artisanId: 'art-tassar-04',
    artisanName: 'Mayurbhanj Tassar & Folk Collective (Demo)',
    productId: 'prod-tassar-saree-03',
    image: IMAGES.sambalpuriKurti,
    placements: ['Sleeve Design', 'Front Panel', 'Full Fabric Pattern'],
  },
  {
    type: 'Tote Bag',
    basePrice: 540,
    artisanId: 'art-sabai-01',
    artisanName: 'Gohaldihi Sabai Grass Collective (Demo)',
    productId: 'prod-student-tote-01',
    image: IMAGES.sauraTote,
    placements: ['Bag Centre', 'Front Panel'],
  },
  {
    type: 'Cushion Cover',
    basePrice: 790,
    artisanId: 'art-tassar-04',
    artisanName: 'Mayurbhanj Tassar & Folk Collective (Demo)',
    productId: 'prod-chhau-dupatta-10',
    image: IMAGES.pipiliCushion,
    placements: ['Cushion Border', 'Front Panel'],
  },
  {
    type: 'Jewellery',
    basePrice: 690,
    artisanId: 'art-dhokra-02',
    artisanName: 'Kuliana Dhokra Metal Studio (Demo)',
    productId: 'prod-terracotta-jewellery-04',
    image: IMAGES.terracottaJewellery,
    placements: ['Front Panel', 'Bag Centre'],
  },
  {
    type: 'Wall Art',
    basePrice: 1650,
    artisanId: 'art-stone-03',
    artisanName: 'Khiching & Kesana Stone Studio (Demo)',
    productId: 'prod-stone-medallion-05',
    image: IMAGES.stoneCarving,
    placements: ['Front Panel', 'Full Fabric Pattern'],
  },
  {
    type: 'Terracotta Wall Decor',
    basePrice: 980,
    artisanId: 'art-dhokra-02',
    artisanName: 'Kuliana Dhokra Metal Studio (Demo)',
    productId: 'prod-dhokra-sculpture-02',
    image: IMAGES.dhokraSculpture,
    placements: ['Front Panel', 'Cushion Border'],
  },
  {
    type: 'Lifestyle Product',
    basePrice: 890,
    artisanId: 'art-sabai-01',
    artisanName: 'Gohaldihi Sabai Grass Collective (Demo)',
    productId: 'prod-sabai-basket-01',
    image: IMAGES.sabaiBasket,
    placements: ['Front Panel', 'Cushion Border'],
  },
];

const IMAGE_PREFERENCES: Array<{
  value: ImageStylePreference;
  label: string;
  hint: string;
}> = [
  { value: 'Studio Product', label: 'Studio Product', hint: 'Clean studio product shot' },
  { value: 'Editorial Drape', label: 'Editorial Drape', hint: 'Soft editorial styling' },
  { value: 'Craft Close-Up', label: 'Craft Close-Up', hint: 'Macro weave & motif detail' },
  { value: 'Lifestyle Flatlay', label: 'Lifestyle Flatlay', hint: 'Warm overhead flatlay' },
];

const ART_STYLES: CustomizationConfig['artStyle'][] = [
  'Saura Tribal Motifs',
  'Geometric Tribal Patterns',
  'Terracotta-Inspired Patterns',
  'Traditional Floral Patterns',
  'Pattachitra-Inspired Motifs',
];

const COLOR_COMBINATIONS: Array<{
  label: CustomizationConfig['colorCombination'];
  swatches: [string, string];
}> = [
  { label: 'Terracotta & Ivory', swatches: ['#A64B35', '#F7F1E6'] },
  { label: 'Maroon & Gold', swatches: ['#692C36', '#C5A15B'] },
  { label: 'Black & Cream', swatches: ['#29251F', '#F6F1E7'] },
  { label: 'Earthy Brown & Beige', swatches: ['#6B4226', '#E8DCCB'] },
  { label: 'Earthy Green & Ivory', swatches: ['#53634A', '#F5F2EA'] },
];

const PLACEMENT_FEES: Record<CustomizationConfig['placement'], number> = {
  'Saree Border': 250,
  'Saree Pallu': 350,
  'Full Fabric Pattern': 500,
  'Sleeve Design': 220,
  'Front Panel': 280,
  'Bag Centre': 150,
  'Cushion Border': 180,
};

const INSPIRATION_STARTERS = [
  'Create a natural golden-beige Mayurbhanj Tassar silk saree with a deep forest green border, terracotta tribal motifs, and subtle antique gold zari.',
  'Design a hand-coiled Gohaldihi Sabai grass storage basket set accented with terracotta and forest green woven bands for a minimalist home.',
  'Design an ivory cotton dupatta featuring Mayurbhanj Chhau rhythmic geometric borders in muted terracotta and charcoal with soft tasseled edges.',
];

interface StudioDesignState {
  designTitle: string;
  productType: CustomizableProductType;
  craftInspiration: string;
  colorSummary: string;
  placementSummary: string;
  motifDetails: string;
  artStyle: CustomizationConfig['artStyle'];
  colorCombination: CustomizationConfig['colorCombination'];
  placement: CustomizationConfig['placement'];
  motifDensity: CustomizationConfig['motifDensity'];
  artisanBrief: string;
  culturalNote: string;
  imageGenerationPrompt: string;
}

interface StudioRevision {
  id: string;
  version: number;
  imageUrl: string;
  title: string;
  promptSummary: string;
  effectiveImagePrompt: string;
  imagePreference: ImageStylePreference;
  modelUsed: string;
  usedReferenceImageEdit?: boolean;
  createdAt: string;
}

interface StudioMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  referenceImageDataUrl?: string;
  referenceImageBase64?: string;
  referenceImageMime?: string;
  generatedImageUrl?: string;
  revisionId?: string;
  followUpSuggestions?: string[];
  generatedFreshRevision?: boolean;
  usedReferenceImageEdit?: boolean;
  timestamp: string;
}

function formatImageModelLabel(modelId?: string | null): string {
  if (!modelId) return 'Cloudflare FLUX';
  if (modelId.includes('flux-2-klein-9b')) return 'FLUX.2 Klein 9B';
  if (modelId.includes('flux-2-dev')) return 'FLUX.2 Dev';
  if (modelId.includes('flux-1-schnell')) return 'FLUX.1 Schnell';
  return modelId.split('/').pop() || 'Cloudflare FLUX';
}

function inferProductTypeFromProduct(product: Product): CustomizableProductType {
  if (product.customizableProductType) return product.customizableProductType;
  const cat = product.category;
  if (cat === 'Sarees and Textiles') {
    return product.name.toLowerCase().includes('dupatta') ? 'Dupatta' : 'Saree';
  }
  if (cat === 'Clothing and Fashion') return 'Kurti';
  if (cat === 'Bags and Accessories') return 'Tote Bag';
  if (cat === 'Jewellery') return 'Jewellery';
  if (cat === 'Terracotta Products') return 'Terracotta Wall Decor';
  if (cat === 'Paintings and Artwork') return 'Wall Art';
  if (cat === 'Home Decor') return 'Cushion Cover';
  return 'Lifestyle Product';
}

function safeArtStyle(val?: string): CustomizationConfig['artStyle'] {
  if (val && ART_STYLES.includes(val as CustomizationConfig['artStyle'])) {
    return val as CustomizationConfig['artStyle'];
  }
  return 'Saura Tribal Motifs';
}

function safeColorCombo(val?: string): CustomizationConfig['colorCombination'] {
  if (val && COLOR_COMBINATIONS.some((c) => c.label === val)) {
    return val as CustomizationConfig['colorCombination'];
  }
  return 'Terracotta & Ivory';
}

function safePlacement(val?: string): CustomizationConfig['placement'] {
  if (val && val in PLACEMENT_FEES) {
    return val as CustomizationConfig['placement'];
  }
  return 'Saree Pallu';
}

function safeDensity(val?: string): CustomizationConfig['motifDensity'] {
  if (val === 'Subtle' || val === 'Balanced' || val === 'Rich') return val;
  return 'Balanced';
}

function safeProductType(val?: string): CustomizableProductType {
  if (val && PRODUCT_OPTIONS.some((p) => p.type === val)) {
    return val as CustomizableProductType;
  }
  return 'Saree';
}

export function CustomizationStudioPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    products,
    savedCustomizations,
    studioHandoff,
    setStudioHandoff,
    saveCustomization,
    deleteCustomization,
    attachDesignToProduct,
    addToCart,
    apiFetch,
    showToast,
  } = useApp();

  // Core Conversational Studio State
  const [productType, setProductType] = useState<CustomizableProductType>('Saree');
  const [imagePreference, setImagePreference] = useState<ImageStylePreference>('Editorial Drape');
  const [attachedProductId, setAttachedProductId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);

  const [messages, setMessages] = useState<StudioMessage[]>([
    {
      id: 'studio-welcome',
      role: 'assistant',
      text: 'Welcome to RUPANTARA AI Studio. Describe any Mayurbhanj craft-inspired creation in your own words — Tassar saree, Chhau-motif dupatta, Sabai grass home decor, Dhokra jewellery, Khiching stone wall art, or cotton tote — and I will generate photorealistic visual concepts and refine them with you step by step.',
      followUpSuggestions: [
        'Raw Tassar silk saree with forest green & terracotta Mayurbhanj border',
        'Kuliana Dhokra-inspired antique brass tribal statement pendant',
        'Minimalist Sabai grass coiled table basket with terracotta weave accents',
      ],
      timestamp: new Date().toISOString(),
    },
  ]);

  const [activeDesign, setActiveDesign] = useState<StudioDesignState | null>(null);
  const [revisions, setRevisions] = useState<StudioRevision[]>([]);
  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);

  // Composer & Reference Image State
  const [promptInput, setPromptInput] = useState('');
  const [referenceImage, setReferenceImage] = useState<{
    dataUrl: string;
    base64: string;
    mime: string;
    name: string;
  } | null>(null);

  // Generation & Progress State
  const [isSending, setIsSending] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [generationPhase, setGenerationPhase] = useState<string>('');
  const [imageError, setImageError] = useState<string | null>(null);
  const [lastUserPrompt, setLastUserPrompt] = useState<string>('');

  // Optional Fine-Tune Drawer (collapsed by default — never blocks free text)
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);
  const [showSchematicPreview, setShowSchematicPreview] = useState(false);
  const [designName, setDesignName] = useState('Custom Odisha Creation');
  const [artStyle, setArtStyle] = useState<CustomizationConfig['artStyle']>('Saura Tribal Motifs');
  const [colorCombination, setColorCombination] =
    useState<CustomizationConfig['colorCombination']>('Terracotta & Ivory');
  const [placement, setPlacement] = useState<CustomizationConfig['placement']>('Saree Pallu');
  const [motifDensity, setMotifDensity] = useState<CustomizationConfig['motifDensity']>('Balanced');
  const [notes, setNotes] = useState('');

  // Saving & Artisan Request State
  const [saving, setSaving] = useState(false);
  const [showArtisanRequestForm, setShowArtisanRequestForm] = useState(false);
  const [submittedRequestInfo, setSubmittedRequestInfo] = useState<{
    requestNumber: string;
    artisanName: string;
  } | null>(null);

  const promptRef = useRef<HTMLTextAreaElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-scroll conversation thread when messages update
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, isSending]);

  // Consume KALA-MORPH handoff or URL parameters (?product=, ?edit=, ?fromMorph=1)
  useEffect(() => {
    if (studioHandoff) {
      const cfg = studioHandoff.config;
      const nextType = safeProductType(cfg.productType);
      setProductType(nextType);
      setArtStyle(safeArtStyle(cfg.artStyle));
      setColorCombination(safeColorCombo(cfg.colorCombination));
      setPlacement(safePlacement(cfg.placement));
      setMotifDensity(safeDensity(cfg.motifDensity));
      if (cfg.imagePreference) setImagePreference(cfg.imagePreference);
      if (cfg.name) setDesignName(cfg.name);
      if (cfg.notes) setNotes(cfg.notes);
      if (studioHandoff.productId) setAttachedProductId(studioHandoff.productId);

      const transferredPrompt =
        studioHandoff.prompt || cfg.effectiveImagePrompt || cfg.designPrompt || '';

      const isFromSaathi = studioHandoff.source === 'saathi';
      const nextDesign: StudioDesignState = {
        designTitle: cfg.name || `Custom ${nextType}`,
        productType: nextType,
        craftInspiration: cfg.craftInspiration || cfg.artStyle || 'Odisha Craft Heritage',
        colorSummary: cfg.colorCombination || 'Terracotta & Ivory',
        placementSummary: `${cfg.placement || 'Saree Pallu'} (${cfg.motifDensity || 'Balanced'})`,
        motifDetails: cfg.notes || cfg.artStyle || 'Odisha traditional motif grammar',
        artStyle: safeArtStyle(cfg.artStyle),
        colorCombination: safeColorCombo(cfg.colorCombination),
        placement: safePlacement(cfg.placement),
        motifDensity: safeDensity(cfg.motifDensity),
        artisanBrief:
          cfg.notes ||
          (isFromSaathi
            ? 'Prepared with RUPANTARA SAATHI for photorealistic product customization.'
            : 'Transferred from KALA-MORPH for product customization.'),
        culturalNote:
          'AI visual concept inspired by Odisha craft traditions — handcrafted after artisan review.',
        imageGenerationPrompt: transferredPrompt,
      };
      setActiveDesign(nextDesign);
      setLastUserPrompt(cfg.designPrompt || transferredPrompt);

      if (studioHandoff.generatedImageUrl) {
        const rev: StudioRevision = {
          id: `rev-handoff-${Date.now()}`,
          version: 1,
          imageUrl: studioHandoff.generatedImageUrl,
          title: nextDesign.designTitle,
          promptSummary: cfg.designPrompt || 'Transferred from KALA-MORPH',
          effectiveImagePrompt: transferredPrompt,
          imagePreference: cfg.imagePreference || 'Editorial Drape',
          modelUsed: '@cf/black-forest-labs/flux-1-schnell',
          createdAt: new Date().toISOString(),
        };
        setRevisions([rev]);
        setSelectedRevisionId(rev.id);
        setMessages((prev) => [
          ...prev,
          {
            id: `msg-handoff-${Date.now()}`,
            role: 'assistant',
            text: `Loaded your "${nextDesign.designTitle}" concept from KALA-MORPH. Tell me how you would like to adapt its colours, placement, motifs, or silhouette — or save it and send it directly to a RUPANTARA artisan studio.`,
            generatedImageUrl: studioHandoff.generatedImageUrl || undefined,
            revisionId: rev.id,
            followUpSuggestions: [
              'Make the border finer with antique gold highlights',
              'Shift the motifs to focus primarily on the pallu',
              'Try a softer ivory and earthy green palette',
            ],
            timestamp: new Date().toISOString(),
          },
        ]);
      } else if (transferredPrompt) {
        setPromptInput(transferredPrompt);
        setMessages((prev) => [
          ...prev,
          {
            id: `msg-saathi-handoff-${Date.now()}`,
            role: 'assistant',
            text: isFromSaathi
              ? `Loaded your custom ${nextType.toLowerCase()} brief from RUPANTARA SAATHI. Your design description is ready below — click "Generate Design" to create a photorealistic product photograph, or edit any detail first.`
              : `Loaded your "${nextDesign.designTitle}" brief. Click "Generate Design" below to render a photorealistic product preview or adjust any details.`,
            followUpSuggestions: [
              'Keep the motifs subtle and refined for everyday wear',
              'Add subtle antique gold accent detailing along the border',
              'Show a close-up photography view of the woven craft texture',
            ],
            timestamp: new Date().toISOString(),
          },
        ]);
        setTimeout(() => promptRef.current?.focus(), 120);
      }

      setStudioHandoff(null);
      return;
    }

    const editParam = searchParams.get('edit');
    const prodParam = searchParams.get('product');
    const fromMorph = searchParams.get('fromMorph');

    if (editParam) {
      const found = savedCustomizations.find((c) => c.id === editParam);
      if (found) {
        loadSavedDesignIntoStudio(found);
        return;
      }
    }

    if (prodParam) {
      const foundProd = products.find((p) => p.id === prodParam);
      if (foundProd) {
        const inferredType = inferProductTypeFromProduct(foundProd);
        setAttachedProductId(foundProd.id);
        setProductType(inferredType);
        setDesignName(`Custom ${foundProd.name.split(' ').slice(0, 4).join(' ')}`);
        const matchingSpec = PRODUCT_OPTIONS.find((p) => p.type === inferredType);
        if (matchingSpec) setPlacement(matchingSpec.placements[0]);
      }
    }

    if (fromMorph === '1') {
      const incomingType = searchParams.get('productType');
      const incomingName = searchParams.get('name');
      const incomingNotes = searchParams.get('notes');
      if (incomingType) setProductType(safeProductType(incomingType));
      if (incomingName) setDesignName(incomingName);
      if (incomingNotes) setNotes(incomingNotes);
    }
  }, [studioHandoff, searchParams, products, savedCustomizations]);

  const attachedProduct = useMemo(
    () => (attachedProductId ? products.find((p) => p.id === attachedProductId) || null : null),
    [attachedProductId, products]
  );

  const currentProductSpec = useMemo(
    () => PRODUCT_OPTIONS.find((p) => p.type === productType) || PRODUCT_OPTIONS[0],
    [productType]
  );

  const targetMarketplaceProduct = useMemo(() => {
    if (attachedProduct) return attachedProduct;
    const direct = products.find((p) => p.id === currentProductSpec.productId);
    if (direct) return direct;
    const byType = products.find((p) => p.customizableProductType === productType);
    return byType || products[0] || null;
  }, [attachedProduct, products, currentProductSpec.productId, productType]);

  const activeRevision = useMemo(
    () => revisions.find((r) => r.id === selectedRevisionId) || revisions[revisions.length - 1] || null,
    [revisions, selectedRevisionId]
  );

  // Transparent demo pricing estimate (based on attached product or product type)
  const basePrice = attachedProduct ? attachedProduct.price : currentProductSpec.basePrice;
  const densityFee = motifDensity === 'Rich' ? 120 : motifDensity === 'Balanced' ? 50 : 0;
  const customizationFee = (PLACEMENT_FEES[placement] || 250) + densityFee;
  const finalPrice = basePrice + customizationFee;

  const activeConfig: CustomizationConfig = {
    id: editingId,
    name: activeDesign?.designTitle || designName.trim() || `Custom ${productType}`,
    baseProductId: targetMarketplaceProduct?.id || currentProductSpec.productId,
    productType,
    artStyle,
    colorCombination,
    placement,
    motifDensity,
    basePrice,
    customizationFee,
    finalPrice,
    notes: notes.trim() || activeDesign?.artisanBrief || '',
    generatedImageUrl: activeRevision?.imageUrl,
    designPrompt: lastUserPrompt || activeDesign?.motifDetails || '',
    effectiveImagePrompt:
      activeRevision?.effectiveImagePrompt || activeDesign?.imageGenerationPrompt || '',
    imagePreference,
    craftInspiration: activeDesign?.craftInspiration || artStyle,
    conversationSummary: activeDesign
      ? `${activeDesign.craftInspiration} · ${activeDesign.colorSummary} · ${activeDesign.placementSummary}`
      : undefined,
    approvalStage: 'AI Concept — Pending Artisan Review',
  };

  function handleSelectProductType(nextType: CustomizableProductType) {
    setProductType(nextType);
    const spec = PRODUCT_OPTIONS.find((p) => p.type === nextType) || PRODUCT_OPTIONS[0];
    if (!spec.placements.includes(placement)) {
      setPlacement(spec.placements[0]);
    }
  }

  function handleReferenceUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please upload a valid image file (JPG, PNG, or WebP).', 'error');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      showToast('Reference image should be under 6 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      setReferenceImage({
        dataUrl,
        base64,
        mime: file.type || 'image/jpeg',
        name: file.name,
      });
      showToast(`Attached reference image "${file.name}".`, 'info');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function handleSendPrompt(overrideText?: string) {
    const rawText = (overrideText ?? promptInput).trim();
    if (!rawText && !referenceImage) {
      showToast('Describe the design you imagine or attach a reference photo first.', 'info');
      return;
    }
    if (isSending) return;

    const userMsg: StudioMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: rawText || 'Create a custom Odisha craft-inspired design based on this reference image.',
      referenceImageDataUrl: referenceImage?.dataUrl,
      referenceImageBase64: referenceImage?.base64,
      referenceImageMime: referenceImage?.mime,
      timestamp: new Date().toISOString(),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setLastUserPrompt(userMsg.text);
    setPromptInput('');
    setReferenceImage(null);
    setImageError(null);
    setSubmittedRequestInfo(null);
    setIsSending(true);
    setGenerationPhase('Understanding craft inspiration, motifs & placement...');

    const phaseTimer = setTimeout(() => {
      setGenerationPhase('Rendering photorealistic product concept via Cloudflare FLUX...');
    }, 2400);

    try {
      const payloadMessages = nextMessages
        .filter((m) => m.id !== 'studio-welcome')
        .slice(-10)
        .map((m) => ({
          role: m.role,
          text: m.text,
          imageBase64: m.referenceImageBase64,
          imageMime: m.referenceImageMime,
        }));

      const data = await apiFetch<{
        reply: string;
        followUpSuggestions?: string[];
        design: StudioDesignState;
        shouldGenerateImage: boolean;
        generatedImageUrl?: string | null;
        effectiveImagePrompt?: string;
        imageError?: string | null;
        imageModelUsed?: string | null;
        usedReferenceImageEdit?: boolean;
        generatedFreshRevision?: boolean;
        providerUsed?: string;
        modelUsed?: string;
      }>('/api/ai/customize-studio/chat', {
        method: 'POST',
        body: JSON.stringify({
          messages: payloadMessages,
          productType,
          imagePreference,
          activeDesign,
          previousImageDataUrl: activeRevision?.imageUrl || null,
          attachedProduct: attachedProduct
            ? {
                id: attachedProduct.id,
                name: attachedProduct.name,
                craftName: attachedProduct.craftName,
                price: attachedProduct.price,
              }
            : null,
          optionalOverrides: showOptionalDetails
            ? { artStyle, colorCombination, placement, motifDensity, notes }
            : null,
        }),
      });

      const returnedDesign = data.design;
      if (returnedDesign) {
        const normalizedType = safeProductType(returnedDesign.productType || productType);
        const normalizedArt = safeArtStyle(returnedDesign.artStyle);
        const normalizedColor = safeColorCombo(returnedDesign.colorCombination);
        const normalizedPlace = safePlacement(returnedDesign.placement);
        const normalizedDensity = safeDensity(returnedDesign.motifDensity);

        setActiveDesign({
          ...returnedDesign,
          productType: normalizedType,
          artStyle: normalizedArt,
          colorCombination: normalizedColor,
          placement: normalizedPlace,
          motifDensity: normalizedDensity,
          imageGenerationPrompt:
            data.effectiveImagePrompt || returnedDesign.imageGenerationPrompt || '',
        });
        setProductType(normalizedType);
        setArtStyle(normalizedArt);
        setColorCombination(normalizedColor);
        setPlacement(normalizedPlace);
        setMotifDensity(normalizedDensity);
        if (returnedDesign.designTitle) setDesignName(returnedDesign.designTitle);
      }

      let createdRevisionId: string | undefined;
      if (data.generatedImageUrl) {
        const revId = `rev-${Date.now()}`;
        createdRevisionId = revId;
        const newRevision: StudioRevision = {
          id: revId,
          version: revisions.length + 1,
          imageUrl: data.generatedImageUrl,
          title: returnedDesign?.designTitle || `Design Concept v${revisions.length + 1}`,
          promptSummary: userMsg.text,
          effectiveImagePrompt:
            data.effectiveImagePrompt || returnedDesign?.imageGenerationPrompt || userMsg.text,
          imagePreference,
          modelUsed: data.imageModelUsed || '@cf/black-forest-labs/flux-1-schnell',
          usedReferenceImageEdit: Boolean(data.usedReferenceImageEdit),
          createdAt: new Date().toISOString(),
        };
        setRevisions((prev) => [...prev, newRevision]);
        setSelectedRevisionId(revId);
        setImageError(null);
      } else if (data.imageError) {
        setImageError(data.imageError);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          role: 'assistant',
          text:
            data.reply ||
            'I have created an updated photorealistic visual concept from your description. Tell me what you would like to refine next.',
          generatedImageUrl: data.generatedImageUrl || undefined,
          revisionId: createdRevisionId,
          followUpSuggestions: data.followUpSuggestions || [],
          generatedFreshRevision: Boolean(data.generatedFreshRevision),
          usedReferenceImageEdit: Boolean(data.usedReferenceImageEdit),
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Customize Studio AI could not process your request right now.';
      setImageError(msg);
      showToast(msg, 'error');
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: `I could not complete that generation right now (${msg}). You can retry with the button above or adjust your prompt.`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      clearTimeout(phaseTimer);
      setIsSending(false);
      setGenerationPhase('');
    }
  }

  async function handleGenerateAgain() {
    const promptToRender =
      activeDesign?.imageGenerationPrompt ||
      activeRevision?.effectiveImagePrompt ||
      lastUserPrompt;

    if (!promptToRender) {
      promptRef.current?.focus();
      showToast('Describe your design in the assistant panel first to generate an image.', 'info');
      return;
    }

    setIsRegenerating(true);
    setImageError(null);
    setGenerationPhase(`Rendering fresh photorealistic ${imagePreference.toLowerCase()} via Cloudflare FLUX...`);

    try {
      const res = await apiFetch<{
        imageDataUrl: string;
        effectivePrompt: string;
        model: string;
        usedReferenceImageEdit?: boolean;
      }>('/api/ai/generate-image', {
        method: 'POST',
        body: JSON.stringify({
          prompt: promptToRender,
          imagePreference,
          allowFallback: true,
        }),
      });

      const revId = `rev-${Date.now()}`;
      const newRevision: StudioRevision = {
        id: revId,
        version: revisions.length + 1,
        imageUrl: res.imageDataUrl,
        title: activeDesign?.designTitle || `Fresh Variation v${revisions.length + 1}`,
        promptSummary: `Fresh ${imagePreference} variation`,
        effectiveImagePrompt: res.effectivePrompt || promptToRender,
        imagePreference,
        modelUsed: res.model || '@cf/black-forest-labs/flux-1-schnell',
        usedReferenceImageEdit: Boolean(res.usedReferenceImageEdit),
        createdAt: new Date().toISOString(),
      };
      setRevisions((prev) => [...prev, newRevision]);
      setSelectedRevisionId(revId);
      showToast(`Generated a fresh photorealistic variation (${formatImageModelLabel(res.model)}).`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Image generation failed. Please retry in a moment.';
      setImageError(msg);
      showToast(msg, 'error');
    } finally {
      setIsRegenerating(false);
      setGenerationPhase('');
    }
  }

  function handleDownloadImage() {
    if (!activeRevision?.imageUrl) {
      showToast('Generate a visual design first before downloading.', 'info');
      return;
    }
    const slug = (activeConfig.name || 'rupantara-design')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const link = document.createElement('a');
    link.href = activeRevision.imageUrl;
    link.download = `rupantara-${slug}-v${activeRevision.version}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Downloaded AI design concept.');
  }

  async function handleSaveDesign() {
    setSaving(true);
    try {
      const saved = await saveCustomization(activeConfig);
      setEditingId(saved.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save design.', 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleStartNewDesign() {
    setEditingId(undefined);
    setActiveDesign(null);
    setRevisions([]);
    setSelectedRevisionId(null);
    setImageError(null);
    setLastUserPrompt('');
    setPromptInput('');
    setReferenceImage(null);
    setShowArtisanRequestForm(false);
    setSubmittedRequestInfo(null);
    setMessages([
      {
        id: `studio-fresh-${Date.now()}`,
        role: 'assistant',
        text: 'Fresh canvas ready. Tell me which Mayurbhanj craft, product, colour palette, or Chhau/tribal motif placement you imagine next.',
        followUpSuggestions: [
          'Mayurbhanj Tassar saree with deep forest green & terracotta border',
          'Kuliana Dhokra-inspired antique brass spiral statement pendant',
          'Khiching stone-inspired carved geometric wall plaque in warm charcoal',
        ],
        timestamp: new Date().toISOString(),
      },
    ]);
    promptRef.current?.focus();
  }

  function handleSendToProduct() {
    if (!targetMarketplaceProduct) {
      showToast('No matching marketplace product found.', 'error');
      return;
    }
    attachDesignToProduct(targetMarketplaceProduct.id, activeConfig);
    showToast(`Design attached to ${targetMarketplaceProduct.name}.`);
    navigate(`/product/${targetMarketplaceProduct.id}`);
  }

  function handleAddCustomizedToCart() {
    const product = targetMarketplaceProduct;
    addToCart({
      productId: product?.id || currentProductSpec.productId,
      name: `${activeConfig.name} (AI Customized ${productType})`,
      price: finalPrice,
      image: activeRevision?.imageUrl || product?.images[0] || currentProductSpec.image,
      artisanId: product?.artisanId || currentProductSpec.artisanId,
      artisanName: product?.artisanName || currentProductSpec.artisanName,
      craftName: activeDesign?.craftInspiration || product?.craftName || artStyle,
      district: product?.district || 'Odisha',
      quantity: 1,
      selectedColor: activeDesign?.colorSummary || colorCombination,
      selectedSize: 'Custom Made-to-Order',
      customization: activeConfig,
    });
    navigate('/cart');
  }

  function loadSavedDesignIntoStudio(cfg: CustomizationConfig) {
    setEditingId(cfg.id);
    setProductType(safeProductType(cfg.productType));
    setArtStyle(safeArtStyle(cfg.artStyle));
    setColorCombination(safeColorCombo(cfg.colorCombination));
    setPlacement(safePlacement(cfg.placement));
    setMotifDensity(safeDensity(cfg.motifDensity));
    if (cfg.imagePreference) setImagePreference(cfg.imagePreference);
    setDesignName(cfg.name);
    setNotes(cfg.notes || '');
    if (cfg.baseProductId) setAttachedProductId(cfg.baseProductId);
    setLastUserPrompt(cfg.designPrompt || '');

    setActiveDesign({
      designTitle: cfg.name,
      productType: safeProductType(cfg.productType),
      craftInspiration: cfg.craftInspiration || cfg.artStyle,
      colorSummary: cfg.colorCombination,
      placementSummary: `${cfg.placement} (${cfg.motifDensity || 'Balanced'})`,
      motifDetails: cfg.designPrompt || cfg.notes || cfg.artStyle,
      artStyle: safeArtStyle(cfg.artStyle),
      colorCombination: safeColorCombo(cfg.colorCombination),
      placement: safePlacement(cfg.placement),
      motifDensity: safeDensity(cfg.motifDensity),
      artisanBrief: cfg.notes || cfg.designPrompt || 'Loaded from Saved Studio Designs.',
      culturalNote:
        'AI visual concept inspired by Odisha craft traditions — handcrafted after artisan review.',
      imageGenerationPrompt: cfg.effectiveImagePrompt || cfg.designPrompt || '',
    });

    if (cfg.generatedImageUrl) {
      const rev: StudioRevision = {
        id: `rev-saved-${cfg.id || Date.now()}`,
        version: 1,
        imageUrl: cfg.generatedImageUrl,
        title: cfg.name,
        promptSummary: cfg.designPrompt || cfg.name,
        effectiveImagePrompt: cfg.effectiveImagePrompt || cfg.designPrompt || '',
        imagePreference: cfg.imagePreference || 'Editorial Drape',
        modelUsed: '@cf/black-forest-labs/flux-1-schnell',
        createdAt: cfg.createdAt || new Date().toISOString(),
      };
      setRevisions([rev]);
      setSelectedRevisionId(rev.id);
    }

    setMessages((prev) => [
      ...prev,
      {
        id: `loaded-${Date.now()}`,
        role: 'assistant',
        text: `Loaded your saved design "${cfg.name}". Ask me for any colour, border, motif, or placement refinements whenever you're ready.`,
        generatedImageUrl: cfg.generatedImageUrl,
        followUpSuggestions: [
          'Soften the contrast and make the motifs more delicate',
          'Add antique gold border accents',
          'Adapt this motif onto a matching dupatta',
        ],
        timestamp: new Date().toISOString(),
      },
    ]);
    showToast(`Loaded "${cfg.name}" into Customize Studio.`, 'info');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const isBusy = isSending || isRegenerating;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
      {/* EDITORIAL STUDIO HEADER */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 border-b border-[#1C2420]/10 pb-6">
        <div className="max-w-3xl space-y-2">
          <p className="text-xs uppercase tracking-[0.22em] text-[#B85A3F] font-semibold">
            RUPANTARA AI Studio · Mayurbhanj Craft Design Atelier
          </p>
          <h1 className="font-serif text-3xl sm:text-5xl text-[#1C2420] leading-tight">
            Describe Your Imagination. Watch Mayurbhanj Craft Take Form.
          </h1>
          <p className="text-sm text-[#58635D] leading-relaxed">
            Tell our AI creative partner what you envision in natural language — Tassar textiles, Mayurbhanj Chhau motifs, Sabai grass decor, Dhokra jewellery, or terracotta accents — generate photorealistic visual concepts, refine through conversation, and send directly to a Mayurbhanj artisan cluster.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B3B2F] text-[#FFFFFF] text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-[#C8A253]" />
            Conversational AI Studio
          </span>
          <Link
            to="/ai-lab?module=kalamorph"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FFFFFF] border border-[#1C2420]/15 text-xs font-semibold text-[#1B3B2F] hover:border-[#B85A3F] hover:text-[#B85A3F] transition-colors whitespace-nowrap"
          >
            6-Module AI Lab (KALA-MORPH, Voice &amp; More)
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </header>

      {/* ATTACHED MARKETPLACE PRODUCT CONTEXT BAR */}
      {attachedProduct && (
        <div className="bg-[#FBF8F2] border border-[#C5A15B]/60 px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src={attachedProduct.images[0]}
              alt={attachedProduct.name}
              className="w-12 h-12 object-cover border border-[#29251F]/12 shrink-0"
            />
            <div>
              <p className="text-[11px] uppercase tracking-widest text-[#A64B35]">
                Customizing Marketplace Product
              </p>
              <p className="text-sm font-medium text-[#29251F]">
                {attachedProduct.name}{' '}
                <span className="text-[#665D52] font-normal">
                  · {attachedProduct.artisanName} · Base ₹{attachedProduct.price.toLocaleString('en-IN')}
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to={`/product/${attachedProduct.id}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#29251F] hover:text-[#A64B35]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Return to Product
            </Link>
            <button
              type="button"
              onClick={() => setAttachedProductId(null)}
              className="text-xs text-[#665D52] hover:text-[#29251F]"
            >
              Detach
            </button>
          </div>
        </div>
      )}

      {/* MAIN TWO-COLUMN AI DESIGN WORKSPACE (VERTICAL ON MOBILE) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-8 items-start">
        {/* LEFT / MAIN AREA: LARGE VISUAL PREVIEW + DESIGN ACTIONS + OPTIONAL FINE-TUNE */}
        <div className="lg:col-span-7 space-y-5">
          {/* VISUAL PREVIEW FRAME */}
          <section className="bg-[#FBF8F2] border border-[#29251F]/12 overflow-hidden">
            {/* Top Frame Bar */}
            <div className="px-5 py-3.5 border-b border-[#29251F]/10 flex flex-wrap items-center justify-between gap-2 bg-[#F7F1E6]/70">
              <div className="flex items-center gap-2 text-xs">
                <span className="uppercase tracking-[0.16em] text-[#A64B35] font-medium">
                  {activeRevision ? `Visual Preview · Revision ${activeRevision.version}` : 'Atelier Canvas'}
                </span>
                <span className="text-[#665D52]">·</span>
                <span className="text-[#29251F] font-medium">
                  {activeRevision ? activeRevision.title : `${productType} · ${imagePreference}`}
                </span>
              </div>
              {activeRevision && (
                <span className="text-[11px] font-mono text-[#665D52]">
                  {activeRevision.imagePreference} · {formatImageModelLabel(activeRevision.modelUsed)}
                  {activeRevision.usedReferenceImageEdit ? ' · Reference Edit' : ''}
                </span>
              )}
            </div>

            {/* Canvas Body */}
            <div className="relative aspect-[4/3] sm:aspect-[16/11] bg-[#EFE7D8] flex items-center justify-center overflow-hidden">
              {activeRevision ? (
                <div className="relative w-full h-full flex items-center justify-center group">
                  <img
                    src={activeRevision.imageUrl}
                    alt={activeRevision.title}
                    onClick={() => setLightboxImageUrl(activeRevision.imageUrl)}
                    className="w-full h-full object-contain bg-[#29251F]/5 cursor-zoom-in"
                  />
                  <button
                    type="button"
                    onClick={() => setLightboxImageUrl(activeRevision.imageUrl)}
                    className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#29251F]/85 text-[#FBF8F2] text-xs font-medium hover:bg-[#A64B35] transition-colors shadow-sm"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    View Large
                  </button>
                </div>
              ) : (
                /* Welcome Inspiration State — clearly marked as example inspiration, never faked as generated */
                <div className="relative w-full h-full">
                  <img
                    src={currentProductSpec.image || IMAGES.sauraSaree}
                    alt="Example Odisha Craft Inspiration"
                    className="w-full h-full object-cover opacity-90"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#29251F]/85 via-[#29251F]/30 to-[#29251F]/10 flex flex-col justify-end p-6 sm:p-8 text-[#FBF8F2]">
                    <p className="text-[11px] uppercase tracking-[0.2em] text-[#E7C986]">
                      Example Odisha Craft Inspiration · Not AI-Generated Yet
                    </p>
                    <h2 className="font-serif text-2xl sm:text-3xl mt-1 max-w-xl">
                      Your generated visual will appear here in full atelier detail.
                    </h2>
                    <p className="text-xs sm:text-sm text-[#F7F1E6]/85 mt-2 max-w-xl leading-relaxed">
                      Write freely in the creative assistant panel on the right — or click an example prompt below to start immediately.
                    </p>
                    <div className="flex flex-wrap gap-2 mt-4">
                      {INSPIRATION_STARTERS.map((starter, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setPromptInput(starter);
                            promptRef.current?.focus();
                          }}
                          className="text-left text-xs px-3 py-1.5 bg-[#FBF8F2]/15 hover:bg-[#FBF8F2]/25 border border-[#FBF8F2]/30 text-[#FBF8F2] transition-colors backdrop-blur-xs"
                        >
                          Try example {idx + 1} →
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Live Generation Progress Overlay */}
              {isBusy && (
                <div className="absolute inset-0 bg-[#F7F1E6]/88 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center text-[#29251F] z-20">
                  <Loader2 className="w-8 h-8 animate-spin text-[#A64B35] mb-3" />
                  <p className="font-serif text-xl">Crafting Your Photorealistic Visual</p>
                  <p className="text-xs text-[#665D52] mt-1.5 max-w-md">
                    {generationPhase || 'Generating studio photograph via Cloudflare FLUX...'}
                  </p>
                </div>
              )}
            </div>

            {/* Revision History Strip */}
            {revisions.length > 0 && (
              <div className="px-5 py-3 border-t border-[#29251F]/10 bg-[#F7F1E6]/60 flex items-center justify-between gap-4 overflow-x-auto">
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="text-[11px] uppercase tracking-wider text-[#665D52]">
                    Revisions ({revisions.length})
                  </span>
                  {revisions.map((rev) => {
                    const isSelected = rev.id === activeRevision?.id;
                    return (
                      <button
                        key={rev.id}
                        type="button"
                        onClick={() => setSelectedRevisionId(rev.id)}
                        className={`relative w-12 h-12 border overflow-hidden shrink-0 transition-all ${
                          isSelected
                            ? 'border-[#A64B35] ring-2 ring-[#A64B35]/40'
                            : 'border-[#29251F]/20 opacity-75 hover:opacity-100'
                        }`}
                        title={`Revision ${rev.version}: ${rev.promptSummary}`}
                      >
                        <img
                          src={rev.imageUrl}
                          alt={`Revision ${rev.version}`}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-0 right-0 bg-[#29251F]/80 text-[#FBF8F2] text-[10px] font-mono px-1">
                          v{rev.version}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#665D52] text-right hidden sm:block">
                  {activeRevision?.usedReferenceImageEdit
                    ? 'Refined directly from your previous image using FLUX.2 reference editing.'
                    : 'Generated as a fresh photorealistic visual from your cumulative design brief.'}
                </p>
              </div>
            )}

            {/* Honest Error & Retry Banner */}
            {imageError && (
              <div className="px-5 py-3.5 bg-[#692C36]/10 border-t border-[#692C36]/25 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2 text-xs text-[#692C36]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{imageError}</span>
                </div>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleGenerateAgain()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#692C36] text-[#FBF8F2] text-xs font-medium hover:bg-[#522029]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry Image Generation
                </button>
              </div>
            )}

            {/* PRIMARY DESIGN ACTIONS TOOLBAR */}
            <div className="p-5 border-t border-[#29251F]/10 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy || (!activeDesign && !lastUserPrompt)}
                  onClick={() => void handleGenerateAgain()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#29251F]/20 bg-[#F7F1E6] text-xs font-medium text-[#29251F] hover:border-[#A64B35] disabled:opacity-45 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin' : ''}`} />
                  Generate Again
                </button>

                <button
                  type="button"
                  onClick={() => promptRef.current?.focus()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#29251F]/20 bg-[#F7F1E6] text-xs font-medium text-[#29251F] hover:border-[#A64B35] transition-colors"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Refine Design
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveDesign()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#29251F]/20 bg-[#F7F1E6] text-xs font-medium text-[#29251F] hover:border-[#A64B35] disabled:opacity-50 transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : editingId ? 'Update Saved Design' : 'Save to My Designs'}
                </button>

                <button
                  type="button"
                  disabled={!activeRevision}
                  onClick={handleDownloadImage}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#29251F]/20 bg-[#F7F1E6] text-xs font-medium text-[#29251F] hover:border-[#A64B35] disabled:opacity-45 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>

                <button
                  type="button"
                  onClick={handleStartNewDesign}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-[#665D52] hover:text-[#29251F] ml-auto"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Start New Design
                </button>
              </div>

              {/* MARKETPLACE & ARTISAN FULFILLMENT ACTIONS */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#29251F]/10">
                <button
                  type="button"
                  onClick={handleSendToProduct}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 border border-[#692C36] text-[#692C36] text-xs font-medium hover:bg-[#692C36] hover:text-[#FBF8F2] transition-colors"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  Send to Product Page
                </button>

                <button
                  type="button"
                  onClick={() => setShowArtisanRequestForm((v) => !v)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#EFE7D8] border border-[#29251F]/25 text-[#29251F] text-xs font-medium hover:border-[#A64B35] hover:text-[#A64B35] transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  Request Artisan Customization
                </button>

                <button
                  type="button"
                  onClick={handleAddCustomizedToCart}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-xs font-medium hover:bg-[#8A3B28] transition-colors"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Add to Bag · ₹{finalPrice.toLocaleString('en-IN')}
                </button>
              </div>

              {/* ARTISAN REQUEST CONFIRMATION */}
              {submittedRequestInfo && (
                <div className="bg-[#53634A]/10 border border-[#53634A]/35 p-3.5 flex items-start gap-2.5 text-xs text-[#29251F]">
                  <Check className="w-4 h-4 text-[#53634A] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold text-[#53634A]">
                      Artisan Customization Request Sent ({submittedRequestInfo.requestNumber})
                    </p>
                    <p className="text-[#665D52]">
                      Your AI visual concept, specifications, and preferred deadline have been routed directly to{' '}
                      <strong>{submittedRequestInfo.artisanName}</strong>. Track replies and deadlines in your{' '}
                      <Link to="/dashboard/buyer?tab=designs" className="underline text-[#29251F]">
                        Buyer Dashboard
                      </Link>
                      .
                    </p>
                  </div>
                </div>
              )}

              {/* Cultural Honesty Footer Note */}
              <p className="text-[11px] text-[#665D52] leading-relaxed">
                AI-generated visuals are bespoke planning concepts inspired by Odisha’s living craft grammar — not certified handcrafted originals until reviewed and handwoven or hand-painted by an artisan studio.
              </p>
            </div>
          </section>

          {/* AI DESIGN BRIEF SUMMARY (WHEN ACTIVE) */}
          {activeDesign && (
            <section className="bg-[#FBF8F2] border border-[#29251F]/12 p-5 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-serif text-xl text-[#29251F]">{activeDesign.designTitle}</h3>
                <span className="text-xs text-[#A64B35]">{activeDesign.craftInspiration}</span>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs pt-2 border-t border-[#29251F]/10">
                <div>
                  <dt className="text-[#665D52]">Palette & Finishes</dt>
                  <dd className="text-[#29251F] font-medium mt-0.5">{activeDesign.colorSummary}</dd>
                </div>
                <div>
                  <dt className="text-[#665D52]">Placement & Scale</dt>
                  <dd className="text-[#29251F] font-medium mt-0.5">
                    {activeDesign.placementSummary}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[#665D52]">Artisan Crafting Brief</dt>
                  <dd className="text-[#29251F] mt-0.5 leading-relaxed">
                    {activeDesign.artisanBrief}
                  </dd>
                </div>
                {activeDesign.culturalNote && (
                  <div className="sm:col-span-2 bg-[#EFE7D8]/70 p-2.5 text-[#53634A]">
                    <strong className="font-medium">Cultural Stewardship:</strong>{' '}
                    {activeDesign.culturalNote}
                  </div>
                )}
              </dl>
            </section>
          )}

          {/* OPTIONAL FINE-TUNE DETAILS & PRICING DRAWER (COLLAPSED BY DEFAULT) */}
          <section className="bg-[#FBF8F2] border border-[#29251F]/12">
            <button
              type="button"
              onClick={() => setShowOptionalDetails((v) => !v)}
              className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-[#F7F1E6]/60 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <SlidersHorizontal className="w-4 h-4 text-[#A64B35]" />
                <div>
                  <span className="block text-sm font-medium text-[#29251F]">
                    Optional Craft, Placement & Pricing Details
                  </span>
                  <span className="block text-xs text-[#665D52]">
                    {productType} · {artStyle} · {colorCombination} · {placement} · Est. ₹
                    {finalPrice.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
              {showOptionalDetails ? (
                <ChevronUp className="w-4 h-4 text-[#665D52]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#665D52]" />
              )}
            </button>

            {showOptionalDetails && (
              <div className="px-5 pb-6 pt-3 border-t border-[#29251F]/10 space-y-5">
                <p className="text-xs text-[#665D52]">
                  These manual controls are completely optional — you never need them to generate a design. Use them if you want to fine-tune the artisan specification, pricing estimate, or schematic placement layout.
                </p>

                {/* Art Style */}
                <div className="space-y-2">
                  <p className="text-[11px] uppercase tracking-widest text-[#A64B35]">
                    Traditional Odisha Art Style (Optional)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {ART_STYLES.map((style) => (
                      <button
                        key={style}
                        type="button"
                        onClick={() => setArtStyle(style)}
                        className={`px-3 py-1.5 text-xs border transition-colors ${
                          artStyle === style
                            ? 'bg-[#692C36] text-[#FBF8F2] border-[#692C36]'
                            : 'bg-[#F7F1E6] text-[#29251F] border-[#29251F]/15 hover:border-[#A64B35]'
                        }`}
                      >
                        {style}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Colour Combination */}
                <div className="space-y-2">
                  <p className="text-[11px] uppercase tracking-widest text-[#A64B35]">
                    Colour Combination (Optional)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {COLOR_COMBINATIONS.map((col) => (
                      <button
                        key={col.label}
                        type="button"
                        onClick={() => setColorCombination(col.label)}
                        className={`flex items-center justify-between px-3 py-2 text-xs border transition-colors ${
                          colorCombination === col.label
                            ? 'bg-[#29251F] text-[#FBF8F2] border-[#29251F]'
                            : 'bg-[#F7F1E6] text-[#29251F] border-[#29251F]/15 hover:border-[#A64B35]'
                        }`}
                      >
                        <span>{col.label}</span>
                        <span className="inline-flex items-center gap-1">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/40"
                            style={{ backgroundColor: col.swatches[0] }}
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/20"
                            style={{ backgroundColor: col.swatches[1] }}
                          />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Placement & Density */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <p className="text-[11px] uppercase tracking-widest text-[#A64B35]">
                      Placement
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {currentProductSpec.placements.map((pl) => (
                        <button
                          key={pl}
                          type="button"
                          onClick={() => setPlacement(pl)}
                          className={`px-2.5 py-1.5 text-xs border transition-colors ${
                            placement === pl
                              ? 'bg-[#A64B35] text-[#FBF8F2] border-[#A64B35]'
                              : 'bg-[#F7F1E6] text-[#29251F] border-[#29251F]/15'
                          }`}
                        >
                          {pl} (+₹{PLACEMENT_FEES[pl]})
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] uppercase tracking-widest text-[#A64B35]">
                      Motif Density
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(['Subtle', 'Balanced', 'Rich'] as const).map((den) => (
                        <button
                          key={den}
                          type="button"
                          onClick={() => setMotifDensity(den)}
                          className={`px-3 py-1.5 text-xs border transition-colors ${
                            motifDensity === den
                              ? 'bg-[#29251F] text-[#FBF8F2] border-[#29251F]'
                              : 'bg-[#F7F1E6] text-[#29251F] border-[#29251F]/15'
                          }`}
                        >
                          {den}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Name & Artisan Note */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs text-[#665D52]">Creation Title</span>
                    <input
                      type="text"
                      value={designName}
                      onChange={(e) => setDesignName(e.target.value)}
                      className="w-full px-3 py-2 bg-[#F7F1E6] border border-[#29251F]/20 text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-[#665D52]">Artisan Production Note</span>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="e.g. Keep border light for daily wear"
                      className="w-full px-3 py-2 bg-[#F7F1E6] border border-[#29251F]/20 text-xs"
                    />
                  </label>
                </div>

                {/* Transparent Price Breakdown */}
                <div className="bg-[#F7F1E6] border border-[#29251F]/10 p-4 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#665D52]">
                      Base Piece ({targetMarketplaceProduct?.name || productType})
                    </span>
                    <span className="font-mono tabular-nums text-[#29251F]">
                      ₹{basePrice.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#665D52]">
                      Artisan Customization Craft Fee ({placement}, {motifDensity})
                    </span>
                    <span className="font-mono tabular-nums text-[#29251F]">
                      + ₹{customizationFee.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-[#29251F]/10 font-semibold text-sm">
                    <span className="text-[#29251F]">Estimated Demonstration Total</span>
                    <span className="font-mono tabular-nums text-[#A64B35]">
                      ₹{finalPrice.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                {/* Optional Schematic Placement Canvas Toggle */}
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setShowSchematicPreview((v) => !v)}
                    className="text-xs font-medium text-[#692C36] hover:text-[#A64B35] underline"
                  >
                    {showSchematicPreview
                      ? 'Hide Schematic Placement Diagram'
                      : 'Show Optional Schematic Placement Diagram'}
                  </button>
                  {showSchematicPreview && <ProductPreviewCanvas config={activeConfig} />}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT / SIDE PANEL: CONVERSATIONAL AI DESIGN ASSISTANT */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 bg-[#FBF8F2] border border-[#29251F]/12 flex flex-col lg:max-h-[calc(100vh-6rem)]">
          {/* Assistant Header + Product Focus + Image Preference */}
          <div className="p-4 sm:p-5 border-b border-[#29251F]/10 space-y-4 bg-[#F7F1E6]/50">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#A64B35]">
                  Conversational AI Partner
                </p>
                <h2 className="font-serif text-xl text-[#29251F]">Design Assistant</h2>
              </div>
              <span className="text-[11px] text-[#53634A] font-medium">
                Live Text + Photorealistic FLUX
              </span>
            </div>

            {/* Product Focus Selector */}
            <div className="space-y-1.5">
              <p className="text-[11px] uppercase tracking-wider text-[#665D52]">
                Product Focus
              </p>
              <div className="flex flex-wrap gap-1.5">
                {PRODUCT_OPTIONS.map((opt) => (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => handleSelectProductType(opt.type)}
                    className={`px-2.5 py-1 text-[11px] border transition-colors ${
                      productType === opt.type
                        ? 'bg-[#A64B35] text-[#FBF8F2] border-[#A64B35]'
                        : 'bg-[#FBF8F2] text-[#29251F] border-[#29251F]/15 hover:border-[#A64B35]'
                    }`}
                  >
                    {opt.type}
                  </button>
                ))}
              </div>
            </div>

            {/* Single Image Preference Option */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] uppercase tracking-wider text-[#665D52]">
                  Image Preference
                </p>
                <span className="text-[11px] text-[#665D52]">
                  {IMAGE_PREFERENCES.find((p) => p.value === imagePreference)?.hint}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {IMAGE_PREFERENCES.map((pref) => (
                  <button
                    key={pref.value}
                    type="button"
                    onClick={() => setImagePreference(pref.value)}
                    className={`px-2.5 py-1.5 text-xs text-left border transition-colors ${
                      imagePreference === pref.value
                        ? 'bg-[#692C36] text-[#FBF8F2] border-[#692C36]'
                        : 'bg-[#FBF8F2] text-[#29251F] border-[#29251F]/15 hover:border-[#A64B35]'
                    }`}
                  >
                    {pref.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Scrollable Conversation History */}
          <div
            ref={chatScrollRef}
            className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 min-h-[260px] max-h-[420px] lg:max-h-none"
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[92%] p-3.5 text-xs sm:text-[13px] leading-relaxed space-y-2.5 ${
                    msg.role === 'user'
                      ? 'bg-[#EFE7D8] border border-[#A64B35]/30 text-[#29251F]'
                      : 'bg-[#F7F1E6] border border-[#29251F]/10 text-[#29251F]'
                  }`}
                >
                  {msg.referenceImageDataUrl && (
                    <img
                      src={msg.referenceImageDataUrl}
                      alt="Uploaded reference"
                      className="w-28 h-24 object-cover border border-[#29251F]/15"
                    />
                  )}
                  <p className="whitespace-pre-wrap">{msg.text}</p>

                  {msg.generatedImageUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        if (msg.revisionId) setSelectedRevisionId(msg.revisionId);
                        if (msg.generatedImageUrl) setLightboxImageUrl(msg.generatedImageUrl);
                      }}
                      className="block w-full text-left group border border-[#29251F]/15 overflow-hidden bg-[#EFE7D8]"
                    >
                      <img
                        src={msg.generatedImageUrl}
                        alt="Generated concept thumbnail"
                        className="w-full h-40 object-contain bg-[#F7F1E6] group-hover:scale-[1.01] transition-transform"
                      />
                      <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] bg-[#FBF8F2] border-t border-[#29251F]/10 text-[#665D52]">
                        <span>
                          {msg.usedReferenceImageEdit
                            ? 'Refined via reference-image edit'
                            : msg.generatedFreshRevision
                            ? 'Fresh photorealistic variation'
                            : 'Photorealistic AI product concept'}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#A64B35] font-medium whitespace-nowrap">
                          <Maximize2 className="w-3 h-3" />
                          View large
                        </span>
                      </div>
                    </button>
                  )}
                </div>

                {/* Clickable Follow-Up Suggestions */}
                {msg.role === 'assistant' &&
                  msg.followUpSuggestions &&
                  msg.followUpSuggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2 max-w-[95%]">
                      {msg.followUpSuggestions.slice(0, 3).map((sug, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSendPrompt(sug)}
                          className="text-left text-[11px] px-2.5 py-1 bg-[#FBF8F2] border border-[#C5A15B]/55 text-[#692C36] hover:bg-[#EFE7D8] disabled:opacity-50 transition-colors"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  )}
              </div>
            ))}

            {isSending && (
              <div className="flex items-start">
                <div className="bg-[#F7F1E6] border border-[#29251F]/10 p-3.5 text-xs text-[#665D52] inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A64B35]" />
                  <span>{generationPhase || 'Thinking & generating visual...'}</span>
                </div>
              </div>
            )}
          </div>

          {/* Prompt Input Composer */}
          <div className="p-4 border-t border-[#29251F]/12 bg-[#F7F1E6]/60 space-y-2.5">
            {referenceImage && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#FBF8F2] border border-[#29251F]/15">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={referenceImage.dataUrl}
                    alt={referenceImage.name}
                    className="w-9 h-9 object-cover border border-[#29251F]/15 shrink-0"
                  />
                  <span className="text-xs text-[#29251F] truncate">{referenceImage.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setReferenceImage(null)}
                  className="text-[#665D52] hover:text-[#692C36] p-1"
                  aria-label="Remove reference image"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <textarea
              ref={promptRef}
              rows={4}
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendPrompt();
                }
              }}
              placeholder={PROMPT_PLACEHOLDER}
              className="w-full p-3 bg-[#FBF8F2] border border-[#29251F]/20 focus:border-[#A64B35] focus:outline-none text-xs sm:text-sm text-[#29251F] placeholder:text-[#665D52]/70 resize-none leading-relaxed"
            />

            <div className="flex items-center justify-between gap-2">
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleReferenceUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#29251F]/20 bg-[#FBF8F2] text-xs text-[#29251F] hover:border-[#A64B35] disabled:opacity-50 transition-colors"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#A64B35]" />
                  Upload Reference
                </button>
              </div>

              <button
                type="button"
                disabled={isBusy || (!promptInput.trim() && !referenceImage)}
                onClick={() => void handleSendPrompt()}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#A64B35] text-[#FBF8F2] text-xs sm:text-sm font-medium hover:bg-[#8A3B28] disabled:opacity-45 transition-colors"
              >
                {isSending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    {revisions.length > 0 ? 'Refine & Generate' : 'Generate Design'}
                  </>
                )}
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* SAVED STUDIO DESIGNS LIBRARY */}
      {savedCustomizations.length > 0 && (
        <section className="border-t border-[#29251F]/12 pt-10 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#A64B35]">
                Your Personal Archive
              </p>
              <h2 className="font-serif text-3xl text-[#29251F]">
                Saved Studio Designs ({savedCustomizations.length})
              </h2>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={handleStartNewDesign}
                className="text-xs text-[#A64B35] underline"
              >
                Start Fresh Design
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {savedCustomizations.map((cfg) => {
              const fallbackSpec =
                PRODUCT_OPTIONS.find((p) => p.type === cfg.productType) || PRODUCT_OPTIONS[0];
              return (
                <article
                  key={cfg.id}
                  className="bg-[#FBF8F2] border border-[#29251F]/12 flex flex-col justify-between overflow-hidden"
                >
                  <div>
                    <div className="aspect-[4/3] bg-[#EFE7D8] overflow-hidden border-b border-[#29251F]/10">
                      <img
                        src={cfg.generatedImageUrl || fallbackSpec.image}
                        alt={cfg.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-[#A64B35]">
                        <span>
                          {cfg.productType}
                          {cfg.imagePreference ? ` · ${cfg.imagePreference}` : ''}
                        </span>
                        <span className="font-mono tabular-nums">
                          ₹{cfg.finalPrice.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <h3 className="font-serif text-xl text-[#29251F]">{cfg.name}</h3>
                      <p className="text-xs text-[#665D52] line-clamp-2">
                        {cfg.designPrompt ||
                          `${cfg.craftInspiration || cfg.artStyle} · ${cfg.colorCombination} · ${cfg.placement}`}
                      </p>
                    </div>
                  </div>

                  <div className="p-4 pt-2 border-t border-[#29251F]/10 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => loadSavedDesignIntoStudio(cfg)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-[#EFE7D8] border border-[#29251F]/25 text-[#29251F] text-xs font-medium hover:border-[#A64B35] hover:text-[#A64B35]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Refine in Studio
                    </button>
                    {cfg.baseProductId && (
                      <button
                        type="button"
                        onClick={() => {
                          attachDesignToProduct(cfg.baseProductId!, cfg);
                          navigate(`/product/${cfg.baseProductId}`);
                        }}
                        className="py-2 px-3 border border-[#29251F]/20 text-xs text-[#29251F] hover:border-[#A64B35]"
                      >
                        Product
                      </button>
                    )}
                    {cfg.id && (
                      <button
                        type="button"
                        onClick={() => void deleteCustomization(cfg.id!)}
                        aria-label="Delete saved design"
                        className="p-2 border border-[#29251F]/20 text-[#665D52] hover:text-[#692C36]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Full-Screen Uncropped Lightbox Viewer */}
      <ImageLightboxModal
        isOpen={Boolean(lightboxImageUrl)}
        imageUrl={lightboxImageUrl}
        title={activeRevision?.title || activeDesign?.designTitle || 'Customize Studio Design'}
        subtitle={
          activeRevision
            ? `${activeRevision.imagePreference} · ${formatImageModelLabel(activeRevision.modelUsed)}`
            : 'Cloudflare FLUX'
        }
        promptText={activeRevision?.effectiveImagePrompt || activeDesign?.imageGenerationPrompt}
        onClose={() => setLightboxImageUrl(null)}
        onDownload={handleDownloadImage}
        revisions={revisions.map((rev) => ({
          id: rev.id,
          imageUrl: rev.imageUrl,
          title: rev.title,
          label: `v${rev.version}`,
        }))}
        onSelectRevision={(item) => {
          setSelectedRevisionId(item.id);
          setLightboxImageUrl(item.imageUrl);
        }}
      />
      {/* Direct Mayurbhanj Artisan Customization Request Modal */}
      <CustomizationRequestModal
        isOpen={showArtisanRequestForm}
        onClose={() => setShowArtisanRequestForm(false)}
        defaultArtisanId={targetMarketplaceProduct?.artisanId || currentProductSpec.artisanId}
        productId={targetMarketplaceProduct?.id}
        productType={productType}
        productCategory={targetMarketplaceProduct?.category}
        designTitle={activeConfig.name}
        craftInspiration={activeDesign?.craftInspiration || artStyle}
        designDescription={
          activeDesign?.artisanBrief ||
          lastUserPrompt ||
          `${productType} inspired by ${artStyle} in ${colorCombination} (${placement})`
        }
        imagePreference={imagePreference}
        generatedImageUrl={activeRevision?.imageUrl}
        defaultColors={activeDesign?.colorSummary || colorCombination}
        estimatedPrice={finalPrice}
        onSubmitted={(requestNumber, artisanName) => {
          setSubmittedRequestInfo({ requestNumber, artisanName });
        }}
      />
    </div>
  );
}
