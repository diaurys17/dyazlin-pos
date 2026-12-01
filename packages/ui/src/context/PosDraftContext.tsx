import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SetStateAction,
} from 'react';
import {
  classifyDraftRecovery,
  createEmptyPosDraftState,
  DRAFT_SAVE_DEBOUNCE_MS,
  normalizePosDraftState,
  POS_DRAFT_STORAGE_KEY,
  reconcileDraftWithCatalog,
  type CartItemInput,
  type DraftRecoveryMode,
  type HeldTicket,
  type PosDraftState,
  type PosRepository,
  type Producto,
} from '@yazlin/shared';

export interface DraftRecoveryBanner {
  mode: Exclude<DraftRecoveryMode, 'NONE'>;
  ageLabel: string;
}

interface PosDraftContextValue {
  draftLoaded: boolean;
  cart: CartItemInput[];
  heldTickets: HeldTicket[];
  descuentoValor: number;
  descuentoModo: 'RD' | 'PCT';
  clienteId: string;
  recoveryBanner: DraftRecoveryBanner | null;
  reconcileWarnings: string[];
  setCart: (action: SetStateAction<CartItemInput[]>) => void;
  setHeldTickets: (action: SetStateAction<HeldTicket[]>) => void;
  setDescuentoValor: (action: SetStateAction<number>) => void;
  setDescuentoModo: (action: SetStateAction<'RD' | 'PCT'>) => void;
  setClienteId: (action: SetStateAction<string>) => void;
  clearActiveSaleDraft: () => void;
  flushDraft: () => void;
  recoverPendingDraft: () => void;
  discardRecoveredDraft: () => void;
  dismissRecoveryBanner: () => void;
  syncCatalog: (productos: Producto[]) => void;
  dismissReconcileWarnings: () => void;
}

const PosDraftContext = createContext<PosDraftContextValue | null>(null);

function resolveNext<T>(action: SetStateAction<T>, prev: T): T {
  return typeof action === 'function' ? (action as (curr: T) => T)(prev) : action;
}

export function PosDraftProvider({
  repo,
  activeUserId,
  dbEpoch = 0,
  children,
}: {
  repo: PosRepository;
  activeUserId: string | null;
  dbEpoch?: number;
  children: ReactNode;
}) {
  const [draft, setDraft] = useState<PosDraftState>(() => createEmptyPosDraftState(activeUserId));
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [recoveryBanner, setRecoveryBanner] = useState<DraftRecoveryBanner | null>(null);
  const [pendingRecoveryDraft, setPendingRecoveryDraft] = useState<PosDraftState | null>(null);
  const [reconcileWarnings, setReconcileWarnings] = useState<string[]>([]);

  const draftRef = useRef<PosDraftState>(draft);
  const rawStoredRef = useRef<PosDraftState | null>(null);
  const pendingWriteRef = useRef<PosDraftState | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const evaluatedUserRef = useRef<string | null>(null);
  const modifiedByUserRef = useRef(false);

  const clearDebounceTimer = () => {
    if (debounceTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  };

  const persistNow = useCallback(
    (stateToSave: PosDraftState) => {
      clearDebounceTimer();
      pendingWriteRef.current = null;
      if (repo.saveLocalState) {
        void repo.saveLocalState(POS_DRAFT_STORAGE_KEY, stateToSave).catch(console.error);
      }
    },
    [repo]
  );

  const flushDraft = useCallback(() => {
    clearDebounceTimer();
    const pending = pendingWriteRef.current;
    if (!pending) return;
    pendingWriteRef.current = null;
    if (repo.saveLocalState) {
      void repo.saveLocalState(POS_DRAFT_STORAGE_KEY, pending).catch(console.error);
    }
  }, [repo]);

  const schedulePersist = useCallback(
    (nextState: PosDraftState) => {
      pendingWriteRef.current = nextState;
      clearDebounceTimer();
      if (typeof window === 'undefined') {
        persistNow(nextState);
        return;
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        const payload = pendingWriteRef.current;
        pendingWriteRef.current = null;
        if (payload && repo.saveLocalState) {
          void repo.saveLocalState(POS_DRAFT_STORAGE_KEY, payload).catch(console.error);
        }
      }, DRAFT_SAVE_DEBOUNCE_MS);
    },
    [persistNow, repo]
  );

  // Cargar borrador guardado al arrancar el shell o cambiar de base de datos (Sandbox <-> Real)
  useEffect(() => {
    let cancelled = false;
    clearDebounceTimer();
    pendingWriteRef.current = null;
    rawStoredRef.current = null;
    evaluatedUserRef.current = null;
    modifiedByUserRef.current = false;
    const empty = createEmptyPosDraftState(activeUserId);
    draftRef.current = empty;
    setDraft(empty);
    setRecoveryBanner(null);
    setPendingRecoveryDraft(null);
    setDraftLoaded(false);

    const load = async () => {
      if (!repo.getLocalState) {
        if (!cancelled) setDraftLoaded(true);
        return;
      }
      try {
        const stored = await repo.getLocalState<PosDraftState>(POS_DRAFT_STORAGE_KEY);
        if (cancelled) return;
        if (stored) {
          rawStoredRef.current = normalizePosDraftState(stored);
        }
      } catch (err) {
        console.error('[PosDraftProvider] Error leyendo borrador:', err);
      } finally {
        if (!cancelled) setDraftLoaded(true);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [repo, dbEpoch]);

  // Evaluar recuperación cuando hay usuario activo y el disco ya respondió
  useEffect(() => {
    if (!draftLoaded) return;
    if (!activeUserId) {
      // Al cerrar sesión, hacemos flush de lo pendiente para compararlo si entra otro usuario
      flushDraft();
      evaluatedUserRef.current = null;
      return;
    }
    if (evaluatedUserRef.current === activeUserId) return;
    evaluatedUserRef.current = activeUserId;

    // Si es la primera vez que entra en esta sesión, usamos lo que vino de disco;
    // si ya había cambios en memoria de otra sesión sin reiniciar, evaluamos ese estado en memoria.
    const candidate = modifiedByUserRef.current
      ? draftRef.current
      : (rawStoredRef.current ?? createEmptyPosDraftState(activeUserId));

    const decision = classifyDraftRecovery(candidate, activeUserId);
    if (decision.mode === 'NONE') {
      const clean = createEmptyPosDraftState(activeUserId);
      draftRef.current = clean;
      setDraft(clean);
      setPendingRecoveryDraft(null);
      setRecoveryBanner(null);
      return;
    }

    if (decision.mode === 'AUTO_RESTORED') {
      const restored = { ...candidate, ownerUserId: activeUserId };
      draftRef.current = restored;
      setDraft(restored);
      setPendingRecoveryDraft(null);
      setRecoveryBanner({ mode: 'AUTO_RESTORED', ageLabel: decision.ageLabel });
      return;
    }

    // > 12h o usuario distinto: NO restaurar automáticamente en el carrito activo
    const clean = createEmptyPosDraftState(activeUserId);
    draftRef.current = clean;
    setDraft(clean);
    setPendingRecoveryDraft(candidate);
    setRecoveryBanner({ mode: decision.mode, ageLabel: decision.ageLabel });
  }, [draftLoaded, activeUserId, flushDraft]);

  // Flush automático si se cierra la ventana dentro de la ventana de debounce
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onUnload = () => flushDraft();
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('pagehide', onUnload);
      flushDraft();
    };
  }, [flushDraft]);

  const applyDraftUpdate = useCallback(
    (
      updater: (prev: PosDraftState) => PosDraftState,
      options: { immediate?: boolean; keepBanner?: boolean } = {}
    ) => {
      modifiedByUserRef.current = true;
      const updated = updater(draftRef.current);
      const next: PosDraftState = {
        ...updated,
        ownerUserId: activeUserId ?? updated.ownerUserId,
        updatedAt: new Date().toISOString(),
      };
      draftRef.current = next;
      rawStoredRef.current = next;
      setDraft(next);
      if (!options.keepBanner && pendingRecoveryDraft) {
        setPendingRecoveryDraft(null);
      }
      if (options.immediate) {
        persistNow(next);
      } else {
        schedulePersist(next);
      }
    },
    [activeUserId, pendingRecoveryDraft, persistNow, schedulePersist]
  );

  const setCart = useCallback(
    (action: SetStateAction<CartItemInput[]>) => {
      applyDraftUpdate((prev) => ({ ...prev, cart: resolveNext(action, prev.cart) }));
    },
    [applyDraftUpdate]
  );

  const setHeldTickets = useCallback(
    (action: SetStateAction<HeldTicket[]>) => {
      applyDraftUpdate((prev) => ({ ...prev, heldTickets: resolveNext(action, prev.heldTickets) }));
    },
    [applyDraftUpdate]
  );

  const setDescuentoValor = useCallback(
    (action: SetStateAction<number>) => {
      applyDraftUpdate((prev) => ({
        ...prev,
        descuentoValor: resolveNext(action, prev.descuentoValor),
      }));
    },
    [applyDraftUpdate]
  );

  const setDescuentoModo = useCallback(
    (action: SetStateAction<'RD' | 'PCT'>) => {
      applyDraftUpdate((prev) => ({
        ...prev,
        descuentoModo: resolveNext(action, prev.descuentoModo),
      }));
    },
    [applyDraftUpdate]
  );

  const setClienteId = useCallback(
    (action: SetStateAction<string>) => {
      applyDraftUpdate((prev) => ({ ...prev, clienteId: resolveNext(action, prev.clienteId) }));
    },
    [applyDraftUpdate]
  );

  const clearActiveSaleDraft = useCallback(() => {
    setReconcileWarnings([]);
    setRecoveryBanner(null);
    setPendingRecoveryDraft(null);
    applyDraftUpdate(
      (prev) => ({
        ...prev,
        cart: [],
        descuentoValor: 0,
        descuentoModo: 'RD',
        clienteId: '',
      }),
      { immediate: true }
    );
  }, [applyDraftUpdate]);

  const recoverPendingDraft = useCallback(() => {
    if (!pendingRecoveryDraft) {
      setRecoveryBanner(null);
      return;
    }
    const recovered: PosDraftState = {
      ...pendingRecoveryDraft,
      ownerUserId: activeUserId,
      updatedAt: new Date().toISOString(),
    };
    setPendingRecoveryDraft(null);
    setRecoveryBanner(null);
    applyDraftUpdate(() => recovered, { immediate: true });
  }, [activeUserId, applyDraftUpdate, pendingRecoveryDraft]);

  const discardRecoveredDraft = useCallback(() => {
    setPendingRecoveryDraft(null);
    setRecoveryBanner(null);
    setReconcileWarnings([]);
    const cleared = createEmptyPosDraftState(activeUserId);
    modifiedByUserRef.current = true;
    draftRef.current = cleared;
    rawStoredRef.current = cleared;
    setDraft(cleared);
    persistNow(cleared);
  }, [activeUserId, persistNow]);

  const dismissRecoveryBanner = useCallback(() => {
    setRecoveryBanner(null);
  }, []);

  const syncCatalog = useCallback(
    (productos: Producto[]) => {
      const current = draftRef.current;
      if (current.cart.length === 0 && current.heldTickets.length === 0) return;
      const result = reconcileDraftWithCatalog(current, productos);
      if (result.warnings.length > 0) {
        setReconcileWarnings((prev) => {
          const merged = [...prev];
          for (const w of result.warnings) {
            if (!merged.includes(w)) merged.push(w);
          }
          return merged;
        });
      }
      if (!result.changed) return;
      applyDraftUpdate(() => result.draft, { immediate: true, keepBanner: true });
    },
    [applyDraftUpdate]
  );

  const dismissReconcileWarnings = useCallback(() => {
    setReconcileWarnings([]);
  }, []);

  return (
    <PosDraftContext.Provider
      value={{
        draftLoaded,
        cart: draft.cart,
        heldTickets: draft.heldTickets,
        descuentoValor: draft.descuentoValor,
        descuentoModo: draft.descuentoModo,
        clienteId: draft.clienteId,
        recoveryBanner,
        reconcileWarnings,
        setCart,
        setHeldTickets,
        setDescuentoValor,
        setDescuentoModo,
        setClienteId,
        clearActiveSaleDraft,
        flushDraft,
        recoverPendingDraft,
        discardRecoveredDraft,
        dismissRecoveryBanner,
        syncCatalog,
        dismissReconcileWarnings,
      }}
    >
      {children}
    </PosDraftContext.Provider>
  );
}

export function usePosDraft(): PosDraftContextValue {
  const ctx = useContext(PosDraftContext);
  if (!ctx) {
    throw new Error('usePosDraft debe usarse dentro de PosDraftProvider.');
  }
  return ctx;
}
