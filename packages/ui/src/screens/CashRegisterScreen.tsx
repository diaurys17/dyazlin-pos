import { useEffect, useState, type FormEvent } from 'react';
import { Calculator, FileText, Printer, Receipt, Trash2 } from 'lucide-react';
import {
  calculateCuadreVariance,
  canPerformAction,
  formatDateDO,
  formatRD,
  type PosRepository,
  type TiendaConfig,
  type TurnoCaja,
  type Usuario,
  type Venta,
} from '@yazlin/shared';
import { AdminPinModal } from '../components/AdminPinModal';
import { DigitalInvoiceModal } from '../components/DigitalInvoiceModal';
import { HelpTooltip } from '../components/HelpTooltip';

interface CashRegisterScreenProps {
  repo: PosRepository;
  user: Usuario;
  config: TiendaConfig;
  turnoActivo: TurnoCaja | null;
  onTurnoChanged: (turno: TurnoCaja | null) => void;
}

export function CashRegisterScreen({
  repo,
  user,
  config,
  turnoActivo,
  onTurnoChanged,
}: CashRegisterScreenProps) {
  const isAdmin = canPerformAction(user, 'VER_REPORTES_FINANCIEROS');
  const canVoidSale = canPerformAction(user, 'ANULAR_VENTA');
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [fondoInicial, setFondoInicial] = useState('2000');

  const [efContado, setEfContado] = useState('');
  const [tarContado, setTarContado] = useState('');
  const [transContado, setTransContado] = useState('');
  const [notasCierre, setNotasCierre] = useState('');
  const [ultimoCierre, setUltimoCierre] = useState<TurnoCaja | null>(null);

  const [ventaParaAnular, setVentaParaAnular] = useState<Venta | null>(null);
  const [digitalSale, setDigitalSale] = useState<Venta | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const showToast = (type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4000);
  };

  const loadVentas = async () => {
    const list = await repo.listVentas();
    setVentas(list);
  };

  useEffect(() => {
    loadVentas().catch(console.error);
    repo.getTurnoActivo(user.id).then(onTurnoChanged).catch(() => {});
  }, [repo, user.id]);

  const handleAbrir = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const turno = await repo.abrirTurno(user.id, Number(fondoInicial || 0));
      onTurnoChanged(turno);
      setUltimoCierre(null);
      showToast('ok', 'Turno de caja iniciado.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error abriendo caja');
    } finally {
      setBusy(false);
    }
  };

  const handleCerrar = async (e: FormEvent) => {
    e.preventDefault();
    if (!turnoActivo) return;
    setBusy(true);
    try {
      const closed = await repo.cerrarTurno(turnoActivo.id, {
        efectivo_contado: Number(efContado || 0),
        tarjeta_contado: Number(tarContado || 0),
        transferencia_contado: Number(transContado || 0),
        notas_cierre: notasCierre,
      });
      setUltimoCierre(closed);
      onTurnoChanged(null);
      setEfContado('');
      setTarContado('');
      setTransContado('');
      setNotasCierre('');
      try {
        await repo.imprimirCierreCaja(closed);
      } catch {
        // Ignorar si no hay impresora conectada
      }
      showToast('ok', 'Cierre de caja completado.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error cerrando caja');
    } finally {
      setBusy(false);
    }
  };

  const previewVariance = turnoActivo
    ? calculateCuadreVariance(turnoActivo, {
        efectivo_contado: Number(efContado || 0),
        tarjeta_contado: Number(tarContado || 0),
        transferencia_contado: Number(transContado || 0),
      })
    : null;

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto">
      <div>
        <h1 className="font-editorial flex items-center gap-2 text-2xl font-bold">
          <Calculator className="h-5 w-5 text-[#C5A059]" />
          Cuadre de Caja e Historial de Tickets
        </h1>
        <p className="text-boutique-secondary text-xs">
          {config.cuadre_caja_obligatorio
            ? 'Control de apertura y cierre activo (puede desactivarse en Ajustes).'
            : 'Control de cuadre opcional (desactivado en Ajustes).'}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Turno / Cuadre */}
        <div className="boutique-card rounded-2xl p-5 shadow-xs">
          {!turnoActivo ? (
            <form onSubmit={handleAbrir} className="space-y-4">
              <h2 className="font-editorial text-lg font-bold">Abrir Turno de Caja</h2>
              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-bold">
                  Fondo Inicial en Gaveta (RD$)
                  <HelpTooltip
                    title="Fondo Inicial"
                    text="Dinero sencillo que dejas en el cajón al comenzar el turno para poder dar devuelta."
                  />
                </label>
                <input
                  type="number"
                  min="0"
                  value={fondoInicial}
                  onChange={(e) => setFondoInicial(e.target.value)}
                  placeholder="Ej. 2000"
                  className="boutique-input w-full rounded-xl px-3.5 py-2.5 text-sm font-bold"
                />
                <p className="text-boutique-secondary mt-1 text-[11px]">
                  Escribe 0 si la gaveta inicia sin sencillo.
                </p>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="btn-gold w-full rounded-xl py-3 text-xs font-black"
              >
                Abrir Caja Ahora
              </button>
            </form>
          ) : (
            <form onSubmit={handleCerrar} className="space-y-3">
              <div className="flex items-center justify-between border-b border-[#E7DFD0] pb-2">
                <div>
                  <h2 className="font-editorial text-lg font-bold">Cerrar Turno (Cuadre)</h2>
                  <div className="text-boutique-secondary text-[11px]">
                    Abierto: {formatDateDO(turnoActivo.fecha_apertura)} • Fondo:{' '}
                    {formatRD(turnoActivo.fondo_inicial)}
                  </div>
                </div>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                  ABIERTO
                </span>
              </div>

              <p className="text-boutique-secondary text-[11px]">
                Cuenta el dinero físico en gaveta, los vouchers de tarjeta y transferencias:
              </p>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold">Efectivo Contado</label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={efContado}
                    onChange={(e) => setEfContado(e.target.value)}
                    placeholder="0.00"
                    className="boutique-input w-full rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-bold">
                    Vouchers Tarjeta
                    <HelpTooltip
                      title="Vouchers de Tarjeta"
                      text="Suma los totales de todos los recibos del verifone/tarjeta cobrados durante este turno."
                    />
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={tarContado}
                    onChange={(e) => setTarContado(e.target.value)}
                    placeholder="0.00"
                    className="boutique-input w-full rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 flex items-center gap-1 text-[11px] font-bold">
                    Transferencias
                    <HelpTooltip
                      title="Transferencias"
                      text="Suma solo las transferencias bancarias confirmadas que corresponden a este turno."
                    />
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={transContado}
                    onChange={(e) => setTransContado(e.target.value)}
                    placeholder="0.00"
                    className="boutique-input w-full rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
              </div>

              {isAdmin && previewVariance && (
                <div className="boutique-muted rounded-xl p-3 text-xs">
                  <div className="flex justify-between">
                    <span>Esperado total (con fondo):</span>
                    <b>{formatRD(previewVariance.total_esperado)}</b>
                  </div>
                  <div className="flex justify-between">
                    <span className="inline-flex items-center gap-1">
                      Diferencia actual:
                      <HelpTooltip
                        title="Cálculo del Cuadre"
                        text="Compara el dinero inicial más las ventas del turno contra lo que acabas de contar."
                      />
                    </span>
                    <b
                      className={
                        previewVariance.diferencia_total < 0
                          ? 'text-rose-600'
                          : 'text-emerald-700'
                      }
                    >
                      {formatRD(previewVariance.diferencia_total)}
                    </b>
                  </div>
                </div>
              )}

              <div>
                <input
                  value={notasCierre}
                  onChange={(e) => setNotasCierre(e.target.value)}
                  placeholder="Notas de cierre (ej. se sacó RD$500 para fundas)"
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                />
                <p className="text-boutique-secondary mt-1 text-[10px]">
                  Anota cualquier salida de dinero, gasto menor o motivo si sobra o falta efectivo.
                </p>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1F1E1C] py-3 text-xs font-black text-[#FAF8F5] ring-1 ring-[#C5A059] hover:opacity-90"
              >
                <Printer className="h-4 w-4 text-[#C5A059]" /> Cerrar Turno e Imprimir Cuadre
              </button>
            </form>
          )}

          {ultimoCierre && (
            <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
              <div className="font-bold text-emerald-800">Último cierre guardado</div>
              <div>
                Contado:{' '}
                <b>
                  {formatRD(
                    (ultimoCierre.efectivo_contado ?? 0) +
                      (ultimoCierre.tarjeta_contado ?? 0) +
                      (ultimoCierre.transferencia_contado ?? 0)
                  )}
                </b>
              </div>
              {isAdmin && (
                <div>
                  Diferencia: <b>{formatRD(ultimoCierre.diferencia ?? 0)}</b>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Tickets Recientes */}
        <div className="boutique-card flex flex-col rounded-2xl p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-[#C5A059]" />
              <h2 className="font-editorial text-lg font-bold">Tickets Recientes</h2>
            </div>
            <HelpTooltip
              title="Reimprimir o Anular"
              text="El ícono dorado abre la factura para WhatsApp/PDF. El botón rojo anula el ticket y devuelve todas las prendas al inventario."
            />
          </div>

          <div className="max-h-96 flex-1 divide-y divide-[#E7DFD0]/60 overflow-y-auto">
            {ventas.slice(0, 40).map((v) => (
              <div key={v.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-[#A68139]">{v.numero_ticket}</span>
                    <span className="boutique-muted rounded px-1.5 py-0.5 text-[10px] font-bold">
                      {v.canal === 'TIENDA_FISICA' ? 'Tienda' : 'TikTok'}
                    </span>
                    {v.estado === 'ANULADA' && (
                      <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                        ANULADA
                      </span>
                    )}
                  </div>
                  <div className="text-boutique-secondary text-[11px]">
                    {formatDateDO(v.created_at)} • {v.metodo_pago}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="font-black">{formatRD(v.total)}</span>
                  <button
                    type="button"
                    onClick={() => setDigitalSale(v)}
                    className="bg-gold-soft rounded-lg border border-[#C5A059]/40 p-1.5"
                    title="Factura Digital Boutique"
                  >
                    <FileText className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => repo.imprimirTicketVenta(v).catch(() => {})}
                    className="boutique-card rounded-lg p-1.5"
                    title="Reimprimir 80mm"
                  >
                    <Printer className="h-3.5 w-3.5" />
                  </button>
                  {v.estado !== 'ANULADA' && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (canVoidSale) {
                          if (!window.confirm(`¿Confirmas anular el ticket ${v.numero_ticket}? Las prendas regresarán al inventario.`)) {
                            return;
                          }
                          try {
                            await repo.anularVenta(v.id, user.id, `Anulada por ${user.nombre}`);
                            await loadVentas();
                            showToast('ok', `Ticket ${v.numero_ticket} anulado y stock restaurado.`);
                          } catch (err) {
                            showToast('err', err instanceof Error ? err.message : 'Error al anular');
                          }
                          return;
                        }
                        setVentaParaAnular(v);
                      }}
                      className="rounded-lg bg-rose-500/15 p-1.5 text-rose-700"
                      title="Anular venta"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <DigitalInvoiceModal
        open={Boolean(digitalSale)}
        doc={digitalSale ? { kind: 'VENTA', venta: digitalSale } : null}
        config={config}
        repo={repo}
        onClose={() => setDigitalSale(null)}
      />

      <AdminPinModal
        open={Boolean(ventaParaAnular)}
        title={`Anular Venta ${ventaParaAnular?.numero_ticket ?? ''}`}
        description="Las prendas volverán automáticamente al inventario. Requiere PIN autorizado."
        requiredAction="ANULAR_VENTA"
        repo={repo}
        onClose={() => setVentaParaAnular(null)}
        onSuccess={async (admin) => {
          if (!ventaParaAnular) return;
          const target = ventaParaAnular;
          setVentaParaAnular(null);
          try {
            await repo.anularVenta(target.id, admin.id, 'Anulada por administración');
            await loadVentas();
            showToast('ok', `Ticket ${target.numero_ticket} anulado y stock restaurado.`);
          } catch (err) {
            showToast('err', err instanceof Error ? err.message : 'Error al anular');
          }
        }}
      />

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-xl px-4 py-3 text-xs font-bold text-white shadow-xl ${
            toast.type === 'ok' ? 'bg-emerald-700' : 'bg-rose-700'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
