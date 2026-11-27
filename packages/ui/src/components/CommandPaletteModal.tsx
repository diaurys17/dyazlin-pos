import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search, X, type LucideIcon } from 'lucide-react';
import { matchesShortcut } from '@yazlin/shared';

export interface CommandPaletteItem {
  id: string;
  label: string;
  description?: string;
  category: 'Pantallas' | 'Acciones';
  keywords?: readonly string[];
  icon?: LucideIcon;
  shortcutHint?: string;
  active?: boolean;
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  items: readonly CommandPaletteItem[];
  onClose: () => void;
}

const PALETTE_GROUPS: ReadonlyArray<CommandPaletteItem['category']> = ['Pantallas', 'Acciones'];

function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function matchesPaletteQuery(item: CommandPaletteItem, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  const haystack = normalizeSearchText(
    [item.label, item.description ?? '', item.category, ...(item.keywords ?? [])].join(' ')
  );
  return tokens.every((t) => haystack.includes(t));
}

/**
 * Paleta rápida de comandos (Ctrl+K) compatible con tema Claro y modo Gala.
 */
export function CommandPaletteModal({ open, items, onClose }: CommandPaletteModalProps) {
  const titleId = useId();
  const listboxId = useId();
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const restoreFocusOnCloseRef = useRef(true);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const filtered = useMemo(() => {
    const q = normalizeSearchText(query);
    return items.filter((item) => matchesPaletteQuery(item, q));
  }, [items, query]);

  const activeIndex =
    filtered.length === 0 ? -1 : Math.max(0, Math.min(highlightedIndex, filtered.length - 1));

  const executeItem = (item: CommandPaletteItem) => {
    restoreFocusOnCloseRef.current = false;
    onCloseRef.current();
    item.onSelect();
  };

  const stateRef = useRef({ filtered, activeIndex, executeItem });
  stateRef.current = { filtered, activeIndex, executeItem };

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;

    restoreFocusOnCloseRef.current = true;
    lastFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery('');
    setHighlightedIndex(0);

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 0);

    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (matchesShortcut(e, 'CLOSE_OVERLAY')) {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }

      const { filtered: currentFiltered, activeIndex: currentIdx, executeItem: runItem } =
        stateRef.current;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (currentFiltered.length === 0) return;
        setHighlightedIndex((prev) => (prev + 1) % currentFiltered.length);
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (currentFiltered.length === 0) return;
        setHighlightedIndex((prev) => (prev - 1 + currentFiltered.length) % currentFiltered.length);
        return;
      }

      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (document.activeElement === closeBtnRef.current) return;
        if (currentIdx >= 0 && currentIdx < currentFiltered.length) {
          e.preventDefault();
          e.stopPropagation();
          runItem(currentFiltered[currentIdx]);
        }
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown, true);
      if (restoreFocusOnCloseRef.current) {
        lastFocusedRef.current?.focus();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 p-3 pt-12 backdrop-blur-xs sm:p-4 sm:pt-20"
    >
      <div className="boutique-card flex max-h-[80vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl shadow-2xl">
        <h2 id={titleId} className="sr-only">
          Paleta rápida de comandos
        </h2>

        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-[#C5A059]" />
          <input
            ref={inputRef}
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHighlightedIndex(0);
            }}
            placeholder="Ir a pantalla o ejecutar acción (ej. Caja, Cuadre, Gala, Salir)..."
            aria-label="Buscar pantalla o acción"
            role="combobox"
            aria-autocomplete="list"
            aria-controls={listboxId}
            aria-expanded={true}
            aria-activedescendant={
              activeIndex >= 0 && filtered[activeIndex]
                ? `cmd-opt-${filtered[activeIndex].id}`
                : undefined
            }
            className="w-full bg-transparent py-1.5 text-sm font-medium focus:outline-none"
          />
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar paleta rápida"
            className="text-boutique-secondary flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl transition hover:bg-[#C5A059]/10 hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A059]/60"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div id={listboxId} role="listbox" className="flex-1 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="text-boutique-secondary px-4 py-8 text-center text-xs">
              No hay pantallas ni acciones que coincidan con &quot;{query.trim()}&quot;.
            </div>
          ) : (
            <div className="space-y-3">
              {PALETTE_GROUPS.map((group) => {
                const groupItems = filtered.filter((item) => item.category === group);
                if (groupItems.length === 0) return null;

                return (
                  <div key={group}>
                    <div className="text-gold px-2.5 py-1 text-[10px] font-black uppercase tracking-wider">
                      {group}
                    </div>
                    <div className="space-y-1">
                      {groupItems.map((item) => {
                        const globalIdx = filtered.indexOf(item);
                        const selected = globalIdx === activeIndex;
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            id={`cmd-opt-${item.id}`}
                            ref={(el) => {
                              itemRefs.current[globalIdx] = el;
                            }}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onMouseEnter={() => setHighlightedIndex(globalIdx)}
                            onClick={() => executeItem(item)}
                            className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition ${
                              selected
                                ? 'bg-gold-soft border-[#C5A059]'
                                : 'border-transparent hover:border-[#C5A059]/40'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {Icon && (
                                <Icon
                                  className={`h-4 w-4 shrink-0 ${
                                    selected ? 'text-[#C5A059]' : 'text-boutique-secondary'
                                  }`}
                                />
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 truncate text-xs font-bold">
                                  <span>{item.label}</span>
                                  {item.active && (
                                    <span className="rounded-full bg-[#C5A059]/20 px-1.5 py-0.5 text-[9px] font-black uppercase text-[#A68139]">
                                      Actual
                                    </span>
                                  )}
                                </div>
                                {item.description && (
                                  <div className="text-boutique-secondary truncate text-[11px]">
                                    {item.description}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {item.shortcutHint && (
                                <kbd className="boutique-muted text-gold rounded-md border border-[#C5A059]/40 px-1.5 py-0.5 font-mono text-[10px] font-black">
                                  {item.shortcutHint}
                                </kbd>
                              )}
                              {selected && (
                                <CornerDownLeft className="h-3.5 w-3.5 text-[#C5A059]" />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="text-boutique-secondary flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-2 text-[10px] font-semibold">
          <span>↑↓ mover • Enter abrir • Esc cerrar</span>
          <span className="font-mono">Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}
