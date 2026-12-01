import { useState } from 'react';
import { Database, Eraser, Sparkles } from 'lucide-react';
import { AppError, type PosRepository, type PublicAppError } from '@yazlin/shared';
import { InlineErrorBox, toUiErrorInfo } from './ErrorNotice';

interface DevDemoToolsSectionProps {
  repo: PosRepository;
  compact?: boolean;
  onCompleted?: (summaryMsg: string) => void;
  onError?: (err: unknown) => void;
}

/**
 * Herramienta temporal de desarrollo para poblar o limpiar datos de prueba en SQLite local.
 */
export function DevDemoToolsSection({
  repo,
  compact = false,
  onCompleted,
  onError,
}: DevDemoToolsSectionProps) {
  const [busy, setBusy] = useState<'seed' | 'clear' | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorInfo, setErrorInfo] = useState<PublicAppError | null>(null);

  const reportError = (err: unknown) => {
    setErrorInfo(toUiErrorInfo(err));
    setStatusMsg(null);
    onError?.(err);
  };

  const handleSeed = async () => {
    setBusy('seed');
    setErrorInfo(null);
    try {
      if (!repo.seedDemoData) {
        throw new AppError('ERR_GENERIC_000', {
          message: 'La carga demo solo está disponible en Escritorio con base de datos local SQLite.',
          hint: 'Abre la app en modo escritorio (dev:desktop) para probar con datos locales.',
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
          hint: 'Abre la app en modo escritorio (dev:desktop) para limpiar datos locales.',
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
      aria-label="Herramientas demo de desarrollo"
      className={`boutique-card rounded-2xl border border-dashed border-[#C5A059]/70 ${
        compact ? 'p-3.5' : 'p-5 shadow-xs'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 shrink-0 text-[#C5A059]" />
          <h3 className={`font-editorial font-bold ${compact ? 'text-sm' : 'text-lg'}`}>
            Tienda Demo (Solo Desarrollo)
          </h3>
        </div>
        <span className="rounded-full bg-[#C5A059]/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#A68139]">
          Solo DEV
        </span>
      </div>

      <p className="text-boutique-secondary mt-1 text-[11px]">
        Carga 12 prendas (matriz S/M/L, jeans, sets y códigos únicos 1001–1004), 3 clientas VIP,
        2 pedidos TikTok y vale VALE-DEMO10 en la base local, sin subir nada a la nube.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleSeed}
          disabled={busy !== null}
          className="btn-gold flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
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
