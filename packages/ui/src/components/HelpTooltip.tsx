import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle } from 'lucide-react';
import { matchesShortcut } from '@yazlin/shared';

interface HelpTooltipProps {
  text: string;
  title?: string;
  label?: string;
  className?: string;
  compact?: boolean;
}

interface TooltipCoords {
  left: number;
  top: number;
  placement: 'top' | 'bottom';
  arrowLeft: number;
}

const TOOLTIP_WIDTH = 264;
const VIEWPORT_PADDING = 10;

export function HelpTooltip({
  text,
  title,
  label,
  className = '',
  compact = false,
}: HelpTooltipProps) {
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);

  const open = pinnedOpen || hoverOpen || focusOpen;

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const pointerFocusRef = useRef(false);
  const tooltipId = useId();

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const closeAll = useCallback(() => {
    clearCloseTimer();
    setPinnedOpen(false);
    setHoverOpen(false);
    setFocusOpen(false);
  }, [clearCloseTimer]);

  const scheduleHoverClose = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setHoverOpen(false);
    }, 140);
  }, [clearCloseTimer]);

  const updatePosition = () => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === 'undefined') return;

    const triggerRect = trigger.getBoundingClientRect();
    const popRect = popoverRef.current?.getBoundingClientRect();
    const width = popRect?.width && popRect.width > 0 ? popRect.width : TOOLTIP_WIDTH;
    const height = popRect?.height && popRect.height > 0 ? popRect.height : 74;

    const spaceAbove = triggerRect.top;
    const spaceBelow = window.innerHeight - triggerRect.bottom;
    const placement: 'top' | 'bottom' =
      spaceAbove >= height + 14 || spaceAbove > spaceBelow ? 'top' : 'bottom';

    const rawTop =
      placement === 'top' ? triggerRect.top - height - 8 : triggerRect.bottom + 8;
    const clampedTop = Math.max(
      VIEWPORT_PADDING,
      Math.min(rawTop, window.innerHeight - height - VIEWPORT_PADDING)
    );

    const triggerCenterX = triggerRect.left + triggerRect.width / 2;
    const rawLeft = triggerCenterX - width / 2;
    const clampedLeft = Math.max(
      VIEWPORT_PADDING,
      Math.min(rawLeft, window.innerWidth - width - VIEWPORT_PADDING)
    );

    const arrowLeft = Math.max(
      14,
      Math.min(width - 14, triggerCenterX - clampedLeft)
    );

    setCoords({
      left: clampedLeft,
      top: clampedTop,
      placement,
      arrowLeft,
    });
  };

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, text, title]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)
      ) {
        closeAll();
      }
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (matchesShortcut(e, 'CLOSE_OVERLAY')) closeAll();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, closeAll]);

  useEffect(() => () => clearCloseTimer(), [clearCloseTimer]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    pointerFocusRef.current = true;
    window.setTimeout(() => {
      pointerFocusRef.current = false;
    }, 60);
    if (e.pointerType === 'touch') {
      setHoverOpen(false);
    }
  };

  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    clearCloseTimer();
    if (pinnedOpen) {
      closeAll();
    } else {
      setPinnedOpen(true);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      clearCloseTimer();
      if (open) {
        closeAll();
      } else {
        setPinnedOpen(true);
      }
    }
  };

  const handleFocus = () => {
    clearCloseTimer();
    if (pointerFocusRef.current) {
      pointerFocusRef.current = false;
      return;
    }
    setFocusOpen(true);
  };

  const handleBlur = (e: FocusEvent<HTMLButtonElement>) => {
    const next = e.relatedTarget as Node | null;
    if (next && (triggerRef.current?.contains(next) || popoverRef.current?.contains(next))) {
      return;
    }
    closeAll();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label ?? (title ? `Ayuda: ${title}` : 'Ver ayuda')}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onPointerDown={handlePointerDown}
        onPointerEnter={(e) => {
          if (e.pointerType === 'touch') return;
          clearCloseTimer();
          setHoverOpen(true);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'touch') return;
          scheduleHoverClose();
        }}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onFocus={handleFocus}
        onBlur={handleBlur}
        style={{
          borderColor: open
            ? 'var(--border-gold)'
            : 'color-mix(in srgb, var(--border-gold) 55%, transparent)',
        }}
        className={`bg-gold-soft relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border transition hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A059]/60 after:absolute after:rounded-full after:content-[''] ${
          compact
            ? 'h-4 w-4 after:-inset-1.5'
            : 'h-5 w-5 after:-inset-3'
        } ${
          open ? 'ring-2 ring-[#C5A059]/45' : ''
        } ${className}`}
      >
        <HelpCircle className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            id={tooltipId}
            role="tooltip"
            tabIndex={-1}
            onPointerEnter={(e) => {
              if (e.pointerType === 'touch') return;
              clearCloseTimer();
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'touch') return;
              scheduleHoverClose();
            }}
            onBlur={(e) => {
              const next = e.relatedTarget as Node | null;
              if (
                next &&
                (triggerRef.current?.contains(next) || popoverRef.current?.contains(next))
              ) {
                return;
              }
              closeAll();
            }}
            style={{
              position: 'fixed',
              left: coords ? `${coords.left}px` : '-9999px',
              top: coords ? `${coords.top}px` : '-9999px',
              width: `${TOOLTIP_WIDTH}px`,
              zIndex: 9999,
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
              borderColor: 'var(--border-gold)',
              boxShadow:
                '0 14px 30px -8px rgba(0, 0, 0, 0.28), 0 0 0 1px color-mix(in srgb, var(--border-gold) 18%, transparent)',
            }}
            className={`pointer-events-auto rounded-xl border px-3.5 py-2.5 text-left text-[11.5px] leading-relaxed transition-opacity duration-150 focus:outline-none ${
              coords ? 'opacity-100' : 'opacity-0'
            }`}
          >
            {coords && (
              <span
                aria-hidden="true"
                style={{
                  left: `${coords.arrowLeft}px`,
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-gold)',
                }}
                className={`absolute h-2 w-2 -translate-x-1/2 rotate-45 ${
                  coords.placement === 'top'
                    ? '-bottom-[4.5px] border-b border-r'
                    : '-top-[4.5px] border-l border-t'
                }`}
              />
            )}
            {title && (
              <div
                className="mb-1 text-[11.5px] font-bold"
                style={{ color: 'color-mix(in srgb, var(--text-primary) 22%, var(--gold-main))' }}
              >
                {title}
              </div>
            )}
            <div className="font-medium opacity-95">{text}</div>
          </div>,
          document.body
        )}
    </>
  );
}
