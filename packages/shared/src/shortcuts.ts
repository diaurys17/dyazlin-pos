export type ShortcutId =
  | 'TOGGLE_HELP'
  | 'FOCUS_SEARCH'
  | 'HOLD_OR_VIEW_TICKETS'
  | 'CLEAR_CART'
  | 'CHECKOUT'
  | 'OPEN_COMMAND_PALETTE'
  | 'OPEN_SHORTCUTS_SHEET'
  | 'CLOSE_OVERLAY';

export type ShortcutCategory = 'CAJA' | 'NAVEGACION' | 'AYUDA';

export interface ShortcutKeyBinding {
  /** Valor esperado de KeyboardEvent.key (en minúsculas para comparación case-insensitive). */
  readonly keys: readonly string[];
  readonly ctrlOrMeta?: boolean;
  readonly alt?: boolean;
  /** Por defecto exige shift = false; 'any' permite Shift (útil para '?' en teclado ES/US). */
  readonly shift?: boolean | 'any';
}

export interface ShortcutDefinition {
  readonly id: ShortcutId;
  /** Tecla corta principal pensada para mostrar en botones y badges (ej. F12, Ctrl+K). */
  readonly tecla: string;
  /** Lista completa de combinaciones aceptadas para mostrar en la hoja de atajos. */
  readonly teclas: readonly string[];
  readonly etiqueta: string;
  readonly descripcion: string;
  readonly categoria: ShortcutCategory;
  readonly categoriaEtiqueta: string;
  /** Si es true, no se dispara cuando el foco está en input, textarea, select o contenteditable. */
  readonly ignoreInEditable: boolean;
  readonly bindings: readonly ShortcutKeyBinding[];
}

export interface ShortcutTargetLike {
  tagName?: unknown;
  isContentEditable?: unknown;
  contentEditable?: unknown;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
}

export interface ShortcutEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
  target?: unknown;
}

export const SHORTCUT_CATEGORY_LABELS: Record<ShortcutCategory, string> = {
  CAJA: 'Caja y Ventas',
  NAVEGACION: 'Navegación Rápida',
  AYUDA: 'Ayuda y Atajos',
};

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const CONTENT_EDITABLE_VALUES = new Set(['', 'true', 'plaintext-only']);
const EDITABLE_SELECTOR =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]';

/**
 * Fuente única de verdad para los atajos de teclado del POS.
 */
export const POS_SHORTCUTS: Record<ShortcutId, ShortcutDefinition> = {
  TOGGLE_HELP: {
    id: 'TOGGLE_HELP',
    tecla: 'F1',
    teclas: ['F1'],
    etiqueta: 'Ayuda contextual',
    descripcion: 'Muestra u oculta las ayudas rápidas de la pantalla actual.',
    categoria: 'AYUDA',
    categoriaEtiqueta: SHORTCUT_CATEGORY_LABELS.AYUDA,
    ignoreInEditable: false,
    bindings: [{ keys: ['f1'] }],
  },
  FOCUS_SEARCH: {
    id: 'FOCUS_SEARCH',
    tecla: 'F2',
    teclas: ['F2'],
    etiqueta: 'Buscar o escanear',
    descripcion: 'Lleva el cursor directo al buscador para escanear o escribir una prenda.',
    categoria: 'CAJA',
    categoriaEtiqueta: SHORTCUT_CATEGORY_LABELS.CAJA,
    ignoreInEditable: false,
    bindings: [{ keys: ['f2'] }],
  },
  HOLD_OR_VIEW_TICKETS: {
    id: 'HOLD_OR_VIEW_TICKETS',
    tecla: 'F8',
    teclas: ['F8'],
    etiqueta: 'Venta en espera',
    descripcion: 'Pausa la venta actual o abre las cuentas guardadas en espera.',
    categoria: 'CAJA',
    categoriaEtiqueta: SHORTCUT_CATEGORY_LABELS.CAJA,
    ignoreInEditable: false,
    bindings: [{ keys: ['f8'] }],
  },
  CLEAR_CART: {
    id: 'CLEAR_CART',
    tecla: 'F9',
    teclas: ['F9'],
    etiqueta: 'Limpiar carrito',
    descripcion: 'Vacía las prendas del carrito actual previa confirmación.',
    categoria: 'CAJA',
    categoriaEtiqueta: SHORTCUT_CATEGORY_LABELS.CAJA,
    ignoreInEditable: false,
    bindings: [{ keys: ['f9'] }],
  },
  CHECKOUT: {
    id: 'CHECKOUT',
    tecla: 'F12',
    teclas: ['F12', 'Ctrl+Enter'],
    etiqueta: 'Cobrar venta',
    descripcion: 'Completa el cobro del carrito actual e imprime el recibo.',
    categoria: 'CAJA',
    categoriaEtiqueta: SHORTCUT_CATEGORY_LABELS.CAJA,
    ignoreInEditable: false,
    bindings: [{ keys: ['f12'] }, { keys: ['enter'], ctrlOrMeta: true }],
  },
  OPEN_COMMAND_PALETTE: {
    id: 'OPEN_COMMAND_PALETTE',
    tecla: 'Ctrl+K',
    teclas: ['Ctrl+K'],
    etiqueta: 'Paleta rápida',
    descripcion: 'Abre la paleta rápida para ir a cualquier pantalla o acción.',
    categoria: 'NAVEGACION',
    categoriaEtiqueta: SHORTCUT_CATEGORY_LABELS.NAVEGACION,
    ignoreInEditable: false,
    bindings: [{ keys: ['k'], ctrlOrMeta: true }],
  },
  OPEN_SHORTCUTS_SHEET: {
    id: 'OPEN_SHORTCUTS_SHEET',
    tecla: '?',
    teclas: ['?'],
    etiqueta: 'Hoja de atajos',
    descripcion: 'Abre esta guía rápida de atajos cuando no estás escribiendo en un campo.',
    categoria: 'AYUDA',
    categoriaEtiqueta: SHORTCUT_CATEGORY_LABELS.AYUDA,
    ignoreInEditable: true,
    bindings: [{ keys: ['?'], shift: 'any' }],
  },
  CLOSE_OVERLAY: {
    id: 'CLOSE_OVERLAY',
    tecla: 'Esc',
    teclas: ['Esc'],
    etiqueta: 'Cerrar ventana o aviso',
    descripcion: 'Cierra el modal, paleta rápida, hoja de atajos o tooltip abierto.',
    categoria: 'NAVEGACION',
    categoriaEtiqueta: SHORTCUT_CATEGORY_LABELS.NAVEGACION,
    ignoreInEditable: false,
    bindings: [{ keys: ['escape', 'esc'] }],
  },
};

export const POS_SHORTCUT_LIST: readonly ShortcutDefinition[] = [
  POS_SHORTCUTS.TOGGLE_HELP,
  POS_SHORTCUTS.FOCUS_SEARCH,
  POS_SHORTCUTS.HOLD_OR_VIEW_TICKETS,
  POS_SHORTCUTS.CLEAR_CART,
  POS_SHORTCUTS.CHECKOUT,
  POS_SHORTCUTS.OPEN_COMMAND_PALETTE,
  POS_SHORTCUTS.OPEN_SHORTCUTS_SHEET,
  POS_SHORTCUTS.CLOSE_OVERLAY,
];

/**
 * Indica si el foco/destino de un evento está dentro de un campo editable
 * (`input`, `textarea`, `select` o `contenteditable`) para evitar disparos accidentales.
 */
export function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as ShortcutTargetLike;

  if (typeof el.tagName === 'string' && EDITABLE_TAGS.has(el.tagName.toUpperCase())) {
    return true;
  }

  if (el.isContentEditable === true) {
    return true;
  }

  if (typeof el.contentEditable === 'string') {
    const mode = el.contentEditable.toLowerCase();
    if (CONTENT_EDITABLE_VALUES.has(mode)) return true;
  }

  if (typeof el.getAttribute === 'function') {
    const attr = el.getAttribute('contenteditable');
    if (attr !== null && CONTENT_EDITABLE_VALUES.has(attr.toLowerCase())) {
      return true;
    }
  }

  if (typeof el.closest === 'function') {
    try {
      if (el.closest(EDITABLE_SELECTOR)) return true;
    } catch {
      return false;
    }
  }

  return false;
}

function matchesBinding(event: ShortcutEventLike, binding: ShortcutKeyBinding): boolean {
  const key = event.key.toLowerCase();
  if (!binding.keys.includes(key)) return false;

  const hasCtrlOrMeta = Boolean(event.ctrlKey || event.metaKey);
  const expectCtrlOrMeta = Boolean(binding.ctrlOrMeta);
  if (hasCtrlOrMeta !== expectCtrlOrMeta) return false;

  const hasAlt = Boolean(event.altKey);
  const expectAlt = Boolean(binding.alt);
  if (hasAlt !== expectAlt) return false;

  if (binding.shift !== 'any') {
    const hasShift = Boolean(event.shiftKey);
    const expectShift = Boolean(binding.shift);
    if (hasShift !== expectShift) return false;
  }

  return true;
}

/**
 * Evalúa si un evento de teclado coincide con el atajo indicado,
 * respetando el bloqueo automático en campos editables cuando corresponde.
 */
export function matchesShortcut(event: ShortcutEventLike, shortcutId: ShortcutId): boolean {
  if (!event || typeof event.key !== 'string' || event.isComposing) return false;

  const def = POS_SHORTCUTS[shortcutId];
  if (!def) return false;

  if (def.ignoreInEditable && isEditableTarget(event.target)) {
    return false;
  }

  return def.bindings.some((binding) => matchesBinding(event, binding));
}

/**
 * Devuelve la definición del primer atajo que coincide con el evento o `null`.
 */
export function findMatchingShortcut(event: ShortcutEventLike): ShortcutDefinition | null {
  for (const def of POS_SHORTCUT_LIST) {
    if (matchesShortcut(event, def.id)) return def;
  }
  return null;
}
