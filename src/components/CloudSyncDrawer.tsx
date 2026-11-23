import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldAlert,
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
  FIREBASE_PROJECT_ID,
  generateHouseholdId,
  generateJoinCode,
  handleFirestoreError,
  isUnauthorizedDomainError,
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
import { decodeBridgeTokenPayload } from './FirebaseAuthBridgeModal';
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
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [unauthorizedDomainHost, setUnauthorizedDomainHost] = useState<string | null>(null);
  const [domainCopied, setDomainCopied] = useState(false);
  const [bridgeCodeInput, setBridgeCodeInput] = useState('');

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

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setUnauthorizedDomainHost(null);
        setErrorMessage(null);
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
        setUnauthorizedDomainHost(null);
        setErrorMessage(null);
        setStatusMessage(
          lang === 'es'
            ? '¡Sesión iniciada con Google mediante puente autorizado!'
            : 'Signed in with Google via authorized bridge!'
        );
      } catch (err: any) {
        setErrorMessage(err?.message || 'Bridge sign-in failed.');
      } finally {
        setBusyAction(null);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [lang]);

  // Live Household Firestore Listener (only active when authReady && signed in && linked)
  useEffect(() => {
    if (!authReady || !user || !activeHouseholdId) {
      setHouseholdMeta(null);
      return;
    }
    const safeId = sanitizeValidId(activeHouseholdId);
    if (!safeId) return;
    const path = `households/${safeId}`;
    const ref = doc(db, 'households', safeId);

    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setHouseholdMeta(null);
          return;
        }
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
        setErrorMessage('Household sync paused (access revoked or offline).');
        try {
          handleFirestoreError(err, OperationType.GET, path);
        } catch {
          // surfaced cleanly in drawer status without crashing offline shoppers
        }
      }
    );

    return () => unsub();
  }, [authReady, user, activeHouseholdId]);

  // Push local cart edits to active household with 900ms debounce
  useEffect(() => {
    if (!authReady || !user || !activeHouseholdId || !householdMeta) return;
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
      const path = `households/${safeId}`;
      try {
        lastRemoteHashRef.current = serialized;
        await updateDoc(doc(db, 'households', safeId), {
          cartItems: clampedCart,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, path);
        } catch {
          setErrorMessage('Could not sync household cart change.');
        }
      }
    }, 900);

    return () => {
      if (pushTimeoutRef.current) window.clearTimeout(pushTimeoutRef.current);
    };
  }, [cart, authReady, user, activeHouseholdId, householdMeta]);

  const showTempStatus = (msg: string) => {
    setErrorMessage(null);
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 4000);
  };

  const handleSignIn = async () => {
    setBusyAction('signin');
    setErrorMessage(null);
    try {
      await signInWithGoogle();
      setUnauthorizedDomainHost(null);
      showTempStatus(lang === 'es' ? 'Sesión iniciada con Google.' : 'Signed in with Google.');
    } catch (err: any) {
      if (isUnauthorizedDomainError(err)) {
        const currentHost =
          typeof window !== 'undefined' && window.location.hostname
            ? window.location.hostname
            : 'ais-pre-qowygau5tet223fm2t22im-244351681856.us-west2.run.app';
        setUnauthorizedDomainHost(currentHost);
        setErrorMessage(null);
      } else {
        setErrorMessage(
          err?.message ||
            (lang === 'es'
              ? 'Inicio de sesión cancelado o bloqueado.'
              : 'Sign-in cancelled or blocked.')
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleBridgeCodeSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const decoded = decodeBridgeTokenPayload(bridgeCodeInput);
    if (!decoded) {
      setErrorMessage(
        lang === 'es'
          ? 'Código inválido. Copia el código completo desde la ventana del puente.'
          : 'Invalid sign-in code. Copy the full 1-time code from the bridge window.'
      );
      return;
    }
    setBusyAction('bridge_code');
    setErrorMessage(null);
    try {
      await signInWithGoogleTokens(decoded.idToken, decoded.accessToken);
      setBridgeCodeInput('');
      setUnauthorizedDomainHost(null);
      showTempStatus(
        lang === 'es'
          ? '¡Sesión iniciada con Google correctamente!'
          : 'Signed in with Google via 1-time code!'
      );
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          (lang === 'es'
            ? 'El código expiró o no es válido. Genera uno nuevo.'
            : 'Sign-in code expired or invalid. Please generate a fresh code.')
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyDomainHost = async (host: string) => {
    try {
      await navigator.clipboard.writeText(host);
      setDomainCopied(true);
      setTimeout(() => setDomainCopied(false), 3000);
    } catch {
      // ignore
    }
  };

  const handleSignOut = async () => {
    setBusyAction('signout');
    try {
      await signOutFirebase();
      showTempStatus(lang === 'es' ? 'Sesión cerrada.' : 'Signed out.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCloudBackup = async () => {
    if (!user) return;
    setBusyAction('backup');
    setErrorMessage(null);
    const uid = sanitizeValidId(user.uid);
    const path = `users/${uid}`;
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

      const ref = doc(db, 'users', uid);
      const existingSnap = await getDoc(ref);
      const displayName = sanitizePublicDisplayName(user.displayName, 'CartScout Shopper');

      const safeSettings = {
        useLoyaltyCards: Boolean(settings.useLoyaltyCards),
        useStoreBrands: Boolean(settings.useStoreBrands),
        includeGasEstimate: Boolean(settings.includeGasEstimate),
        maxBudget: typeof settings.maxBudget === 'number' && Number.isFinite(settings.maxBudget) ? settings.maxBudget : null,
        foodTaxOverride:
          typeof settings.foodTaxOverride === 'number' && Number.isFinite(settings.foodTaxOverride)
            ? settings.foodTaxOverride
            : null,
        nonFoodTaxOverride:
          typeof settings.nonFoodTaxOverride === 'number' && Number.isFinite(settings.nonFoodTaxOverride)
            ? settings.nonFoodTaxOverride
            : null,
        minSplitSavingsDollars:
          typeof settings.minSplitSavingsDollars === 'number' && Number.isFinite(settings.minSplitSavingsDollars)
            ? settings.minSplitSavingsDollars
            : 5,
        selectedStoreIds: selectedStoreIds.slice(0, BLUEPRINT_LIMITS.maxSelectedStoreIds),
      };

      const cleanPayload = stripUndefinedDeep({
        ownerId: uid,
        displayName,
        zipCode: sanitizeZipCode(zipCode),
        streetAddress: (streetAddress || '').slice(0, BLUEPRINT_LIMITS.maxStreetAddressLength),
        activeHouseholdId: sanitizeValidId(activeHouseholdId),
        cartItems: cart.slice(0, BLUEPRINT_LIMITS.maxCartItems).map((entry) => ({
          item: entry.item,
          qty: Math.max(1, Math.min(999, Math.round(Number(entry.qty) || 1))),
          ...(typeof entry.checked === 'boolean' ? { checked: entry.checked } : {}),
        })),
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
      showTempStatus('Personal cart, pricebook & lists backed up to Cloud!');
    } catch (err: any) {
      setErrorMessage(
        String(err?.message || '').includes('Quota exceeded')
          ? 'Daily free-tier Firestore quota reached. Resets tomorrow.'
          : 'Cloud backup failed. Please ensure your Google email is verified and try again.'
      );
      try {
        handleFirestoreError(err, OperationType.WRITE, path);
      } catch {
        // logged with structured FirestoreErrorInfo
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleCloudRestore = async () => {
    if (!user) return;
    setBusyAction('restore');
    setErrorMessage(null);
    const uid = sanitizeValidId(user.uid);
    const path = `users/${uid}`;
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (!snap.exists()) {
        setErrorMessage('No cloud backup found for this account yet. Save a backup first.');
        return;
      }
      const data = snap.data();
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
      showTempStatus('Restored cart, pricebook & saved lists from Cloud!');
    } catch (err: any) {
      setErrorMessage('Could not restore cloud backup.');
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch {
        // logged
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusyAction('create_hh');
    setErrorMessage(null);
    const householdId = generateHouseholdId();
    const joinCode = generateJoinCode();
    const uid = sanitizeValidId(user.uid);
    const path = `households/${householdId}`;
    try {
      // Pillar 7 Atomic WriteBatch: create household + owner membership atomically
      const batch = writeBatch(db);
      const safeName = (householdNameInput.trim() || 'Our Household').slice(
        0,
        BLUEPRINT_LIMITS.maxHouseholdNameLength
      );
      const displayName = sanitizePublicDisplayName(user.displayName, 'Household Owner');
      const storeIds =
        selectedStoreIds.length > 0
          ? selectedStoreIds.map((id) => sanitizeValidId(id)).filter(Boolean).slice(0, BLUEPRINT_LIMITS.maxSelectedStoreIds)
          : ['food_city', 'food_lion', 'walmart'];
      const safeStoreIds = storeIds.length > 0 ? storeIds : ['food_city', 'food_lion', 'walmart'];

      batch.set(
        doc(db, 'households', householdId),
        stripUndefinedDeep({
          ownerId: uid,
          name: safeName,
          joinCode,
          zipCode: sanitizeZipCode(zipCode),
          selectedStoreIds: safeStoreIds,
          cartItems: cart.slice(0, BLUEPRINT_LIMITS.maxCartItems).map((entry) => ({
            item: entry.item,
            qty: Math.max(1, Math.min(999, Math.round(Number(entry.qty) || 1))),
            ...(typeof entry.checked === 'boolean' ? { checked: entry.checked } : {}),
          })),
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
      onSetActiveHouseholdId(householdId);
      showTempStatus(`Household "${safeName}" created! Share the ID & Code to sync live.`);
    } catch (err: any) {
      setErrorMessage('Failed to create household. Check your connection and try again.');
      try {
        handleFirestoreError(err, OperationType.CREATE, path);
      } catch {
        // logged
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinHousehold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const safeHhId = sanitizeValidId(joinHouseholdIdInput.trim());
    const safeCode = sanitizeJoinCode(joinCodeInput.trim());
    if (!safeHhId || !BLUEPRINT_LIMITS.joinCodePattern.test(safeCode)) {
      setErrorMessage('Enter a valid Household ID and 6-character Join Code.');
      return;
    }
    setBusyAction('join_hh');
    setErrorMessage(null);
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
      onSetActiveHouseholdId(safeHhId);
      setJoinHouseholdIdInput('');
      setJoinCodeInput('');
      showTempStatus('Joined household! Live cart sync is now active.');
    } catch (err: any) {
      setErrorMessage('Invalid Household ID or Join Code.');
      try {
        handleFirestoreError(err, OperationType.CREATE, memberPath);
      } catch {
        // logged
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleLeaveHousehold = async () => {
    if (!user || !activeHouseholdId) {
      onSetActiveHouseholdId('');
      return;
    }
    const safeHhId = sanitizeValidId(activeHouseholdId);
    const uid = sanitizeValidId(user.uid);
    const path = `households/${safeHhId}/members/${uid}`;
    setBusyAction('leave_hh');
    try {
      if (householdMeta && householdMeta.ownerId !== uid) {
        await deleteDoc(doc(db, 'households', safeHhId, 'members', uid));
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, path);
      } catch {
        // ignore and unlink locally
      }
    } finally {
      onSetActiveHouseholdId('');
      setHouseholdMeta(null);
      setBusyAction(null);
      showTempStatus('Disconnected from household live sync.');
    }
  };

  const handleRotateJoinCode = async () => {
    if (!user || !activeHouseholdId || !householdMeta || householdMeta.ownerId !== user.uid) return;
    const safeHhId = sanitizeValidId(activeHouseholdId);
    if (!safeHhId) return;
    setBusyAction('rotate_code');
    setErrorMessage(null);
    let nextCode = generateJoinCode();
    if (nextCode === householdMeta.joinCode) {
      nextCode = generateJoinCode();
    }
    const path = `households/${safeHhId}`;
    try {
      await updateDoc(doc(db, 'households', safeHhId), {
        joinCode: nextCode,
        updatedAt: serverTimestamp(),
      });
      showTempStatus('Generated a new Join Code! Previous invite codes can no longer join.');
    } catch (err) {
      setErrorMessage('Could not rotate join code.');
      try {
        handleFirestoreError(err, OperationType.UPDATE, path);
      } catch {
        // logged
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteHousehold = async () => {
    if (!user || !activeHouseholdId || !householdMeta || householdMeta.ownerId !== user.uid) return;
    const safeHhId = sanitizeValidId(activeHouseholdId);
    const uid = sanitizeValidId(user.uid);
    if (!safeHhId || !uid) return;
    setBusyAction('delete_hh');
    setErrorMessage(null);
    const path = `households/${safeHhId}`;
    try {
      // Pillar 7 Atomic WriteBatch: delete household + owner membership atomically
      const batch = writeBatch(db);
      batch.delete(doc(db, 'households', safeHhId));
      batch.delete(doc(db, 'households', safeHhId, 'members', uid));
      await batch.commit();
      onSetActiveHouseholdId('');
      setHouseholdMeta(null);
      showTempStatus('Household deleted and live sync closed.');
    } catch (err) {
      setErrorMessage('Could not delete household.');
      try {
        handleFirestoreError(err, OperationType.DELETE, path);
      } catch {
        // logged
      }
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
    a.download = `cartscout-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showTempStatus('Downloaded full CartScout backup (.json).');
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
        // Strip __proto__, constructor, prototype, and undefined recursively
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
                  Boolean(entry && typeof entry === 'object' && entry.item && typeof entry.item.name === 'string')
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
                  Boolean(item && typeof item === 'object' && typeof item.id === 'string' && typeof item.name === 'string')
              )
              .slice(0, BLUEPRINT_LIMITS.maxPricebookEntries)
          : undefined;
        const safeCustomStores = Array.isArray(parsed.customStores)
          ? parsed.customStores
              .filter(
                (st): st is StoreMetadata =>
                  Boolean(st && typeof st === 'object' && typeof st.id === 'string' && typeof st.name === 'string')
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
            parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings)
              ? {
                  useLoyaltyCards: Boolean(parsed.settings.useLoyaltyCards),
                  useStoreBrands: Boolean(parsed.settings.useStoreBrands),
                  includeGasEstimate: Boolean(parsed.settings.includeGasEstimate),
                  maxBudget:
                    typeof parsed.settings.maxBudget === 'number' && Number.isFinite(parsed.settings.maxBudget)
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
        showTempStatus('Restored full backup (cart, pricebook, lists & receipts)!');
      } catch {
        setErrorMessage('Invalid CartScout backup file. Please select a valid .json export.');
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

          {unauthorizedDomainHost && !user && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/40 p-3.5 space-y-3">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-xs font-bold text-amber-950 dark:text-amber-100">
                    {lang === 'es'
                      ? 'Dominio compartido aún no autorizado en Firebase Auth'
                      : 'Shared App Domain Not Yet in Firebase Authorized Domains'}
                  </div>
                  <p className="text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                    {lang === 'es'
                      ? 'Firebase bloquea las ventanas emergentes en dominios nuevos hasta que los agregas en Firebase Console, o puedes iniciar sesión ahora mismo usando el Puente Autorizado:'
                      : 'Firebase blocks OAuth popups on shared/preview hostnames until added in Firebase Console, or you can sign in right now via the Authorized Bridge:'}
                  </p>
                </div>
              </div>

              {/* Option A: Instant Sign-In via Authorized Dev Bridge */}
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/80 p-2.5 space-y-2">
                <div className="text-[11px] font-bold text-slate-900 dark:text-slate-100">
                  {lang === 'es'
                    ? 'Opción A — Iniciar sesión ahora mediante Puente Autorizado'
                    : 'Option A — Sign In Right Now via Authorized Bridge'}
                </div>
                <a
                  href={`${AUTHORIZED_DEV_ORIGIN}/?firebaseAuthBridge=1&origin=${encodeURIComponent(
                    typeof window !== 'undefined' ? window.location.origin : ''
                  )}`}
                  target="_blank"
                  rel="opener"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'es'
                      ? 'Abrir Puente de Inicio de Sesión con Google'
                      : 'Open Authorized Google Sign-In Bridge'}
                  </span>
                  <ExternalLink className="w-3 h-3 opacity-80" />
                </a>

                <form onSubmit={handleBridgeCodeSignIn} className="flex items-center gap-1.5 pt-1">
                  <input
                    type="text"
                    value={bridgeCodeInput}
                    onChange={(e) => setBridgeCodeInput(e.target.value)}
                    placeholder={
                      lang === 'es'
                        ? 'Pega aquí el código de 1 uso del puente...'
                        : 'Or paste 1-Time Sign-In Code from bridge...'
                    }
                    className="flex-1 px-2.5 py-1.5 text-[11px] font-mono bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={busyAction !== null || !bridgeCodeInput.trim()}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {busyAction === 'bridge_code' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : lang === 'es' ? (
                      'Verificar'
                    ) : (
                      'Sign In'
                    )}
                  </button>
                </form>
              </div>

              {/* Option B: 1-Time Permanent Fix in Firebase Console */}
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/80 p-2.5 space-y-2">
                <div className="text-[11px] font-bold text-slate-900 dark:text-slate-100">
                  {lang === 'es'
                    ? 'Opción B — Autorizar este dominio permanentemente (15 seg)'
                    : 'Option B — Authorize This Domain Permanently (15 sec)'}
                </div>
                <div className="flex items-center gap-1.5">
                  <code className="flex-1 px-2 py-1.5 text-[10px] font-mono bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded border border-slate-200 dark:border-slate-700 truncate">
                    {unauthorizedDomainHost}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopyDomainHost(unauthorizedDomainHost)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-[11px] font-semibold cursor-pointer shrink-0"
                  >
                    {domainCopied ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>
                      {domainCopied
                        ? lang === 'es'
                          ? 'Copiado'
                          : 'Copied'
                        : lang === 'es'
                          ? '1. Copiar Dominio'
                          : '1. Copy Domain'}
                    </span>
                  </button>
                </div>
                <a
                  href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-[11px] font-semibold transition-colors"
                >
                  <span>
                    {lang === 'es'
                      ? '2. Abrir Firebase Auth → Dominios autorizados → Agregar'
                      : '2. Open Firebase Auth Settings → Authorized domains → Add'}
                  </span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}

          {/* Section 1: Google Account & Personal Cloud Vault */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                {lang === 'es' ? '1. Respaldo Personal en la Nube' : '1. Personal Cloud Backup'}
              </div>
              {user ? (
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

            {!user ? (
              <div className="space-y-2.5">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {lang === 'es'
                    ? 'Inicia sesión con Google para respaldar tus precios verificados, listas guardadas y ajustes en la nube o sincronizar en vivo con tu hogar.'
                    : 'Sign in with Google to back up your verified pricebook, saved lists, and settings to the cloud or sync live with your household.'}
                </p>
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
                <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 rounded-lg px-3 py-2 border border-slate-100 dark:border-slate-800">
                  {lang === 'es' ? 'Conectado como ' : 'Signed in as '}
                  <strong className="text-slate-900 dark:text-white">{user.displayName || user.email}</strong>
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
                    <span>Backup Now</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCloudRestore}
                    disabled={busyAction !== null}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
                  >
                    {busyAction === 'restore' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudDownload className="w-3.5 h-3.5" />
                    )}
                    <span>Restore Cloud</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Live Household Shared Cart */}
          {user && (
            <div className="rounded-xl border border-slate-200 p-3.5 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 uppercase tracking-wide">
                <Users className="w-3.5 h-3.5 text-emerald-700" />
                <span>2. Live Household Cart Sync</span>
              </div>

              {activeHouseholdId && householdMeta ? (
                <div className="space-y-2.5">
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-900">{householdMeta.name}</span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-white px-2 py-0.5 rounded-full border border-emerald-200">
                        <RefreshCw className="w-2.5 h-2.5" />
                        Live Sync On
                      </span>
                    </div>
                    <div className="text-[11px] text-emerald-800 font-mono break-all">
                      ID: <strong>{activeHouseholdId}</strong> · Code: <strong>{householdMeta.joinCode}</strong>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(
                            `Join my CartScout Household!\nHousehold ID: ${activeHouseholdId}\nJoin Code: ${householdMeta.joinCode}`
                          );
                          showTempStatus('Copied Household ID & Join Code!');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold hover:bg-emerald-800 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        Copy Invite
                      </button>
                      {householdMeta.ownerId === user.uid && (
                        <button
                          type="button"
                          onClick={handleRotateJoinCode}
                          disabled={busyAction !== null}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 bg-white text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Rotate Code
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleLeaveHousehold}
                        disabled={busyAction !== null}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                      >
                        Disconnect
                      </button>
                      {householdMeta.ownerId === user.uid && (
                        <button
                          type="button"
                          onClick={handleDeleteHousehold}
                          disabled={busyAction !== null}
                          className="px-2.5 py-1 rounded-lg border border-red-200 bg-white text-red-700 text-[11px] font-semibold hover:bg-red-50 cursor-pointer disabled:opacity-50"
                        >
                          Delete Room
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
                      placeholder="Household name (e.g. Smith Family)"
                      className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={busyAction !== null}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer"
                    >
                      Create
                    </button>
                  </form>

                  <div className="border-t border-slate-100 pt-2.5">
                    <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                      Or join an existing household:
                    </div>
                    <form onSubmit={handleJoinHousehold} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={joinHouseholdIdInput}
                        onChange={(e) => setJoinHouseholdIdInput(e.target.value)}
                        placeholder="Household ID"
                        className="sm:col-span-1 px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                      />
                      <input
                        type="text"
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                        placeholder="Join Code"
                        maxLength={12}
                        className="px-2.5 py-1.5 text-xs font-mono uppercase border border-slate-200 rounded-lg"
                      />
                      <button
                        type="submit"
                        disabled={busyAction !== null}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
                      >
                        Join Live
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Section 3: Full Local File Backup & Restore (Offline Ready) */}
          <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-slate-900 uppercase tracking-wide">
              3. Full Local Backup &amp; Restore (Offline)
            </div>
            <p className="text-[11px] text-slate-600">
              Export or restore your entire CartScout pricebook, saved lists, receipt history, custom stores, and preferences as a single JSON file.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportLocalBackup}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700" />
                <span>Export Full Backup</span>
              </button>
              <button
                type="button"
                onClick={() => importFileRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-700" />
                <span>Import Backup</span>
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
