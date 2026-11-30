export type UserRole = 'BUYER' | 'ARTISAN' | 'STUDENT' | 'ADMIN';

export type AccountStatus = 'ACTIVE' | 'SUSPENDED';

export type VoiceLanguage = 'en' | 'or' | 'hi';

export interface VoiceDescriptionEntry {
  language: VoiceLanguage;
  script: string;
  audioUrl: string;
  modelUsed: string;
  translationModelUsed?: string;
  contentVersion: string;
  artisanNameUsed: string;
  generatedAt: string;
  customScript?: boolean;
}

export interface MediaImageItem {
  id: string;
  url: string;
  alt?: string;
  isPrimary?: boolean;
  addedAt?: string;
}

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  district?: string;
  role: UserRole;
  artisanId?: string;
  studentCreatorId?: string;
  authProvider?: 'password' | 'credentials' | 'google';
  isDemo?: boolean;
  accountStatus?: AccountStatus;
  createdAt: string;
}

export interface StudentCreatorProfile {
  id: string;
  userId: string;
  fullName: string;
  email?: string;
  phone?: string;
  college: string;
  department: string;
  yearOfStudy: string;
  district: string;
  craftFocus: string;
  bio: string;
  story: string;
  avatar: string;
  joinedAt: string;
  accountStatus?: AccountStatus;
  isDemo?: boolean;
}

export type StudentProfile = StudentCreatorProfile;

export interface ArtisanProfile {
  id: string;
  userId: string;
  name: string;
  studioName: string;
  craftId: string;
  craftSpecialty: string;
  district: string;
  village: string;
  experienceYears: number;
  bio: string;
  story: string;
  image: string;
  verified: boolean;
  isDemo: boolean;
  email?: string;
  phone?: string;
  accountStatus?: AccountStatus;
  createdAt?: string;
  availabilityStatus?: 'Available' | 'Limited Slots' | 'Busy' | 'Unavailable';
  typicalTurnaroundDays?: number;
}

export interface CraftMotif {
  id: string;
  craftId: string;
  name: string;
  localName: string;
  originDistrict: string;
  category: 'Saura' | 'Geometric' | 'Nature' | 'Textile' | 'Terracotta' | 'Pattachitra' | 'Mayurbhanj';
  meaning: string;
  culturalContext: string;
  respectfulUseNote: string;
  svgKey:
    | 'saura-dancers'
    | 'tree-of-life'
    | 'saura-sun'
    | 'tribal-diamond'
    | 'terracotta-wave'
    | 'lotus-mandala'
    | 'pattachitra-border'
    | 'sambalpuri-shankha'
    | 'pipili-sunburst'
    | 'dhokra-spiral';
  verifiedHistory: boolean;
  image?: string;
  imageUrl?: string;
  modernApplications?: string[];
}

export interface CraftHeritage {
  id: string;
  name: string;
  subtitle: string;
  district: string;
  regionCoordinates: { x: number; y: number };
  craftType:
    | 'Tribal Painting'
    | 'Clay & Pottery'
    | 'Handloom Textile'
    | 'Scroll Painting'
    | 'Applique & Stitch'
    | 'Metal Craft'
    | 'Natural Fibre'
    | 'Carving & Engraving'
    | 'Performing & Heritage Craft'
    | 'Eco Leaf & Bamboo'
    | 'Tribal Ornament'
    | 'Folk Craft & Toys';
  material: string;
  artCategory: 'Tribal Art' | 'Classical Folk' | 'Handloom Heritage' | 'Sculptural Craft' | 'Natural Fibre & Eco';
  image: string;
  images?: string[];
  imageGallery?: MediaImageItem[];
  imageAlt?: string;
  summary: string;
  historicalBackground: string;
  culturalSignificance: string;
  materialsUsed: string[];
  productionTechniques: string[];
  traditionalMotifs: string[];
  contemporaryApplication: string;
  verifiedNote: string;
  communityContext: string;
  passportId: string;
  voiceDescriptions?: Partial<Record<VoiceLanguage, VoiceDescriptionEntry>>;
  voiceScriptOverrides?: Partial<Record<VoiceLanguage, string>>;
  contentUpdatedAt?: string;
}

export type ProductCategory =
  | 'Sabai Grass Craft'
  | 'Dhokra Metal Craft'
  | 'Terracotta & Clay Art'
  | 'Stone Carving'
  | 'Cane & Bamboo Craft'
  | 'Sal Leaf Craft'
  | 'Tribal Jewellery'
  | 'Tassar Textiles'
  | 'Wooden Crafts'
  | 'Traditional Folk Art'
  | 'Brass & Bell Metal'
  | 'Lacquered Toys & Local Crafts'
  | 'Sarees and Textiles'
  | 'Clothing and Fashion'
  | 'Bags and Accessories'
  | 'Jewellery'
  | 'Home Decor'
  | 'Terracotta Products'
  | 'Paintings and Artwork'
  | 'Handmade Lifestyle Products';

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface Product {
  id: string;
  name: string;
  price: number;
  category: ProductCategory;
  craftId: string;
  craftName: string;
  artisanId: string;
  artisanName: string;
  district: string;
  verifiedOriginLocation?: string;
  creatorType?: 'ARTISAN' | 'STUDENT';
  studentCreatorId?: string;
  studentCreatorName?: string;
  studentCollege?: string;
  rating: number;
  reviewCount: number;
  images: string[];
  imageGallery?: MediaImageItem[];
  imageAlt?: string;
  description: string;
  materials: string;
  manufacturingDetails: string;
  culturalStory: string;
  availableColors: string[];
  availableSizes: string[];
  stock: number;
  customizable: boolean;
  customizableProductType?: CustomizableProductType;
  deliveryEstimate: string;
  approvalStatus: ApprovalStatus;
  featured: boolean;
  isDemoListing: boolean;
  createdAt: string;
  voiceDescriptions?: Partial<Record<VoiceLanguage, VoiceDescriptionEntry>>;
  voiceScriptOverrides?: Partial<Record<VoiceLanguage, string>>;
  contentUpdatedAt?: string;
}

export type CustomizableProductType =
  | 'Saree'
  | 'Dupatta'
  | 'Kurti'
  | 'Tote Bag'
  | 'Cushion Cover'
  | 'Jewellery'
  | 'Wall Art'
  | 'Terracotta Wall Decor'
  | 'Lifestyle Product';

export type ImageStylePreference =
  | 'Studio Product'
  | 'Editorial Drape'
  | 'Craft Close-Up'
  | 'Lifestyle Flatlay';

export interface CustomizationConfig {
  id?: string;
  name: string;
  baseProductId?: string;
  productType: CustomizableProductType;
  artStyle:
    | 'Saura Tribal Motifs'
    | 'Geometric Tribal Patterns'
    | 'Terracotta-Inspired Patterns'
    | 'Traditional Floral Patterns'
    | 'Pattachitra-Inspired Motifs';
  colorCombination:
    | 'Terracotta & Ivory'
    | 'Maroon & Gold'
    | 'Black & Cream'
    | 'Earthy Brown & Beige'
    | 'Earthy Green & Ivory';
  placement:
    | 'Saree Border'
    | 'Saree Pallu'
    | 'Full Fabric Pattern'
    | 'Sleeve Design'
    | 'Front Panel'
    | 'Bag Centre'
    | 'Cushion Border';
  motifDensity: 'Subtle' | 'Balanced' | 'Rich';
  basePrice: number;
  customizationFee: number;
  finalPrice: number;
  notes?: string;
  generatedImageUrl?: string;
  designPrompt?: string;
  effectiveImagePrompt?: string;
  imagePreference?: ImageStylePreference;
  craftInspiration?: string;
  conversationSummary?: string;
  approvalStage?: 'AI Concept — Pending Artisan Review' | 'Artisan Reviewed';
  createdAt?: string;
}

export type CustomizationRequestStatus =
  | 'Pending'
  | 'Accepted'
  | 'Rejected'
  | 'Modification Requested'
  | 'Awaiting Buyer Approval'
  | 'In Production'
  | 'Ready for Dispatch'
  | 'Completed'
  | 'Cancelled'
  | 'PENDING_REVIEW'
  | 'IN_DISCUSSION'
  | 'ACCEPTED'
  | 'COMPLETED';

export interface CustomizationRequestHistoryEntry {
  id: string;
  actorRole: UserRole | 'SYSTEM';
  actorName: string;
  action: string;
  status?: CustomizationRequestStatus;
  note?: string;
  timestamp: string;
}

export interface ArtisanCustomizationRequest {
  id: string;
  requestNumber: string;
  buyerId?: string;
  buyerName: string;
  buyerEmail: string;
  artisanId: string;
  artisanName: string;
  productId?: string;
  productName?: string;
  productCategory?: ProductCategory;
  productType: CustomizableProductType;
  designTitle: string;
  craftInspiration: string;
  designDescription: string;
  materialPreferences?: string;
  colorPreferences?: string;
  sizeSpecifications?: string;
  referenceImageUrl?: string;
  imagePreference?: ImageStylePreference;
  generatedImageUrl?: string;
  estimatedPrice: number;
  requestedBudget?: number;
  preferredCompletionDate?: string;
  proposedPrice?: number;
  proposedCompletionDate?: string;
  expectedProductionDays?: number;
  committedCompletionDate?: string;
  agreedPrice?: number;
  artisanConfirmedFeasibility?: boolean;
  buyerApprovedTerms?: boolean;
  rejectionReason?: string;
  productionProgress?: number;
  buyerNotes?: string;
  status: CustomizationRequestStatus;
  artisanReply?: string;
  passportRequested?: boolean;
  passportId?: string;
  history?: CustomizationRequestHistoryEntry[];
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type NotificationType =
  | 'ORDER_PLACED'
  | 'NEW_ORDER'
  | 'ORDER_STATUS'
  | 'ORDER_STATUS_UPDATED'
  | 'ORDER_CANCELLED'
  | 'CUSTOMIZATION_REQUEST'
  | 'NEW_CUSTOMIZATION_REQUEST'
  | 'CUSTOMIZATION_STATUS_UPDATED'
  | 'CUSTOMIZATION_MODIFICATION'
  | 'BUYER_MODIFICATION_REQUEST'
  | 'CUSTOMIZATION_PROPOSAL'
  | 'CUSTOMIZATION_APPROVED'
  | 'CUSTOMIZATION_CANCELLED'
  | 'DEADLINE_REMINDER'
  | 'BUYER_MESSAGE'
  | 'BUYER_ENQUIRY'
  | 'ENQUIRY_RECEIVED'
  | 'PASSPORT_ISSUED'
  | 'KALA_PASSPORT_ISSUED'
  | 'SUPPORT_TICKET'
  | 'SUPPORT_UPDATE';

export interface AppNotification {
  id: string;
  recipientUserId: string;
  recipientRole: UserRole;
  artisanId?: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedType?: 'order' | 'customization_request' | 'enquiry' | 'passport' | 'support';
  relatedId?: string;
  relatedUrl?: string;
  relatedLabel?: string;
  buyerName?: string;
  actionTab?: string;
  isRead?: boolean;
  read?: boolean;
  createdAt: string;
}

export interface CartItem {
  cartItemId: string;
  productId: string;
  name: string;
  price: number;
  image: string;
  artisanId: string;
  artisanName: string;
  craftName: string;
  district: string;
  quantity: number;
  creatorType?: 'ARTISAN' | 'STUDENT';
  studentCreatorId?: string;
  studentCollege?: string;
  selectedColor?: string;
  selectedSize?: string;
  customization?: CustomizationConfig;
}

export type OrderStatus =
  | 'Placed'
  | 'Accepted'
  | 'Crafting'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled';

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  image: string;
  artisanId: string;
  artisanName: string;
  craftName: string;
  creatorType?: 'ARTISAN' | 'STUDENT';
  studentCreatorId?: string;
  studentCollege?: string;
  selectedColor?: string;
  selectedSize?: string;
  customization?: CustomizationConfig;
}

export interface Order {
  id: string;
  orderNumber: string;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  items: OrderItem[];
  artisanIds: string[];
  studentCreatorIds?: string[];
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  status: OrderStatus;
  shippingAddress: {
    fullName: string;
    phone: string;
    street: string;
    city: string;
    state: string;
    pincode: string;
  };
  paymentMethod: 'Demo UPI' | 'Demo Card' | 'Demo Cash on Delivery';
  isDemoCheckout: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Review {
  id: string;
  productId: string;
  userId: string;
  authorName: string;
  rating: number;
  comment: string;
  isDemo: boolean;
  createdAt: string;
}

export interface Enquiry {
  id: string;
  productId: string;
  productName: string;
  artisanId: string;
  buyerName: string;
  buyerEmail: string;
  message: string;
  reply?: string;
  status: 'OPEN' | 'REPLIED';
  createdAt: string;
}

export interface Complaint {
  id: string;
  userId: string;
  userName: string;
  subject: string;
  message: string;
  status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED';
  adminNote?: string;
  createdAt: string;
}

export interface CraftPassport {
  id: string;
  accessionCode: string;
  craftId: string;
  craftName: string;
  productTitle?: string;
  productName?: string;
  productDescription?: string;
  productPhoto?: string;
  productPhotoUrl?: string;
  originDistrict: string;
  state: string;
  culturalHistory: string;
  materials: string[];
  traditionalMethods: string[];
  associatedMotifs: string[];
  artisanId?: string;
  issuedByArtisanId?: string;
  artisanStudioName: string;
  artisanName?: string;
  completionDate?: string;
  completedDate?: string;
  issuedAt?: string;
  creationInfo?: string;
  relatedOrderId?: string;
  relatedRequestId?: string;
  linkedOrderId?: string;
  linkedCustomizationRequestId?: string;
  linkedProductIds: string[];
  physicalProductVerified?: boolean;
  verificationUrl?: string;
  recordClassification:
    | 'Verified Cultural Heritage'
    | 'Artisan-Verified Physical Craft'
    | 'Verified Artisan Product Passport'
    | 'Demonstration Product Record';
  lastUpdated: string;
  verifiedClaims?: string[];
  needsVerification?: string[];
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  userId?: string;
  name?: string;
  submitterName?: string;
  email?: string;
  submitterEmail?: string;
  userRole: UserRole | 'GUEST';
  category:
    | 'Buyer Help'
    | 'Artisan Help'
    | 'Order & Delivery'
    | 'Customization & KalaMorph'
    | 'Kala Passport'
    | 'Student Collection'
    | 'Account & Login'
    | 'Technical Problem'
    | string;
  subject: string;
  message: string;
  status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED';
  adminReply?: string;
  adminResponse?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CraftLoopCommunityProject {
  id: string;
  title: string;
  authorId?: string;
  authorUserId?: string;
  authorName: string;
  authorRole: UserRole | 'GUEST';
  district?: string;
  sourceMaterial: string;
  outputProduct?: string;
  description: string;
  steps?: string[];
  image?: string;
  imageUrl?: string;
  createdAt: string;
}

export interface MotifContribution {
  id: string;
  name: string;
  localName: string;
  craftId: string;
  originDistrict: string;
  category?: CraftMotif['category'];
  meaning: string;
  culturalContext: string;
  respectfulUseNote: string;
  image?: string;
  imageUrl?: string;
  artisanId?: string;
  artisanName?: string;
  artisanStudioName?: string;
  submittedByUserId?: string;
  submittedByName?: string;
  status: ApprovalStatus;
  createdAt: string;
}

export interface TeamMemberInfo {
  id: string;
  name: string;
  role: string;
  bio?: string;
  focus?: string;
  institution?: string;
}

export type AiModuleId = 'kalamorph' | 'passport' | 'craftloop' | 'voice' | 'museum' | 'pulse';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageDataUrl?: string;
  imageBase64?: string;
  imageMime?: string;
  generatedImageUrl?: string;
  followUpSuggestions?: string[];
  timestamp: string;
}

export interface KalaMorphDesign {
  conceptTitle: string;
  craftTradition: string;
  productType: CustomizableProductType;
  artStyle: CustomizationConfig['artStyle'];
  colorCombination: CustomizationConfig['colorCombination'];
  placement: CustomizationConfig['placement'];
  motifDensity: CustomizationConfig['motifDensity'];
  culturalRationale: string;
  respectfulBoundaries: string;
  motifArrangement: string;
  colorHarmonyNote: string;
  artisanSteps: string[];
  estimatedArtisanHours: number;
  stylingSuggestion: string;
  imageGenerationPrompt: string;
}

export interface CraftLoopPlan {
  projectTitle: string;
  sourceMaterial: string;
  wasteReductionImpact: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Artisan-Assisted';
  estimatedTime: string;
  materialsRequired: string[];
  stepByStepInstructions: string[];
  upcycleIdeas: Array<{
    title: string;
    targetProduct: string;
    summary: string;
  }>;
  visualConceptPrompt: string;
  recommendedProductIds: string[];
  recommendedArtisanIds: string[];
}

export interface ArtisanVoiceArtifact {
  headline: string;
  suggestedCategory: string;
  englishDescription: string;
  hindiTranslation: string;
  odiaTranslation: string;
  socialCaptions: string[];
  promotionalMessage: string;
  customerReplyDraft: string;
  fairPricingNote: string;
}

export interface NotebookDialogueTurn {
  speaker: 'Ananya' | 'Rohan';
  text: string;
}

export interface NotebookAudioBrief {
  title: string;
  targetLanguage: 'odia' | 'hindi' | 'english';
  audioMode: 'podcast' | 'single';
  englishSummary: string;
  odiaTranslation: string;
  hindiTranslation: string;
  artisanChecklistOdia: string[];
  artisanChecklistHindi: string[];
  spokenScript: string;
  notebookDialogue: NotebookDialogueTurn[];
  audioDataUrl?: string | null;
  audioModelUsed?: string | null;
  textModelUsed?: string | null;
  audioError?: string | null;
}

export interface MotifAnalysisResult {
  motifTitle: string;
  possibleCraftAssociations: string[];
  originContext: string;
  visualCharacteristics: string[];
  verifiedCulturalMeanings: string[];
  aiVisualInterpretations: string[];
  traditionalUses: string[];
  respectfulAdaptationGuidelines: string;
  modernProductIdeas: Array<{
    productType: CustomizableProductType;
    idea: string;
    suggestedPalette: CustomizationConfig['colorCombination'];
  }>;
  relatedMotifIds: string[];
  relatedCraftId: string;
}

export interface CraftPulseReport {
  headline: string;
  roleScope: 'ARTISAN' | 'ADMIN' | 'BUYER';
  summary: string;
  keyFindings: string[];
  recommendations: string[];
  chartTitle: string;
  chartType: 'bar' | 'line';
  primaryMetricLabel: string;
  secondaryMetricLabel?: string;
  chartData: Array<{
    label: string;
    primary: number;
    secondary?: number;
  }>;
  dataDisclaimer: string;
}

export interface SaathiRecommendedProduct {
  product: Product;
  reason: string;
}

export interface SaathiComparison {
  title: string;
  products: Product[];
  verdict: string;
}

export interface SaathiCraftSpotlight {
  craft: CraftHeritage;
  verifiedHeritagePoints: string[];
  contemporaryStylingNote: string;
}

export interface SaathiCustomizationHandoff {
  ready: boolean;
  designPrompt: string;
  productType: CustomizableProductType;
  suggestedTitle: string;
  craftInspiration: string;
  improvementTip: string;
}

export interface SaathiOrderBrief {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  totalAmount: number;
  itemCount: number;
  itemSummary: string;
  createdAt: string;
  updatedAt: string;
  city?: string;
}

export interface SaathiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  followUpSuggestions?: string[];
  recommendedProducts?: SaathiRecommendedProduct[];
  comparison?: SaathiComparison | null;
  craftSpotlight?: SaathiCraftSpotlight | null;
  customizationHandoff?: SaathiCustomizationHandoff | null;
  orderBriefs?: SaathiOrderBrief[];
  providerUsed?: string;
  modelUsed?: string;
  isError?: boolean;
  retryPrompt?: string;
}


