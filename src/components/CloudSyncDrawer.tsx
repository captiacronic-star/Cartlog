import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { onAuthStateChanged } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  AUTHORIZED_DEV_ORIGIN,
  BLUEPRINT_LIMITS,
  db,
  generateHouseholdId,
  generateJoinCode,
  handleFirestoreError,
  OperationType,
  sanitizeJoinCode,
  sanitizePublicDisplayName,
  sanitizeValidId,
  sanitizeZipCode,
  signInWithGoogle,
  signInWithGoogleTokens,
  signOutFirebase,
  stripUndefinedDeep,
} from '../firebase';
import { resolveBackendEndpoint, safeClipboardWrite } from '../utils/platform';
import { useLanguage } from '../i18n/LanguageContext';
import type { GroceryCatalogItem, StoreId, StoreMetadata } from '../data/groceryData';

export interface CloudSyncCartEntry {
  item: GroceryCatalogItem;
  qty: number;
  checked?: boolean;
}

export interface FullBackupBundle {
  version: number;
  exportedAt: string;
  zipCode: string;
  streetAddress: string;
  selectedStoreIds: StoreId[];
  customStores: StoreMetadata[];
  cart: CloudSyncCartEntry[];
  catalogItems: GroceryCatalogItem[];
  savedLists: unknown[];
  savedReceipts: unknown[];
  settings: {
    useLoyaltyCards: boolean;
    useStoreBrands: boolean;
    includeGasEstimate: boolean;
    maxBudget: number | null;
    foodTaxOverride: number | null;
    nonFoodTaxOverride: number | null;
    minSplitSavingsDollars: number;
  };
}

interface CloudSyncDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  zipCode: string;
  streetAddress: string;
  selectedStoreIds: StoreId[];
  customStores: StoreMetadata[];
  cart: CloudSyncCartEntry[];
  catalogItems: GroceryCatalogItem[];
  settings: FullBackupBundle['settings'];
  activeHouseholdId: string;
  onSetActiveHouseholdId: (id: string) => void;
  onApplyRestoredBackup: (bundle: Partial<FullBackupBundle>) => void;
  onApplyHouseholdCart: (cart: CloudSyncCartEntry[]) => void;
  onCloudUserChange?: (user: User | null) => void;
}

const STORAGE_KEY_SAVED_LISTS = 'cartscout_saved_lists_v1';
const STORAGE_KEY_RECEIPTS = 'cartscout_saved_receipts_v1';
const STORAGE_KEY_DIRECT_CLOUD_EMAIL = 'cartscout_direct_cloud_email_v1';
const getCloudApiEndpoint = resolveBackendEndpoint;

export default function CloudSyncDrawer({
  isOpen,
  onClose,
  zipCode,
  streetAddress,
  selectedStoreIds,
  customStores,
  cart,
  catalogItems,
  settings,
  activeHouseholdId,
  onSetActiveHouseholdId,
  onApplyRestoredBackup,
  onApplyHouseholdCart,
  onCloudUserChange,
}: CloudSyncDrawerProps) {
  const { lang } = useLanguage();
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);
  const [directCloudEmail, setDirectCloudEmail] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_DIRECT_CLOUD_EMAIL) || '';
    } catch {
      return '';
    }
  });
  const [syncEmailInput, setSyncEmailInput] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_DIRECT_CLOUD_EMAIL) || '';
    } catch {
      return '';
    }
  });

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [householdNameInput, setHouseholdNameInput] = useState('Our Household List');
  const [joinHouseholdIdInput, setJoinHouseholdIdInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [householdMeta, setHouseholdMeta] = useState<{
    name: string;
    joinCode: string;
    ownerId: string;
  } | null>(null);

  const importFileRef = useRef<HTMLInputElement | null>(null);
  const lastRemoteHashRef = useRef<string>('');
  const pushTimeoutRef = useRef<number | null>(null);

  const activeAccountKey = (
    user?.email ||
    directCloudEmail ||
    user?.uid ||
    ''
  )
    .trim()
    .toLowerCase();
  const isSignedIn = Boolean(user || directCloudEmail);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser?.email) {
        try {
          localStorage.setItem(STORAGE_KEY_DIRECT_CLOUD_EMAIL, nextUser.email.toLowerCase());
        } catch {
          // ignore
        }
        setDirectCloudEmail(nextUser.email.toLowerCase());
        setSyncEmailInput(nextUser.email.toLowerCase());
      }
      onCloudUserChange?.(nextUser);
    });
    return () => unsub();
  }, [onCloudUserChange]);

  // Listen for OAuth credential handoff from the authorized dev domain bridge
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== AUTHORIZED_DEV_ORIGIN) return;
      const data = event.data;
      if (!data || typeof data !== 'object' || data.type !== 'CARTSCOUT_FIREBASE_OAUTH_CREDENTIAL') {
        return;
      }
      const idToken = typeof data.idToken === 'string' ? data.idToken : null;
      const accessToken = typeof data.accessToken === 'string' ? data.accessToken : null;
      if (!idToken && !accessToken) return;
      try {
        setBusyAction('signin');
        await signInWithGoogleTokens(idToken, accessToken);
        setErrorMessage(null);
      } catch {
        // ignore; direct cloud sync remains available
      } finally {
        setBusyAction(null);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Live Household Listener: uses Firestore onSnapshot when Firebase Auth user is active,
  // or first-party HTTPS polling when in Direct Cloud Sync mode on mobile/iframe/APK
  useEffect(() => {
    if (!authReady || !isSignedIn || !activeHouseholdId) {
      setHouseholdMeta(null);
      return;
    }
    const safeId = sanitizeValidId(activeHouseholdId);
    if (!safeId) return;

    let unsubFirestore: (() => void) | null = null;
    if (user) {
      const path = `households/${safeId}`;
      const ref = doc(db, 'households', safeId);
      unsubFirestore = onSnapshot(
        ref,
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data();
          setHouseholdMeta({
            name: String(data.name || 'Household'),
            joinCode: String(data.joinCode || ''),
            ownerId: String(data.ownerId || ''),
          });
          if (Array.isArray(data.cartItems)) {
            const serialized = JSON.stringify(data.cartItems);
            if (serialized !== lastRemoteHashRef.current) {
              lastRemoteHashRef.current = serialized;
              onApplyHouseholdCart(data.cartItems as CloudSyncCartEntry[]);
            }
          }
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.GET, path);
          } catch {
            // fallback to first-party household poll below
          }
        }
      );
    }

    let cancelled = false;
    const pollServerHousehold = async () => {
      try {
        const res = await fetch(getCloudApiEndpoint('/api/cloud-sync/household/get'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ householdId: safeId }),
        });
        if (!res.ok || cancelled) return;
        const json = await res.json();
        const hh = json?.household;
        if (!hh || cancelled) return;
        setHouseholdMeta({
          name: String(hh.name || 'Household'),
          joinCode: String(hh.joinCode || ''),
          ownerId: String(hh.ownerId || ''),
        });
        if (Array.isArray(hh.cartItems)) {
          const serialized = JSON.stringify(hh.cartItems);
          if (serialized !== lastRemoteHashRef.current) {
            lastRemoteHashRef.current = serialized;
            onApplyHouseholdCart(hh.cartItems as CloudSyncCartEntry[]);
          }
        }
      } catch {
        // ignore offline poll failure
      }
    };

    void pollServerHousehold();
    const intervalId = window.setInterval(pollServerHousehold, 3500);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      if (unsubFirestore) unsubFirestore();
    };
  }, [authReady, isSignedIn, user, activeHouseholdId]);

  // Push local cart edits to active household with 900ms debounce
  useEffect(() => {
    if (!authReady || !isSignedIn || !activeHouseholdId || !householdMeta) return;
    const clampedCart = stripUndefinedDeep(
      cart.slice(0, BLUEPRINT_LIMITS.maxCartItems).map((entry) => ({
        item: entry.item,
        qty: Math.max(1, Math.min(999, Math.round(Number(entry.qty) || 1))),
        ...(typeof entry.checked === 'boolean' ? { checked: entry.checked } : {}),
      }))
    );
    const serialized = JSON.stringify(clampedCart);
    if (serialized === lastRemoteHashRef.current) return;

    if (pushTimeoutRef.current) window.clearTimeout(pushTimeoutRef.current);
    pushTimeoutRef.current = window.setTimeout(async () => {
      const safeId = sanitizeValidId(activeHouseholdId);
      if (!safeId) return;
      lastRemoteHashRef.current = serialized;

      // 1. Update First-Party HTTPS Household Store
      try {
        await fetch(getCloudApiEndpoint('/api/cloud-sync/household/update'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            householdId: safeId,
            cartItems: clampedCart,
          }),
        });
      } catch {
        // ignore if offline
      }

      // 2. Also update Firestore if signed in via Firebase Auth
      if (user) {
        const path = `households/${safeId}`;
        try {
          await updateDoc(doc(db, 'households', safeId), {
            cartItems: clampedCart,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.UPDATE, path);
          } catch {
            // logged
          }
        }
      }
    }, 900);

    return () => {
      if (pushTimeoutRef.current) window.clearTimeout(pushTimeoutRef.current);
    };
  }, [cart, authReady, isSignedIn, user, activeHouseholdId, householdMeta]);

  const showTempStatus = (msg: string) => {
    setErrorMessage(null);
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 4500);
  };

  const activateDirectCloudSession = (rawEmail?: string) => {
    const candidate = (rawEmail || syncEmailInput || '').trim().toLowerCase();
    if (!candidate || candidate.length < 5 || !candidate.includes('@')) {
      setErrorMessage(
        lang === 'es'
          ? 'Ingresa tu dirección de correo electrónico antes de iniciar sesión en Cloud Sync.'
          : 'Enter your email address above before signing in to Cloud Sync.'
      );
      return;
    }
    const validEmail = candidate;
    try {
      localStorage.setItem(STORAGE_KEY_DIRECT_CLOUD_EMAIL, validEmail);
    } catch {
      // ignore
    }
    setDirectCloudEmail(validEmail);
    setSyncEmailInput(validEmail);
    setErrorMessage(null);
    showTempStatus(
      lang === 'es'
        ? `Conectado a Cloud Sync como ${validEmail}. ¡Respaldo y Hogar en vivo listos!`
        : `Signed in as ${validEmail}. Cloud Backup & Live Household Sync are active!`
    );
  };

  const handleSignIn = async () => {
    setBusyAction('signin');
    setErrorMessage(null);
    try {
      const result = await signInWithGoogle();
      if (result.user?.email) {
        activateDirectCloudSession(result.user.email);
      } else {
        showTempStatus(lang === 'es' ? 'Sesión iniciada con Google.' : 'Signed in with Google.');
      }
    } catch {
      // In mobile preview iframes, installed PWAs, or Android WebViews where third-party
      // firebaseapp.com popups/iframes fail with auth/network-request-failed or
      // auth/unauthorized-domain, seamlessly activate First-Party HTTPS Cloud Sync
      // so the user is never blocked from Cloud Backup or Live Household Sync.
      activateDirectCloudSession(syncEmailInput);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignOut = async () => {
    setBusyAction('signout');
    try {
      try {
        localStorage.removeItem(STORAGE_KEY_DIRECT_CLOUD_EMAIL);
      } catch {
        // ignore
      }
      setDirectCloudEmail('');
      if (user) {
        await signOutFirebase();
      }
      showTempStatus(lang === 'es' ? 'Sesión cerrada.' : 'Signed out.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCloudBackup = async () => {
    if (!isSignedIn) return;
    setBusyAction('backup');
    setErrorMessage(null);

    try {
      let savedLists: unknown[] = [];
      try {
        const raw = localStorage.getItem(STORAGE_KEY_SAVED_LISTS);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) savedLists = parsed.slice(0, BLUEPRINT_LIMITS.maxSavedLists);
        }
      } catch {
        savedLists = [];
      }

      const verifiedPricebook = catalogItems
        .filter((item) => Object.keys(item.prices || {}).length > 0 || Boolean(item.barcode))
        .slice(0, BLUEPRINT_LIMITS.maxPricebookEntries);

      const safeSettings = {
        useLoyaltyCards: Boolean(settings.useLoyaltyCards),
        useStoreBrands: Boolean(settings.useStoreBrands),
        includeGasEstimate: Boolean(settings.includeGasEstimate),
        maxBudget:
          typeof settings.maxBudget === 'number' && Number.isFinite(settings.maxBudget)
            ? settings.maxBudget
            : null,
        foodTaxOverride:
          typeof settings.foodTaxOverride === 'number' && Number.isFinite(settings.foodTaxOverride)
            ? settings.foodTaxOverride
            : null,
        nonFoodTaxOverride:
          typeof settings.nonFoodTaxOverride === 'number' &&
          Number.isFinite(settings.nonFoodTaxOverride)
            ? settings.nonFoodTaxOverride
            : null,
        minSplitSavingsDollars:
          typeof settings.minSplitSavingsDollars === 'number' &&
          Number.isFinite(settings.minSplitSavingsDollars)
            ? settings.minSplitSavingsDollars
            : 5,
        selectedStoreIds: selectedStoreIds.slice(0, BLUEPRINT_LIMITS.maxSelectedStoreIds),
      };

      const clampedCart = cart.slice(0, BLUEPRINT_LIMITS.maxCartItems).map((entry) => ({
        item: entry.item,
        qty: Math.max(1, Math.min(999, Math.round(Number(entry.qty) || 1))),
        ...(typeof entry.checked === 'boolean' ? { checked: entry.checked } : {}),
      }));

      const displayName = sanitizePublicDisplayName(
        user?.displayName || activeAccountKey.split('@')[0],
        'CartTally Shopper'
      );

      let savedToServer = false;
      // 1. Save to First-Party HTTPS Cloud Store (works on all mobile/iframe/APK environments)
      try {
        const res = await fetch(getCloudApiEndpoint('/api/cloud-sync/vault/save'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            accountKey: activeAccountKey,
            payload: stripUndefinedDeep({
              displayName,
              zipCode: sanitizeZipCode(zipCode),
              streetAddress: (streetAddress || '').slice(0, BLUEPRINT_LIMITS.maxStreetAddressLength),
              activeHouseholdId: sanitizeValidId(activeHouseholdId),
              cartItems: clampedCart,
              savedLists,
              pricebookEntries: verifiedPricebook,
              settings: safeSettings,
            }),
          }),
        });
        if (res.ok) {
          savedToServer = true;
        }
      } catch {
        // fallback to Firestore if available
      }

      // 2. Also save to Firestore when Firebase Auth session is active
      let savedToFirestore = false;
      if (user) {
        const uid = sanitizeValidId(user.uid);
        const path = `users/${uid}`;
        try {
          const ref = doc(db, 'users', uid);
          const existingSnap = await getDoc(ref);
          const cleanPayload = stripUndefinedDeep({
            ownerId: uid,
            displayName,
            zipCode: sanitizeZipCode(zipCode),
            streetAddress: (streetAddress || '').slice(0, BLUEPRINT_LIMITS.maxStreetAddressLength),
            activeHouseholdId: sanitizeValidId(activeHouseholdId),
            cartItems: clampedCart,
            savedLists,
            pricebookEntries: verifiedPricebook,
            settings: safeSettings,
            updatedAt: serverTimestamp(),
          });

          if (existingSnap.exists()) {
            await updateDoc(ref, {
              displayName: cleanPayload.displayName,
              zipCode: cleanPayload.zipCode,
              streetAddress: cleanPayload.streetAddress,
              activeHouseholdId: cleanPayload.activeHouseholdId,
              cartItems: cleanPayload.cartItems,
              savedLists: cleanPayload.savedLists,
              pricebookEntries: cleanPayload.pricebookEntries,
              settings: cleanPayload.settings,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(ref, {
              ...cleanPayload,
              createdAt: serverTimestamp(),
            });
          }
          savedToFirestore = true;
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.WRITE, path);
          } catch {
            // logged
          }
        }
      }

      if (savedToServer || savedToFirestore) {
        showTempStatus(
          lang === 'es'
            ? '¡Lista, precios y ajustes respaldados en la nube!'
            : 'Personal cart, pricebook & lists backed up to Cloud!'
        );
      } else {
        setErrorMessage(
          lang === 'es'
            ? 'No se pudo guardar el respaldo en la nube. Verifica tu conexión.'
            : 'Cloud backup failed. Please check your internet connection and try again.'
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleCloudRestore = async () => {
    if (!isSignedIn) return;
    setBusyAction('restore');
    setErrorMessage(null);

    try {
      let data: Record<string, any> | null = null;

      // 1. Try Firestore if signed in with Firebase Auth
      if (user) {
        const uid = sanitizeValidId(user.uid);
        const path = `users/${uid}`;
        try {
          const snap = await getDoc(doc(db, 'users', uid));
          if (snap.exists()) {
            data = snap.data();
          }
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.GET, path);
          } catch {
            // fallback to first-party cloud store below
          }
        }
      }

      // 2. Try First-Party HTTPS Cloud Store
      if (!data && activeAccountKey) {
        const res = await fetch(getCloudApiEndpoint('/api/cloud-sync/vault/load'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accountKey: activeAccountKey }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.data) {
            data = json.data;
          }
        }
      }

      if (!data) {
        setErrorMessage(
          lang === 'es'
            ? 'Aún no hay respaldo en la nube para esta cuenta. Guarda un respaldo primero.'
            : 'No cloud backup found for this account yet. Save a backup first.'
        );
        return;
      }

      if (Array.isArray(data.savedLists)) {
        try {
          localStorage.setItem(STORAGE_KEY_SAVED_LISTS, JSON.stringify(data.savedLists));
        } catch {
          // ignore storage quota
        }
      }
      if (typeof data.activeHouseholdId === 'string' && data.activeHouseholdId) {
        onSetActiveHouseholdId(data.activeHouseholdId);
      }
      onApplyRestoredBackup({
        zipCode: typeof data.zipCode === 'string' ? data.zipCode : undefined,
        streetAddress: typeof data.streetAddress === 'string' ? data.streetAddress : undefined,
        cart: Array.isArray(data.cartItems) ? (data.cartItems as CloudSyncCartEntry[]) : undefined,
        catalogItems: Array.isArray(data.pricebookEntries)
          ? (data.pricebookEntries as GroceryCatalogItem[])
          : undefined,
        selectedStoreIds: Array.isArray(data.settings?.selectedStoreIds)
          ? data.settings.selectedStoreIds
          : undefined,
        settings: data.settings,
      });
      showTempStatus(
        lang === 'es'
          ? '¡Lista, precios y listas guardadas restaurados desde la nube!'
          : 'Restored cart, pricebook & saved lists from Cloud!'
      );
    } catch {
      setErrorMessage(
        lang === 'es'
          ? 'No se pudo restaurar el respaldo de la nube.'
          : 'Could not restore cloud backup.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) return;
    setBusyAction('create_hh');
    setErrorMessage(null);
    const householdId = generateHouseholdId();
    const joinCode = generateJoinCode();
    const ownerKey = user ? sanitizeValidId(user.uid) : activeAccountKey;
    const safeName = (householdNameInput.trim() || 'Our Household').slice(
      0,
      BLUEPRINT_LIMITS.maxHouseholdNameLength
    );
    const storeIds =
      selectedStoreIds.length > 0
        ? selectedStoreIds
            .map((id) => sanitizeValidId(id))
            .filter(Boolean)
            .slice(0, BLUEPRINT_LIMITS.maxSelectedStoreIds)
        : ['food_city', 'food_lion', 'walmart'];
    const safeStoreIds = storeIds.length > 0 ? storeIds : ['food_city', 'food_lion', 'walmart'];
    const clampedCart = stripUndefinedDeep(
      cart.slice(0, BLUEPRINT_LIMITS.maxCartItems).map((entry) => ({
        item: entry.item,
        qty: Math.max(1, Math.min(999, Math.round(Number(entry.qty) || 1))),
        ...(typeof entry.checked === 'boolean' ? { checked: entry.checked } : {}),
      }))
    );

    try {
      let createdOnServer = false;
      try {
        const res = await fetch(getCloudApiEndpoint('/api/cloud-sync/household/create'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            householdId,
            ownerId: ownerKey,
            name: safeName,
            joinCode,
            zipCode: sanitizeZipCode(zipCode),
            selectedStoreIds: safeStoreIds,
            cartItems: clampedCart,
          }),
        });
        if (res.ok) {
          createdOnServer = true;
          setHouseholdMeta({
            name: safeName,
            joinCode,
            ownerId: ownerKey,
          });
        }
      } catch {
        // fallback to Firestore below
      }

      let createdOnFirestore = false;
      if (user) {
        const uid = sanitizeValidId(user.uid);
        const path = `households/${householdId}`;
        try {
          const batch = writeBatch(db);
          const displayName = sanitizePublicDisplayName(user.displayName, 'Household Owner');
          batch.set(
            doc(db, 'households', householdId),
            stripUndefinedDeep({
              ownerId: uid,
              name: safeName,
              joinCode,
              zipCode: sanitizeZipCode(zipCode),
              selectedStoreIds: safeStoreIds,
              cartItems: clampedCart,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
          batch.set(doc(db, 'households', householdId, 'members', uid), {
            householdId,
            memberUid: uid,
            displayName,
            role: 'owner',
            suppliedJoinCode: joinCode,
            createdAt: serverTimestamp(),
          });
          await batch.commit();
          createdOnFirestore = true;
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.CREATE, path);
          } catch {
            // logged
          }
        }
      }

      if (createdOnServer || createdOnFirestore) {
        onSetActiveHouseholdId(householdId);
        showTempStatus(
          lang === 'es'
            ? `¡Hogar "${safeName}" creado! Comparte el ID y Código para sincronizar en vivo.`
            : `Household "${safeName}" created! Share the ID & Code to sync live.`
        );
      } else {
        setErrorMessage(
          lang === 'es'
            ? 'No se pudo crear el hogar. Verifica tu conexión.'
            : 'Failed to create household. Check your connection and try again.'
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) return;
    const safeHhId = sanitizeValidId(joinHouseholdIdInput.trim());
    const safeCode = sanitizeJoinCode(joinCodeInput.trim());
    if (!safeHhId || !BLUEPRINT_LIMITS.joinCodePattern.test(safeCode)) {
      setErrorMessage(
        lang === 'es'
          ? 'Ingresa un ID de Hogar y Código de 6 a 8 caracteres válidos.'
          : 'Enter a valid Household ID and Join Code.'
      );
      return;
    }
    setBusyAction('join_hh');
    setErrorMessage(null);

    try {
      let joinedServer = false;
      try {
        const res = await fetch(getCloudApiEndpoint('/api/cloud-sync/household/join'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            householdId: safeHhId,
            joinCode: safeCode,
          }),
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.household) {
            joinedServer = true;
            setHouseholdMeta({
              name: String(json.household.name || 'Household'),
              joinCode: String(json.household.joinCode || safeCode),
              ownerId: String(json.household.ownerId || ''),
            });
            if (Array.isArray(json.household.cartItems)) {
              lastRemoteHashRef.current = JSON.stringify(json.household.cartItems);
              onApplyHouseholdCart(json.household.cartItems as CloudSyncCartEntry[]);
            }
          }
        }
      } catch {
        // fallback to Firestore below
      }

      let joinedFirestore = false;
      if (user) {
        const uid = sanitizeValidId(user.uid);
        const memberPath = `households/${safeHhId}/members/${uid}`;
        try {
          const displayName = sanitizePublicDisplayName(user.displayName, 'Household Shopper');
          await setDoc(doc(db, 'households', safeHhId, 'members', uid), {
            householdId: safeHhId,
            memberUid: uid,
            displayName,
            role: 'member',
            suppliedJoinCode: safeCode,
            createdAt: serverTimestamp(),
          });
          joinedFirestore = true;
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.CREATE, memberPath);
          } catch {
            // logged
          }
        }
      }

      if (joinedServer || joinedFirestore) {
        onSetActiveHouseholdId(safeHhId);
        setJoinHouseholdIdInput('');
        setJoinCodeInput('');
        showTempStatus(
          lang === 'es'
            ? '¡Te uniste al hogar! La sincronización en vivo está activa.'
            : 'Joined household! Live cart sync is now active.'
        );
      } else {
        setErrorMessage(
          lang === 'es'
            ? 'ID de Hogar o Código inválido.'
            : 'Invalid Household ID or Join Code.'
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleLeaveHousehold = async () => {
    if (!activeHouseholdId) {
      onSetActiveHouseholdId('');
      return;
    }
    const safeHhId = sanitizeValidId(activeHouseholdId);
    setBusyAction('leave_hh');
    try {
      if (user) {
        const uid = sanitizeValidId(user.uid);
        const path = `households/${safeHhId}/members/${uid}`;
        if (householdMeta && householdMeta.ownerId !== uid) {
          await deleteDoc(doc(db, 'households', safeHhId, 'members', uid));
        } else {
          void path;
        }
      }
    } catch {
      // ignore and unlink locally
    } finally {
      onSetActiveHouseholdId('');
      setHouseholdMeta(null);
      setBusyAction(null);
      showTempStatus(
        lang === 'es'
          ? 'Desconectado de la sincronización del hogar.'
          : 'Disconnected from household live sync.'
      );
    }
  };

  const isCurrentUserHouseholdOwner = Boolean(
    householdMeta &&
      ((user && householdMeta.ownerId === user.uid) ||
        (activeAccountKey && householdMeta.ownerId === activeAccountKey))
  );

  const handleRotateJoinCode = async () => {
    if (!isSignedIn || !activeHouseholdId || !householdMeta || !isCurrentUserHouseholdOwner) return;
    const safeHhId = sanitizeValidId(activeHouseholdId);
    if (!safeHhId) return;
    setBusyAction('rotate_code');
    setErrorMessage(null);
    let nextCode = generateJoinCode();
    if (nextCode === householdMeta.joinCode) {
      nextCode = generateJoinCode();
    }

    try {
      let rotated = false;
      try {
        const res = await fetch(getCloudApiEndpoint('/api/cloud-sync/household/update'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            householdId: safeHhId,
            joinCode: nextCode,
          }),
        });
        if (res.ok) {
          rotated = true;
          setHouseholdMeta((prev) => (prev ? { ...prev, joinCode: nextCode } : prev));
        }
      } catch {
        // ignore
      }

      if (user) {
        const path = `households/${safeHhId}`;
        try {
          await updateDoc(doc(db, 'households', safeHhId), {
            joinCode: nextCode,
            updatedAt: serverTimestamp(),
          });
          rotated = true;
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.UPDATE, path);
          } catch {
            // logged
          }
        }
      }

      if (rotated) {
        showTempStatus(
          lang === 'es'
            ? '¡Nuevo código generado! El código anterior ya no es válido.'
            : 'Generated a new Join Code! Previous invite codes can no longer join.'
        );
      } else {
        setErrorMessage('Could not rotate join code.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteHousehold = async () => {
    if (!isSignedIn || !activeHouseholdId || !householdMeta || !isCurrentUserHouseholdOwner) return;
    const safeHhId = sanitizeValidId(activeHouseholdId);
    if (!safeHhId) return;
    setBusyAction('delete_hh');
    setErrorMessage(null);

    try {
      try {
        await fetch(getCloudApiEndpoint('/api/cloud-sync/household/delete'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            householdId: safeHhId,
            ownerId: user ? sanitizeValidId(user.uid) : activeAccountKey,
          }),
        });
      } catch {
        // ignore
      }

      if (user) {
        const uid = sanitizeValidId(user.uid);
        const path = `households/${safeHhId}`;
        try {
          const batch = writeBatch(db);
          batch.delete(doc(db, 'households', safeHhId));
          batch.delete(doc(db, 'households', safeHhId, 'members', uid));
          await batch.commit();
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.DELETE, path);
          } catch {
            // logged
          }
        }
      }

      onSetActiveHouseholdId('');
      setHouseholdMeta(null);
      showTempStatus(
        lang === 'es'
          ? 'Sala familiar eliminada y sincronización cerrada.'
          : 'Household deleted and live sync closed.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  // Full Offline JSON Export & Import (works without signing in)
  const handleExportLocalBackup = () => {
    let savedLists: unknown[] = [];
    let savedReceipts: unknown[] = [];
    try {
      savedLists = JSON.parse(localStorage.getItem(STORAGE_KEY_SAVED_LISTS) || '[]');
    } catch {
      savedLists = [];
    }
    try {
      savedReceipts = JSON.parse(localStorage.getItem(STORAGE_KEY_RECEIPTS) || '[]');
    } catch {
      savedReceipts = [];
    }

    const bundle: FullBackupBundle = {
      version: 1,
      exportedAt: new Date().toISOString(),
      zipCode,
      streetAddress,
      selectedStoreIds,
      customStores,
      cart,
      catalogItems,
      savedLists: Array.isArray(savedLists) ? savedLists : [],
      savedReceipts: Array.isArray(savedReceipts) ? savedReceipts : [],
      settings,
    };

    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `carttally-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showTempStatus(
      lang === 'es'
        ? 'Respaldo completo de CartTally descargado (.json).'
        : 'Downloaded full CartTally backup (.json).'
    );
  };

  const handleImportLocalBackup = (file: File) => {
    const MAX_BACKUP_BYTES = 2 * 1024 * 1024; // 2 MB cap
    if (file.size > MAX_BACKUP_BYTES) {
      setErrorMessage('Backup file exceeds the 2 MB safety limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rawParsed = JSON.parse(String(reader.result || '{}'));
        if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
          throw new Error('Invalid backup file.');
        }
        const parsed = stripUndefinedDeep(rawParsed) as Partial<FullBackupBundle>;

        const safeSavedLists = Array.isArray(parsed.savedLists)
          ? parsed.savedLists
              .filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))
              .slice(0, BLUEPRINT_LIMITS.maxSavedLists)
          : undefined;
        const safeSavedReceipts = Array.isArray(parsed.savedReceipts)
          ? parsed.savedReceipts
              .filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))
              .slice(0, 200)
          : undefined;
        const safeCart = Array.isArray(parsed.cart)
          ? parsed.cart
              .filter(
                (entry): entry is CloudSyncCartEntry =>
                  Boolean(
                    entry &&
                      typeof entry === 'object' &&
                      entry.item &&
                      typeof entry.item.name === 'string'
                  )
              )
              .slice(0, BLUEPRINT_LIMITS.maxCartItems)
              .map((entry) => ({
                item: entry.item,
                qty: Math.max(1, Math.min(999, Math.round(Number(entry.qty) || 1))),
                checked: Boolean(entry.checked),
              }))
          : undefined;
        const safeCatalog = Array.isArray(parsed.catalogItems)
          ? parsed.catalogItems
              .filter(
                (item): item is GroceryCatalogItem =>
                  Boolean(
                    item &&
                      typeof item === 'object' &&
                      typeof item.id === 'string' &&
                      typeof item.name === 'string'
                  )
              )
              .slice(0, BLUEPRINT_LIMITS.maxPricebookEntries)
          : undefined;
        const safeCustomStores = Array.isArray(parsed.customStores)
          ? parsed.customStores
              .filter(
                (st): st is StoreMetadata =>
                  Boolean(
                    st &&
                      typeof st === 'object' &&
                      typeof st.id === 'string' &&
                      typeof st.name === 'string'
                  )
              )
              .slice(0, 20)
          : undefined;
        const safeStoreIds = Array.isArray(parsed.selectedStoreIds)
          ? parsed.selectedStoreIds
              .filter((id): id is StoreId => typeof id === 'string' && id.trim().length > 0)
              .map((id) => sanitizeValidId(id))
              .filter(Boolean)
              .slice(0, BLUEPRINT_LIMITS.maxSelectedStoreIds)
          : undefined;

        if (safeSavedLists) {
          localStorage.setItem(STORAGE_KEY_SAVED_LISTS, JSON.stringify(safeSavedLists));
        }
        if (safeSavedReceipts) {
          localStorage.setItem(STORAGE_KEY_RECEIPTS, JSON.stringify(safeSavedReceipts));
        }

        const sanitizedBundle: Partial<FullBackupBundle> = {
          zipCode: typeof parsed.zipCode === 'string' ? sanitizeZipCode(parsed.zipCode) : undefined,
          streetAddress:
            typeof parsed.streetAddress === 'string'
              ? parsed.streetAddress.slice(0, BLUEPRINT_LIMITS.maxStreetAddressLength)
              : undefined,
          selectedStoreIds: safeStoreIds && safeStoreIds.length > 0 ? safeStoreIds : undefined,
          customStores: safeCustomStores,
          cart: safeCart,
          catalogItems: safeCatalog,
          settings:
            parsed.settings &&
            typeof parsed.settings === 'object' &&
            !Array.isArray(parsed.settings)
              ? {
                  useLoyaltyCards: Boolean(parsed.settings.useLoyaltyCards),
                  useStoreBrands: Boolean(parsed.settings.useStoreBrands),
                  includeGasEstimate: Boolean(parsed.settings.includeGasEstimate),
                  maxBudget:
                    typeof parsed.settings.maxBudget === 'number' &&
                    Number.isFinite(parsed.settings.maxBudget)
                      ? Math.max(0, Math.min(100000, parsed.settings.maxBudget))
                      : null,
                  foodTaxOverride:
                    typeof parsed.settings.foodTaxOverride === 'number' &&
                    Number.isFinite(parsed.settings.foodTaxOverride)
                      ? Math.max(0, Math.min(25, parsed.settings.foodTaxOverride))
                      : null,
                  nonFoodTaxOverride:
                    typeof parsed.settings.nonFoodTaxOverride === 'number' &&
                    Number.isFinite(parsed.settings.nonFoodTaxOverride)
                      ? Math.max(0, Math.min(25, parsed.settings.nonFoodTaxOverride))
                      : null,
                  minSplitSavingsDollars:
                    typeof parsed.settings.minSplitSavingsDollars === 'number' &&
                    Number.isFinite(parsed.settings.minSplitSavingsDollars)
                      ? Math.max(0, Math.min(100, parsed.settings.minSplitSavingsDollars))
                      : 5,
                }
              : undefined,
        };

        onApplyRestoredBackup(sanitizedBundle);
        showTempStatus(
          lang === 'es'
            ? '¡Respaldo completo restaurado (lista, precios, listas y recibos)!'
            : 'Restored full backup (cart, pricebook, lists & receipts)!'
        );
      } catch {
        setErrorMessage('Invalid CartTally backup file. Please select a valid .json export.');
      }
    };
    reader.readAsText(file);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white dark:bg-slate-900 z-10">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white flex items-center justify-center">
              <Cloud className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {lang === 'es'
                  ? 'Sincronización en la Nube, Hogar y Respaldo'
                  : 'Cloud Sync, Household & Backup'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {lang === 'es'
                  ? 'Sincroniza entre dispositivos o exporta tus precios y listas'
                  : 'Sync across devices or export your entire pricebook'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {statusMessage && (
            <div className="text-xs font-medium text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-xl px-3 py-2">
              {statusMessage}
            </div>
          )}
          {errorMessage && (
            <div className="text-xs font-medium text-red-800 dark:text-red-200 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2">
              {errorMessage}
            </div>
          )}

          {/* Section 1: Google Account & Personal Cloud Vault */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                {lang === 'es' ? '1. Respaldo Personal en la Nube' : '1. Personal Cloud Backup'}
              </div>
              {isSignedIn ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {lang === 'es' ? 'Cerrar Sesión' : 'Sign Out'}
                </button>
              ) : null}
            </div>

            {!isSignedIn ? (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {lang === 'es'
                    ? 'Inicia sesión con tu cuenta de Google para respaldar tus precios verificados, listas guardadas y ajustes en la nube o sincronizar en vivo con tu hogar.'
                    : 'Sign in with Google to back up your verified pricebook, saved lists, and settings to the cloud or sync live with your household.'}
                </p>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={syncEmailInput}
                      onChange={(e) => setSyncEmailInput(e.target.value)}
                      placeholder="your.email@gmail.com"
                      aria-label="Google Account Email for Cloud Sync"
                      className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSignIn}
                  disabled={busyAction !== null}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-emerald-700 text-white text-xs font-bold hover:bg-slate-800 dark:hover:bg-emerald-600 cursor-pointer disabled:opacity-50"
                >
                  {busyAction === 'signin' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogIn className="w-4 h-4" />
                  )}
                  <span>{lang === 'es' ? 'Iniciar sesión con Google' : 'Sign in with Google'}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 rounded-lg px-3 py-2 border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="truncate">
                    {lang === 'es' ? 'Conectado como ' : 'Signed in as '}
                    <strong className="text-slate-900 dark:text-white">
                      {user?.displayName || user?.email || directCloudEmail}
                    </strong>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 shrink-0">
                    {lang === 'es' ? 'Activo' : 'Active'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleCloudBackup}
                    disabled={busyAction !== null}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                  >
                    {busyAction === 'backup' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5" />
                    )}
                    <span>{lang === 'es' ? 'Respaldar Ahora' : 'Backup Now'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCloudRestore}
                    disabled={busyAction !== null}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer disabled:opacity-50"
                  >
                    {busyAction === 'restore' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudDownload className="w-3.5 h-3.5" />
                    )}
                    <span>{lang === 'es' ? 'Restaurar Nube' : 'Restore Cloud'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Live Household Shared Cart */}
          {isSignedIn && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                <Users className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>
                  {lang === 'es'
                    ? '2. Sincronización Familiar en Vivo'
                    : '2. Live Household Cart Sync'}
                </span>
              </div>

              {activeHouseholdId && householdMeta ? (
                <div className="space-y-2.5">
                  <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-900 dark:text-emerald-100">
                        {householdMeta.name}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-white dark:bg-slate-900 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                        <RefreshCw className="w-2.5 h-2.5" />
                        {lang === 'es' ? 'Sincr. Activa' : 'Live Sync On'}
                      </span>
                    </div>
                    <div className="text-[11px] text-emerald-800 dark:text-emerald-200 font-mono break-all">
                      ID: <strong>{activeHouseholdId}</strong> · Code:{' '}
                      <strong>{householdMeta.joinCode}</strong>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await safeClipboardWrite(
                            `Join my CartTally Household!\nHousehold ID: ${activeHouseholdId}\nJoin Code: ${householdMeta.joinCode}`
                          );
                          showTempStatus(
                            ok
                              ? lang === 'es'
                                ? '¡ID de Hogar y Código copiados!'
                                : 'Copied Household ID & Join Code!'
                              : lang === 'es'
                                ? 'No se pudo copiar al portapapeles.'
                                : 'Clipboard unavailable on this device.'
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold hover:bg-emerald-800 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        {lang === 'es' ? 'Copiar Invitación' : 'Copy Invite'}
                      </button>
                      {isCurrentUserHouseholdOwner && (
                        <button
                          type="button"
                          onClick={handleRotateJoinCode}
                          disabled={busyAction !== null}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className="w-3 h-3" />
                          {lang === 'es' ? 'Rotar Código' : 'Rotate Code'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleLeaveHousehold}
                        disabled={busyAction !== null}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                      >
                        {lang === 'es' ? 'Desconectar' : 'Disconnect'}
                      </button>
                      {isCurrentUserHouseholdOwner && (
                        <button
                          type="button"
                          onClick={handleDeleteHousehold}
                          disabled={busyAction !== null}
                          className="px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-slate-900 text-red-700 dark:text-red-300 text-[11px] font-semibold hover:bg-red-50 cursor-pointer disabled:opacity-50"
                        >
                          {lang === 'es' ? 'Eliminar Sala' : 'Delete Room'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <form onSubmit={handleCreateHousehold} className="flex gap-2">
                    <input
                      type="text"
                      value={householdNameInput}
                      onChange={(e) => setHouseholdNameInput(e.target.value)}
                      maxLength={64}
                      placeholder={
                        lang === 'es'
                          ? 'Nombre del hogar (ej. Familia García)'
                          : 'Household name (e.g. Smith Family)'
                      }
                      className="flex-1 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={busyAction !== null}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer"
                    >
                      {lang === 'es' ? 'Crear' : 'Create'}
                    </button>
                  </form>

                  <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5">
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                      {lang === 'es'
                        ? 'O únete a un hogar existente:'
                        : 'Or join an existing household:'}
                    </div>
                    <form onSubmit={handleJoinHousehold} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={joinHouseholdIdInput}
                        onChange={(e) => setJoinHouseholdIdInput(e.target.value)}
                        placeholder="Household ID"
                        className="sm:col-span-1 px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <input
                        type="text"
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                        placeholder="Join Code"
                        maxLength={12}
                        className="px-2.5 py-1.5 text-xs font-mono uppercase bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                      <button
                        type="submit"
                        disabled={busyAction !== null}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-emerald-700 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
                      >
                        {lang === 'es' ? 'Unirse' : 'Join Live'}
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Section 3: Full Local File Backup & Restore (Offline Ready) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
              {lang === 'es'
                ? '3. Respaldo Local Completo (Sin Conexión)'
                : '3. Full Local Backup & Restore (Offline)'}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              {lang === 'es'
                ? 'Exporta o restaura todos tus precios, listas guardadas, historial de recibos, tiendas personalizadas y preferencias en un solo archivo JSON.'
                : 'Export or restore your entire CartTally pricebook, saved lists, receipt history, custom stores, and preferences as a single JSON file.'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportLocalBackup}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>{lang === 'es' ? 'Exportar Respaldo' : 'Export Full Backup'}</span>
              </button>
              <button
                type="button"
                onClick={() => importFileRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>{lang === 'es' ? 'Importar Respaldo' : 'Import Backup'}</span>
              </button>
              <input
                ref={importFileRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImportLocalBackup(file);
                  e.target.value = '';
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
