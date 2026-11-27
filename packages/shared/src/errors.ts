export type AppErrorCode =
  | 'ERR_STOCK_001'
  | 'ERR_STOCK_002'
  | 'ERR_STOCK_003'
  | 'ERR_STOCK_004'
  | 'ERR_STOCK_005'
  | 'ERR_VALE_001'
  | 'ERR_VALE_002'
  | 'ERR_TICKET_001'
  | 'ERR_TICKET_002'
  | 'ERR_TICKET_003'
  | 'ERR_TICKET_004'
  | 'ERR_TICKET_005'
  | 'ERR_TICKET_006'
  | 'ERR_CAJA_001'
  | 'ERR_CAJA_002'
  | 'ERR_CAJA_003'
  | 'ERR_CAJA_004'
  | 'ERR_USER_001'
  | 'ERR_USER_002'
  | 'ERR_USER_003'
  | 'ERR_USER_004'
  | 'ERR_USER_005'
  | 'ERR_USER_006'
  | 'ERR_USER_007'
  | 'ERR_SYNC_001'
  | 'ERR_SYNC_002'
  | 'ERR_PRINT_001'
  | 'ERR_PRINT_002'
  | 'ERR_GENERIC_000'
  | 'ERR_GENERIC_001';

export interface ErrorCatalogEntry {
  message: string;
  hint: string;
}

export const ERROR_CATALOG: Record<AppErrorCode, ErrorCatalogEntry> = {
  ERR_STOCK_001: {
    message: 'Stock disponible insuficiente para cubrir esta cantidad.',
    hint: 'Reduce las piezas o revisa en TikTok & Envíos si esas unidades están apartadas.',
  },
  ERR_STOCK_002: {
    message: 'Ese código de barras ya pertenece a otra prenda en inventario.',
    hint: 'Escribe un código distinto o déjalo vacío para generar uno automático.',
  },
  ERR_STOCK_003: {
    message: 'No encontramos esa prenda en el catálogo.',
    hint: 'Actualiza el inventario o revisa en Ropa & Matriz si la prenda está activa.',
  },
  ERR_STOCK_004: {
    message: 'Ya existe una categoría con ese nombre.',
    hint: 'Elige otro nombre o selecciona la categoría existente en la lista.',
  },
  ERR_STOCK_005: {
    message: 'Esa búsqueda no devolvió una prenda única disponible.',
    hint: 'Escanea el código de barras completo o toca directamente la prenda en la lista.',
  },
  ERR_VALE_001: {
    message: 'El vale ingresado no existe o ya no tiene saldo disponible.',
    hint: 'Verifica el código impreso (ej. VALE-7K9M2A) o confirma si ya se usó en otra venta.',
  },
  ERR_VALE_002: {
    message: 'Falta validar el vale o su saldo no cubre el total a cobrar.',
    hint: 'Toca Validar sobre el código del vale o cambia a Mixto para completar la diferencia.',
  },
  ERR_TICKET_001: {
    message: 'No encontramos ese ticket en el historial de ventas.',
    hint: 'Revisa el código arriba del recibo o búscalo en Cuadre → Tickets Recientes.',
  },
  ERR_TICKET_002: {
    message: 'No se puede operar sobre una venta anulada.',
    hint: 'Busca un ticket cobrado vigente o recarga la lista para ver su estado real.',
  },
  ERR_TICKET_003: {
    message: 'La prenda o la cantidad supera lo que se vendió en ese ticket.',
    hint: 'Elige una prenda incluida en el recibo y baja la cantidad a devolver.',
  },
  ERR_TICKET_004: {
    message: 'No encontramos ese pedido de TikTok en los registros.',
    hint: 'Cambia de pestaña o recarga la vista para ver el estado actualizado.',
  },
  ERR_TICKET_005: {
    message: 'Este pedido ya fue facturado o cancelado anteriormente.',
    hint: 'Revisa las pestañas Entregados o Cancelados; no requiere otra acción.',
  },
  ERR_TICKET_006: {
    message: 'Faltan datos obligatorios para guardar el pedido de TikTok.',
    hint: 'Escribe el nombre de la clienta arriba y agrega al menos una prenda abajo.',
  },
  ERR_CAJA_001: {
    message: 'No encontramos un turno de caja abierto con ese registro.',
    hint: 'Abre un nuevo turno en Cuadre o recarga la pantalla antes de cerrarlo.',
  },
  ERR_CAJA_002: {
    message: 'El efectivo recibido no alcanza para cubrir el total.',
    hint: 'Confirma el billete que entrega la clienta o cobra combinando con pago Mixto.',
  },
  ERR_CAJA_003: {
    message: 'La suma en pago Mixto no coincide exactamente con el total.',
    hint: 'Ajusta efectivo, tarjeta y transferencia hasta completar el total exacto.',
  },
  ERR_CAJA_004: {
    message: 'Falta información obligatoria para guardar la clienta.',
    hint: 'Escribe al menos el nombre completo de la clienta e intenta de nuevo.',
  },
  ERR_USER_001: {
    message: 'Usuario o PIN incorrecto.',
    hint: 'Verifica que elegiste tu perfil arriba y vuelve a digitar tu clave numérica.',
  },
  ERR_USER_002: {
    message: 'Ese PIN no tiene permiso para autorizar esta acción.',
    hint: 'Pide a la Administradora o a una Supervisora autorizada que ingrese su clave.',
  },
  ERR_USER_003: {
    message: 'El nombre o el usuario no cumple el formato permitido.',
    hint: 'Usa mínimo 2 letras para el nombre y de 3 a 24 caracteres sin espacios para el usuario.',
  },
  ERR_USER_004: {
    message: 'Ese nombre de usuario ya está asignado a otra persona.',
    hint: 'Escoge un identificador distinto (por ejemplo, agrega un número al final).',
  },
  ERR_USER_005: {
    message: 'El PIN de acceso debe tener entre 4 y 6 números.',
    hint: 'Escribe solo dígitos del 0 al 9 (ej. 4821) sin letras ni símbolos.',
  },
  ERR_USER_006: {
    message: 'El Administrador principal está protegido y no se puede eliminar ni suspender.',
    hint: 'Puedes editar su nombre, usuario o PIN, o administrar otros perfiles del equipo.',
  },
  ERR_USER_007: {
    message: 'No puedes eliminar tu propio perfil ni dejar el sistema sin Administrador.',
    hint: 'Deja al menos un Administrador activo o entra con otro perfil autorizado.',
  },
  ERR_SYNC_001: {
    message: 'No hay conexión con la nube en este momento.',
    hint: 'Revisa tu Wi-Fi o datos móviles; en la PC de caja puedes seguir vendiendo normal.',
  },
  ERR_SYNC_002: {
    message: 'No pudimos guardar o leer la información desde la nube.',
    hint: 'Verifica tu conexión a internet e intenta de nuevo en unos segundos.',
  },
  ERR_PRINT_001: {
    message: 'No pudimos imprimir en la impresora seleccionada.',
    hint: 'Revisa que esté encendida, con papel y bien elegida en Admin / Ajustes.',
  },
  ERR_PRINT_002: {
    message: 'La apertura directa del cajón de dinero solo está disponible en la PC de Windows.',
    hint: 'Usa la llave física de la gaveta o abre el cajón desde la caja principal.',
  },
  ERR_GENERIC_000: {
    message: 'Ocurrió un inconveniente inesperado al completar la operación.',
    hint: 'Intenta de nuevo; si persiste, dile a soporte este código',
  },
  ERR_GENERIC_001: {
    message: 'No se pudo completar porque otro registro depende de este dato.',
    hint: 'Revisa que la información no esté duplicada ni vinculada a tickets previos.',
  },
};

export interface PublicAppError {
  code: AppErrorCode;
  message: string;
  hint: string;
}

export type IpcResultEnvelope<T> =
  | { ok: true; data: T }
  | { ok: false; error: PublicAppError };

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly hint: string;
  readonly technical?: string;

  constructor(
    code: AppErrorCode,
    override?: { message?: string; hint?: string; technical?: string }
  ) {
    const base = ERROR_CATALOG[code] ?? ERROR_CATALOG.ERR_GENERIC_000;
    const message = override?.message?.trim() || base.message;
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.hint = override?.hint?.trim() || base.hint;
    this.technical = override?.technical;
  }

  toPublicError(): PublicAppError {
    return {
      code: this.code,
      message: this.message,
      hint: this.hint,
    };
  }
}

export function isValidAppErrorCode(code: unknown): code is AppErrorCode {
  return typeof code === 'string' && code in ERROR_CATALOG;
}

export function isPublicAppError(val: unknown): val is PublicAppError {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return (
    isValidAppErrorCode(obj.code) &&
    typeof obj.message === 'string' &&
    typeof obj.hint === 'string'
  );
}

export function extractRawErrorDetail(err: unknown): string {
  if (err instanceof Error) return err.stack || err.message;
  if (typeof err === 'object' && err !== null) {
    if ('message' in err) {
      return String((err as { message?: unknown }).message ?? '');
    }
    try {
      return JSON.stringify(err);
    } catch {
      return String(err);
    }
  }
  return String(err ?? '');
}

/**
 * Convierte cualquier error conocido o técnico en un AppError seguro para la UI.
 * Todo error desconocido se convierte en ERR_GENERIC_000 sin exponer SQL ni red.
 */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  if (isPublicAppError(err)) {
    return new AppError(err.code, {
      message: err.message,
      hint: err.hint,
    });
  }

  const raw =
    err instanceof Error
      ? err.message.trim()
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message ?? '').trim()
        : typeof err === 'string'
          ? err.trim()
          : '';

  if (!raw) {
    return new AppError('ERR_GENERIC_000');
  }

  if (
    /failed to fetch|networkerror|err_internet_disconnected|network request failed|fetcherror|econnrefused|enotfound|etimedout/i.test(
      raw
    )
  ) {
    return new AppError('ERR_SYNC_001', { technical: raw });
  }

  if (/productos_codigo_barras_key|unique constraint failed:\s*productos\.codigo_barras/i.test(raw)) {
    return new AppError('ERR_STOCK_002', { technical: raw });
  }

  if (/stock disponible insuficiente/i.test(raw)) {
    return new AppError('ERR_STOCK_001', { technical: raw });
  }

  if (/venta.*anulada|ya fue anulada/i.test(raw)) {
    return new AppError('ERR_TICKET_002', { technical: raw });
  }

  if (/administrador principal.*protegido/i.test(raw)) {
    return new AppError('ERR_USER_006', { technical: raw });
  }

  if (/categorias_nombre_key|unique constraint failed:\s*categorias\.nombre/i.test(raw)) {
    return new AppError('ERR_STOCK_004', { technical: raw });
  }

  if (/usuarios_username_key|unique constraint failed:\s*usuarios\.username/i.test(raw)) {
    return new AppError('ERR_USER_004', { technical: raw });
  }

  if (/violates foreign key constraint|sqlite_constraint_foreignkey|foreign key constraint/i.test(raw)) {
    return new AppError('ERR_GENERIC_001', { technical: raw });
  }

  if (/winspool|openprinter|tiempo agotado conectando a impresora|printer/i.test(raw)) {
    return new AppError('ERR_PRINT_001', { technical: raw });
  }

  // Cualquier error técnico o desconocido pasa a ERR_GENERIC_000 (detalle técnico solo al log)
  return new AppError('ERR_GENERIC_000', { technical: raw });
}

export function toIpcSuccessEnvelope<T>(data: T): IpcResultEnvelope<T> {
  return { ok: true, data };
}

export function toIpcFailureEnvelope(err: unknown): IpcResultEnvelope<never> {
  const appErr = toAppError(err);
  return {
    ok: false,
    error: appErr.toPublicError(),
  };
}

export function unwrapIpcEnvelope<T>(payload: IpcResultEnvelope<T>): T {
  if (
    payload &&
    typeof payload === 'object' &&
    'ok' in payload
  ) {
    if (payload.ok) {
      return payload.data;
    }
    throw toAppError(payload.error);
  }
  return payload as T;
}
