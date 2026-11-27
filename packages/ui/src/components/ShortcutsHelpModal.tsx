import { useEffect, useId, useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import {
  matchesShortcut,
  POS_SHORTCUT_LIST,
  type ShortcutCategory,
  type ShortcutDefinition,
} from '@yazlin/shared';

interface ShortcutsHelpModalProps {
  open: boolean;
  onClose: () => void;
}

const CATEGORY_GROUPS: ReadonlyArray<{ id: ShortcutCategory; title: string }> = [
  { id: 'CAJA', title: 'Caja' },
  { id: 'NAVEGACION', title: 'Navegación' },
  { id: 'AYUDA', title: 'Ayuda' },
];

function ShortcutKeyBadges({ teclas }: { teclas: readonly string[] }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
      {teclas.map((combo, idx) => (
        <span key={combo} className="inline-flex items-center gap-1">
          {idx > 0 && <span className="text-boutique-secondary text-[10px] font-semibold">o</span>}
          <kbd className="boutique-muted text-gold rounded-md border border-[#C5A059]/45 px-2 py-0.5 font-mono text-[11px] font-black shadow-2xs">
            {combo}
          </kbd>
        </span>
      ))}
    </div>
  );
}

function ShortcutRow({ item }: { item: ShortcutDefinition }) {
  return (
    <li className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] px-3 py-2.5">
      <div className="min-w-0">
        <div className="text-xs font-bold leading-snug">{item.etiqueta}</div>
        <p className="text-boutique-secondary mt-0.5 text-[11px] leading-snug">
          {item.descripcion}
        </p>
      </div>
      <ShortcutKeyBadges teclas={item.teclas} />
    </li>
  );
}

/**
 * Modal visual de atajos de teclado y ayuda rápida del POS, compatible con tema Claro y modo Gala.
 */
export function ShortcutsHelpModal({ open, onClose }: ShortcutsHelpModalProps) {
  const titleId = useId();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    lastFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (matchesShortcut(e, 'CLOSE_OVERLAY')) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      lastFocusedRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-4"
    >
      <div className="boutique-card flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="bg-gold-soft rounded-xl border border-[#C5A059]/45 p-2 text-[#C5A059]">
              <Keyboard className="h-5 w-5" />
            </div>
            <div>
              <h2 id={titleId} className="font-editorial text-xl font-bold leading-tight">
                Atajos de Teclado y Ayuda Rápida
              </h2>
              <p className="text-boutique-secondary mt-0.5 text-xs">
                Agiliza cobros y búsquedas sin soltar el lector. Presiona <kbd className="font-mono font-bold">F1</kbd> o{' '}
                <kbd className="font-mono font-bold">?</kbd> para abrirla en cualquier momento.
              </p>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana de atajos"
            className="text-boutique-secondary flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl transition hover:bg-[#C5A059]/10 hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A059]/60"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {CATEGORY_GROUPS.map((group) => {
            const items = POS_SHORTCUT_LIST.filter((s) => s.categoria === group.id);
            if (items.length === 0) return null;
            return (
              <section key={group.id} aria-label={`Atajos de ${group.title}`}>
                <h3 className="text-gold mb-2 text-[11px] font-black uppercase tracking-wider">
                  {group.title}
                </h3>
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {items.map((item) => (
                    <ShortcutRow key={item.id} item={item} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-5 py-3">
          <span className="text-boutique-secondary text-[11px]">
            Tip: el ícono <b className="text-gold">(?)</b> al lado de cada función muestra qué hace sin salir de la pantalla.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="btn-gold min-h-[44px] shrink-0 rounded-xl px-4 py-2 text-xs font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A059]"
          >
            Entendido (Esc)
          </button>
        </div>
      </div>
    </div>
  );
}
