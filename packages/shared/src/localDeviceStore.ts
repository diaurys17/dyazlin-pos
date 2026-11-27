import type { CartItemInput, HeldTicket, PosDraftState, Producto, TipoPrecio } from './types';

export const POS_DRAFT_STORAGE_KEY = 'pos_draft_state';
export const DRAFT_SAVE_DEBOUNCE_MS = 400;
export const DRAFT_STALE_AGE_MS = 12 * 60 * 60 * 1000; // 12 horas

export function createEmptyPosDraftState(
  ownerUserId: string | null = null,
  nowIso = new Date().toISOString()
): PosDraftState {
  return {
    cart: [],
    heldTickets: [],
    descuentoValor: 0,
    descuentoModo: 'RD',
    clienteId: '',
    ownerUserId,
    updatedAt: nowIso,
  };
}

function normalizeCartItems(rawItems: unknown): CartItemInput[] {
  if (!Array.isArray(rawItems)) return [];
  const valid: CartItemInput[] = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<CartItemInput>;
    if (!item.producto || typeof item.producto !== 'object' || !item.producto.id) continue;
    const qty = Math.max(1, Math.floor(Number(item.cantidad ?? 1)));
    const tipo: TipoPrecio =
      item.tipo_precio === 'MAYOR' || item.tipo_precio === 'MANUAL' ? item.tipo_precio : 'DETALLE';
    valid.push({
      producto: item.producto,
      cantidad: Number.isFinite(qty) ? qty : 1,
      tipo_precio: tipo,
      ...(typeof item.precio_manual === 'number' && Number.isFinite(item.precio_manual)
        ? { precio_manual: item.precio_manual }
        : {}),
      ...(typeof item.descuento_unitario === 'number' && Number.isFinite(item.descuento_unitario)
        ? { descuento_unitario: item.descuento_unitario }
        : {}),
    });
  }
  return valid;
}

function normalizeHeldTickets(rawTickets: unknown): HeldTicket[] {
  if (!Array.isArray(rawTickets)) return [];
  const valid: HeldTicket[] = [];
  for (const raw of rawTickets) {
    if (!raw || typeof raw !== 'object') continue;
    const t = raw as Partial<HeldTicket>;
    const items = normalizeCartItems(t.items);
    if (!t.id || items.length === 0) continue;
    valid.push({
      id: String(t.id),
      label: String(t.label ?? 'Venta en espera'),
      items,
      descuentoValor: Math.max(0, Number(t.descuentoValor ?? 0) || 0),
      descuentoModo: t.descuentoModo === 'PCT' ? 'PCT' : 'RD',
      clienteId: String(t.clienteId ?? ''),
      createdAt: String(t.createdAt ?? ''),
    });
  }
  return valid;
}

export function normalizePosDraftState(raw: unknown): PosDraftState {
  if (!raw || typeof raw !== 'object') {
    return createEmptyPosDraftState();
  }
  const obj = raw as Partial<PosDraftState>;
  return {
    cart: normalizeCartItems(obj.cart),
    heldTickets: normalizeHeldTickets(obj.heldTickets),
    descuentoValor: Math.max(0, Number(obj.descuentoValor ?? 0) || 0),
    descuentoModo: obj.descuentoModo === 'PCT' ? 'PCT' : 'RD',
    clienteId: typeof obj.clienteId === 'string' ? obj.clienteId : '',
    ownerUserId: typeof obj.ownerUserId === 'string' && obj.ownerUserId ? obj.ownerUserId : null,
    ...(typeof obj.draftSessionId === 'string' && obj.draftSessionId
      ? { draftSessionId: obj.draftSessionId }
      : {}),
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
  };
}

export function formatRelativeAgeEs(isoDate: string, nowMs = Date.now()): string {
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return 'hace un momento';
  const diffMs = Math.max(0, nowMs - parsed);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'hace unos segundos';
  if (mins < 60) return `hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return `hace ${days} día${days === 1 ? '' : 's'}`;
}

export type DraftRecoveryMode = 'NONE' | 'AUTO_RESTORED' | 'CONFIRM_STALE' | 'CONFIRM_OTHER_USER';

export interface DraftRecoveryDecision {
  mode: DraftRecoveryMode;
  ageLabel: string;
}

export function classifyDraftRecovery(
  stored: PosDraftState,
  activeUserId: string | null,
  nowMs = Date.now()
): DraftRecoveryDecision {
  const hasContent = stored.cart.length > 0 || stored.heldTickets.length > 0;
  if (!hasContent) {
    return { mode: 'NONE', ageLabel: '' };
  }

  const ageLabel = formatRelativeAgeEs(stored.updatedAt, nowMs);

  if (stored.ownerUserId && activeUserId && stored.ownerUserId !== activeUserId) {
    return { mode: 'CONFIRM_OTHER_USER', ageLabel };
  }

  const parsed = Date.parse(stored.updatedAt);
  const ageMs = Number.isNaN(parsed) ? 0 : Math.max(0, nowMs - parsed);
  if (ageMs > DRAFT_STALE_AGE_MS) {
    return { mode: 'CONFIRM_STALE', ageLabel };
  }

  return { mode: 'AUTO_RESTORED', ageLabel };
}

function formatShortRD(value: number): string {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  const hasDecimals = Math.abs(rounded % 1) > 0.001;
  return `RD$ ${rounded.toLocaleString('es-DO', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  })}`;
}

export interface ReconcileDraftResult {
  draft: PosDraftState;
  warnings: string[];
  changed: boolean;
}

/**
 * Sincroniza precios y stock del borrador contra el catálogo actual y reporta
 * de forma explícita cada cambio para que nunca ocurran ajustes silenciosos.
 */
export function reconcileDraftWithCatalog(
  draft: PosDraftState,
  productos: Producto[]
): ReconcileDraftResult {
  const byId = new Map(productos.map((p) => [p.id, p]));
  const warnings: string[] = [];
  let changed = false;

  const refreshList = (items: CartItemInput[], scopePrefix = ''): CartItemInput[] =>
    items.map((item) => {
      const fresh = byId.get(item.producto.id);
      const label = scopePrefix ? `${scopePrefix} ${item.producto.nombre}` : item.producto.nombre;

      if (!fresh) {
        if (item.producto.stock_disponible !== 0) {
          changed = true;
          warnings.push(`${label}: ya no aparece disponible en el catálogo (se agotó o fue desactivada).`);
        }
        return {
          ...item,
          producto: {
            ...item.producto,
            stock_disponible: 0,
          },
        };
      }

      let nextQty = item.cantidad;

      const oldDetalle = item.producto.precio_detalle;
      const newDetalle = fresh.precio_detalle;
      if (oldDetalle !== newDetalle) {
        changed = true;
        warnings.push(
          `${label}: el precio cambió de ${formatShortRD(oldDetalle)} a ${formatShortRD(newDetalle)}.`
        );
      } else if (
        item.tipo_precio === 'MAYOR' &&
        item.producto.precio_mayor !== fresh.precio_mayor
      ) {
        changed = true;
        warnings.push(
          `${label}: el precio al por mayor cambió de ${formatShortRD(item.producto.precio_mayor)} a ${formatShortRD(fresh.precio_mayor)}.`
        );
      }

      if (fresh.stock_disponible <= 0 && item.producto.stock_disponible > 0) {
        changed = true;
        warnings.push(
          `${label}: se quedó sin stock disponible (0 unidades). Retírala o verifica apartados en TikTok.`
        );
      } else if (fresh.stock_disponible > 0 && fresh.stock_disponible < item.cantidad) {
        changed = true;
        nextQty = fresh.stock_disponible;
        warnings.push(
          `${label}: el stock bajó a ${fresh.stock_disponible} unidad(es) (tenías ${item.cantidad}). Se ajustó la cantidad.`
        );
      } else if (
        fresh.stock_disponible !== item.producto.stock_disponible ||
        fresh.nombre !== item.producto.nombre
      ) {
        changed = true;
      }

      return {
        ...item,
        producto: fresh,
        cantidad: nextQty,
      };
    });

  const nextCart = refreshList(draft.cart);
  const nextHeldTickets = draft.heldTickets.map((ticket) => ({
    ...ticket,
    items: refreshList(ticket.items, `[Espera ${ticket.label}]`),
  }));

  return {
    draft: changed
      ? {
          ...draft,
          cart: nextCart,
          heldTickets: nextHeldTickets,
        }
      : draft,
    warnings,
    changed,
  };
}

const IDB_NAME = 'dyazlin_pos_device';
const IDB_VERSION = 1;
const IDB_STORE = 'kv';

const memoryFallback = new Map<string, unknown>();

function openLocalIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbGetValue<T>(key: string): Promise<T | null> {
  const db = await openLocalIdb();
  if (!db) {
    return (memoryFallback.get(key) as T | undefined) ?? null;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as T | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve((memoryFallback.get(key) as T | undefined) ?? null);
      };
    } catch {
      db.close();
      resolve((memoryFallback.get(key) as T | undefined) ?? null);
    }
  });
}

export async function idbSetValue<T>(key: string, value: T | null): Promise<void> {
  if (value === null) {
    memoryFallback.delete(key);
  } else {
    memoryFallback.set(key, value);
  }

  const db = await openLocalIdb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = value === null ? store.delete(key) : store.put(value, key);
      req.onsuccess = () => {
        db.close();
        resolve();
      };
      req.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
