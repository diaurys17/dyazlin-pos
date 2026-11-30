import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Crown, MessageCircle, Plus, Search, ShoppingBag, StickyNote, UserPlus, X } from 'lucide-react';
import {
  AppError,
  formatDateDO,
  formatRD,
  HELP_TEXTS,
  type Cliente,
  type PedidoTiktok,
  type PosRepository,
  type PublicAppError,
  type TiendaConfig,
  type Venta,
} from '@yazlin/shared';
import { DigitalInvoiceModal } from '../components/DigitalInvoiceModal';
import { InlineErrorBox, toUiErrorInfo } from '../components/ErrorNotice';
import { HelpTooltip } from '../components/HelpTooltip';

interface ClientsVipScreenProps {
  repo: PosRepository;
  config: TiendaConfig;
}

export function ClientsVipScreen({ repo, config }: ClientsVipScreenProps) {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [pedidos, setPedidos] = useState<PedidoTiktok[]>([]);
  const [query, setQuery] = useState('');
  const [selectedClient, setSelectedClient] = useState<Cliente | null>(null);

  // Modal Nueva / Editar Clienta
  const [modalOpen, setModalOpen] = useState(false);
  const [nombre, setNombre] = useState('');
  const [tiktok, setTiktok] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [ciudad, setCiudad] = useState('');
  const [direccion, setDireccion] = useState('');
  const [notas, setNotas] = useState('');

  const [invoiceDoc, setInvoiceDoc] = useState<
    { kind: 'VENTA'; venta: Venta } | { kind: 'PEDIDO'; pedido: PedidoTiktok } | null
  >(null);
  const [formError, setFormError] = useState<PublicAppError | null>(null);

  const loadData = async () => {
    const [clis, vts, peds] = await Promise.all([
      repo.listClientes(),
      repo.listVentas(),
      repo.listPedidos(),
    ]);
    setClientes(clis);
    setVentas(vts);
    setPedidos(peds);
  };

  useEffect(() => {
    loadData().catch(console.error);
  }, [repo]);

  const enrichedClients = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clientes
      .filter((c) => {
        if (!q) return true;
        return (
          c.nombre.toLowerCase().includes(q) ||
          c.usuario_tiktok.toLowerCase().includes(q) ||
          c.whatsapp.toLowerCase().includes(q) ||
          c.ciudad_provincia.toLowerCase().includes(q) ||
          (c.notas ?? '').toLowerCase().includes(q)
        );
      })
      .map((c) => {
        const clientSales = ventas.filter((v) => v.cliente_id === c.id && v.estado !== 'ANULADA');
        const clientOrders = pedidos.filter((p) => p.cliente_id === c.id && p.estado_envio !== 'CANCELADO');
        const totalSpent = clientSales.reduce((s, v) => s + v.total, 0);

        const sizeFreq = new Map<string, number>();
        for (const v of clientSales) {
          for (const it of v.items ?? []) {
            sizeFreq.set(it.talla_snapshot, (sizeFreq.get(it.talla_snapshot) ?? 0) + it.cantidad);
          }
        }
        for (const p of clientOrders) {
          for (const it of p.items) {
            sizeFreq.set(it.talla_snapshot, (sizeFreq.get(it.talla_snapshot) ?? 0) + it.cantidad);
          }
        }
        const topSize = [...sizeFreq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';

        return {
          cliente: c,
          sales: clientSales,
          orders: clientOrders,
          totalSpent,
          topSize,
        };
      })
      .sort((a, b) => b.totalSpent - a.totalSpent);
  }, [clientes, ventas, pedidos, query]);

  const selectedProfile = enrichedClients.find((e) => e.cliente.id === selectedClient?.id) ?? enrichedClients[0] ?? null;

  const handleSaveClient = async (e: FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) {
      setFormError(new AppError('ERR_CAJA_004').toPublicError());
      return;
    }
    setFormError(null);
    try {
      const saved = await repo.saveCliente({
        nombre,
        usuario_tiktok: tiktok,
        whatsapp,
        ciudad_provincia: ciudad,
        direccion,
        notas,
      });
      setModalOpen(false);
      setNombre('');
      setTiktok('');
      setWhatsapp('');
      setCiudad('');
      setDireccion('');
      setNotas('');
      await loadData();
      setSelectedClient(saved);
    } catch (err) {
      setFormError(toUiErrorInfo(err));
    }
  };

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-editorial flex items-center gap-2 text-2xl font-bold">
            <Crown className="h-5 w-5 text-[#C5A059]" />
            Directorio de Clientas VIP
          </h1>
          <p className="text-boutique-secondary text-xs">
            Historial de compras en tienda y TikTok, tallas habituales y contacto directo.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="btn-gold flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-black"
        >
          <UserPlus className="h-4 w-4" /> Nueva Clienta VIP
        </button>
      </div>

      <div className="relative">
        <Search className="text-gold absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre, @TikTok, WhatsApp o ciudad..."
          className="boutique-input w-full rounded-xl py-2.5 pl-10 pr-4 text-xs"
        />
      </div>

      <div className="grid flex-1 grid-cols-1 gap-4 overflow-hidden lg:grid-cols-12">
        {/* Lista izquierda */}
        <div className="boutique-card flex flex-col divide-y divide-[#E7DFD0]/60 overflow-y-auto rounded-2xl lg:col-span-5">
          {enrichedClients.map(({ cliente, totalSpent, topSize, sales, orders }) => {
            const active = selectedProfile?.cliente.id === cliente.id;
            return (
              <button
                key={cliente.id}
                type="button"
                onClick={() => setSelectedClient(cliente)}
                className={`flex items-center justify-between p-4 text-left transition ${
                  active ? 'bg-gold-soft border-l-4 border-[#C5A059]' : 'hover:bg-[#C5A059]/5'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold">{cliente.nombre}</div>
                  <div className="text-boutique-secondary text-[11px]">
                    {cliente.usuario_tiktok || 'Sin TikTok'} • {cliente.whatsapp || 'Sin WhatsApp'}
                  </div>
                  {cliente.notas?.trim() && (
                    <div className="text-boutique-secondary mt-0.5 flex items-center gap-1 truncate text-[11px]">
                      <StickyNote className="h-3 w-3 shrink-0 text-[#C5A059]" />
                      <span className="truncate">{cliente.notas}</span>
                    </div>
                  )}
                  <div className="mt-1 flex gap-2 text-[10px] font-bold">
                    <span className="rounded bg-[#C5A059]/15 px-1.5 py-0.5 text-[#A68139]">
                      Talla hab.: {topSize}
                    </span>
                    <span className="text-boutique-secondary">
                      {sales.length + orders.length} mov.
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-black text-[#A68139]">{formatRD(totalSpent)}</div>
                  <div className="text-boutique-secondary text-[10px]">
                    {cliente.ciudad_provincia || 'RD'}
                  </div>
                </div>
              </button>
            );
          })}
          {enrichedClients.length === 0 && (
            <div className="text-boutique-secondary p-10 text-center text-xs">
              Aún no hay clientas registradas. Se crean automáticamente al registrar pedidos en TikTok o aquí.
            </div>
          )}
        </div>

        {/* Ficha derecha */}
        <div className="boutique-card flex flex-col overflow-y-auto rounded-2xl p-5 lg:col-span-7">
          {selectedProfile ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E7DFD0] pb-4">
                <div>
                  <h2 className="font-editorial text-2xl font-bold">
                    {selectedProfile.cliente.nombre}
                  </h2>
                  <div className="text-boutique-secondary mt-1 text-xs">
                    {selectedProfile.cliente.usuario_tiktok && (
                      <span className="mr-3 font-semibold text-[#A68139]">
                        {selectedProfile.cliente.usuario_tiktok}
                      </span>
                    )}
                    {selectedProfile.cliente.ciudad_provincia} — {selectedProfile.cliente.direccion}
                  </div>
                </div>

                {selectedProfile.cliente.whatsapp && (
                  <a
                    href={`https://wa.me/${selectedProfile.cliente.whatsapp.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-4 w-4" /> WhatsApp
                  </a>
                )}
              </div>

              {selectedProfile.cliente.notas?.trim() && (
                <div className="boutique-muted rounded-xl border border-[#C5A059]/25 p-3">
                  <div className="text-boutique-secondary flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
                    <StickyNote className="h-3.5 w-3.5 text-[#C5A059]" />
                    Notas / Tallas habituales
                  </div>
                  <p className="mt-1 whitespace-pre-line text-xs leading-relaxed">
                    {selectedProfile.cliente.notas}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div className="boutique-muted rounded-xl p-3">
                  <div className="text-boutique-secondary text-[10px] font-bold uppercase">
                    Total Comprado
                  </div>
                  <div className="mt-1 text-base font-black text-[#A68139]">
                    {formatRD(selectedProfile.totalSpent)}
                  </div>
                </div>
                <div className="boutique-muted rounded-xl p-3">
                  <div className="text-boutique-secondary flex items-center gap-1 text-[10px] font-bold uppercase">
                    Talla Habitual
                    <HelpTooltip
                      title={HELP_TEXTS.clients.usualSize.title}
                      text={HELP_TEXTS.clients.usualSize.text}
                    />
                  </div>
                  <div className="mt-1 text-base font-black">{selectedProfile.topSize}</div>
                </div>
                <div className="boutique-muted rounded-xl p-3">
                  <div className="text-boutique-secondary text-[10px] font-bold uppercase">
                    Pedidos TikTok
                  </div>
                  <div className="mt-1 text-base font-black">{selectedProfile.orders.length}</div>
                </div>
              </div>

              <div>
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-black uppercase tracking-wider">
                  <ShoppingBag className="h-3.5 w-3.5 text-[#C5A059]" /> Historial Reciente
                </h3>
                <div className="space-y-2">
                  {selectedProfile.orders.map((ped) => (
                    <div
                      key={ped.id}
                      className="boutique-muted flex items-center justify-between rounded-xl p-3 text-xs"
                    >
                      <div>
                        <div className="font-bold">
                          Pedido {ped.numero_pedido} ({ped.estado_envio})
                        </div>
                        <div className="text-boutique-secondary text-[11px]">
                          {formatDateDO(ped.created_at)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-black">{formatRD(ped.total_pedido)}</span>
                        <button
                          type="button"
                          onClick={() => setInvoiceDoc({ kind: 'PEDIDO', pedido: ped })}
                          className="bg-gold-soft rounded-lg border border-[#C5A059]/40 px-2 py-1 text-[10px] font-bold"
                        >
                          Factura Digital
                        </button>
                      </div>
                    </div>
                  ))}
                  {selectedProfile.sales.map((v) => (
                    <div
                      key={v.id}
                      className="boutique-muted flex items-center justify-between rounded-xl p-3 text-xs"
                    >
                      <div>
                        <div className="font-bold">Ticket {v.numero_ticket}</div>
                        <div className="text-boutique-secondary text-[11px]">
                          {formatDateDO(v.created_at)} • {v.metodo_pago}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-black">{formatRD(v.total)}</span>
                        <button
                          type="button"
                          onClick={() => setInvoiceDoc({ kind: 'VENTA', venta: v })}
                          className="bg-gold-soft rounded-lg border border-[#C5A059]/40 px-2 py-1 text-[10px] font-bold"
                        >
                          Factura Digital
                        </button>
                      </div>
                    </div>
                  ))}
                  {selectedProfile.sales.length === 0 && selectedProfile.orders.length === 0 && (
                    <p className="text-boutique-secondary text-xs">Sin compras registradas todavía.</p>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-boutique-secondary flex flex-1 items-center justify-center text-xs">
              Selecciona una clienta para ver su perfil VIP.
            </div>
          )}
        </div>
      </div>

      {/* Modal Nueva Clienta */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveClient}
            className="boutique-card w-full max-w-md space-y-3 rounded-2xl p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-xl font-bold">Registrar Clienta VIP</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-boutique-secondary rounded-lg p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Nombre completo *"
              className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
            />
            <input
              value={tiktok}
              onChange={(e) => setTiktok(e.target.value)}
              placeholder="@Usuario TikTok"
              className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
            />
            <div>
              <input
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="WhatsApp (ej. 8095551234)"
                className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
              />
              <p className="text-boutique-secondary mt-1 text-[10px]">
                {HELP_TEXTS.clients.whatsappHelper}
              </p>
            </div>
            <input
              value={ciudad}
              onChange={(e) => setCiudad(e.target.value)}
              placeholder="Ciudad / Provincia"
              className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
            />
            <input
              value={direccion}
              onChange={(e) => setDireccion(e.target.value)}
              placeholder="Dirección / Sucursal paquetería"
              className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
            />
            <div>
              <label
                htmlFor="cliente-notas-input"
                className="text-boutique-secondary mb-1 block text-[11px] font-bold"
              >
                Notas / Tallas habituales <span className="font-normal">(opcional)</span>
              </label>
              <textarea
                id="cliente-notas-input"
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Ej. Blusa S, Jean 8, prefiere tonos neutros"
                rows={3}
                className="boutique-input w-full resize-none rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <InlineErrorBox error={formError} />
            <button type="submit" className="btn-gold flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-black">
              <Plus className="h-4 w-4" /> Guardar Clienta
            </button>
          </form>
        </div>
      )}

      <DigitalInvoiceModal
        open={Boolean(invoiceDoc)}
        doc={invoiceDoc}
        config={config}
        repo={repo}
        onClose={() => setInvoiceDoc(null)}
      />
    </div>
  );
}
