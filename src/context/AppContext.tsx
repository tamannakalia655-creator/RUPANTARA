import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  SEED_ARTISANS,
  SEED_CRAFTLOOP_PROJECTS,
  SEED_CRAFTS,
  SEED_MOTIFS,
  SEED_PASSPORTS,
  SEED_PRODUCTS,
  SEED_REVIEWS,
  SEED_STUDENT_CREATORS,
  SEED_TEAM_MEMBERS,
} from '../data/seedData';
import {
  auth,
  ensureUserProfileInFirestore,
  registerBuyerWithFirebase,
  registerStudentWithFirebase,
  sendFirebasePasswordReset,
  signInWithEmailFirebase,
  signInWithGoogleFirebase,
  signOutFirebase,
  subscribeToAuthState,
  syncCustomizationToFirestore,
  syncOrderToFirestore,
  updateUserProfileInFirestore,
} from '../lib/firebase';
import {
  ensureSupabaseProfile,
  getSupabaseAccessToken,
  isSupabaseConfigured,
  registerBuyerWithSupabase,
  registerStudentWithSupabase,
  sendSupabasePasswordReset,
  signInWithEmailSupabase,
  signInWithGoogleSupabase,
  signOutSupabase,
  subscribeToSupabaseAuth,
  syncCustomizationDesignToSupabase,
  syncCustomizationRequestToSupabase,
  syncOrderToSupabase,
  updateSupabaseProfile,
} from '../lib/supabase';
import type {
  AppNotification,
  ArtisanCustomizationRequest,
  ArtisanProfile,
  AuthUser,
  CartItem,
  Complaint,
  CraftHeritage,
  CraftLoopCommunityProject,
  CraftMotif,
  CraftPassport,
  CustomizationConfig,
  Order,
  Product,
  Review,
  SaathiChatMessage,
  StudentCreatorProfile,
  SupportTicket,
  TeamMemberInfo,
} from '../types';

export const SAATHI_WELCOME_MESSAGE: SaathiChatMessage = {
  id: 'saathi-welcome',
  role: 'assistant',
  text: "Namaste! I'm SAATHI, your personal RUPANTARA companion. I can help you discover authentic Mayurbhanj crafts, browse our 0%-commission Student Collection, explore cultural heritage, or design something uniquely yours. What are we exploring today?",
  timestamp: new Date().toISOString(),
};

export interface StudioHandoffPayload {
  source: 'kalamorph' | 'product' | 'saved' | 'saathi';
  config: Partial<CustomizationConfig>;
  generatedImageUrl?: string | null;
  prompt?: string;
  productId?: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'info' | 'error';
}

interface AppContextValue {
  user: AuthUser | null;
  token: string | null;
  authLoading: boolean;
  authReady: boolean;
  authError: string | null;
  crafts: CraftHeritage[];
  motifs: CraftMotif[];
  artisans: ArtisanProfile[];
  studentProfiles: StudentCreatorProfile[];
  products: Product[];
  reviews: Review[];
  passports: CraftPassport[];
  craftLoopProjects: CraftLoopCommunityProject[];
  teamMembers: TeamMemberInfo[];
  notifications: AppNotification[];
  unreadNotificationCount: number;
  mySupportTickets: SupportTicket[];
  cart: CartItem[];
  cartCount: number;
  wishlist: string[];
  savedCustomizations: CustomizationConfig[];
  myCustomizationRequests: ArtisanCustomizationRequest[];
  attachedProductDesigns: Record<string, CustomizationConfig>;
  studioHandoff: StudioHandoffPayload | null;
  myOrders: Order[];
  myComplaints: Complaint[];
  recentlyViewed: string[];
  lastOrder: Order | null;
  toasts: ToastMessage[];
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
  refreshCatalog: () => Promise<void>;
  refreshBuyerData: (activeToken?: string | null) => Promise<void>;
  refreshNotifications: (activeToken?: string | null) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  loginWithCredentials: (identifier: string, password: string) => Promise<AuthUser>;
  registerBuyer: (payload: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
  }) => Promise<AuthUser>;
  registerStudent: (payload: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    college: string;
    department?: string;
    yearOfStudy?: string;
    craftFocus?: string;
    bio?: string;
    story?: string;
  }) => Promise<AuthUser>;
  loginWithGoogle: () => Promise<AuthUser>;
  resetPassword: (email: string) => Promise<void>;
  getFirebaseIdToken: () => Promise<string | null>;
  logout: () => Promise<void>;
  updateUserProfile: (payload: { fullName: string; phone: string; district: string }) => Promise<void>;
  addToCart: (item: Omit<CartItem, 'cartItemId'>) => void;
  removeFromCart: (cartItemId: string) => void;
  updateCartQuantity: (cartItemId: string, delta: number) => void;
  clearCart: () => void;
  toggleWishlist: (productId: string) => Promise<void>;
  saveCustomization: (config: CustomizationConfig) => Promise<CustomizationConfig>;
  deleteCustomization: (id: string) => Promise<void>;
  submitCustomizationRequest: (payload: {
    productId?: string;
    artisanId?: string;
    productType: CustomizationConfig['productType'];
    productCategory?: string;
    designTitle: string;
    craftInspiration: string;
    designDescription: string;
    materialPreferences?: string;
    colorPreferences?: string;
    sizeSpecifications?: string;
    referenceImageUrl?: string;
    imagePreference?: CustomizationConfig['imagePreference'];
    generatedImageUrl?: string;
    estimatedPrice?: number;
    requestedBudget?: number;
    preferredCompletionDate?: string;
    buyerName?: string;
    buyerEmail?: string;
    buyerNotes?: string;
    passportRequested?: boolean;
  }) => Promise<ArtisanCustomizationRequest>;
  attachDesignToProduct: (productId: string, config: CustomizationConfig) => void;
  clearAttachedDesign: (productId: string) => void;
  setStudioHandoff: (payload: StudioHandoffPayload | null) => void;
  saathiMessages: SaathiChatMessage[];
  setSaathiMessages: React.Dispatch<React.SetStateAction<SaathiChatMessage[]>>;
  resetSaathiChat: () => void;
  placeOrder: (payload: {
    shippingAddress: Order['shippingAddress'];
    paymentMethod: Order['paymentMethod'];
  }) => Promise<Order>;
  submitReview: (productId: string, rating: number, comment: string) => Promise<void>;
  submitComplaint: (subject: string, message: string) => Promise<void>;
  addPassport: (passport: CraftPassport) => Promise<CraftPassport>;
  recordRecentlyViewed: (productId: string) => void;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  // Firebase Auth (browserLocalPersistence) + Cloud Firestore users/{uid} are the permanent source of truth;
  // Express API Bearer token is hydrated automatically in memory from the verified Firebase ID token.
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const manualAuthInProgressRef = useRef(false);

  const [crafts, setCrafts] = useState<CraftHeritage[]>(SEED_CRAFTS);
  const [motifs, setMotifs] = useState<CraftMotif[]>(SEED_MOTIFS);
  const [artisans, setArtisans] = useState<ArtisanProfile[]>(SEED_ARTISANS);
  const [studentProfiles, setStudentProfiles] = useState<StudentCreatorProfile[]>(SEED_STUDENT_CREATORS);
  const [products, setProducts] = useState<Product[]>(SEED_PRODUCTS);
  const [reviews, setReviews] = useState<Review[]>(SEED_REVIEWS);
  const [passports, setPassports] = useState<CraftPassport[]>(SEED_PASSPORTS);
  const [craftLoopProjects, setCraftLoopProjects] = useState<CraftLoopCommunityProject[]>(SEED_CRAFTLOOP_PROJECTS);
  const [teamMembers, setTeamMembers] = useState<TeamMemberInfo[]>(SEED_TEAM_MEMBERS);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [mySupportTickets, setMySupportTickets] = useState<SupportTicket[]>([]);

  const unreadNotificationCount = notifications.filter((n) => !n.isRead).length;

  const [cart, setCart] = useState<CartItem[]>([]);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [savedCustomizations, setSavedCustomizations] = useState<CustomizationConfig[]>([]);
  const [myCustomizationRequests, setMyCustomizationRequests] = useState<ArtisanCustomizationRequest[]>([]);
  const [attachedProductDesigns, setAttachedProductDesigns] = useState<Record<string, CustomizationConfig>>({});
  const [studioHandoff, setStudioHandoff] = useState<StudioHandoffPayload | null>(null);
  const [saathiMessages, setSaathiMessages] = useState<SaathiChatMessage[]>([SAATHI_WELCOME_MESSAGE]);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [myComplaints, setMyComplaints] = useState<Complaint[]>([]);
  const [recentlyViewed, setRecentlyViewed] = useState<string[]>([]);
  const [lastOrder, setLastOrder] = useState<Order | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const resetSaathiChat = useCallback(() => {
    setSaathiMessages([{ ...SAATHI_WELCOME_MESSAGE, id: `saathi-welcome-${Date.now()}`, timestamp: new Date().toISOString() }]);
  }, []);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const apiFetch = useCallback(
    async <T = unknown,>(url: string, options: RequestInit = {}, overrideToken?: string | null): Promise<T> => {
      const execute = async (bearerToken: string | null) => {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          ...(options.headers as Record<string, string> | undefined),
        };
        if (bearerToken) {
          headers.Authorization = `Bearer ${bearerToken}`;
        }
        if (isSupabaseConfigured && !headers['X-Supabase-Access-Token']) {
          const sbToken = await getSupabaseAccessToken();
          if (sbToken) {
            headers['X-Supabase-Access-Token'] = sbToken;
          }
        }
        const res = await fetch(url, { ...options, headers });
        const data = await res.json().catch(() => ({}));
        return { res, data };
      };

      const activeToken = overrideToken !== undefined ? overrideToken : token;
      let { res, data } = await execute(activeToken);

      // If Express container restarted and rotated its ephemeral token, transparently re-hydrate from active Supabase or Firebase session
      if (
        res.status === 401 &&
        overrideToken === undefined &&
        !url.startsWith('/api/auth/firebase-') &&
        !url.startsWith('/api/auth/supabase-')
      ) {
        try {
          if (isSupabaseConfigured) {
            const sbAccessToken = await getSupabaseAccessToken();
            if (sbAccessToken) {
              const sessionRes = await fetch('/api/auth/supabase-session', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ accessToken: sbAccessToken }),
              });
              const sessionData = await sessionRes.json().catch(() => ({}));
              if (sessionRes.ok && sessionData.token && sessionData.user) {
                setUser(sessionData.user);
                setToken(sessionData.token);
                const retried = await execute(sessionData.token);
                res = retried.res;
                data = retried.data;
              }
            }
          } else if (auth.currentUser) {
            const freshIdToken = await auth.currentUser.getIdToken(true);
            const sessionRes = await fetch('/api/auth/firebase-session', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idToken: freshIdToken }),
            });
            const sessionData = await sessionRes.json().catch(() => ({}));
            if (sessionRes.ok && sessionData.token && sessionData.user) {
              setUser(sessionData.user);
              setToken(sessionData.token);
              const retried = await execute(sessionData.token);
              res = retried.res;
              data = retried.data;
            }
          }
        } catch {
          // Fall through to standard error handling below
        }
      }

      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [token]
  );

  const refreshCatalog = useCallback(async () => {
    try {
      const data = await apiFetch<{
        crafts: CraftHeritage[];
        motifs?: CraftMotif[];
        artisans: ArtisanProfile[];
        studentProfiles?: StudentCreatorProfile[];
        products: Product[];
        reviews: Review[];
        passports: CraftPassport[];
        craftLoopProjects?: CraftLoopCommunityProject[];
        teamMembers?: TeamMemberInfo[];
      }>('/api/bootstrap', {}, null);
      if (data.crafts?.length) setCrafts(data.crafts);
      if (data.motifs?.length) setMotifs(data.motifs);
      if (data.artisans?.length) setArtisans(data.artisans);
      if (data.studentProfiles?.length) setStudentProfiles(data.studentProfiles);
      if (data.products?.length) setProducts(data.products);
      if (data.reviews) setReviews(data.reviews);
      if (data.passports?.length) setPassports(data.passports);
      if (data.craftLoopProjects) setCraftLoopProjects(data.craftLoopProjects);
      if (data.teamMembers?.length) setTeamMembers(data.teamMembers);
    } catch {
      // Retain seeded catalog on transient error
    }
  }, [apiFetch]);

  const refreshNotifications = useCallback(
    async (activeToken?: string | null) => {
      const useToken = activeToken !== undefined ? activeToken : token;
      if (!useToken) return;
      try {
        const data = await apiFetch<{ notifications: AppNotification[] }>('/api/notifications', {}, useToken);
        setNotifications(data.notifications || []);
      } catch {
        // Ignore transient notification fetch error
      }
    },
    [apiFetch, token]
  );

  const markNotificationRead = useCallback(
    async (id: string) => {
      if (!token) return;
      try {
        await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
        setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      } catch {
        // Ignore
      }
    },
    [apiFetch, token]
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!token) return;
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // Ignore
    }
  }, [apiFetch, token]);

  const refreshBuyerData = useCallback(
    async (activeToken?: string | null) => {
      const useToken = activeToken !== undefined ? activeToken : token;
      if (!useToken) return;
      try {
        const data = await apiFetch<{
          orders: Order[];
          customizations: CustomizationConfig[];
          wishlist: string[];
          complaints: Complaint[];
          customizationRequests?: ArtisanCustomizationRequest[];
          supportTickets?: SupportTicket[];
          notifications?: AppNotification[];
        }>('/api/buyer/data', {}, useToken);
        setMyOrders(data.orders || []);
        setSavedCustomizations(data.customizations || []);
        setWishlist(data.wishlist || []);
        setMyComplaints(data.complaints || []);
        setMyCustomizationRequests(data.customizationRequests || []);
        setMySupportTickets(data.supportTickets || []);
        if (data.notifications) setNotifications(data.notifications);
      } catch {
        // Ignore if not loaded
      }
    },
    [apiFetch, token]
  );

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  const hydrateSessionFromFirebaseUser = useCallback(
    async (fbUser: FirebaseUser): Promise<AuthUser> => {
      const idToken = await fbUser.getIdToken();
      const data = await apiFetch<{
        user: AuthUser;
        token: string;
        artisanProfile?: ArtisanProfile;
        studentProfile?: StudentCreatorProfile;
      }>(
        '/api/auth/firebase-session',
        {
          method: 'POST',
          body: JSON.stringify({ idToken }),
        },
        null
      );

      setUser(data.user);
      setToken(data.token);
      setAuthError(null);

      if (data.artisanProfile) {
        const artisanProfile = data.artisanProfile;
        setArtisans((prev) => [artisanProfile, ...prev.filter((a) => a.id !== artisanProfile.id)]);
      }
      if (data.studentProfile) {
        const studentProfile = data.studentProfile;
        setStudentProfiles((prev) => [studentProfile, ...prev.filter((p) => p.id !== studentProfile.id)]);
      }

      await refreshBuyerData(data.token);
      return data.user;
    },
    [apiFetch, refreshBuyerData]
  );

  const hydrateSessionFromSupabaseAccessToken = useCallback(
    async (accessToken: string): Promise<AuthUser> => {
      const data = await apiFetch<{
        user: AuthUser;
        token: string;
        artisanProfile?: ArtisanProfile;
        studentProfile?: StudentCreatorProfile;
        schemaMissing?: boolean;
      }>(
        '/api/auth/supabase-session',
        {
          method: 'POST',
          body: JSON.stringify({ accessToken }),
        },
        null
      );

      setUser(data.user);
      setToken(data.token);
      setAuthError(null);

      if (data.artisanProfile) {
        const artisanProfile = data.artisanProfile;
        setArtisans((prev) => [artisanProfile, ...prev.filter((a) => a.id !== artisanProfile.id)]);
      }
      if (data.studentProfile) {
        const studentProfile = data.studentProfile;
        setStudentProfiles((prev) => [studentProfile, ...prev.filter((p) => p.id !== studentProfile.id)]);
      }

      await refreshBuyerData(data.token);
      if (data.schemaMissing) {
        showToast(
          'Connected to Supabase Auth. Run supabase/migrations/001_rupantara_schema.sql in Supabase SQL Editor to enable full table persistence.',
          'info'
        );
      }
      return data.user;
    },
    [apiFetch, refreshBuyerData, showToast]
  );

  // Permanent session restoration across page refreshes, browser closes, and returning on later days
  useEffect(() => {
    let active = true;

    if (isSupabaseConfigured) {
      const unsubscribe = subscribeToSupabaseAuth((session) => {
        void (async () => {
          if (manualAuthInProgressRef.current) return;
          if (!session || !session.user) {
            if (!active) return;
            setUser(null);
            setToken(null);
            setMyOrders([]);
            setMyComplaints([]);
            setMyCustomizationRequests([]);
            setMySupportTickets([]);
            setNotifications([]);
            setAuthReady(true);
            return;
          }

          try {
            const ensured = await ensureSupabaseProfile(session.user).catch(() => ({
              profile: null,
              wasRecovered: false,
            }));
            if (ensured.profile?.account_status === 'SUSPENDED') {
              await signOutSupabase();
              if (!active) return;
              setUser(null);
              setToken(null);
              setAuthError('This account has been suspended by an administrator. Please contact support.');
              setAuthReady(true);
              return;
            }
            await hydrateSessionFromSupabaseAccessToken(session.access_token);
          } catch (err) {
            if (!active) return;
            const msg = err instanceof Error ? err.message : 'Unable to restore your Supabase session.';
            setAuthError(msg);
          } finally {
            if (active) setAuthReady(true);
          }
        })();
      });

      return () => {
        active = false;
        unsubscribe();
      };
    }

    const unsubscribe = subscribeToAuthState((fbUser) => {
      void (async () => {
        if (manualAuthInProgressRef.current) {
          return;
        }
        if (!fbUser) {
          if (!active) return;
          setUser(null);
          setToken(null);
          setMyOrders([]);
          setMyComplaints([]);
          setMyCustomizationRequests([]);
          setMySupportTickets([]);
          setNotifications([]);
          setAuthReady(true);
          return;
        }

        try {
          const { profile } = await ensureUserProfileInFirestore(fbUser);
          if (profile.accountStatus === 'SUSPENDED') {
            await signOutFirebase();
            if (!active) return;
            setUser(null);
            setToken(null);
            setAuthError('This account has been suspended by an administrator. Please contact support.');
            setAuthReady(true);
            return;
          }
          await hydrateSessionFromFirebaseUser(fbUser);
        } catch (err) {
          if (!active) return;
          const msg = err instanceof Error ? err.message : 'Unable to restore your account session.';
          setAuthError(msg);
          if (msg.toLowerCase().includes('suspended')) {
            await signOutFirebase();
            setUser(null);
            setToken(null);
          }
        } finally {
          if (active) {
            setAuthReady(true);
          }
        }
      })();
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [hydrateSessionFromFirebaseUser, hydrateSessionFromSupabaseAccessToken]);

  const loginWithCredentials = useCallback(
    async (identifier: string, password: string) => {
      setAuthLoading(true);
      setAuthError(null);
      manualAuthInProgressRef.current = true;
      try {
        if (isSupabaseConfigured) {
          const { session, wasRecovered } = await signInWithEmailSupabase(identifier, password);
          const authedUser = await hydrateSessionFromSupabaseAccessToken(session.access_token);
          setAuthReady(true);
          showToast(
            wasRecovered
              ? `Welcome back, ${authedUser.fullName}. Your profile was synced with Supabase.`
              : `Welcome back, ${authedUser.fullName}.`
          );
          return authedUser;
        }
        const { fbUser, wasRecovered } = await signInWithEmailFirebase(identifier, password);
        const authedUser = await hydrateSessionFromFirebaseUser(fbUser);
        setAuthReady(true);
        showToast(
          wasRecovered
            ? `Welcome back, ${authedUser.fullName}. Your profile was restored from Firebase.`
            : `Welcome back, ${authedUser.fullName}.`
        );
        return authedUser;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to sign in.';
        setAuthError(message);
        throw err;
      } finally {
        manualAuthInProgressRef.current = false;
        setAuthLoading(false);
      }
    },
    [hydrateSessionFromFirebaseUser, hydrateSessionFromSupabaseAccessToken, showToast]
  );

  const registerBuyer = useCallback(
    async (payload: { fullName: string; email: string; phone: string; password: string }) => {
      setAuthLoading(true);
      setAuthError(null);
      manualAuthInProgressRef.current = true;
      try {
        if (isSupabaseConfigured) {
          const res = await registerBuyerWithSupabase(payload);
          if (res.needsEmailConfirmation || !res.session) {
            throw new Error(
              'Account created in Supabase! Please confirm your email from your inbox, then sign in.'
            );
          }
          const authedUser = await hydrateSessionFromSupabaseAccessToken(res.session.access_token);
          setAuthReady(true);
          showToast(`Permanent account created for ${authedUser.fullName}.`);
          return authedUser;
        }
        const { fbUser } = await registerBuyerWithFirebase(payload);
        const authedUser = await hydrateSessionFromFirebaseUser(fbUser);
        setAuthReady(true);
        showToast(`Permanent account created for ${authedUser.fullName}.`);
        return authedUser;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Registration failed.';
        setAuthError(message);
        throw err;
      } finally {
        manualAuthInProgressRef.current = false;
        setAuthLoading(false);
      }
    },
    [hydrateSessionFromFirebaseUser, hydrateSessionFromSupabaseAccessToken, showToast]
  );

  const registerStudent = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      phone: string;
      password: string;
      college: string;
      department?: string;
      yearOfStudy?: string;
      craftFocus?: string;
      bio?: string;
      story?: string;
    }) => {
      setAuthLoading(true);
      setAuthError(null);
      manualAuthInProgressRef.current = true;
      try {
        if (isSupabaseConfigured) {
          const res = await registerStudentWithSupabase(payload);
          if (res.needsEmailConfirmation || !res.session) {
            throw new Error(
              'Student creator account registered in Supabase! Please verify your email from your inbox, then sign in.'
            );
          }
          const authedUser = await hydrateSessionFromSupabaseAccessToken(res.session.access_token);
          setAuthReady(true);
          showToast(
            `Welcome to Rupantara Campus Collective, ${authedUser.fullName}! 0% commission active.`
          );
          return authedUser;
        }
        const { fbUser } = await registerStudentWithFirebase(payload);
        const authedUser = await hydrateSessionFromFirebaseUser(fbUser);
        setAuthReady(true);
        showToast(
          `Welcome to Rupantara Campus Collective, ${authedUser.fullName}! 0% commission active.`
        );
        return authedUser;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Student registration failed.';
        setAuthError(message);
        throw err;
      } finally {
        manualAuthInProgressRef.current = false;
        setAuthLoading(false);
      }
    },
    [hydrateSessionFromFirebaseUser, hydrateSessionFromSupabaseAccessToken, showToast]
  );

  const loginWithGoogle = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    manualAuthInProgressRef.current = true;
    try {
      if (isSupabaseConfigured) {
        await signInWithGoogleSupabase();
        // OAuth redirects back to /login and restores via onAuthStateChange
        return user as AuthUser;
      }
      const { fbUser } = await signInWithGoogleFirebase();
      const authedUser = await hydrateSessionFromFirebaseUser(fbUser);
      setAuthReady(true);
      showToast(`Signed in with Google as ${authedUser.fullName}.`);
      return authedUser;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google Sign-In did not complete.';
      setAuthError(message);
      throw err;
    } finally {
      manualAuthInProgressRef.current = false;
      setAuthLoading(false);
    }
  }, [hydrateSessionFromFirebaseUser, showToast, user]);

  const resetPassword = useCallback(
    async (email: string) => {
      setAuthLoading(true);
      try {
        if (isSupabaseConfigured) {
          await sendSupabasePasswordReset(email);
        } else {
          await sendFirebasePasswordReset(email);
        }
        showToast(`Password reset email sent to ${email.trim().toLowerCase()}. Check your inbox.`);
      } finally {
        setAuthLoading(false);
      }
    },
    [showToast]
  );

  const getFirebaseIdToken = useCallback(async (): Promise<string | null> => {
    const current = auth.currentUser;
    if (!current) return null;
    try {
      return await current.getIdToken();
    } catch {
      return null;
    }
  }, []);

  const logout = useCallback(async () => {
    manualAuthInProgressRef.current = true;
    try {
      await Promise.all([signOutSupabase(), signOutFirebase()]);
    } finally {
      manualAuthInProgressRef.current = false;
    }
    setUser(null);
    setToken(null);
    setAuthError(null);
    setMyOrders([]);
    setMyComplaints([]);
    setMyCustomizationRequests([]);
    setMySupportTickets([]);
    setNotifications([]);
    setWishlist([]);
    setSavedCustomizations([]);
    showToast('You have been logged out.', 'info');
  }, [showToast]);

  const updateUserProfile = useCallback(
    async (payload: { fullName: string; phone: string; district: string }) => {
      if (isSupabaseConfigured && user) {
        await updateSupabaseProfile(user.id, payload);
      } else if (auth.currentUser && user) {
        await updateUserProfileInFirestore(user.id, payload);
      }
      const data = await apiFetch<{ user: AuthUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setUser(data.user);
      showToast('Profile details saved permanently.');
    },
    [apiFetch, showToast, user]
  );

  const addToCart = useCallback(
    (item: Omit<CartItem, 'cartItemId'>) => {
      setCart((prev) => {
        const keyMatch = prev.find(
          (c) =>
            c.productId === item.productId &&
            c.selectedColor === item.selectedColor &&
            c.selectedSize === item.selectedSize &&
            !c.customization &&
            !item.customization
        );
        if (keyMatch) {
          return prev.map((c) =>
            c.cartItemId === keyMatch.cartItemId ? { ...c, quantity: c.quantity + item.quantity } : c
          );
        }
        return [
          ...prev,
          {
            ...item,
            cartItemId: `ci-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          },
        ];
      });
      showToast(`${item.name} added to your bag.`);
    },
    [showToast]
  );

  const removeFromCart = useCallback((cartItemId: string) => {
    setCart((prev) => prev.filter((c) => c.cartItemId !== cartItemId));
  }, []);

  const updateCartQuantity = useCallback((cartItemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.cartItemId === cartItemId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const toggleWishlist = useCallback(
    async (productId: string) => {
      if (token) {
        const data = await apiFetch<{ wishlist: string[] }>('/api/buyer/wishlist/toggle', {
          method: 'POST',
          body: JSON.stringify({ productId }),
        });
        setWishlist(data.wishlist);
        showToast(data.wishlist.includes(productId) ? 'Saved to wishlist.' : 'Removed from wishlist.', 'info');
      } else {
        setWishlist((prev) => {
          const exists = prev.includes(productId);
          showToast(exists ? 'Removed from wishlist.' : 'Saved to wishlist.', 'info');
          return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
        });
      }
    },
    [apiFetch, showToast, token]
  );

  const saveCustomization = useCallback(
    async (config: CustomizationConfig): Promise<CustomizationConfig> => {
      if (token) {
        const data = await apiFetch<{
          customization: CustomizationConfig;
          customizations: CustomizationConfig[];
        }>('/api/buyer/customizations', {
          method: 'POST',
          body: JSON.stringify(config),
        });
        setSavedCustomizations(data.customizations);
        if (isSupabaseConfigured && user) {
          void syncCustomizationDesignToSupabase(data.customization, user.fullName, user.email);
        } else {
          void syncCustomizationToFirestore(data.customization).catch(() => {});
        }
        showToast('Customization design saved to your studio library.');
        return data.customization;
      }
      const localSaved: CustomizationConfig = {
        ...config,
        id: config.id || `cust-local-${Date.now()}`,
        createdAt: config.createdAt || new Date().toISOString(),
      };
      setSavedCustomizations((prev) => {
        const exists = prev.some((c) => c.id === localSaved.id);
        return exists ? prev.map((c) => (c.id === localSaved.id ? localSaved : c)) : [localSaved, ...prev];
      });
      showToast('Design saved locally. Sign in to sync with your account.', 'info');
      return localSaved;
    },
    [apiFetch, showToast, token]
  );

  const deleteCustomization = useCallback(
    async (id: string) => {
      if (token) {
        const data = await apiFetch<{ customizations: CustomizationConfig[] }>(
          `/api/buyer/customizations/${id}`,
          { method: 'DELETE' }
        );
        setSavedCustomizations(data.customizations);
      } else {
        setSavedCustomizations((prev) => prev.filter((c) => c.id !== id));
      }
      showToast('Saved design removed.', 'info');
    },
    [apiFetch, showToast, token]
  );

  const submitCustomizationRequest = useCallback(
    async (payload: {
      productId?: string;
      artisanId?: string;
      productType: CustomizationConfig['productType'];
      productCategory?: string;
      designTitle: string;
      craftInspiration: string;
      designDescription: string;
      materialPreferences?: string;
      colorPreferences?: string;
      sizeSpecifications?: string;
      referenceImageUrl?: string;
      imagePreference?: CustomizationConfig['imagePreference'];
      generatedImageUrl?: string;
      estimatedPrice?: number;
      requestedBudget?: number;
      preferredCompletionDate?: string;
      buyerName?: string;
      buyerEmail?: string;
      buyerNotes?: string;
      passportRequested?: boolean;
    }): Promise<ArtisanCustomizationRequest> => {
      const data = await apiFetch<{ request: ArtisanCustomizationRequest }>(
        '/api/customization-requests',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      setMyCustomizationRequests((prev) => [data.request, ...prev]);
      if (isSupabaseConfigured) {
        void syncCustomizationRequestToSupabase(data.request);
      }
      showToast(`Customization request ${data.request.requestNumber} sent to ${data.request.artisanName}.`);
      return data.request;
    },
    [apiFetch, showToast]
  );

  const attachDesignToProduct = useCallback((productId: string, config: CustomizationConfig) => {
    setAttachedProductDesigns((prev) => ({ ...prev, [productId]: config }));
  }, []);

  const clearAttachedDesign = useCallback((productId: string) => {
    setAttachedProductDesigns((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  }, []);

  const placeOrder = useCallback(
    async (payload: {
      shippingAddress: Order['shippingAddress'];
      paymentMethod: Order['paymentMethod'];
    }): Promise<Order> => {
      if (!token) {
        throw new Error('Please sign in to complete your demonstration checkout.');
      }
      const data = await apiFetch<{ order: Order }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: cart,
          shippingAddress: payload.shippingAddress,
          paymentMethod: payload.paymentMethod,
        }),
      });
      setLastOrder(data.order);
      setMyOrders((prev) => [data.order, ...prev]);
      clearCart();
      if (isSupabaseConfigured) {
        void syncOrderToSupabase(data.order);
      } else {
        void syncOrderToFirestore(data.order).catch(() => {});
      }
      void refreshCatalog();
      showToast(`Demonstration order ${data.order.orderNumber} confirmed!`);
      return data.order;
    },
    [apiFetch, cart, clearCart, refreshCatalog, showToast, token]
  );

  const submitReview = useCallback(
    async (productId: string, rating: number, comment: string) => {
      const data = await apiFetch<{ review: Review }>('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({ productId, rating, comment }),
      });
      setReviews((prev) => [data.review, ...prev]);
      void refreshCatalog();
      showToast('Thank you for sharing your review.');
    },
    [apiFetch, refreshCatalog, showToast]
  );

  const submitComplaint = useCallback(
    async (subject: string, message: string) => {
      const data = await apiFetch<{ complaint: Complaint }>('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({ subject, message }),
      });
      setMyComplaints((prev) => [data.complaint, ...prev]);
      showToast('Support ticket submitted to the RUPANTARA team.');
    },
    [apiFetch, showToast]
  );

  const addPassport = useCallback(
    async (passport: CraftPassport): Promise<CraftPassport> => {
      const data = await apiFetch<{ passport: CraftPassport; passports: CraftPassport[] }>(
        '/api/passports',
        {
          method: 'POST',
          body: JSON.stringify(passport),
        }
      );
      if (data.passports?.length) {
        setPassports(data.passports);
      }
      return data.passport;
    },
    [apiFetch]
  );

  const recordRecentlyViewed = useCallback((productId: string) => {
    setRecentlyViewed((prev) => [productId, ...prev.filter((id) => id !== productId)].slice(0, 6));
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        token,
        authLoading,
        authReady,
        authError,
        crafts,
        motifs,
        artisans,
        studentProfiles,
        products,
        reviews,
        passports,
        craftLoopProjects,
        teamMembers,
        notifications,
        unreadNotificationCount,
        mySupportTickets,
        cart,
        cartCount,
        wishlist,
        savedCustomizations,
        myCustomizationRequests,
        attachedProductDesigns,
        studioHandoff,
        myOrders,
        myComplaints,
        recentlyViewed,
        lastOrder,
        toasts,
        showToast,
        dismissToast,
        refreshCatalog,
        refreshBuyerData,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        loginWithCredentials,
        registerBuyer,
        registerStudent,
        loginWithGoogle,
        resetPassword,
        getFirebaseIdToken,
        logout,
        updateUserProfile,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        clearCart,
        toggleWishlist,
        saveCustomization,
        deleteCustomization,
        submitCustomizationRequest,
        attachDesignToProduct,
        clearAttachedDesign,
        setStudioHandoff,
        saathiMessages,
        setSaathiMessages,
        resetSaathiChat,
        placeOrder,
        submitReview,
        submitComplaint,
        addPassport,
        recordRecentlyViewed,
        apiFetch,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
