import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle } from 'lucide-react';
import { matchesShortcut } from '@yazlin/shared';

interface HelpTooltipProps {
  text: string;
  title?: string;
  label?: string;
  className?: string;
}

interface TooltipCoords {
  left: number;
  top: number;
  placement: 'top' | 'bottom';
  arrowLeft: number;
}

const TOOLTIP_WIDTH = 256;
const VIEWPORT_PADDING = 10;

export function HelpTooltip({ text, title, label, className = '' }: HelpTooltipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const tooltipId = useId();

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 120);
  };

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
        setOpen(false);
      }
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (matchesShortcut(e, 'CLOSE_OVERLAY')) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => () => clearCloseTimer(), []);

  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    clearCloseTimer();
    setOpen((prev) => !prev);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      setOpen((prev) => !prev);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label ?? (title ? `Ayuda: ${title}` : 'Ver ayuda')}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => {
          clearCloseTimer();
          setOpen(true);
        }}
        onMouseLeave={scheduleClose}
        onFocus={() => {
          clearCloseTimer();
          setOpen(true);
        }}
        onBlur={scheduleClose}
        style={{
          borderColor: 'color-mix(in srgb, var(--border-gold) 50%, transparent)',
        }}
        className={`bg-gold-soft inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition hover:brightness-95 focus:outline-none focus:ring-2 focus:ring-[#C5A059]/35 ${className}`}
      >
        <HelpCircle className="h-3 w-3" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            id={tooltipId}
            role="tooltip"
            onMouseEnter={clearCloseTimer}
            onMouseLeave={scheduleClose}
            style={{
              position: 'fixed',
              left: coords ? `${coords.left}px` : '-9999px',
              top: coords ? `${coords.top}px` : '-9999px',
              width: `${TOOLTIP_WIDTH}px`,
              zIndex: 9999,
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
              borderColor: 'var(--border-gold)',
            }}
            className={`pointer-events-auto rounded-xl border px-3 py-2.5 text-left text-[11.5px] leading-relaxed shadow-xl transition-opacity duration-150 ${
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
                    ? '-bottom-1 border-b border-r'
                    : '-top-1 border-l border-t'
                }`}
              />
            )}
            {title && (
              <div className="mb-0.5 text-[11px] font-bold" style={{ color: 'var(--gold-main)' }}>
                {title}
              </div>
            )}
            <div className="font-medium opacity-90">{text}</div>
          </div>,
          document.body
        )}
    </>
  );
}
