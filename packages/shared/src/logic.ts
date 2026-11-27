import type {
  AccionPermiso,
  CartItemInput,
  ModoFiscal,
  PermisosPersonalizados,
  Producto,
  RolUsuario,
  SaveUsuarioInput,
  TurnoCaja,
  Usuario,
} from './types';

const ALL_PERMISSIONS: AccionPermiso[] = [
  'VER_COSTOS_GANANCIAS',
  'EDITAR_PRODUCTOS_PRECIOS',
  'ANULAR_VENTA',
  'AUTORIZAR_DEVOLUCION',
  'DESCUENTO_ILIMITADO',
  'GESTIONAR_USUARIOS',
  'CONFIGURAR_SISTEMA',
  'VER_REPORTES_FINANCIEROS',
  'ABRIR_GAVETA_MANUAL',
];

export const ROLE_PERMISSIONS: Record<RolUsuario, Set<AccionPermiso>> = {
  ADMIN: new Set<AccionPermiso>(ALL_PERMISSIONS),
  SUPERVISOR: new Set<AccionPermiso>([
    'EDITAR_PRODUCTOS_PRECIOS',
    'ANULAR_VENTA',
    'AUTORIZAR_DEVOLUCION',
    'DESCUENTO_ILIMITADO',
    'ABRIR_GAVETA_MANUAL',
  ]),
  CAJERA: new Set<AccionPermiso>([]),
  TIKTOK: new Set<AccionPermiso>([]),
};

export const ROLE_LABELS: Record<RolUsuario, string> = {
  ADMIN: 'Administrador',
  SUPERVISOR: 'Supervisor',
  CAJERA: 'Cajero',
  TIKTOK: 'TikTok & Envíos',
};

export const ROLE_DESCRIPTIONS: Record<RolUsuario, string> = {
  ADMIN: 'Control total del negocio: reportes, costos, configuración y gestión de usuarios.',
  SUPERVISOR: 'Encargado de tienda: puede editar prendas, anular tickets, autorizar cambios y descuentos.',
  CAJERA: 'Operación diaria de caja: cobrar, abrir/cerrar su turno, pedidos, clientas e inventario.',
  TIKTOK: 'Enfocado en pedidos de TikTok Live, apartados, envíos y consulta de stock.',
};

export const PERMISSION_DEFINITIONS: Array<{
  key: AccionPermiso;
  label: string;
  description: string;
}> = [
  {
    key: 'EDITAR_PRODUCTOS_PRECIOS',
    label: 'Crear y editar prendas / precios',
    description: 'Agregar ropa, lotes, ajustar inventario y modificar precios.',
  },
  {
    key: 'DESCUENTO_ILIMITADO',
    label: 'Descuentos sin límite de cajera',
    description: 'Aplicar cualquier descuento o precio manual sin pedir PIN de admin.',
  },
  {
    key: 'ABRIR_GAVETA_MANUAL',
    label: 'Abrir gaveta manualmente',
    description: 'Abrir el cajón de dinero sin realizar una venta en efectivo.',
  },
  {
    key: 'AUTORIZAR_DEVOLUCION',
    label: 'Autorizar cambios y vales',
    description: 'Emitir notas de crédito y devoluciones de prendas directamente.',
  },
  {
    key: 'ANULAR_VENTA',
    label: 'Anular ventas y tickets',
    description: 'Cancelar facturas ya cobradas y devolver prendas al stock.',
  },
  {
    key: 'VER_COSTOS_GANANCIAS',
    label: 'Ver costos y márgenes de ganancia',
    description: 'Visualizar el costo de compra de cada prenda en inventario.',
  },
  {
    key: 'VER_REPORTES_FINANCIEROS',
    label: 'Dashboard y reportes financieros',
    description: 'Ver totales de ventas, utilidad neta y diferencias de cuadre.',
  },
  {
    key: 'GESTIONAR_USUARIOS',
    label: 'Gestionar usuarios y roles',
    description: 'Crear, editar, suspender o eliminar empleados y asignar permisos.',
  },
  {
    key: 'CONFIGURAR_SISTEMA',
    label: 'Configurar tienda e impresoras',
    description: 'Cambiar datos del negocio, impresoras, pie de ticket y actualizaciones.',
  },
];

export type PermissionSubject =
  | RolUsuario
  | Pick<Usuario, 'rol' | 'permisos'>
  | null
  | undefined;

export function getEffectivePermissions(subject: PermissionSubject): Set<AccionPermiso> {
  if (!subject) return new Set<AccionPermiso>();
  if (typeof subject === 'string') {
    return new Set(ROLE_PERMISSIONS[subject] ?? []);
  }
  if (subject.rol === 'ADMIN') {
    return new Set(ALL_PERMISSIONS);
  }
  const effective = new Set<AccionPermiso>(ROLE_PERMISSIONS[subject.rol] ?? []);
  if (subject.permisos) {
    for (const key of ALL_PERMISSIONS) {
      const override = subject.permisos[key];
      if (override === true) effective.add(key);
      else if (override === false) effective.delete(key);
    }
  }
  return effective;
}

export function canPerformAction(subject: PermissionSubject, accion: AccionPermiso): boolean {
  return getEffectivePermissions(subject).has(accion);
}

export function buildPermissionMapForRole(
  rol: RolUsuario,
  overrides?: PermisosPersonalizados | null
): Record<AccionPermiso, boolean> {
  const effective = getEffectivePermissions({ rol, permisos: overrides ?? null });
  const map = {} as Record<AccionPermiso, boolean>;
  for (const key of ALL_PERMISSIONS) {
    map[key] = effective.has(key);
  }
  return map;
}

export function compactCustomPermissions(
  rol: RolUsuario,
  selected: Partial<Record<AccionPermiso, boolean>> | null | undefined
): PermisosPersonalizados | null {
  if (rol === 'ADMIN' || !selected) return null;
  const defaults = ROLE_PERMISSIONS[rol] ?? new Set<AccionPermiso>();
  const diff: PermisosPersonalizados = {};
  let hasDiff = false;
  for (const key of ALL_PERMISSIONS) {
    const defaultVal = defaults.has(key);
    const chosenVal = selected[key];
    if (typeof chosenVal === 'boolean' && chosenVal !== defaultVal) {
      diff[key] = chosenVal;
      hasDiff = true;
    }
  }
  return hasDiff ? diff : null;
}

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9._-]/g, '');
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin.trim());
}

export function generateRandomPin(): string {
  let code = '';
  do {
    code = String(Math.floor(1000 + Math.random() * 9000));
  } while (code === '1234' || code === '0000' || /^(\d)\1{3}$/.test(code));
  return code;
}

export function prepareUsuarioSave(
  input: SaveUsuarioInput,
  allUsers: Usuario[],
  nowIso: string,
  generateId: () => string
): Usuario {
  const nombre = input.nombre.trim();
  if (nombre.length < 2) {
    throw new Error('El nombre completo debe tener al menos 2 caracteres.');
  }

  const username = normalizeUsername(input.username);
  if (username.length < 3 || username.length > 24) {
    throw new Error('El usuario debe tener entre 3 y 24 caracteres (letras minúsculas, números, punto o guion).');
  }

  const existing = input.id ? allUsers.find((u) => u.id === input.id) : undefined;
  if (input.id && !existing) {
    throw new Error('El usuario que intentas modificar ya no existe.');
  }

  const targetId = existing?.id ?? generateId();
  const duplicate = allUsers.find(
    (u) => u.username.trim().toLowerCase() === username && u.id !== targetId
  );
  if (duplicate) {
    throw new Error(`El usuario "@${username}" ya está asignado a ${duplicate.nombre}.`);
  }

  const rawPin = (input.pin_caja ?? '').trim();
  let finalPin = existing?.pin_caja ?? '';
  if (!existing) {
    if (!isValidPin(rawPin)) {
      throw new Error('El PIN de acceso debe tener entre 4 y 6 dígitos numéricos.');
    }
    finalPin = rawPin;
  } else if (rawPin.length > 0) {
    if (!isValidPin(rawPin)) {
      throw new Error('El nuevo PIN debe tener entre 4 y 6 dígitos numéricos.');
    }
    finalPin = rawPin;
  }

  const activo = input.activo ?? existing?.activo ?? true;
  const esProtegido = existing?.es_protegido ?? false;

  if (esProtegido) {
    if (input.rol !== 'ADMIN') {
      throw new Error('El Administrador principal está protegido y debe conservar el rol Administrador.');
    }
    if (!activo) {
      throw new Error('El Administrador principal está protegido y no se puede suspender.');
    }
  }

  if (existing && existing.rol === 'ADMIN' && existing.activo && (input.rol !== 'ADMIN' || !activo)) {
    const hasOtherActiveAdmin = allUsers.some(
      (u) => u.id !== existing.id && u.rol === 'ADMIN' && u.activo
    );
    if (!hasOtherActiveAdmin) {
      throw new Error('Debe permanecer al menos un Administrador activo en el sistema.');
    }
  }

  let permisos: PermisosPersonalizados | null = null;
  if (input.rol !== 'ADMIN') {
    if (input.permisos !== undefined) {
      permisos = compactCustomPermissions(input.rol, input.permisos);
    } else if (existing && existing.rol === input.rol) {
      permisos = existing.permisos;
    }
  }

  return {
    id: targetId,
    nombre,
    username,
    pin_caja: finalPin,
    rol: input.rol,
    activo,
    telefono: (input.telefono ?? existing?.telefono ?? '').trim(),
    notas: (input.notas ?? existing?.notas ?? '').trim(),
    permisos,
    es_protegido: esProtegido,
    ultimo_acceso: existing?.ultimo_acceso ?? null,
    created_at: existing?.created_at ?? nowIso,
    updated_at: nowIso,
  };
}

export function assertCanDeleteUsuario(
  target: Usuario | undefined,
  actorId: string,
  allUsers: Usuario[]
): Usuario {
  if (!target) {
    throw new Error('El usuario no existe o ya fue eliminado.');
  }
  if (target.id === actorId) {
    throw new Error('No puedes eliminar ni dar de baja tu propio usuario mientras tienes sesión abierta.');
  }
  if (target.es_protegido) {
    throw new Error('El Administrador principal no se puede eliminar, solo modificar.');
  }
  if (target.rol === 'ADMIN' && target.activo) {
    const hasOtherActiveAdmin = allUsers.some(
      (u) => u.id !== target.id && u.rol === 'ADMIN' && u.activo
    );
    if (!hasOtherActiveAdmin) {
      throw new Error('No se puede eliminar al único Administrador activo del sistema.');
    }
  }
  return target;
}

export function normalizeMultilineText(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n');
}

export function humanizePosError(
  err: unknown,
  fallback = 'Ocurrió un problema inesperado. Intenta de nuevo.'
): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : String(err ?? '');
  const msg = raw.trim();
  if (!msg) return fallback;

  if (/failed to fetch|networkerror|err_internet_disconnected|network request failed/i.test(msg)) {
    return 'No hay conexión con la nube en este momento. Verifica tu internet e intenta nuevamente.';
  }
  if (/productos_codigo_barras_key|codigo_barras.*unique/i.test(msg)) {
    return 'Ese código de barras ya pertenece a otra prenda. Cambia el código o déjalo vacío para generar uno automático.';
  }
  if (/categorias_nombre_key|categorias.*unique/i.test(msg)) {
    return 'Ya existe una categoría con ese nombre. Elige uno distinto.';
  }
  if (/usuarios_username_key/i.test(msg)) {
    return 'Ese nombre de usuario ya está ocupado. Elige otro identificador.';
  }
  if (/violates foreign key constraint/i.test(msg)) {
    return 'No se pudo completar porque otro registro todavía depende de este elemento.';
  }
  return msg;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatRD(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `RD$ ${safe.toLocaleString('es-DO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateDO(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('es-DO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Resuelve el precio unitario según la tarifa seleccionada o el mínimo de mayoreo.
 */
export function resolveUnitPrice(
  producto: Pick<Producto, 'precio_detalle' | 'precio_mayor' | 'minimo_mayor'>,
  cantidad: number,
  tipoPrecio: 'DETALLE' | 'MAYOR' | 'MANUAL',
  precioManual?: number
): { unitPrice: number; appliedTier: 'DETALLE' | 'MAYOR' | 'MANUAL' } {
  if (tipoPrecio === 'MANUAL' && typeof precioManual === 'number' && precioManual >= 0) {
    return { unitPrice: roundMoney(precioManual), appliedTier: 'MANUAL' };
  }

  if (tipoPrecio === 'MAYOR') {
    const mayor = producto.precio_mayor > 0 ? producto.precio_mayor : producto.precio_detalle;
    return { unitPrice: roundMoney(mayor), appliedTier: 'MAYOR' };
  }

  // Si está en modo DETALLE pero alcanzó la cantidad mínima al por mayor, aplica precio mayor automáticamente
  if (
    producto.minimo_mayor > 1 &&
    cantidad >= producto.minimo_mayor &&
    producto.precio_mayor > 0 &&
    producto.precio_mayor < producto.precio_detalle
  ) {
    return { unitPrice: roundMoney(producto.precio_mayor), appliedTier: 'MAYOR' };
  }

  return { unitPrice: roundMoney(producto.precio_detalle), appliedTier: 'DETALLE' };
}

export interface ComputedCartSummary {
  items: Array<{
    producto_id: string;
    codigo_snapshot: string;
    nombre_snapshot: string;
    talla_snapshot: string;
    cantidad: number;
    tipo_precio: 'DETALLE' | 'MAYOR' | 'MANUAL';
    precio_unitario: number;
    costo_unitario_snapshot: number;
    descuento: number;
    subtotal: number;
  }>;
  subtotal: number;
  descuento_total: number;
  itbis_total: number;
  costo_envio: number;
  total: number;
}

/**
 * Calcula totales de una venta o pedido.
 * En modo INTERNO (informal actual), el ITBIS es 0.
 * Cuando se active el módulo NCF/ECF de la DGII, se aplica tasa_itbis (18% en RD).
 */
export function calculateCartTotals(
  cartItems: CartItemInput[],
  options: {
    descuentoGlobal?: number;
    costoEnvio?: number;
    modoFiscal?: ModoFiscal;
    tasaItbis?: number;
  } = {}
): ComputedCartSummary {
  const descuentoGlobal = Math.max(0, roundMoney(options.descuentoGlobal ?? 0));
  const costoEnvio = Math.max(0, roundMoney(options.costoEnvio ?? 0));
  const modoFiscal = options.modoFiscal ?? 'INTERNO';
  const tasaItbis = modoFiscal === 'INTERNO' ? 0 : Math.max(0, options.tasaItbis ?? 0.18);

  let subtotalBruto = 0;
  let descuentoItems = 0;

  const computedItems = cartItems.map((item) => {
    const cantidad = Math.max(1, Math.floor(item.cantidad));
    const { unitPrice, appliedTier } = resolveUnitPrice(
      item.producto,
      cantidad,
      item.tipo_precio,
      item.precio_manual
    );
    const descUnitario = Math.max(0, roundMoney(item.descuento_unitario ?? 0));
    const lineGross = roundMoney(unitPrice * cantidad);
    const lineDiscount = Math.min(lineGross, roundMoney(descUnitario * cantidad));
    const lineSubtotal = roundMoney(lineGross - lineDiscount);

    subtotalBruto = roundMoney(subtotalBruto + lineGross);
    descuentoItems = roundMoney(descuentoItems + lineDiscount);

    return {
      producto_id: item.producto.id,
      codigo_snapshot: item.producto.codigo_barras,
      nombre_snapshot: item.producto.nombre,
      talla_snapshot: item.producto.talla || 'Única',
      cantidad,
      tipo_precio: appliedTier,
      precio_unitario: unitPrice,
      costo_unitario_snapshot: roundMoney(item.producto.costo_compra),
      descuento: lineDiscount,
      subtotal: lineSubtotal,
    };
  });

  const netoProductosSinEnvio = Math.max(
    0,
    roundMoney(subtotalBruto - descuentoItems - descuentoGlobal)
  );
  const descuentoTotal = roundMoney(
    descuentoItems + Math.min(descuentoGlobal, Math.max(0, subtotalBruto - descuentoItems))
  );
  const itbisTotal = modoFiscal === 'INTERNO' ? 0 : roundMoney(netoProductosSinEnvio * tasaItbis);
  const total = roundMoney(netoProductosSinEnvio + itbisTotal + costoEnvio);

  return {
    items: computedItems,
    subtotal: subtotalBruto,
    descuento_total: descuentoTotal,
    itbis_total: itbisTotal,
    costo_envio: costoEnvio,
    total,
  };
}

export function calculateCashChange(totalAPagar: number, montoRecibido: number): number {
  const diff = roundMoney(montoRecibido - totalAPagar);
  return diff > 0 ? diff : 0;
}

export function calculateCuadreVariance(
  turno: Pick<TurnoCaja, 'fondo_inicial' | 'efectivo_esperado' | 'tarjeta_esperado' | 'transferencia_esperado'>,
  contado: { efectivo_contado: number; tarjeta_contado: number; transferencia_contado: number }
): {
  total_esperado: number;
  total_contado: number;
  diferencia_efectivo: number;
  diferencia_tarjeta: number;
  diferencia_transferencia: number;
  diferencia_total: number;
} {
  const esperadoEfectivoConFondo = roundMoney(turno.fondo_inicial + turno.efectivo_esperado);
  const diffEfectivo = roundMoney(contado.efectivo_contado - esperadoEfectivoConFondo);
  const diffTarjeta = roundMoney(contado.tarjeta_contado - turno.tarjeta_esperado);
  const diffTransfer = roundMoney(contado.transferencia_contado - turno.transferencia_esperado);

  const totalEsperado = roundMoney(
    esperadoEfectivoConFondo + turno.tarjeta_esperado + turno.transferencia_esperado
  );
  const totalContado = roundMoney(
    contado.efectivo_contado + contado.tarjeta_contado + contado.transferencia_contado
  );

  return {
    total_esperado: totalEsperado,
    total_contado: totalContado,
    diferencia_efectivo: diffEfectivo,
    diferencia_tarjeta: diffTarjeta,
    diferencia_transferencia: diffTransfer,
    diferencia_total: roundMoney(totalContado - totalEsperado),
  };
}

/**
 * Genera un código corto y limpio optimizado para imprimirse en stickers pequeños de 1.25" x 1.00".
 * Máximo 10 caracteres alfanuméricos para que Code-128 no quede comprimido y el lector 2D lo lea al instante.
 */
export function generateCompactBarcode(prefix = 'DY', sequenceNumber?: number): string {
  const cleanPrefix = prefix
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3) || 'DY';

  if (typeof sequenceNumber === 'number' && sequenceNumber > 0) {
    return `${cleanPrefix}${String(sequenceNumber).padStart(5, '0')}`;
  }

  const timePart = Date.now().toString(36).toUpperCase().slice(-4);
  const randPart = Math.floor(10 + Math.random() * 89).toString();
  return `${cleanPrefix}${timePart}${randPart}`.slice(0, 10);
}

export function generateVoucherCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `VALE-${suffix}`;
}

export function generateUniqueFolio(prefix: 'T' | 'TK'): string {
  const time36 = Date.now().toString(36).toUpperCase().slice(-5);
  const rand = Math.floor(10 + Math.random() * 89);
  return `${prefix}-${time36}${rand}`;
}

export function getLocalDateInputValue(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function localDateRangeToUtcIso(
  fechaInicio: string,
  fechaFin: string
): { startIso: string; endIso: string } {
  const start = new Date(`${fechaInicio}T00:00:00`);
  const end = new Date(`${fechaFin}T23:59:59.999`);
  return {
    startIso: Number.isNaN(start.getTime()) ? `${fechaInicio}T00:00:00.000Z` : start.toISOString(),
    endIso: Number.isNaN(end.getTime()) ? `${fechaFin}T23:59:59.999Z` : end.toISOString(),
  };
}
