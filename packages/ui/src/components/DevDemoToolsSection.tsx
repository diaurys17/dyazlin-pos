import { useState } from 'react';
import { Database, Eraser, FlaskConical, Power, RotateCcw, Sparkles } from 'lucide-react';
import {
  AppError,
  isSupportUser,
  type PosRepository,
  type PublicAppError,
  type SandboxStatus,
  type Usuario,
} from '@yazlin/shared';
import { InlineErrorBox, toUiErrorInfo } from './ErrorNotice';

interface DevDemoToolsSectionProps {
  repo: PosRepository;
  currentUser: Usuario | null | undefined;
  sandboxStatus?: SandboxStatus;
  onSandboxChanged?: (next: SandboxStatus, message: string) => Promise<void> | void;
  compact?: boolean;
  onCompleted?: (summaryMsg: string) => void;
  onError?: (err: unknown) => void;
}

/**
 * Herramientas exclusivas de Soporte Técnico (@soporte): Modo Pruebas Sandbox y datos demo locales.
 */
export function DevDemoToolsSection({
  repo,
  currentUser,
  sandboxStatus,
  onSandboxChanged,
  compact = false,
  onCompleted,
  onError,
}: DevDemoToolsSectionProps) {
  const [busy, setBusy] = useState<'seed' | 'clear' | 'sandbox' | 'reset' | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorInfo, setErrorInfo] = useState<PublicAppError | null>(null);

  if (!isSupportUser(currentUser)) {
    return null;
  }

  const isSandbox = Boolean(sandboxStatus?.active);
  const sandboxSupported = Boolean(repo.setSandboxMode);

  const reportError = (err: unknown) => {
    setErrorInfo(toUiErrorInfo(err));
    setStatusMsg(null);
    onError?.(err);
  };

  const handleToggleSandbox = async () => {
    setBusy('sandbox');
    setErrorInfo(null);
    try {
      if (!repo.setSandboxMode) {
        throw new AppError('ERR_GENERIC_000', {
          message: 'El Modo Pruebas (Sandbox) solo está disponible en Escritorio con SQLite local.',
          hint: 'Usa la aplicación instalada en Windows para activar el Sandbox aislado.',
        });
      }
      const nextEnabled = !isSandbox;
      const next = await repo.setSandboxMode(nextEnabled);
      const msg = next.active
        ? 'Modo Pruebas (Sandbox) activado: usando yazlin-pos-sandbox.sqlite con nube pausada y DevTools habilitados.'
        : 'Saliste del Modo Pruebas (Sandbox): conectado de vuelta a la tienda real.';
      setStatusMsg(msg);
      await onSandboxChanged?.(next, msg);
      onCompleted?.(msg);
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(null);
    }
  };

  const handleResetSandbox = async () => {
    setBusy('reset');
    setErrorInfo(null);
    try {
      if (!repo.resetSandboxData) {
        throw new AppError('ERR_GENERIC_000', {
          message: 'El reinicio de Sandbox solo está disponible en Escritorio.',
        });
      }
      const res = await repo.resetSandboxData();
      const msg = `Datos Sandbox reiniciados desde cero: ${res.productosInsertados} prenda(s), ${res.clientesInsertados} clienta(s), ${res.pedidosInsertados} pedido(s) y vale ${res.valeCodigo}.`;
      setStatusMsg(msg);
      if (sandboxStatus) {
        await onSandboxChanged?.(sandboxStatus, msg);
      }
      onCompleted?.(msg);
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(null);
    }
  };

  const handleSeed = async () => {
    setBusy('seed');
    setErrorInfo(null);
    try {
      if (!repo.seedDemoData) {
        throw new AppError('ERR_GENERIC_000', {
          message: 'La carga demo solo está disponible en Escritorio con base de datos local SQLite.',
          hint: 'Abre la app en Windows para cargar datos demo locales.',
        });
      }
      const res = await repo.seedDemoData();
      const totalAdded =
        res.productosInsertados +
        res.clientesInsertados +
        res.pedidosInsertados +
        res.valesInsertados;

      const msg =
        totalAdded === 0
          ? `Los datos demo ya estaban cargados (vale activo: ${res.valeCodigo}).`
          : `Tienda demo lista: ${res.productosInsertados} prendas (incluye 1001–1004), ${res.clientesInsertados} clientas VIP, ${res.pedidosInsertados} pedidos TikTok y vale ${res.valeCodigo} (RD$ 500).`;

      setStatusMsg(msg);
      onCompleted?.(msg);
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(null);
    }
  };

  const handleClear = async () => {
    setBusy('clear');
    setErrorInfo(null);
    try {
      if (!repo.clearDemoData) {
        throw new AppError('ERR_GENERIC_000', {
          message: 'La limpieza demo solo está disponible en Escritorio con base de datos local SQLite.',
          hint: 'Abre la app en Windows para limpiar datos locales.',
        });
      }
      const res = await repo.clearDemoData();
      const msg = `Datos demo limpiados: ${res.ventasEliminadas} venta(s), ${res.turnosEliminados} turno(s), ${res.pedidosEliminados} pedido(s), ${res.valesEliminados} vale(s), ${res.productosEliminados} prenda(s) y ${res.clientesEliminados} clienta(s) borrados.`;
      setStatusMsg(msg);
      onCompleted?.(msg);
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      aria-label="Herramientas de Soporte Técnico y Modo Pruebas Sandbox"
      className={`boutique-card rounded-2xl border-2 border-dashed ${
        isSandbox ? 'border-amber-500/80' : 'border-[#C5A059]/70'
      } ${compact ? 'p-3.5' : 'p-5 shadow-xs'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 shrink-0 text-[#C5A059]" />
          <h3 className={`font-editorial font-bold ${compact ? 'text-sm' : 'text-lg'}`}>
            Soporte Técnico &amp; Modo Pruebas (Sandbox)
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
              isSandbox
                ? 'bg-amber-500 text-[#1F1E1C]'
                : 'bg-[#1F1E1C] text-[#FAF8F5]'
            }`}
          >
            {isSandbox ? 'SANDBOX ACTIVO' : 'TIENDA REAL'}
          </span>
          <span className="rounded-full bg-[#C5A059]/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#A68139]">
            Exclusivo @soporte
          </span>
        </div>
      </div>

      <p className="text-boutique-secondary mt-1 text-[11px] leading-relaxed">
        El Modo Pruebas cambia a una base de datos SQLite aislada (<code>yazlin-pos-sandbox.sqlite</code>),
        pausa la sincronización con Supabase y habilita DevTools sin tocar las ventas, inventario ni cierres reales de la tienda.
      </p>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={handleToggleSandbox}
          disabled={busy !== null || !sandboxSupported}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition disabled:opacity-50 ${
            isSandbox
              ? 'bg-amber-500 text-[#1F1E1C] hover:bg-amber-400'
              : 'btn-gold'
          }`}
        >
          <Power className="h-3.5 w-3.5" />
          {busy === 'sandbox'
            ? 'Cambiando entorno...'
            : isSandbox
              ? 'Salir de Modo Pruebas (Volver a Tienda Real)'
              : 'Activar Modo Pruebas (Sandbox)'}
        </button>

        <button
          type="button"
          onClick={handleResetSandbox}
          disabled={busy !== null || !isSandbox}
          title={
            isSandbox
              ? 'Elimina y vuelve a inicializar yazlin-pos-sandbox.sqlite con datos demo limpios'
              : 'Activa primero el Modo Pruebas (Sandbox)'
          }
          className="boutique-card flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-amber-500/50 px-4 py-2 text-xs font-bold hover:bg-amber-500/10 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <RotateCcw className="h-3.5 w-3.5 text-[#C5A059]" />
          {busy === 'reset' ? 'Reiniciando...' : 'Reiniciar Datos Sandbox'}
        </button>
      </div>

      <div className="mt-2.5 flex flex-wrap gap-2 border-t border-[#C5A059]/25 pt-2.5">
        <button
          type="button"
          onClick={handleSeed}
          disabled={busy !== null}
          className="boutique-card flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border-[#C5A059]/50 px-4 py-2 text-xs font-bold hover:border-[#C5A059] disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#C5A059]" />
          {busy === 'seed' ? 'Cargando...' : 'Cargar Tienda Demo'}
        </button>

        <button
          type="button"
          onClick={handleClear}
          disabled={busy !== null}
          className="boutique-card flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border-rose-500/40 px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-500/10 disabled:opacity-50"
        >
          <Eraser className="h-3.5 w-3.5" />
          {busy === 'clear' ? 'Limpiando...' : 'Limpiar Datos Demo'}
        </button>
      </div>

      {sandboxStatus?.dbName && (
        <div className="text-boutique-secondary mt-2 flex items-center gap-1.5 text-[10px]">
          <Database className="h-3 w-3 text-[#C5A059]" />
          Base activa: <span className="font-mono font-bold">{sandboxStatus.dbName}</span>
          {sandboxStatus.syncPaused ? ' • Nube pausada' : ' • Nube conectada'}
        </div>
      )}

      {statusMsg && (
        <p
          role="status"
          className="mt-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-semibold text-emerald-700"
        >
          {statusMsg}
        </p>
      )}

      {errorInfo && (
        <div className="mt-2.5">
          <InlineErrorBox error={errorInfo} />
        </div>
      )}
    </section>
  );
}
