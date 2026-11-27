import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  FileText,
  Package,
  Plus,
  Printer,
  Search,
  Truck,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import {
  formatDateDO,
  formatRD,
  type CartItemInput,
  type EstadoEnvioPedido,
  type EstadoPagoPedido,
  type MetodoPago,
  type PedidoTiktok,
  type PosRepository,
  type Producto,
  type TiendaConfig,
  type TipoEntregaPedido,
  type TurnoCaja,
  type Usuario,
} from '@yazlin/shared';
import { DigitalInvoiceModal } from '../components/DigitalInvoiceModal';
import { HelpTooltip } from '../components/HelpTooltip';

interface TiktokOrdersScreenProps {
  repo: PosRepository;
  user: Usuario;
  config: TiendaConfig;
  turnoActivo: TurnoCaja | null;
}

const PAQUETERIAS = ['Caribe Tours', 'MetroPac', 'Vimenpaq', 'BM Cargo', 'Delivery Propio', 'Otro'];

export function TiktokOrdersScreen({ repo, user, config, turnoActivo }: TiktokOrdersScreenProps) {
  const [pedidos, setPedidos] = useState<PedidoTiktok[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [filtroEstado, setFiltroEstado] = useState<EstadoEnvioPedido | 'TODOS'>('APARTADO');
  const [modalOpen, setModalOpen] = useState(false);
  const [digitalInvoicePedido, setDigitalInvoicePedido] = useState<PedidoTiktok | null>(null);

  // Form Nuevo Pedido
  const [clienteNombre, setClienteNombre] = useState('');
  const [usuarioTiktok, setUsuarioTiktok] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [ciudad, setCiudad] = useState('');
  const [direccion, setDireccion] = useState('');
  const [tipoEntrega, setTipoEntrega] = useState<TipoEntregaPedido>('PAQUETERIA');
  const [empresaEnvio, setEmpresaEnvio] = useState('Caribe Tours');
  const [costoEnvio, setCostoEnvio] = useState('250');
  const [estadoPago, setEstadoPago] = useState<EstadoPagoPedido>('PENDIENTE');
  const [montoAbonado, setMontoAbonado] = useState('');
  const [referenciaPago, setReferenciaPago] = useState('');
  const [notas, setNotas] = useState('');
  const [searchProd, setSearchProd] = useState('');
  const [selectedItems, setSelectedItems] = useState<CartItemInput[]>([]);

  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const showToast = (type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4000);
  };

  const loadData = async () => {
    const [peds, prods] = await Promise.all([
      repo.listPedidos(filtroEstado === 'TODOS' ? undefined : filtroEstado),
      repo.listProductos({ solo_disponibles: true }),
    ]);
    setPedidos(peds);
    setProductos(prods);
  };

  useEffect(() => {
    loadData().catch(console.error);
  }, [repo, filtroEstado]);

  const addItem = (prod: Producto) => {
    setSelectedItems((prev) => {
      const idx = prev.findIndex((i) => i.producto.id === prod.id);
      if (idx >= 0) {
        if (prev[idx].cantidad + 1 > prod.stock_disponible) return prev;
        return prev.map((c, i) => (i === idx ? { ...c, cantidad: c.cantidad + 1 } : c));
      }
      return [...prev, { producto: prod, cantidad: 1, tipo_precio: 'DETALLE' }];
    });
  };

  const subtotalPrendas = selectedItems.reduce(
    (sum, i) => sum + i.producto.precio_detalle * i.cantidad,
    0
  );
  const envioNum = tipoEntrega === 'RECOGER_TIENDA' ? 0 : Number(costoEnvio || 0);
  const totalPedido = subtotalPrendas + envioNum;

  const handleCreatePedido = async (e: FormEvent) => {
    e.preventDefault();
    if (!clienteNombre.trim() || selectedItems.length === 0) {
      showToast(
        'err',
        'Falta información: escribe el nombre de la clienta y selecciona al menos una prenda abajo.'
      );
      return;
    }

    setBusy(true);
    try {
      await repo.crearPedido({
        cliente: {
          nombre: clienteNombre,
          usuario_tiktok: usuarioTiktok,
          whatsapp,
          ciudad_provincia: ciudad,
          direccion,
        },
        creado_por: user.id,
        items: selectedItems,
        estado_pago: estadoPago,
        monto_abonado: estadoPago === 'ABONADO' ? Number(montoAbonado || 0) : 0,
        referencia_pago: referenciaPago,
        tipo_entrega: tipoEntrega,
        empresa_envio: tipoEntrega === 'RECOGER_TIENDA' ? '' : empresaEnvio,
        costo_envio: envioNum,
        notas,
      });

      setModalOpen(false);
      setClienteNombre('');
      setUsuarioTiktok('');
      setWhatsapp('');
      setCiudad('');
      setDireccion('');
      setSelectedItems([]);
      setReferenciaPago('');
      setNotas('');
      await loadData();
      showToast('ok', 'Pedido creado y prendas reservadas en inventario.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error creando pedido');
    } finally {
      setBusy(false);
    }
  };

  const handleEstadoEnvio = async (pedido: PedidoTiktok, nuevoEstado: EstadoEnvioPedido) => {
    try {
      await repo.actualizarPedido(pedido.id, { estado_envio: nuevoEstado }, user.id);
      await loadData();
      showToast('ok', `Pedido ${pedido.numero_pedido} movido a ${nuevoEstado}`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error actualizando pedido');
    }
  };

  const handleConfirmarPagoYFacturar = async (pedido: PedidoTiktok, metodo: MetodoPago) => {
    try {
      await repo.completarPedidoComoVenta(
        pedido.id,
        user.id,
        turnoActivo?.id ?? null,
        metodo,
        pedido.referencia_pago ?? undefined
      );
      await loadData();
      showToast('ok', `Pedido ${pedido.numero_pedido} facturado y descontado del stock.`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error al facturar pedido');
    }
  };

  const handleCancelar = async (pedido: PedidoTiktok) => {
    try {
      await repo.cancelarPedido(pedido.id, user.id);
      await loadData();
      showToast('ok', `Pedido ${pedido.numero_pedido} cancelado. Stock liberado.`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error al cancelar pedido');
    }
  };

  const filteredModalProds = productos.filter((p) => {
    const q = searchProd.trim().toLowerCase();
    if (!q) return true;
    return (
      p.codigo_barras.toLowerCase().includes(q) ||
      p.nombre.toLowerCase().includes(q) ||
      p.talla.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-editorial flex items-center gap-2 text-2xl font-bold">
            <Video className="h-5 w-5 text-[#C5A059]" />
            Pedidos TikTok Live &amp; Apartados
          </h1>
          <p className="text-boutique-secondary text-xs">
            Aparta prendas con abonos, gestiona envíos y genera la Factura Digital Boutique.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="btn-gold flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black"
        >
          <Plus className="h-4 w-4" /> Nuevo Pedido TikTok
        </button>
      </div>

      {/* Pestañas */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: 'APARTADO', label: 'Apartados / Nuevos' },
            { id: 'EMPACADO', label: 'Empacados' },
            { id: 'EN_RUTA', label: 'En Ruta' },
            { id: 'ENTREGADO', label: 'Entregados' },
            { id: 'CANCELADO', label: 'Cancelados' },
            { id: 'TODOS', label: 'Todos' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFiltroEstado(tab.id)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              filtroEstado === tab.id
                ? 'bg-[#1F1E1C] text-[#FAF8F5] ring-1 ring-[#C5A059]'
                : 'boutique-card text-boutique-secondary hover:border-[#C5A059]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tarjetas de Pedidos */}
      <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto md:grid-cols-2 xl:grid-cols-3">
        {pedidos.map((ped) => {
          const pendiente = Math.max(0, ped.total_pedido - ped.monto_abonado);
          return (
            <div
              key={ped.id}
              className="boutique-card flex flex-col justify-between rounded-2xl p-4 shadow-xs transition hover:border-[#C5A059]"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-black text-[#A68139]">
                        {ped.numero_pedido}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          ped.estado_pago === 'PAGADO'
                            ? 'bg-emerald-500/15 text-emerald-700'
                            : ped.estado_pago === 'ABONADO'
                              ? 'bg-amber-500/15 text-amber-700'
                              : 'bg-rose-500/15 text-rose-700'
                        }`}
                      >
                        {ped.estado_pago}
                      </span>
                    </div>
                    <h3 className="mt-1 text-sm font-black">{ped.cliente?.nombre ?? 'Clienta'}</h3>
                    <div className="text-boutique-secondary text-[11px]">
                      {ped.cliente?.usuario_tiktok && `${ped.cliente.usuario_tiktok} • `}
                      {ped.cliente?.whatsapp}
                    </div>
                  </div>

                  <span className="bg-gold-soft rounded-lg border border-[#C5A059]/40 px-2 py-1 text-[10px] font-bold">
                    {ped.estado_envio}
                  </span>
                </div>

                <div className="boutique-muted mt-3 rounded-xl p-2.5 text-xs">
                  <div className="flex items-center gap-1.5 font-bold">
                    <Truck className="h-3.5 w-3.5 text-[#C5A059]" />
                    {ped.tipo_entrega}
                    {ped.empresa_envio ? ` • ${ped.empresa_envio}` : ''}
                  </div>
                  {(ped.cliente?.ciudad_provincia || ped.cliente?.direccion) && (
                    <div className="text-boutique-secondary mt-0.5 text-[11px]">
                      {ped.cliente.ciudad_provincia} — {ped.cliente.direccion}
                    </div>
                  )}
                </div>

                <ul className="mt-3 space-y-1 text-xs">
                  {ped.items.map((item) => (
                    <li key={item.id} className="flex justify-between">
                      <span className="truncate pr-2">
                        <b>{item.cantidad}x</b> {item.nombre_snapshot} ({item.talla_snapshot})
                      </span>
                      <span className="shrink-0 font-semibold">{formatRD(item.subtotal)}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-4 border-t border-[#E7DFD0]/70 pt-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-boutique-secondary text-[11px]">
                    {formatDateDO(ped.created_at)}
                  </span>
                  <div className="text-right">
                    <div className="text-sm font-black text-[#A68139]">
                      Total: {formatRD(ped.total_pedido)}
                    </div>
                    {pendiente > 0 && ped.estado_envio !== 'CANCELADO' && (
                      <div className="text-[11px] font-bold text-rose-700">
                        Resta cobrar: {formatRD(pendiente)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDigitalInvoicePedido(ped)}
                    className="bg-gold-soft flex items-center gap-1 rounded-lg border border-[#C5A059]/40 px-2.5 py-1.5 text-[11px] font-bold"
                  >
                    <FileText className="h-3.5 w-3.5" /> WhatsApp / PDF
                  </button>

                  {ped.estado_envio !== 'CANCELADO' && ped.estado_envio !== 'ENTREGADO' && (
                    <>
                      <button
                        type="button"
                        onClick={() => repo.imprimirGuiaEnvio(ped).catch(() => {})}
                        className="boutique-card flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold"
                      >
                        <Printer className="h-3.5 w-3.5" /> Guía 80mm
                      </button>

                      {ped.estado_envio === 'APARTADO' && (
                        <button
                          type="button"
                          onClick={() => handleEstadoEnvio(ped, 'EMPACADO')}
                          className="flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-bold text-amber-800"
                        >
                          <Package className="h-3.5 w-3.5" /> Empacado
                        </button>
                      )}

                      {ped.estado_envio === 'EMPACADO' && (
                        <button
                          type="button"
                          onClick={() => handleEstadoEnvio(ped, 'EN_RUTA')}
                          className="flex items-center gap-1 rounded-lg bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-bold text-sky-800"
                        >
                          <Truck className="h-3.5 w-3.5" /> En Ruta
                        </button>
                      )}

                      {!ped.venta_id && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleConfirmarPagoYFacturar(ped, 'TRANSFERENCIA')}
                            className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Facturar
                          </button>
                          <HelpTooltip
                            title="Facturar Pedido"
                            text="Confirma el cobro final del pedido, genera el ticket y descuenta definitivamente las prendas del inventario."
                          />
                        </div>
                      )}

                      {ped.venta_id && ped.estado_envio === 'EN_RUTA' && (
                        <button
                          type="button"
                          onClick={() => handleEstadoEnvio(ped, 'ENTREGADO')}
                          className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Entregado
                        </button>
                      )}

                      {!ped.venta_id && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleCancelar(ped)}
                            className="flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-700"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Liberar
                          </button>
                          <HelpTooltip
                            title="Liberar Apartado"
                            text="Cancela este pedido y devuelve las prendas reservadas al inventario disponible para vender en tienda."
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        {pedidos.length === 0 && (
          <div className="boutique-card col-span-full flex flex-col items-center justify-center rounded-2xl border-dashed p-12 text-center">
            <Package className="text-gold mb-2 h-8 w-8 opacity-40" />
            <p className="text-boutique-secondary text-sm font-semibold">
              No hay pedidos en esta sección.
            </p>
          </div>
        )}
      </div>

      {/* Modal Nuevo Pedido TikTok */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs">
          <form
            onSubmit={handleCreatePedido}
            className="boutique-card flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E7DFD0] px-5 py-3.5">
              <h2 className="font-editorial text-xl font-bold">Crear Pedido TikTok / Apartado</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-boutique-secondary rounded-lg p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  required
                  value={clienteNombre}
                  onChange={(e) => setClienteNombre(e.target.value)}
                  placeholder="Nombre completo *"
                  className="boutique-input rounded-xl px-3 py-2 text-xs"
                />
                <input
                  value={usuarioTiktok}
                  onChange={(e) => setUsuarioTiktok(e.target.value)}
                  placeholder="@Usuario TikTok"
                  className="boutique-input rounded-xl px-3 py-2 text-xs"
                />
                <div>
                  <input
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="WhatsApp (ej. 8095551234)"
                    className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                  />
                  <p className="text-boutique-secondary mt-0.5 text-[10px]">
                    10 dígitos sin guiones para enviarle factura.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  value={ciudad}
                  onChange={(e) => setCiudad(e.target.value)}
                  placeholder="Ciudad / Provincia (ej. Santo Domingo)"
                  className="boutique-input rounded-xl px-3 py-2 text-xs"
                />
                <input
                  value={direccion}
                  onChange={(e) => setDireccion(e.target.value)}
                  placeholder="Dirección exacta o Sucursal paquetería"
                  className="boutique-input rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div className="rounded-xl border border-[#E7DFD0] p-3">
                <div className="relative mb-2">
                  <Search className="text-gold absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchProd}
                    onChange={(e) => setSearchProd(e.target.value)}
                    placeholder="Buscar o escanear prendas disponibles..."
                    className="boutique-input w-full rounded-lg py-2 pl-8 pr-3 text-xs"
                  />
                </div>
                <div className="grid max-h-36 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                  {filteredModalProds.slice(0, 20).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addItem(p)}
                      className="boutique-muted flex items-center justify-between rounded-lg border border-transparent px-2.5 py-1.5 text-left text-xs hover:border-[#C5A059]"
                    >
                      <span className="truncate pr-2 font-semibold">
                        {p.nombre} ({p.talla}) • Disp: {p.stock_disponible}
                      </span>
                      <span className="shrink-0 font-black text-[#A68139]">
                        {formatRD(p.precio_detalle)}
                      </span>
                    </button>
                  ))}
                </div>

                {selectedItems.length > 0 && (
                  <div className="mt-3 space-y-1 border-t border-[#E7DFD0] pt-2">
                    {selectedItems.map((item, idx) => (
                      <div key={item.producto.id} className="flex items-center justify-between text-xs">
                        <span>
                          {item.cantidad}x {item.producto.nombre} ({item.producto.talla})
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-bold">
                            {formatRD(item.producto.precio_detalle * item.cantidad)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedItems((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-rose-600 hover:underline"
                          >
                            Quitar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <select
                  value={tipoEntrega}
                  onChange={(e) => setTipoEntrega(e.target.value as TipoEntregaPedido)}
                  className="boutique-input rounded-xl px-3 py-2 text-xs font-semibold"
                >
                  <option value="PAQUETERIA">Envío al Interior (Paquetería)</option>
                  <option value="DELIVERY_LOCAL">Delivery Local (Santiago)</option>
                  <option value="RECOGER_TIENDA">Recoger en Tienda</option>
                </select>

                {tipoEntrega !== 'RECOGER_TIENDA' && (
                  <>
                    <select
                      value={empresaEnvio}
                      onChange={(e) => setEmpresaEnvio(e.target.value)}
                      className="boutique-input rounded-xl px-3 py-2 text-xs font-semibold"
                    >
                      {PAQUETERIAS.map((paq) => (
                        <option key={paq} value={paq}>
                          {paq}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0"
                      value={costoEnvio}
                      onChange={(e) => setCostoEnvio(e.target.value)}
                      placeholder="Costo envío RD$"
                      className="boutique-input rounded-xl px-3 py-2 text-xs font-semibold"
                    />
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="flex items-center gap-1.5">
                  <select
                    value={estadoPago}
                    onChange={(e) => setEstadoPago(e.target.value as EstadoPagoPedido)}
                    className="boutique-input w-full rounded-xl px-3 py-2 text-xs font-semibold"
                  >
                    <option value="PENDIENTE">Pendiente de Pago (Apartado)</option>
                    <option value="ABONADO">Abonó una parte (Layaway)</option>
                    <option value="PAGADO">Pagado Completo</option>
                  </select>
                  <HelpTooltip
                    title="Estado del Pago"
                    text="Pendiente: solo separa la prenda. Abonado: registra un adelanto parcial. Pagado: la clienta ya pagó el total."
                  />
                </div>

                {estadoPago === 'ABONADO' && (
                  <input
                    type="number"
                    min="0"
                    value={montoAbonado}
                    onChange={(e) => setMontoAbonado(e.target.value)}
                    placeholder="Monto abonado RD$"
                    className="boutique-input rounded-xl px-3 py-2 text-xs font-semibold"
                  />
                )}

                <input
                  value={referenciaPago}
                  onChange={(e) => setReferenciaPago(e.target.value)}
                  placeholder="# Referencia transferencia"
                  className="boutique-input rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <input
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Notas (ej. enviar después de las 3pm, bolsa regalo...)"
                className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <div className="boutique-muted flex items-center justify-between rounded-b-2xl border-t border-[#E7DFD0] px-5 py-3.5">
              <div>
                <div className="text-boutique-secondary text-[11px]">Total Pedido (Prendas + Envío)</div>
                <div className="text-lg font-black text-[#A68139]">{formatRD(totalPedido)}</div>
              </div>
              <button
                type="submit"
                disabled={busy || selectedItems.length === 0}
                className="btn-gold rounded-xl px-5 py-2.5 text-xs font-black disabled:opacity-50"
              >
                {busy ? 'Guardando...' : 'Apartar y Guardar Pedido'}
              </button>
            </div>
          </form>
        </div>
      )}

      <DigitalInvoiceModal
        open={Boolean(digitalInvoicePedido)}
        doc={digitalInvoicePedido ? { kind: 'PEDIDO', pedido: digitalInvoicePedido } : null}
        config={config}
        repo={repo}
        onClose={() => setDigitalInvoicePedido(null)}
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
