import { initializeApp, getApps } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AccountStatus,
  CustomizationConfig,
  Order,
  UserRole,
} from '../types';

export const ROOT_ADMIN_EMAIL = 'tamannakalia745@gmail.com';
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Ensure persistent local authentication across refreshes, browser closes, and returning on later days
const persistenceReadyPromise = setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('Firebase browserLocalPersistence setup fallback:', err);
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface FirestoreUserProfile {
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  district?: string;
  role: UserRole;
  artisanId?: string;
  studentCreatorId?: string;
  studioName?: string;
  craftId?: string;
  village?: string;
  accountStatus: AccountStatus;
  authProvider: 'password' | 'google' | 'credentials';
  createdAt: string;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const message = error instanceof Error ? error.message : String(error || '');

  if (code === 'auth/email-already-in-use' || message.includes('EMAIL_EXISTS')) {
    return 'An account with this email already exists. Please sign in instead or reset your password.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    message.includes('INVALID_LOGIN_CREDENTIALS')
  ) {
    return 'Invalid email or password. Please check your credentials and try again.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/weak-password') {
    return 'Password is too weak. Please choose at least 6 characters.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts detected. Please wait a few minutes before trying again.';
  }
  if (code === 'auth/user-disabled') {
    return 'This account has been disabled. Please contact RUPANTARA support.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Unable to reach Firebase Authentication. Please check your internet connection and retry.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google Sign-In was cancelled before completing.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Your browser blocked the Google Sign-In popup. Please allow popups for this site and retry.';
  }
  if (
    code === 'auth/operation-not-allowed' ||
    message.includes('PASSWORD_LOGIN_DISABLED') ||
    message.includes('OPERATION_NOT_ALLOWED')
  ) {
    return `Email/Password sign-in is not enabled yet in Firebase Console for project ${FIREBASE_PROJECT_ID}. Please enable Email/Password under Authentication → Sign-in method, or sign in with Google.`;
  }
  return message || 'Authentication failed. Please try again.';
}

function sanitizeFirestoreId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function parseTimestamp(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate?: unknown }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    return val;
  }
  return new Date().toISOString();
}

function parseFirestoreUserDoc(uid: string, data: Record<string, unknown>): FirestoreUserProfile {
  const rawRole = String(data.role || 'BUYER').toUpperCase();
  const role: UserRole =
    rawRole === 'ADMIN' || rawRole === 'ARTISAN' || rawRole === 'STUDENT' || rawRole === 'BUYER'
      ? (rawRole as UserRole)
      : 'BUYER';
  const accountStatus: AccountStatus =
    data.accountStatus === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
  const authProvider =
    data.authProvider === 'google' || data.authProvider === 'password'
      ? data.authProvider
      : 'password';

  return {
    uid: typeof data.uid === 'string' && data.uid ? data.uid : uid,
    fullName: typeof data.fullName === 'string' && data.fullName.trim() ? data.fullName.trim() : 'RUPANTARA Member',
    email: typeof data.email === 'string' ? data.email.trim().toLowerCase() : '',
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    district: typeof data.district === 'string' ? data.district : 'Mayurbhanj, Odisha',
    role,
    artisanId: typeof data.artisanId === 'string' ? data.artisanId : undefined,
    studentCreatorId: typeof data.studentCreatorId === 'string' ? data.studentCreatorId : undefined,
    studioName: typeof data.studioName === 'string' ? data.studioName : undefined,
    craftId: typeof data.craftId === 'string' ? data.craftId : undefined,
    village: typeof data.village === 'string' ? data.village : undefined,
    accountStatus,
    authProvider,
    createdAt: parseTimestamp(data.createdAt),
  };
}

let connectionTested = false;
export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

void testFirestoreConnection();

export function subscribeToAuthState(callback: (fbUser: FirebaseUser | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function getUserProfileFromFirestore(uid: string): Promise<FirestoreUserProfile | null> {
  const current = auth.currentUser;
  if (!current) return null;
  try {
    await current.getIdToken();
  } catch {
    return null;
  }
  if (!auth.currentUser) return null;

  const safeId = sanitizeFirestoreId(uid);
  const userDocRef = doc(db, 'users', safeId);
  try {
    const snap = await getDocFromServer(userDocRef);
    if (!snap.exists()) return null;
    return parseFirestoreUserDoc(safeId, snap.data() as Record<string, unknown>);
  } catch {
    if (!auth.currentUser) return null;
    // Fallback to cached getDoc if temporarily offline or server lookup retries
    try {
      const cachedSnap = await getDoc(userDocRef);
      if (!cachedSnap.exists()) return null;
      return parseFirestoreUserDoc(safeId, cachedSnap.data() as Record<string, unknown>);
    } catch (err) {
      if (!auth.currentUser) return null;
      handleFirestoreError(err, OperationType.GET, `users/${safeId}`);
    }
  }
}

export async function ensureUserProfileInFirestore(
  fbUser: FirebaseUser,
  defaults?: {
    fullName?: string;
    phone?: string;
    district?: string;
    role?: 'BUYER' | 'STUDENT';
    studentCreatorId?: string;
    authProvider?: 'password' | 'google';
  }
): Promise<{ profile: FirestoreUserProfile | null; wasRecovered: boolean }> {
  if (!auth.currentUser || auth.currentUser.uid !== fbUser.uid) {
    return { profile: null, wasRecovered: false };
  }
  try {
    await fbUser.getIdToken();
  } catch {
    await signOut(auth).catch(() => undefined);
    return { profile: null, wasRecovered: false };
  }
  if (!auth.currentUser || auth.currentUser.uid !== fbUser.uid) {
    return { profile: null, wasRecovered: false };
  }

  const safeId = sanitizeFirestoreId(fbUser.uid);
  const existingProfile = await getUserProfileFromFirestore(safeId);
  if (existingProfile) {
    return { profile: existingProfile, wasRecovered: false };
  }
  if (!auth.currentUser || auth.currentUser.uid !== fbUser.uid) {
    return { profile: null, wasRecovered: false };
  }

  const normalizedEmail = (fbUser.email || '').trim().toLowerCase().slice(0, 160);
  const isRootAdmin = Boolean(fbUser.emailVerified && normalizedEmail === ROOT_ADMIN_EMAIL);
  const assignedRole: UserRole = isRootAdmin
    ? 'ADMIN'
    : defaults?.role === 'STUDENT'
      ? 'STUDENT'
      : 'BUYER';
  const fullName = (
    defaults?.fullName ||
    fbUser.displayName ||
    normalizedEmail.split('@')[0] ||
    'RUPANTARA Member'
  )
    .trim()
    .slice(0, 120);
  const authProvider: 'password' | 'google' =
    defaults?.authProvider ||
    (fbUser.providerData?.some((p) => p.providerId === 'google.com') ? 'google' : 'password');

  const docPayload: Record<string, unknown> = {
    uid: safeId,
    fullName,
    email: normalizedEmail,
    district: (defaults?.district || 'Mayurbhanj, Odisha').trim().slice(0, 80),
    role: assignedRole,
    accountStatus: 'ACTIVE',
    authProvider,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (defaults?.phone && defaults.phone.trim()) {
    docPayload.phone = defaults.phone.trim().slice(0, 24);
  }
  if (defaults?.studentCreatorId && assignedRole === 'STUDENT') {
    docPayload.studentCreatorId = sanitizeFirestoreId(defaults.studentCreatorId);
  }

  const path = `users/${safeId}`;
  try {
    await setDoc(doc(db, 'users', safeId), docPayload);
  } catch (error) {
    if (!auth.currentUser) {
      return { profile: null, wasRecovered: false };
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    profile: {
      uid: safeId,
      fullName,
      email: normalizedEmail,
      phone: typeof docPayload.phone === 'string' ? docPayload.phone : undefined,
      district: String(docPayload.district),
      role: assignedRole,
      studentCreatorId:
        typeof docPayload.studentCreatorId === 'string' ? docPayload.studentCreatorId : undefined,
      accountStatus: 'ACTIVE',
      authProvider,
      createdAt: new Date().toISOString(),
    },
    wasRecovered: true,
  };
}

export async function registerBuyerWithFirebase(payload: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}): Promise<{ fbUser: FirebaseUser; profile: FirestoreUserProfile }> {
  await persistenceReadyPromise;
  const fullName = payload.fullName.trim().slice(0, 120);
  const email = payload.email.trim().toLowerCase().slice(0, 160);
  const phone = payload.phone.trim().slice(0, 24);

  if (fullName.length < 2) {
    throw new Error('Please enter your full name.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Please enter a valid email address.');
  }
  if (payload.password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  try {
    const credential = await createUserWithEmailAndPassword(auth, email, payload.password);
    const fbUser = credential.user;
    await updateProfile(fbUser, { displayName: fullName }).catch(() => undefined);

    const { profile } = await ensureUserProfileInFirestore(fbUser, {
      fullName,
      phone,
      district: 'Mayurbhanj, Odisha',
      role: 'BUYER',
      authProvider: 'password',
    });
    if (!profile) {
      throw new Error('Could not initialize your account profile. Please try again.');
    }
    return { fbUser, profile };
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function registerStudentWithFirebase(payload: {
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
}): Promise<{ fbUser: FirebaseUser; profile: FirestoreUserProfile; studentCreatorId: string }> {
  await persistenceReadyPromise;
  const fullName = payload.fullName.trim().slice(0, 120);
  const email = payload.email.trim().toLowerCase().slice(0, 160);
  const phone = payload.phone.trim().slice(0, 24);
  const college = payload.college.trim().slice(0, 140);

  if (fullName.length < 2) throw new Error('Please enter your full name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');
  if (payload.password.length < 6) throw new Error('Password must be at least 6 characters.');
  if (college.length < 2) throw new Error('Please enter your college or university name.');

  try {
    const credential = await createUserWithEmailAndPassword(auth, email, payload.password);
    const fbUser = credential.user;
    await updateProfile(fbUser, { displayName: fullName }).catch(() => undefined);

    const safeUid = sanitizeFirestoreId(fbUser.uid);
    const studentCreatorId = sanitizeFirestoreId(`stu-${safeUid.slice(0, 14)}`);

    const { profile } = await ensureUserProfileInFirestore(fbUser, {
      fullName,
      phone,
      district: 'Mayurbhanj',
      role: 'STUDENT',
      studentCreatorId,
      authProvider: 'password',
    });
    if (!profile) {
      throw new Error('Could not initialize your student profile. Please try again.');
    }

    // Save public student creator showcase profile in Cloud Firestore (no private email/phone PII)
    const studentDoc: Record<string, unknown> = {
      studentId: studentCreatorId,
      uid: safeUid,
      fullName,
      college,
      department: (payload.department || 'Campus Creative Collective').trim().slice(0, 120),
      yearOfStudy: (payload.yearOfStudy || '2nd Year').trim().slice(0, 40),
      district: 'Mayurbhanj',
      craftFocus: (payload.craftFocus || 'Handmade Campus Craft').trim().slice(0, 140),
      bio: (
        payload.bio ||
        `Student maker from ${college} crafting original handmade creations in Mayurbhanj.`
      )
        .trim()
        .slice(0, 800),
      story: (
        payload.story ||
        `Creating small-batch handmade goods while studying at ${college}, retaining 100% of every sale through Rupantara’s 0% commission Campus Collective.`
      )
        .trim()
        .slice(0, 1200),
      accountStatus: 'ACTIVE',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'student_profiles', studentCreatorId), studentDoc);

    return { fbUser, profile, studentCreatorId };
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function signInWithEmailFirebase(
  email: string,
  password: string
): Promise<{ fbUser: FirebaseUser; profile: FirestoreUserProfile; wasRecovered: boolean }> {
  await persistenceReadyPromise;
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) {
    throw new Error('Please enter your email address and password.');
  }

  try {
    const credential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
    const fbUser = credential.user;
    const { profile, wasRecovered } = await ensureUserProfileInFirestore(fbUser, {
      authProvider: 'password',
    });
    if (!profile) {
      throw new Error('Your session expired while signing in. Please try again.');
    }
    if (profile.accountStatus === 'SUSPENDED') {
      await signOut(auth).catch(() => undefined);
      throw new Error('This account has been suspended by an administrator. Please contact support.');
    }
    return { fbUser, profile, wasRecovered };
  } catch (err) {
    if (err instanceof Error && err.message.includes('suspended')) {
      throw err;
    }
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function signInWithGoogleFirebase(): Promise<{
  fbUser: FirebaseUser;
  profile: FirestoreUserProfile;
  wasRecovered: boolean;
}> {
  await persistenceReadyPromise;
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const fbUser = result.user;
    const { profile, wasRecovered } = await ensureUserProfileInFirestore(fbUser, {
      authProvider: 'google',
    });
    if (!profile) {
      throw new Error('Your Google session could not be verified. Please try again.');
    }
    if (profile.accountStatus === 'SUSPENDED') {
      await signOut(auth).catch(() => undefined);
      throw new Error('This account has been suspended by an administrator. Please contact support.');
    }
    return { fbUser, profile, wasRecovered };
  } catch (err) {
    if (err instanceof Error && err.message.includes('suspended')) {
      throw err;
    }
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function sendFirebasePasswordReset(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new Error('Please enter a valid registered email address.');
  }
  try {
    await sendPasswordResetEmail(auth, normalized);
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function signOutFirebase() {
  try {
    await signOut(auth);
  } catch {
    // Ignore if already signed out
  }
}

export async function updateUserProfileInFirestore(
  uid: string,
  payload: { fullName: string; phone: string; district: string }
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || fbUser.uid !== uid) return;
  const safeId = sanitizeFirestoreId(uid);
  const path = `users/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', safeId), {
      fullName: payload.fullName.trim().slice(0, 120),
      phone: payload.phone.trim().slice(0, 24),
      district: payload.district.trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (!auth.currentUser) return;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function writeAdminProvisionedArtisanToFirestore(payload: {
  uid: string;
  artisanId: string;
  name: string;
  studioName: string;
  email: string;
  phone?: string;
  district: string;
  village?: string;
  craftId: string;
  craftSpecialty: string;
  bio?: string;
  image?: string;
  experienceYears?: number;
  verified: boolean;
}): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!fbUser) return false;

  const safeUid = sanitizeFirestoreId(payload.uid);
  const safeArtisanId = sanitizeFirestoreId(payload.artisanId);
  const safeCraftId = sanitizeFirestoreId(payload.craftId || 'sabai-grass');

  const userDoc: Record<string, unknown> = {
    uid: safeUid,
    fullName: payload.name.trim().slice(0, 120),
    email: payload.email.trim().toLowerCase().slice(0, 160),
    role: 'ARTISAN',
    district: (payload.district || 'Mayurbhanj').trim().slice(0, 80),
    artisanId: safeArtisanId,
    studioName: payload.studioName.trim().slice(0, 140),
    craftId: safeCraftId,
    accountStatus: 'ACTIVE',
    authProvider: 'password',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (payload.phone && payload.phone.trim()) {
    userDoc.phone = payload.phone.trim().slice(0, 24);
  }
  if (payload.village && payload.village.trim()) {
    userDoc.village = payload.village.trim().slice(0, 80);
  }

  // Public artisan discovery profile (private email/phone remain isolated strictly in users/{uid})
  const artisanDoc: Record<string, unknown> = {
    artisanId: safeArtisanId,
    uid: safeUid,
    name: payload.name.trim().slice(0, 120),
    studioName: payload.studioName.trim().slice(0, 140),
    craftId: safeCraftId,
    craftSpecialty: (payload.craftSpecialty || 'Sabai Grass Craft').trim().slice(0, 100),
    district: (payload.district || 'Mayurbhanj').trim().slice(0, 80),
    village: (payload.village || `${payload.district || 'Mayurbhanj'} Craft Cluster`).trim().slice(0, 80),
    experienceYears: Math.max(0, Math.min(100, Math.round(Number(payload.experienceYears) || 8))),
    bio: (payload.bio || `Registered artisan studio specializing in ${payload.craftSpecialty}.`)
      .trim()
      .slice(0, 1500),
    verified: Boolean(payload.verified),
    isDemo: false,
    accountStatus: 'ACTIVE',
    availabilityStatus: 'Available',
    typicalTurnaroundDays: 10,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (payload.image && payload.image.length <= 500) {
    artisanDoc.image = payload.image;
  }

  try {
    await setDoc(doc(db, 'users', safeUid), userDoc);
    await setDoc(doc(db, 'artisans', safeArtisanId), artisanDoc);
    return true;
  } catch (err) {
    console.warn('Firestore admin artisan write failed:', err);
    return false;
  }
}

export async function linkArtisanCredentialsInFirestore(payload: {
  uid: string;
  artisanId: string;
  name: string;
  studioName: string;
  email: string;
  phone?: string;
  district: string;
  village?: string;
  craftId: string;
}): Promise<boolean> {
  if (!auth.currentUser) return false;
  const safeUid = sanitizeFirestoreId(payload.uid);
  const safeArtisanId = sanitizeFirestoreId(payload.artisanId);
  const safeCraftId = sanitizeFirestoreId(payload.craftId || 'sabai-grass');

  const userDoc: Record<string, unknown> = {
    uid: safeUid,
    fullName: payload.name.trim().slice(0, 120),
    email: payload.email.trim().toLowerCase().slice(0, 160),
    role: 'ARTISAN',
    district: (payload.district || 'Mayurbhanj').trim().slice(0, 80),
    artisanId: safeArtisanId,
    studioName: payload.studioName.trim().slice(0, 140),
    craftId: safeCraftId,
    accountStatus: 'ACTIVE',
    authProvider: 'password',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (payload.phone && payload.phone.trim()) {
    userDoc.phone = payload.phone.trim().slice(0, 24);
  }
  if (payload.village && payload.village.trim()) {
    userDoc.village = payload.village.trim().slice(0, 80);
  }

  try {
    await setDoc(doc(db, 'users', safeUid), userDoc);
    await updateDoc(doc(db, 'artisans', safeArtisanId), {
      uid: safeUid,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    console.warn('Firestore artisan credential link failed:', err);
    return false;
  }
}

export async function updateAccountStatusInFirestore(
  uid: string,
  accountStatus: AccountStatus,
  artisanId?: string
): Promise<void> {
  if (!auth.currentUser) return;
  const safeUid = sanitizeFirestoreId(uid);
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      accountStatus,
      updatedAt: serverTimestamp(),
    });
    if (artisanId) {
      const safeArtId = sanitizeFirestoreId(artisanId);
      await updateDoc(doc(db, 'artisans', safeArtId), {
        accountStatus,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  } catch (err) {
    console.warn('Firestore status sync skipped:', err);
  }
}

export async function syncOrderToFirestore(order: Order) {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeOrderId = sanitizeFirestoreId(order.id);
  const safeArtisan = sanitizeFirestoreId(order.artisanIds[0] || 'art-sabai-01');
  const path = `orders/${safeOrderId}`;
  try {
    await setDoc(doc(db, 'orders', safeOrderId), {
      orderId: safeOrderId,
      buyerId: fbUser.uid,
      artisanUid: safeArtisan,
      totalAmount: Number(order.totalAmount),
      status: 'Placed',
      shippingCity: (order.shippingAddress.city || 'Bhubaneswar').slice(0, 120),
      itemCount: Math.max(1, Math.min(100, order.items.reduce((sum, i) => sum + i.quantity, 0))),
      isDemoCheckout: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncCustomizationToFirestore(custom: CustomizationConfig) {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = sanitizeFirestoreId(custom.id || `cust-${Date.now()}`);
  const path = `customizations/${safeId}`;
  try {
    await setDoc(doc(db, 'customizations', safeId), {
      customizationId: safeId,
      userId: fbUser.uid,
      productType: custom.productType.slice(0, 80),
      artStyle: custom.artStyle.slice(0, 100),
      colorCombination: custom.colorCombination.slice(0, 100),
      placement: custom.placement.slice(0, 100),
      finalPrice: Number(custom.finalPrice),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchMyFirestoreCustomizations(): Promise<number> {
  const fbUser = auth.currentUser;
  if (!fbUser) return 0;
  const path = 'customizations';
  try {
    const q = query(collection(db, path), where('userId', '==', fbUser.uid));
    const snap = await getDocs(q);
    return snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncArtisanToFirestore(artisan: {
  id: string;
  userId: string;
  name?: string;
  studioName: string;
  craftId?: string;
  craftSpecialty: string;
  district: string;
  village?: string;
  bio?: string;
  image?: string;
  verified: boolean;
  isDemo?: boolean;
}) {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeArtisanId = sanitizeFirestoreId(artisan.id);
  const safeUid = sanitizeFirestoreId(artisan.userId || fbUser.uid);
  const path = `artisans/${safeArtisanId}`;
  try {
    const docData: Record<string, unknown> = {
      artisanId: safeArtisanId,
      uid: safeUid,
      studioName: (artisan.studioName || 'Artisan Studio').slice(0, 140),
      craftSpecialty: (artisan.craftSpecialty || 'Sabai Grass Craft').slice(0, 100),
      district: (artisan.district || 'Mayurbhanj').slice(0, 80),
      bio: (artisan.bio || '').slice(0, 1500),
      verified: Boolean(artisan.verified),
      isDemo: Boolean(artisan.isDemo ?? false),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (artisan.name) docData.name = artisan.name.slice(0, 120);
    if (artisan.craftId) docData.craftId = sanitizeFirestoreId(artisan.craftId);
    if (artisan.village) docData.village = artisan.village.slice(0, 80);
    if (artisan.image && artisan.image.length <= 500) docData.image = artisan.image;
    await setDoc(doc(db, 'artisans', safeArtisanId), docData, { merge: true });
  } catch (err) {
    console.warn('Firestore artisan mirror skipped:', path, err);
  }
}

export async function fetchFirestoreAccountsForAdminSync(): Promise<{
  artisans: Array<Record<string, unknown>>;
  users: Array<Record<string, unknown>>;
  studentProfiles: Array<Record<string, unknown>>;
}> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    return { artisans: [], users: [], studentProfiles: [] };
  }
  const artisans: Array<Record<string, unknown>> = [];
  const users: Array<Record<string, unknown>> = [];
  const studentProfiles: Array<Record<string, unknown>> = [];

  try {
    const artSnap = await getDocs(collection(db, 'artisans'));
    artSnap.forEach((docSnap) => {
      const d = docSnap.data();
      if (d && d.isDemo !== true) {
        artisans.push({
          artisanId: d.artisanId || docSnap.id,
          uid: d.uid,
          name: d.name || d.studioName,
          studioName: d.studioName,
          craftId: d.craftId,
          craftSpecialty: d.craftSpecialty,
          district: d.district,
          village: d.village,
          experienceYears: d.experienceYears,
          bio: d.bio,
          image: d.image,
          verified: d.verified,
          accountStatus: d.accountStatus || 'ACTIVE',
          createdAt: parseTimestamp(d.createdAt),
        });
      }
    });
  } catch (err) {
    console.warn('Firestore artisans read skipped:', err);
  }

  try {
    const stuSnap = await getDocs(collection(db, 'student_profiles'));
    stuSnap.forEach((docSnap) => {
      const d = docSnap.data();
      if (d) {
        studentProfiles.push({
          studentId: d.studentId || docSnap.id,
          uid: d.uid,
          fullName: d.fullName,
          college: d.college,
          department: d.department,
          yearOfStudy: d.yearOfStudy,
          district: d.district,
          craftFocus: d.craftFocus,
          bio: d.bio,
          story: d.story,
          accountStatus: d.accountStatus || 'ACTIVE',
          createdAt: parseTimestamp(d.createdAt),
        });
      }
    });
  } catch (err) {
    console.warn('Firestore student_profiles read skipped:', err);
  }

  if (fbUser.email === ROOT_ADMIN_EMAIL && fbUser.emailVerified) {
    try {
      const userSnap = await getDocs(collection(db, 'users'));
      userSnap.forEach((docSnap) => {
        const d = docSnap.data();
        if (d && typeof d.email === 'string') {
          users.push({
            uid: d.uid || docSnap.id,
            fullName: d.fullName,
            email: d.email,
            phone: d.phone,
            district: d.district,
            role: d.role,
            artisanId: d.artisanId,
            studentCreatorId: d.studentCreatorId,
            studioName: d.studioName,
            craftId: d.craftId,
            village: d.village,
            accountStatus: d.accountStatus || 'ACTIVE',
            authProvider: d.authProvider || 'password',
            createdAt: parseTimestamp(d.createdAt),
          });
        }
      });
    } catch (err) {
      console.warn('Firestore users read skipped:', err);
    }
  }

  return { artisans, users, studentProfiles };
}

export async function syncCraftGalleryToFirestore(craft: {
  id: string;
  name: string;
  district: string;
  craftType: string;
  material?: string;
  summary: string;
  image: string;
  images?: string[];
}) {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = sanitizeFirestoreId(craft.id);
  const imageUrls = (craft.images && craft.images.length > 0 ? craft.images : [craft.image])
    .filter((u): u is string => typeof u === 'string' && u.length > 0 && u.length <= 500)
    .slice(0, 24);
  if (imageUrls.length === 0) return;
  const path = `crafts/${safeId}`;
  try {
    await setDoc(
      doc(db, 'crafts', safeId),
      {
        craftId: safeId,
        name: (craft.name || 'Mayurbhanj Craft').slice(0, 120),
        district: (craft.district || 'Mayurbhanj').slice(0, 80),
        craftType: (craft.craftType || 'Traditional Craft').slice(0, 80),
        material: (craft.material || 'Natural Materials').slice(0, 120),
        summary: (craft.summary || 'Mayurbhanj heritage craft.').slice(0, 2000),
        primaryImageUrl: imageUrls[0],
        imageUrls,
        verifiedHeritage: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Firestore craft gallery mirror skipped:', path, err);
  }
}

export async function syncProductGalleryToFirestore(product: {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  craftId: string;
  artisanId: string;
  district: string;
  stock: number;
  customizable?: boolean;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  featured?: boolean;
  images: string[];
}) {
  const fbUser = auth.currentUser;
  if (!fbUser) return;
  const safeId = sanitizeFirestoreId(product.id);
  const safeCraftId = sanitizeFirestoreId(product.craftId || 'sabai-grass');
  const safeArtisanId = sanitizeFirestoreId(product.artisanId || 'art-sabai-01');
  const imageUrls = (product.images || [])
    .filter((u): u is string => typeof u === 'string' && u.length > 0 && u.length <= 500)
    .slice(0, 24);
  if (imageUrls.length === 0) return;
  const path = `products/${safeId}`;
  try {
    await setDoc(
      doc(db, 'products', safeId),
      {
        productId: safeId,
        title: (product.name || 'Handcrafted Piece').slice(0, 160),
        description: (product.description || '').slice(0, 2500),
        price: Math.max(1, Math.min(500000, Number(product.price) || 100)),
        category: (product.category || 'Sabai Grass Craft').slice(0, 80),
        craftId: safeCraftId,
        artisanId: safeArtisanId,
        artisanUid: sanitizeFirestoreId(fbUser.uid),
        district: (product.district || 'Mayurbhanj').slice(0, 80),
        primaryImageUrl: imageUrls[0],
        imageUrls,
        stock: Math.max(0, Math.min(10000, Math.round(Number(product.stock) || 0))),
        customizable: Boolean(product.customizable),
        approvalStatus: product.approvalStatus || 'APPROVED',
        featured: Boolean(product.featured),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Firestore product gallery mirror skipped:', path, err);
  }
}

export async function deleteProductFromFirestore(productId: string) {
  const fbUser = auth.currentUser;
  if (!fbUser || !productId) return;
  const safeId = sanitizeFirestoreId(productId);
  const path = `products/${safeId}`;
  try {
    await deleteDoc(doc(db, 'products', safeId));
  } catch (err) {
    console.warn('Firestore product delete mirror skipped:', path, err);
  }
}
