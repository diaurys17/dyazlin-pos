import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Printer, RefreshCcw, Search, Ticket } from 'lucide-react';
import {
  AppError,
  canPerformAction,
  formatDateDO,
  formatRD,
  HELP_TEXTS,
  type DevolucionVale,
  type PosRepository,
  type Usuario,
  type Venta,
} from '@yazlin/shared';
import { AdminPinModal } from '../components/AdminPinModal';
import { buildToastPayload, UiToastBanner, type UiToastState } from '../components/ErrorNotice';
import { HelpTooltip } from '../components/HelpTooltip';

interface ReturnsScreenProps {
  repo: PosRepository;
  user: Usuario;
}

export function ReturnsScreen({ repo, user }: ReturnsScreenProps) {
  const [ticketSearch, setTicketSearch] = useState('');
  const [venta, setVenta] = useState<Venta | null>(null);
  const [selectedProdId, setSelectedProdId] = useState('');
  const [cantidad, setCantidad] = useState('1');
  const [tipo, setTipo] = useState<'SALDO_A_FAVOR' | 'CAMBIO_PRENDA'>('SALDO_A_FAVOR');
  const [motivo, setMotivo] = useState('Cambio de talla');
  const [valeGenerado, setValeGenerado] = useState<DevolucionVale | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [toast, setToast] = useState<UiToastState>(null);
  const [busy, setBusy] = useState(false);
  const [valesActivos, setValesActivos] = useState<DevolucionVale[]>([]);
  const [loadingVales, setLoadingVales] = useState(false);
  const [valeSearch, setValeSearch] = useState('');
  const [printingValeId, setPrintingValeId] = useState<string | null>(null);

  const showToast = (type: 'ok' | 'err', payload: unknown) => {
    setToast(buildToastPayload(type, payload));
    setTimeout(() => setToast(null), 4000);
  };

  const loadActiveVales = async () => {
    setLoadingVales(true);
    try {
      const list = await repo.listValesActivos();
      setValesActivos(list);
    } catch {
      // Silencioso en carga inicial; se reintenta al refrescar
    } finally {
      setLoadingVales(false);
    }
  };

  useEffect(() => {
    loadActiveVales().catch(() => {});
  }, [repo]);

  const filteredVales = useMemo(() => {
    const q = valeSearch.trim().toLowerCase();
    if (!q) return valesActivos;
    return valesActivos.filter(
      (v) =>
        v.codigo_vale.toLowerCase().includes(q) ||
        (v.numero_ticket_origen ?? '').toLowerCase().includes(q) ||
        (v.cliente_nombre ?? '').toLowerCase().includes(q) ||
        (v.prenda_devuelta ?? '').toLowerCase().includes(q) ||
        v.motivo.toLowerCase().includes(q)
    );
  }, [valesActivos, valeSearch]);

  const handlePrintVale = async (vale: DevolucionVale) => {
    setPrintingValeId(vale.id);
    try {
      await repo.imprimirVale(vale);
      showToast('ok', `Vale ${vale.codigo_vale} enviado a imprimir / PDF generado.`);
    } catch (err) {
      showToast('err', err);
    } finally {
      setPrintingValeId(null);
    }
  };

  const handleSearchTicket = async (e: FormEvent) => {
    e.preventDefault();
    if (!ticketSearch.trim()) {
      showToast(
        'err',
        new AppError('ERR_TICKET_001', {
          message: 'Escribe el número del ticket (ej. T-1A2B3C) antes de buscar.',
        })
      );
      return;
    }
    const found = await repo.getVentaByTicket(ticketSearch.trim());
    if (!found) {
      setVenta(null);
      showToast(
        'err',
        new AppError('ERR_TICKET_001', {
          message: `No encontramos el ticket "${ticketSearch.trim()}".`,
        })
      );
      return;
    }
    setVenta(found);
    setSelectedProdId(found.items?.[0]?.producto_id ?? '');
    setValeGenerado(null);
  };

  const executeReturn = async (adminId: string) => {
    if (!venta || !selectedProdId) return;
    setBusy(true);
    try {
      const qty = Math.max(1, Number(cantidad || 1));
      const matchedItem = (venta.items ?? []).find((i) => i.producto_id === selectedProdId);
      const vale = await repo.registrarDevolucion({
        venta_original_id: venta.id,
        autorizado_por_admin_id: adminId,
        producto_id: selectedProdId,
        cantidad: qty,
        tipo,
        motivo: motivo.trim() || 'Cambio / devolución',
      });
      const enrichedVale: DevolucionVale = {
        ...vale,
        numero_ticket_origen: vale.numero_ticket_origen ?? venta.numero_ticket,
        cliente_nombre: vale.cliente_nombre ?? venta.cliente_nombre,
        prenda_devuelta:
          vale.prenda_devuelta ??
          (matchedItem
            ? `${qty}x ${matchedItem.nombre_snapshot} (${matchedItem.talla_snapshot})`
            : undefined),
      };
      setValeGenerado(enrichedVale);
      showToast('ok', 'Devolución registrada. Prenda devuelta al inventario.');
      loadActiveVales().catch(() => {});
    } catch (err) {
      showToast('err', err);
    } finally {
      setBusy(false);
    }
  };

  const handleStartReturn = (e: FormEvent) => {
    e.preventDefault();
    if (!venta || !selectedProdId) return;
    if (canPerformAction(user, 'AUTORIZAR_DEVOLUCION')) {
      executeReturn(user.id);
    } else {
      setAdminModalOpen(true);
    }
  };

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col gap-4 overflow-y-auto">
      <div>
        <h1 className="font-editorial flex items-center gap-2 text-2xl font-bold">
          <RefreshCcw className="h-5 w-5 text-[#C5A059]" />
          Cambios de Talla y Vales Boutique
        </h1>
        <p className="text-boutique-secondary text-xs">
          Devuelve la prenda al inventario para un cambio directo o genera un vale con saldo a favor para usar en caja.
        </p>
      </div>

      <div className="space-y-1">
        <form onSubmit={handleSearchTicket} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="text-gold absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2" />
            <input
              value={ticketSearch}
              onChange={(e) => setTicketSearch(e.target.value.toUpperCase())}
              placeholder="Número de ticket (ej. T-1A2B3C)"
              className="boutique-input w-full rounded-xl py-3 pl-10 pr-4 text-sm font-bold uppercase"
            />
          </div>
          <button
            type="submit"
            className="btn-gold rounded-xl px-5 py-2.5 text-xs font-black"
          >
            Buscar Ticket
          </button>
        </form>
        <p className="text-boutique-secondary px-1 text-[11px]">
          {HELP_TEXTS.returns.ticketHelper}
        </p>
      </div>

      {venta && (
        <form
          onSubmit={handleStartReturn}
          className="boutique-card space-y-4 rounded-2xl p-5 shadow-xs"
        >
          {venta.estado === 'ANULADA' && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
              Esta venta ya fue anulada y sus prendas regresaron al inventario. No puedes emitir un vale sobre un ticket anulado.
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7DFD0] pb-3">
            <div>
              <div className="text-sm font-black">Ticket {venta.numero_ticket}</div>
              <div className="text-boutique-secondary text-xs">
                {formatDateDO(venta.created_at)} • Estado: <b>{venta.estado}</b>
              </div>
            </div>
            <div className="text-right">
              <div className="text-boutique-secondary text-xs">Total original</div>
              <div className="text-base font-black text-[#A68139]">{formatRD(venta.total)}</div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold">
              1. Selecciona la prenda devuelta
            </label>
            <select
              value={selectedProdId}
              onChange={(e) => setSelectedProdId(e.target.value)}
              className="boutique-input w-full rounded-xl px-3 py-2.5 text-xs font-semibold"
            >
              {(venta.items ?? []).map((item) => (
                <option key={item.id} value={item.producto_id}>
                  {item.cantidad}x {item.nombre_snapshot} (Talla {item.talla_snapshot}) —{' '}
                  {formatRD(item.precio_unitario)} c/u
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold">Cantidad</label>
              <input
                type="number"
                min="1"
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
                className="boutique-input w-full rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 flex items-center gap-1.5 text-xs font-bold">
                Tipo de gestión
                <HelpTooltip
                  title={HELP_TEXTS.returns.modeSelector.title}
                  text={HELP_TEXTS.returns.modeSelector.text}
                />
              </label>
              <select
                value={tipo}
                onChange={(e) => setTipo(e.target.value as 'SALDO_A_FAVOR' | 'CAMBIO_PRENDA')}
                className="boutique-input w-full rounded-xl px-3 py-2 text-xs font-semibold"
              >
                <option value="SALDO_A_FAVOR">
                  Generar Vale con Saldo a Favor (devuelve al stock + crea saldo para Caja)
                </option>
                <option value="CAMBIO_PRENDA">
                  Solo devolver prenda al inventario / cambio directo (sin saldo)
                </option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold">Motivo</label>
            <input
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={busy || venta.estado === 'ANULADA'}
            className="btn-gold w-full rounded-xl py-3 text-xs font-black disabled:opacity-50"
          >
            {busy
              ? 'Procesando...'
              : tipo === 'SALDO_A_FAVOR'
                ? 'Autorizar Devolución, Reingresar Prenda y Generar Vale'
                : 'Autorizar Cambio y Devolver Prenda al Inventario'}
          </button>
        </form>
      )}

      {valeGenerado && (
        <div className="bg-gold-soft rounded-2xl border-2 border-[#C5A059] p-5 text-center">
          <Ticket className="mx-auto mb-2 h-8 w-8 text-[#C5A059]" />
          <div className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-widest">
            {valeGenerado.tipo === 'SALDO_A_FAVOR'
              ? 'Vale Boutique Generado'
              : 'Cambio Directo Registrado'}
            <HelpTooltip
              title={
                valeGenerado.tipo === 'SALDO_A_FAVOR'
                  ? HELP_TEXTS.returns.voucherCard.title
                  : HELP_TEXTS.returns.modeSelector.title
              }
              text={
                valeGenerado.tipo === 'SALDO_A_FAVOR'
                  ? HELP_TEXTS.returns.voucherCard.text
                  : HELP_TEXTS.returns.modeSelector.text
              }
            />
          </div>
          <div className="mt-1 font-mono text-2xl font-black">{valeGenerado.codigo_vale}</div>
          {valeGenerado.tipo === 'SALDO_A_FAVOR' ? (
            <>
              <div className="mt-1 text-sm font-bold text-[#A68139]">
                Saldo disponible: {formatRD(valeGenerado.saldo_disponible)}
              </div>
              <p className="text-boutique-secondary mt-2 text-xs">
                La clienta puede canjear este código en Caja usando el método de pago &quot;Vale&quot;.
              </p>
              <button
                type="button"
                disabled={printingValeId === valeGenerado.id}
                onClick={() => handlePrintVale(valeGenerado)}
                className="btn-gold mx-auto mt-4 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-black disabled:opacity-50"
              >
                <Printer className="h-4 w-4" />
                {printingValeId === valeGenerado.id ? 'Imprimiendo...' : 'Imprimir Vale (80mm)'}
              </button>
            </>
          ) : (
            <p className="text-boutique-secondary mt-2 text-xs">
              La prenda regresó al stock disponible. No se generó saldo a favor para caja.
            </p>
          )}
        </div>
      )}

      {/* Buscador y Listado Rápido de Vales Activos para Reimpresión */}
      <section className="boutique-card space-y-3 rounded-2xl p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-editorial flex items-center gap-2 text-lg font-bold">
              <Ticket className="h-4 w-4 text-[#C5A059]" />
              Vales Activos con Saldo a Favor ({filteredVales.length})
            </h2>
            <p className="text-boutique-secondary text-[11px]">
              Consulta los vales vigentes disponibles para canjear en Caja o reimprime una copia si la clienta la solicita.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadActiveVales()}
            disabled={loadingVales}
            title="Actualizar lista de vales"
            className="boutique-card flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl px-3 py-2 text-xs font-bold hover:border-[#C5A059] disabled:opacity-50"
          >
            <RefreshCcw className={`h-4 w-4 text-[#C5A059] ${loadingVales ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="relative">
          <Search className="text-gold absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2" />
          <input
            value={valeSearch}
            onChange={(e) => setValeSearch(e.target.value)}
            placeholder="Buscar vale por código (VALE-...), ticket origen o clienta..."
            className="boutique-input w-full rounded-xl py-2.5 pl-10 pr-4 text-xs"
          />
        </div>

        <div className="space-y-2">
          {filteredVales.map((v) => (
            <div
              key={v.id}
              className="boutique-muted flex flex-wrap items-center justify-between gap-3 rounded-xl p-3.5 text-xs"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-black tracking-wide">{v.codigo_vale}</span>
                  <span className="bg-gold-soft rounded-full border border-[#C5A059]/45 px-2.5 py-0.5 text-[11px] font-black text-[#A68139]">
                    {formatRD(v.saldo_disponible)}
                  </span>
                  {v.monto_credito !== v.saldo_disponible && (
                    <span className="text-boutique-secondary text-[10px]">
                      (original: {formatRD(v.monto_credito)})
                    </span>
                  )}
                </div>
                <div className="text-boutique-secondary flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
                  <span>
                    Ticket: <b>{v.numero_ticket_origen ?? v.venta_original_id.slice(0, 8)}</b>
                  </span>
                  {v.prenda_devuelta && <span>Prenda: {v.prenda_devuelta}</span>}
                  {v.cliente_nombre && <span>Clienta: {v.cliente_nombre}</span>}
                  <span>{formatDateDO(v.created_at)}</span>
                </div>
                {v.motivo && (
                  <div className="text-boutique-secondary truncate text-[11px] italic">
                    Motivo: {v.motivo}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={printingValeId === v.id}
                onClick={() => handlePrintVale(v)}
                className="boutique-card flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-[#C5A059]/60 px-3.5 py-2 text-xs font-bold hover:border-[#C5A059] hover:bg-[#C5A059]/10 disabled:opacity-50"
              >
                <Printer className="h-4 w-4 text-[#C5A059]" />
                {printingValeId === v.id ? 'Imprimiendo...' : 'Reimprimir Vale'}
              </button>
            </div>
          ))}

          {!loadingVales && filteredVales.length === 0 && (
            <p className="text-boutique-secondary py-6 text-center text-xs">
              {valeSearch.trim()
                ? 'No hay vales activos que coincidan con esa búsqueda.'
                : 'No hay vales con saldo disponible en este momento.'}
            </p>
          )}
        </div>
      </section>

      <AdminPinModal
        open={adminModalOpen}
        title="Autorización de Cambio / Devolución"
        description="Se requiere el PIN de un Administrador o Supervisor autorizado para devolver prendas."
        requiredAction="AUTORIZAR_DEVOLUCION"
        repo={repo}
        onClose={() => setAdminModalOpen(false)}
        onSuccess={(admin) => {
          setAdminModalOpen(false);
          executeReturn(admin.id);
        }}
      />

      <UiToastBanner toast={toast} />
    </div>
  );
}
