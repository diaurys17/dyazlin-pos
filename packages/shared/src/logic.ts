import type {
  AccionPermiso,
  CartItemInput,
  ModoFiscal,
  Producto,
  RolUsuario,
  TurnoCaja,
} from './types';

export const ROLE_PERMISSIONS: Record<RolUsuario, Set<AccionPermiso>> = {
  ADMIN: new Set<AccionPermiso>([
    'VER_COSTOS_GANANCIAS',
    'EDITAR_PRODUCTOS_PRECIOS',
    'ANULAR_VENTA',
    'AUTORIZAR_DEVOLUCION',
    'DESCUENTO_ILIMITADO',
    'GESTIONAR_USUARIOS',
    'CONFIGURAR_SISTEMA',
    'VER_REPORTES_FINANCIEROS',
    'ABRIR_GAVETA_MANUAL',
  ]),
  CAJERA: new Set<AccionPermiso>([]),
  TIKTOK: new Set<AccionPermiso>([]),
};

export function canPerformAction(rol: RolUsuario, accion: AccionPermiso): boolean {
  return ROLE_PERMISSIONS[rol]?.has(accion) ?? false;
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
