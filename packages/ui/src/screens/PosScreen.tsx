import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Banknote,
  CreditCard,
  FileText,
  History,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  QrCode,
  Search,
  ShoppingCart,
  Tag,
  TicketPercent,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  AppError,
  calculateCartTotals,
  calculateCashChange,
  canPerformAction,
  formatRD,
  HELP_TEXTS,
  matchesShortcut,
  type CartItemInput,
  type Categoria,
  type Cliente,
  type HeldTicket,
  type MetodoPago,
  type PosRepository,
  type Producto,
  type TiendaConfig,
  type TipoPrecio,
  type TurnoCaja,
  type Usuario,
  type Venta,
} from '@yazlin/shared';
import { AdminPinModal } from '../components/AdminPinModal';
import { DigitalInvoiceModal } from '../components/DigitalInvoiceModal';
import { buildToastPayload, UiToastBanner, type UiToastState } from '../components/ErrorNotice';
import { HelpTooltip } from '../components/HelpTooltip';
import { usePosDraft } from '../context/PosDraftContext';
import { preventDefaultIfPosShortcut } from '../PosAppShell';

interface PosScreenProps {
  repo: PosRepository;
  user: Usuario;
  config: TiendaConfig;
  turnoActivo: TurnoCaja | null;
  onTurnoChanged: (turno: TurnoCaja | null) => void;
}

export function PosScreen({ repo, user, config, turnoActivo, onTurnoChanged }: PosScreenProps) {
  const {
    cart,
    setCart,
    heldTickets,
    setHeldTickets,
    descuentoValor,
    setDescuentoValor,
    descuentoModo,
    setDescuentoModo,
    clienteId: selectedClienteId,
    setClienteId: setSelectedClienteId,
    recoveryBanner,
    reconcileWarnings,
    clearActiveSaleDraft,
    flushDraft,
    recoverPendingDraft,
    discardRecoveredDraft,
    dismissRecoveryBanner,
    syncCatalog,
    dismissReconcileWarnings,
  } = usePosDraft();

  const [productos, setProductos] = useState<Producto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoria, setSelectedCategoria] = useState<string>('');

  // Ventas en espera
  const [heldModalOpen, setHeldModalOpen] = useState(false);

  // Pago
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('EFECTIVO');
  const [efectivoRecibido, setEfectivoRecibido] = useState('');
  const [montoEfectivoMixto, setMontoEfectivoMixto] = useState('');
  const [montoTarjetaMixto, setMontoTarjetaMixto] = useState('');
  const [montoTransferMixto, setMontoTransferMixto] = useState('');
  const [referenciaTransferencia, setReferenciaTransferencia] = useState('');
  const [codigoVale, setCodigoVale] = useState('');
  const [valeSaldoEncontrado, setValeSaldoEncontrado] = useState<number | null>(null);

  const [fondoApertura, setFondoApertura] = useState('2000');
  const [adminModal, setAdminModal] = useState<{ open: boolean; action: 'DRAWER' | 'DISCOUNT' }>({
    open: false,
    action: 'DRAWER',
  });
  const [lastSale, setLastSale] = useState<Venta | null>(null);
  const [digitalInvoiceSale, setDigitalInvoiceSale] = useState<Venta | null>(null);
  const [toast, setToast] = useState<UiToastState>(null);
  const [busy, setBusy] = useState(false);

  const scanInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (type: 'ok' | 'err', msgOrErr: unknown) => {
    setToast(buildToastPayload(type, msgOrErr));
    setTimeout(() => setToast(null), 4000);
  };

  const loadCatalog = async () => {
    const [prods, cats, clis] = await Promise.all([
      repo.listProductos(),
      repo.listCategorias(),
      repo.listClientes(),
    ]);
    setProductos(prods);
    setCategorias(cats);
    setClientes(clis);
    syncCatalog(prods);
  };

  useEffect(() => {
    loadCatalog().catch(console.error);
  }, [repo]);

  // Flush inmediato del borrador al desmontar Caja (cambio de pestaña o cierre)
  useEffect(() => () => flushDraft(), [flushDraft]);

  const availableProducts = useMemo(
    () => productos.filter((p) => p.stock_disponible > 0),
    [productos]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return availableProducts.filter((p) => {
      if (selectedCategoria && p.categoria_id !== selectedCategoria) return false;
      if (!q) return true;
      return (
        p.codigo_barras.toLowerCase().includes(q) ||
        p.nombre.toLowerCase().includes(q) ||
        p.talla.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q)
      );
    });
  }, [availableProducts, searchQuery, selectedCategoria]);

  const addProductToCart = (prod: Producto) => {
    if (prod.stock_disponible <= 0) {
      showToast(
        'err',
        new AppError('ERR_STOCK_001', {
          message: `"${prod.nombre}" no tiene unidades disponibles.`,
          hint: 'Revisa en TikTok & Envíos si están apartadas o actualiza el inventario.',
        })
      );
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.producto.id === prod.id);
      if (idx >= 0) {
        const currentQty = prev[idx].cantidad;
        if (currentQty + 1 > prod.stock_disponible) {
          showToast(
            'err',
            new AppError('ERR_STOCK_001', {
              message: `Solo quedan ${prod.stock_disponible} unidad(es) disponibles de "${prod.nombre}".`,
              hint: 'Baja la cantidad en el carrito o confirma el stock real en Ropa & Matriz.',
            })
          );
          return prev;
        }
        const next = [...prev];
        next[idx] = { ...next[idx], cantidad: currentQty + 1 };
        return next;
      }
      return [...prev, { producto: prod, cantidad: 1, tipo_precio: 'DETALLE' }];
    });
  };

  const handleScanOrSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = searchQuery.trim();
    if (!raw) return;

    const exact = await repo.findProductoByBarcode(raw);
    if (exact) {
      addProductToCart(exact);
      setSearchQuery('');
      return;
    }

    if (filteredProducts.length === 1) {
      addProductToCart(filteredProducts[0]);
      setSearchQuery('');
      return;
    }

    if (filteredProducts.length === 0) {
      showToast(
        'err',
        new AppError('ERR_STOCK_005', {
          message: `No encontramos ninguna prenda con "${raw}".`,
          hint: 'Verifica el código de barras o regístrala primero en Ropa & Matriz.',
        })
      );
      return;
    }

    showToast(
      'ok',
      `Hay ${filteredProducts.length} prendas parecidas a "${raw}". Toca la que deseas en la lista.`
    );
  };

  const baseSubtotal = useMemo(
    () => calculateCartTotals(cart).subtotal,
    [cart]
  );
  const descuentoGlobalRD =
    descuentoModo === 'PCT'
      ? Math.round((baseSubtotal * Math.min(100, Math.max(0, descuentoValor))) / 100)
      : Math.max(0, descuentoValor);

  const summary = useMemo(
    () =>
      calculateCartTotals(cart, {
        descuentoGlobal: descuentoGlobalRD,
        modoFiscal: config.modo_fiscal,
        tasaItbis: config.tasa_itbis,
      }),
    [cart, descuentoGlobalRD, config.modo_fiscal, config.tasa_itbis]
  );

  const efectivoInputNum = Number(efectivoRecibido || 0);
  const cambioCalculado =
    metodoPago === 'EFECTIVO'
      ? calculateCashChange(summary.total, efectivoInputNum || summary.total)
      : 0;

  const handleHoldCurrentTicket = () => {
    if (cart.length === 0) return;
    const cli = clientes.find((c) => c.id === selectedClienteId);
    const label = cli
      ? cli.nombre
      : `${cart[0].producto.nombre} (${cart.reduce((s, i) => s + i.cantidad, 0)} pzs)`;

    setHeldTickets((prev) => [
      {
        id: String(Date.now()),
        label,
        items: cart,
        descuentoValor,
        descuentoModo,
        clienteId: selectedClienteId,
        createdAt: new Date().toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' }),
      },
      ...prev,
    ]);
    setCart([]);
    setDescuentoValor(0);
    setSelectedClienteId('');
    showToast('ok', 'Venta puesta en espera. Puedes seguir cobrando a otra clienta.');
  };

  const handleResumeHeldTicket = (held: HeldTicket) => {
    setCart(held.items);
    setDescuentoValor(held.descuentoValor);
    setDescuentoModo(held.descuentoModo);
    setSelectedClienteId(held.clienteId);
    setHeldTickets((prev) => prev.filter((h) => h.id !== held.id));
    setHeldModalOpen(false);
  };

  const handleClearCart = () => {
    if (cart.length === 0) return;
    if (cart.length > 1 && typeof window !== 'undefined') {
      if (!window.confirm('¿Vaciar todas las prendas del carrito actual?')) return;
    }
    clearActiveSaleDraft();
    setEfectivoRecibido('');
    showToast('ok', 'Carrito vaciado. Listo para una nueva venta.');
    scanInputRef.current?.focus();
  };

  const handleSearchVale = async () => {
    if (!codigoVale.trim()) {
      showToast(
        'err',
        new AppError('ERR_VALE_002', {
          message: 'Escribe el código del vale antes de validar.',
          hint: 'Ingresa el código impreso en el ticket de cambio (ej. VALE-7K9M2A).',
        })
      );
      return;
    }
    const vale = await repo.buscarVale(codigoVale.trim());
    if (!vale) {
      setValeSaldoEncontrado(null);
      showToast('err', new AppError('ERR_VALE_001'));
      return;
    }
    setValeSaldoEncontrado(vale.saldo_disponible);
    showToast('ok', `Vale válido con saldo disponible de ${formatRD(vale.saldo_disponible)}`);
  };

  const handleOpenShift = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const turno = await repo.abrirTurno(user.id, Number(fondoApertura || 0));
      onTurnoChanged(turno);
      showToast('ok', 'Turno de caja abierto.');
    } catch (err) {
      showToast('err', err);
    } finally {
      setBusy(false);
    }
  };

  const executeCheckout = async (discountAuthorized = false) => {
    if (cart.length === 0) return;
    if (config.cuadre_caja_obligatorio && !turnoActivo) {
      showToast(
        'err',
        new AppError('ERR_CAJA_001', {
          message: 'Debes abrir turno de caja antes de facturar.',
          hint: 'Ingresa el fondo inicial de gaveta y pulsa Abrir Caja.',
        })
      );
      return;
    }

    const descPct = summary.subtotal > 0 ? (descuentoGlobalRD / summary.subtotal) * 100 : 0;
    if (
      !discountAuthorized &&
      !canPerformAction(user, 'DESCUENTO_ILIMITADO') &&
      descPct > config.descuento_max_cajera_pct
    ) {
      setAdminModal({ open: true, action: 'DISCOUNT' });
      return;
    }

    if (metodoPago === 'EFECTIVO' && efectivoRecibido && efectivoInputNum < summary.total) {
      showToast(
        'err',
        new AppError('ERR_CAJA_002', {
          message: `El efectivo recibido es menor al total. Faltan ${formatRD(summary.total - efectivoInputNum)}.`,
        })
      );
      return;
    }

    if (metodoPago === 'VALE') {
      if (valeSaldoEncontrado === null) {
        showToast(
          'err',
          new AppError('ERR_VALE_002', {
            message: 'Primero valida el vale antes de cobrar.',
            hint: 'Escribe el código del vale y toca "Validar" para comprobar su saldo.',
          })
        );
        return;
      }
      if (valeSaldoEncontrado < summary.total) {
        showToast(
          'err',
          new AppError('ERR_VALE_002', {
            message: `Al vale solo le quedan ${formatRD(valeSaldoEncontrado)} y el total es ${formatRD(summary.total)}.`,
          })
        );
        return;
      }
    }

    setBusy(true);
    try {
      const mEf =
        metodoPago === 'EFECTIVO'
          ? summary.total
          : metodoPago === 'MIXTO'
            ? Number(montoEfectivoMixto || 0)
            : 0;
      const mTar =
        metodoPago === 'TARJETA'
          ? summary.total
          : metodoPago === 'MIXTO'
            ? Number(montoTarjetaMixto || 0)
            : 0;
      const mTrans =
        metodoPago === 'TRANSFERENCIA'
          ? summary.total
          : metodoPago === 'MIXTO'
            ? Number(montoTransferMixto || 0)
            : 0;
      const mVale = metodoPago === 'VALE' ? summary.total : 0;

      if (metodoPago === 'MIXTO' && Math.abs(mEf + mTar + mTrans - summary.total) > 0.5) {
        const sumaMixto = mEf + mTar + mTrans;
        const dif = summary.total - sumaMixto;
        showToast(
          'err',
          new AppError('ERR_CAJA_003', {
            message: `El pago mixto suma ${formatRD(sumaMixto)} y debe igualar ${formatRD(summary.total)} (${dif > 0 ? `faltan ${formatRD(dif)}` : `sobran ${formatRD(Math.abs(dif))}`}).`,
          })
        );
        setBusy(false);
        return;
      }

      const venta = await repo.crearVenta({
        canal: 'TIENDA_FISICA',
        cliente_id: selectedClienteId || null,
        usuario_id: user.id,
        turno_caja_id: turnoActivo?.id ?? null,
        items: cart,
        descuento_global: descuentoGlobalRD,
        metodo_pago: metodoPago,
        monto_efectivo: mEf,
        monto_tarjeta: mTar,
        monto_transferencia: mTrans,
        monto_vale: mVale,
        vale_codigo_usado: metodoPago === 'VALE' ? codigoVale.trim().toUpperCase() : null,
        referencia_transferencia: referenciaTransferencia.trim() || null,
        efectivo_recibido: metodoPago === 'EFECTIVO' ? efectivoInputNum || summary.total : mEf,
      });

      const cli = clientes.find((c) => c.id === selectedClienteId);
      const ventaEnriched = cli ? { ...venta, cliente_nombre: cli.nombre } : venta;

      setLastSale(ventaEnriched);
      clearActiveSaleDraft();
      setEfectivoRecibido('');
      setReferenciaTransferencia('');
      setCodigoVale('');
      setValeSaldoEncontrado(null);
      await loadCatalog();

      try {
        await repo.imprimirTicketVenta(ventaEnriched);
      } catch {
        // No bloquear venta si la impresora aún no está conectada
      }

      showToast('ok', `Venta ${venta.numero_ticket} completada (${formatRD(venta.total)})`);
      scanInputRef.current?.focus();
    } catch (err) {
      showToast('err', err);
    } finally {
      setBusy(false);
    }
  };

  const handleCheckout = () => executeCheckout(false);

  // Atajos de teclado ágiles para la caja (F2 Buscar, F8 Esperar, F9 Limpiar, F12 / Ctrl+Enter Cobrar)
  const shortcutHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  shortcutHandlerRef.current = (e: KeyboardEvent) => {
    preventDefaultIfPosShortcut(e);

    const modalBlocking =
      adminModal.open ||
      heldModalOpen ||
      Boolean(digitalInvoiceSale) ||
      (config.cuadre_caja_obligatorio && !turnoActivo);

    if (matchesShortcut(e, 'CLOSE_OVERLAY') && heldModalOpen) {
      e.preventDefault();
      setHeldModalOpen(false);
      return;
    }
    if (modalBlocking) return;

    if (matchesShortcut(e, 'FOCUS_SEARCH')) {
      scanInputRef.current?.focus();
      scanInputRef.current?.select();
    } else if (matchesShortcut(e, 'HOLD_OR_VIEW_TICKETS')) {
      if (cart.length > 0) {
        handleHoldCurrentTicket();
      } else if (heldTickets.length > 0) {
        setHeldModalOpen(true);
      }
    } else if (matchesShortcut(e, 'CLEAR_CART') && cart.length > 0) {
      handleClearCart();
    } else if (matchesShortcut(e, 'CHECKOUT') && cart.length > 0 && !busy) {
      void executeCheckout(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => shortcutHandlerRef.current(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="flex h-full flex-col gap-4 lg:flex-row">
      {/* Modal Apertura de Turno */}
      {config.cuadre_caja_obligatorio && !turnoActivo && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleOpenShift}
            className="boutique-card w-full max-w-sm rounded-3xl p-6 shadow-2xl"
          >
            <h2 className="font-editorial text-2xl font-bold">Apertura de Caja</h2>
            <p className="text-boutique-secondary mt-1 text-xs">
              Ingresa el dinero sencillo/base con el que inicia la gaveta en este turno.
            </p>
            <div className="mt-4">
              <label className="mb-1 block text-xs font-bold">Fondo Inicial en Efectivo (RD$)</label>
              <input
                type="number"
                min="0"
                step="1"
                value={fondoApertura}
                onChange={(e) => setFondoApertura(e.target.value)}
                className="boutique-input w-full rounded-xl px-3.5 py-2.5 text-lg font-bold"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="btn-gold mt-5 w-full rounded-xl py-3 text-sm font-black"
            >
              Abrir Turno y Empezar a Cobrar
            </button>
          </form>
        </div>
      )}

      {/* Columna Izquierda: Buscador Inteligente y Catálogo Boutique */}
      <div className="flex flex-1 flex-col gap-3 overflow-hidden">
        <div className="space-y-1">
          <form onSubmit={handleScanOrSearchSubmit} className="flex flex-wrap gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="text-gold absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2" />
              <input
                ref={scanInputRef}
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={HELP_TEXTS.pos.searchPlaceholder}
                className="boutique-input w-full rounded-xl py-3 pl-10 pr-4 text-sm font-medium shadow-xs"
              />
            </div>

            {heldTickets.length > 0 && (
              <button
                type="button"
                onClick={() => setHeldModalOpen(true)}
                className="bg-gold-soft flex items-center gap-1.5 rounded-xl border border-[#C5A059] px-3.5 py-2.5 text-xs font-bold"
              >
                <PlayCircle className="h-4 w-4" />
                En Espera ({heldTickets.length})
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (canPerformAction(user, 'ABRIR_GAVETA_MANUAL')) {
                  repo.abrirGaveta().catch((e) => showToast('err', e));
                } else {
                  setAdminModal({ open: true, action: 'DRAWER' });
                }
              }}
              title="Abrir caja del dinero sin registrar una venta"
              className="boutique-card flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold transition hover:border-[#C5A059]"
            >
              <Unlock className="h-4 w-4 text-[#C5A059]" />
              <span className="hidden sm:inline">Gaveta</span>
            </button>
          </form>
          <p className="text-boutique-secondary px-1 text-[11px]">
            {HELP_TEXTS.pos.searchHelper}
          </p>
        </div>

        {/* Avisos no bloqueantes de recuperación y cambios de catálogo */}
        {recoveryBanner && (
          <div
            role="status"
            className="bg-gold-soft flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C5A059]/60 px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 shrink-0 text-[#C5A059]" />
              {recoveryBanner.mode === 'AUTO_RESTORED' ? (
                <span>
                  Recuperamos una venta sin terminar (<b>{recoveryBanner.ageLabel}</b>).
                </span>
              ) : recoveryBanner.mode === 'CONFIRM_STALE' ? (
                <span>
                  Hay una venta guardada <b>{recoveryBanner.ageLabel}</b> (más de 12 h sin terminar).
                </span>
              ) : (
                <span>
                  Hay una venta sin terminar guardada por <b>otro usuario</b> ({recoveryBanner.ageLabel}).
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {recoveryBanner.mode === 'AUTO_RESTORED' ? (
                <>
                  <button
                    type="button"
                    onClick={discardRecoveredDraft}
                    className="font-bold text-rose-700 underline-offset-2 hover:underline"
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    onClick={dismissRecoveryBanner}
                    aria-label="Cerrar aviso"
                    className="text-boutique-secondary rounded p-0.5 hover:opacity-75"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={recoverPendingDraft}
                    className="btn-gold rounded-lg px-2.5 py-1 text-[11px] font-black"
                  >
                    Recuperar
                  </button>
                  <button
                    type="button"
                    onClick={discardRecoveredDraft}
                    className="boutique-card rounded-lg px-2.5 py-1 text-[11px] font-bold text-rose-700"
                  >
                    Descartar
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {reconcileWarnings.length > 0 && (
          <div
            role="status"
            className="flex items-start justify-between gap-2 rounded-xl border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs"
          >
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 font-bold text-amber-600">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Cambios detectados en el carrito recuperado:
              </div>
              <ul className="list-disc space-y-0.5 pl-4 text-[11px]">
                {reconcileWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={dismissReconcileWarnings}
              className="boutique-card shrink-0 rounded-lg px-2 py-1 text-[11px] font-bold"
            >
              Entendido
            </button>
          </div>
        )}

        {/* Categorías */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategoria('')}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              selectedCategoria === ''
                ? 'bg-[#1F1E1C] text-[#FAF8F5] ring-1 ring-[#C5A059]'
                : 'boutique-card text-boutique-secondary hover:border-[#C5A059]'
            }`}
          >
            Todas ({availableProducts.length})
          </button>
          {categorias.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCategoria(c.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                selectedCategoria === c.id
                  ? 'bg-gold-soft border border-[#C5A059]'
                  : 'boutique-card text-boutique-secondary hover:border-[#C5A059]'
              }`}
            >
              {c.nombre}
            </button>
          ))}
        </div>

        {/* Catálogo Visual Boutique */}
        <div className="grid flex-1 grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3 xl:grid-cols-4">
          {filteredProducts.slice(0, 80).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => addProductToCart(p)}
              className="boutique-card group flex flex-col justify-between rounded-2xl p-3.5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-[#C5A059] hover:shadow-md active:scale-[0.98]"
            >
              <div>
                <div className="flex items-center justify-between gap-1">
                  <span className="boutique-muted rounded px-1.5 py-0.5 font-mono text-[10px] font-bold">
                    {p.codigo_barras}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      p.stock_disponible <= 2
                        ? 'bg-amber-500/15 text-amber-700'
                        : 'bg-emerald-500/15 text-emerald-700'
                    }`}
                  >
                    Disp: {p.stock_disponible}
                  </span>
                </div>
                <div className="mt-2.5 line-clamp-2 text-xs font-bold leading-snug">
                  {p.nombre}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="bg-gold-soft rounded-md border border-[#C5A059]/40 px-1.5 py-0.5 font-bold">
                    Talla {p.talla}
                  </span>
                  {p.color && <span className="text-boutique-secondary font-medium">{p.color}</span>}
                </div>
              </div>

              <div className="mt-3 flex items-baseline justify-between border-t border-[#E7DFD0]/70 pt-2">
                <span className="text-sm font-black text-[#A68139]">{formatRD(p.precio_detalle)}</span>
                {p.precio_mayor > 0 && p.precio_mayor < p.precio_detalle && (
                  <span className="text-boutique-secondary text-[10px] font-semibold">
                    May: {formatRD(p.precio_mayor)}
                  </span>
                )}
              </div>
            </button>
          ))}
          {filteredProducts.length === 0 && (
            <div className="boutique-card col-span-full flex flex-col items-center justify-center rounded-2xl border-dashed p-10 text-center">
              <Tag className="text-gold mb-2 h-8 w-8 opacity-50" />
              <p className="text-boutique-secondary text-sm font-semibold">
                No se encontraron prendas disponibles.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Columna Derecha: Recibo de Boutique */}
      <div className="boutique-card flex w-full flex-col rounded-2xl shadow-sm lg:w-[420px]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7DFD0]/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-[#C5A059]" />
            <h2 className="font-editorial text-lg font-bold tracking-wide">Resumen de Venta</h2>
          </div>

          <div className="flex items-center gap-1.5">
            {cart.length > 0 && (
              <>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleHoldCurrentTicket}
                    title="Poner venta en espera (F8)"
                    className="boutique-muted relative z-1 flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold hover:border-[#C5A059]"
                  >
                    <PauseCircle className="h-3.5 w-3.5 text-[#C5A059]" /> Esperar (F8)
                  </button>
                  <HelpTooltip {...HELP_TEXTS.pos.holdTicket} />
                </div>
                <button
                  type="button"
                  onClick={handleClearCart}
                  title="Vaciar prendas del carrito (F9)"
                  className="relative z-1 rounded-lg bg-rose-500/10 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-500/20"
                >
                  Limpiar (F9)
                </button>
              </>
            )}
            {lastSale && (
              <>
                <button
                  type="button"
                  onClick={() => repo.imprimirTicketVenta(lastSale).catch(() => {})}
                  className="boutique-muted flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold"
                >
                  <Printer className="h-3.5 w-3.5" /> {lastSale.numero_ticket}
                </button>
                <button
                  type="button"
                  onClick={() => setDigitalInvoiceSale(lastSale)}
                  className="bg-gold-soft flex items-center gap-1 rounded-lg border border-[#C5A059]/40 px-2 py-1 text-[11px] font-bold"
                  title="Abrir Factura Digital para WhatsApp / PDF"
                >
                  <FileText className="h-3.5 w-3.5" /> Digital
                </button>
              </>
            )}
          </div>
        </div>

        {/* Items del carrito */}
        <div className="flex-1 divide-y divide-[#E7DFD0]/60 overflow-y-auto px-4">
          {cart.length === 0 ? (
            <div className="text-boutique-secondary flex h-44 flex-col items-center justify-center text-center">
              <QrCode className="mb-2 h-8 w-8 text-[#C5A059] opacity-50" />
              <p className="text-xs font-medium">Escanea una etiqueta o toca una prenda</p>
            </div>
          ) : (
            cart.map((item, idx) => {
              const computed = summary.items[idx];
              return (
                <div key={item.producto.id} className="py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold">{item.producto.nombre}</div>
                      <div className="text-boutique-secondary text-[11px]">
                        {item.producto.codigo_barras} • Talla <b>{item.producto.talla}</b>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-black">{formatRD(computed?.subtotal ?? 0)}</div>
                      <div className="text-boutique-secondary text-[10px] font-semibold">
                        {formatRD(computed?.precio_unitario ?? item.producto.precio_detalle)} c/u
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev.map((c, i) =>
                              i === idx ? { ...c, cantidad: Math.max(1, c.cantidad - 1) } : c
                            )
                          )
                        }
                        className="boutique-card rounded-lg p-1 hover:border-[#C5A059]"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-7 text-center text-xs font-bold">{item.cantidad}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev.map((c, i) => {
                              if (i !== idx) return c;
                              if (c.cantidad + 1 > c.producto.stock_disponible) return c;
                              return { ...c, cantidad: c.cantidad + 1 };
                            })
                          )
                        }
                        className="boutique-card rounded-lg p-1 hover:border-[#C5A059]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      {idx === 0 && (
                        <HelpTooltip {...HELP_TEXTS.pos.priceTier} />
                      )}
                      {(['DETALLE', 'MAYOR'] as TipoPrecio[]).map((tier) => {
                        const active = (computed?.tipo_precio ?? item.tipo_precio) === tier;
                        return (
                          <button
                            key={tier}
                            type="button"
                            onClick={() =>
                              setCart((prev) =>
                                prev.map((c, i) => (i === idx ? { ...c, tipo_precio: tier } : c))
                              )
                            }
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              active
                                ? 'bg-gold-soft border border-[#C5A059]/60'
                                : 'boutique-muted text-boutique-secondary'
                            }`}
                          >
                            {tier === 'DETALLE' ? 'Detalle' : 'Mayor'}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                        className="ml-1 rounded-lg p-1 text-rose-600 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Cobro */}
        <div className="boutique-muted space-y-3 rounded-b-2xl border-t border-[#E7DFD0]/70 p-4">
          <div className="grid grid-cols-2 gap-2">
            <select
              value={selectedClienteId}
              onChange={(e) => setSelectedClienteId(e.target.value)}
              className="boutique-input rounded-xl px-2.5 py-2 text-xs font-medium"
            >
              <option value="">Clienta Mostrador</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre} {c.usuario_tiktok ? `(${c.usuario_tiktok})` : ''}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1">
              <div className="relative flex-1">
                <TicketPercent className="text-gold absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2" />
                <input
                  type="number"
                  min="0"
                  value={descuentoValor || ''}
                  onChange={(e) => setDescuentoValor(Math.max(0, Number(e.target.value || 0)))}
                  placeholder={descuentoModo === 'PCT' ? 'Desc %' : 'Desc RD$'}
                  className="boutique-input w-full rounded-xl py-2 pl-8 pr-2 text-xs font-semibold"
                />
              </div>
              <button
                type="button"
                onClick={() => setDescuentoModo((m) => (m === 'RD' ? 'PCT' : 'RD'))}
                title="Cambiar entre descuento en pesos (RD$) o porcentaje (%)"
                className="boutique-card rounded-xl px-2.5 py-2 text-[11px] font-black text-[#C5A059]"
              >
                {descuentoModo === 'PCT' ? '%' : 'RD$'}
              </button>
              <HelpTooltip
                title={HELP_TEXTS.pos.discount.title}
                text={HELP_TEXTS.pos.discount.textForCap(config.descuento_max_cajera_pct)}
              />
            </div>
          </div>

          {/* Método de pago */}
          <div className="flex items-center justify-between">
            <span className="text-boutique-secondary text-[10px] font-bold uppercase tracking-wider">
              Método de pago
            </span>
            <HelpTooltip {...HELP_TEXTS.pos.paymentMethods} />
          </div>
          <div className="grid grid-cols-5 gap-1">
            {(
              [
                { id: 'EFECTIVO', label: 'Efectivo', icon: Banknote },
                { id: 'TARJETA', label: 'Tarjeta', icon: CreditCard },
                { id: 'TRANSFERENCIA', label: 'Transf.', icon: QrCode },
                { id: 'MIXTO', label: 'Mixto', icon: Plus },
                { id: 'VALE', label: 'Vale', icon: Tag },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const btn = (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMetodoPago(id)}
                  className={`relative z-1 flex w-full flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-[10px] font-bold transition ${
                    metodoPago === id
                      ? 'bg-gold-soft border-[#C5A059] shadow-xs'
                      : 'boutique-card text-boutique-secondary hover:border-[#C5A059]/50'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              );
              if (id === 'VALE') {
                return (
                  <div key={id} className="relative flex">
                    {btn}
                    <span className="absolute -right-1 -top-2 z-10 inline-flex">
                      <HelpTooltip
                        {...HELP_TEXTS.pos.valePayment}
                        compact
                        className="shadow-xs"
                      />
                    </span>
                  </div>
                );
              }
              return btn;
            })}
          </div>

          {metodoPago === 'EFECTIVO' && (
            <div className="boutique-card space-y-1.5 rounded-xl p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-boutique-secondary text-xs font-bold">Efectivo recibido:</span>
                <input
                  type="number"
                  min="0"
                  value={efectivoRecibido}
                  onChange={(e) => setEfectivoRecibido(e.target.value)}
                  placeholder={String(summary.total)}
                  className="boutique-input w-32 rounded-lg px-2.5 py-1 text-right text-sm font-black"
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-boutique-secondary font-semibold">Cambio / Devuelta:</span>
                <span className="font-black text-emerald-700">{formatRD(cambioCalculado)}</span>
              </div>
              <p className="text-boutique-secondary text-[10px]">
                {HELP_TEXTS.pos.cashHelper}
              </p>
            </div>
          )}

          {metodoPago === 'TRANSFERENCIA' && (
            <input
              type="text"
              value={referenciaTransferencia}
              onChange={(e) => setReferenciaTransferencia(e.target.value)}
              placeholder="Banco / # Referencia de transferencia (opcional)"
              className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
            />
          )}

          {metodoPago === 'MIXTO' && (
            <div className="grid grid-cols-3 gap-1.5">
              <input
                type="number"
                value={montoEfectivoMixto}
                onChange={(e) => setMontoEfectivoMixto(e.target.value)}
                placeholder="Efectivo"
                className="boutique-input rounded-lg px-2 py-1.5 text-xs font-semibold"
              />
              <input
                type="number"
                value={montoTarjetaMixto}
                onChange={(e) => setMontoTarjetaMixto(e.target.value)}
                placeholder="Tarjeta"
                className="boutique-input rounded-lg px-2 py-1.5 text-xs font-semibold"
              />
              <input
                type="number"
                value={montoTransferMixto}
                onChange={(e) => setMontoTransferMixto(e.target.value)}
                placeholder="Transf."
                className="boutique-input rounded-lg px-2 py-1.5 text-xs font-semibold"
              />
            </div>
          )}

          {metodoPago === 'VALE' && (
            <div className="boutique-card space-y-1.5 rounded-xl p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-boutique-secondary text-[11px] font-bold">
                  Vale por devolución (saldo a favor)
                </span>
                <HelpTooltip {...HELP_TEXTS.pos.valePayment} />
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={codigoVale}
                  onChange={(e) => setCodigoVale(e.target.value.toUpperCase())}
                  placeholder="VALE-XXXXXX"
                  className="boutique-input flex-1 rounded-lg px-2.5 py-1.5 text-xs font-bold uppercase"
                />
                <button
                  type="button"
                  onClick={handleSearchVale}
                  className="relative z-1 rounded-lg bg-[#1F1E1C] px-3 py-1.5 text-xs font-bold text-[#FAF8F5] ring-1 ring-[#C5A059]/60 hover:opacity-90"
                >
                  Validar
                </button>
              </div>
              <p className="text-boutique-secondary text-[10px]">
                {HELP_TEXTS.pos.valeHelper}
              </p>
            </div>
          )}

          <div className="space-y-1 pt-1">
            <div className="text-boutique-secondary flex justify-between text-xs">
              <span>Subtotal</span>
              <span>{formatRD(summary.subtotal)}</span>
            </div>
            {summary.descuento_total > 0 && (
              <div className="flex justify-between text-xs font-semibold text-emerald-700">
                <span>Descuento</span>
                <span>-{formatRD(summary.descuento_total)}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between pt-1">
              <span className="text-xs font-bold uppercase tracking-wider">Total a Cobrar</span>
              <span className="text-2xl font-black text-[#A68139]">{formatRD(summary.total)}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={busy || cart.length === 0}
            onClick={handleCheckout}
            className="btn-gold flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-black transition disabled:opacity-50"
          >
            <Printer className="h-4 w-4" />
            {busy ? 'Procesando...' : 'Cobrar e Imprimir Ticket (F12)'}
          </button>
        </div>
      </div>

      {/* Modal Tickets en Espera */}
      {heldModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="boutique-card w-full max-w-md rounded-2xl p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-editorial text-lg font-bold">Ventas en Espera</h3>
              <button
                type="button"
                onClick={() => setHeldModalOpen(false)}
                className="text-boutique-secondary text-xs font-bold hover:underline"
              >
                Cerrar
              </button>
            </div>
            <div className="space-y-2">
              {heldTickets.map((h) => (
                <div
                  key={h.id}
                  className="boutique-muted flex items-center justify-between rounded-xl p-3 text-xs"
                >
                  <div>
                    <div className="font-bold">{h.label}</div>
                    <div className="text-boutique-secondary text-[11px]">
                      Pausado {h.createdAt} • {h.items.reduce((s, i) => s + i.cantidad, 0)} prendas
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleResumeHeldTicket(h)}
                    className="btn-gold rounded-lg px-3 py-1.5 text-xs font-black"
                  >
                    Retomar
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <UiToastBanner toast={toast} />

      <DigitalInvoiceModal
        open={Boolean(digitalInvoiceSale)}
        doc={digitalInvoiceSale ? { kind: 'VENTA', venta: digitalInvoiceSale } : null}
        config={config}
        repo={repo}
        onClose={() => setDigitalInvoiceSale(null)}
      />

      <AdminPinModal
        open={adminModal.open}
        title={
          adminModal.action === 'DRAWER'
            ? 'Autorización para Abrir Gaveta'
            : 'Autorización de Descuento Especial'
        }
        description={
          adminModal.action === 'DRAWER'
            ? 'Se requiere PIN autorizado para abrir la gaveta sin venta.'
            : `El descuento supera el límite de ${config.descuento_max_cajera_pct}% permitido.`
        }
        requiredAction={adminModal.action === 'DRAWER' ? 'ABRIR_GAVETA_MANUAL' : 'DESCUENTO_ILIMITADO'}
        repo={repo}
        onClose={() => setAdminModal((prev) => ({ ...prev, open: false }))}
        onSuccess={() => {
          const action = adminModal.action;
          setAdminModal((prev) => ({ ...prev, open: false }));
          if (action === 'DRAWER') {
            repo.abrirGaveta().catch((e) => showToast('err', e));
          } else {
            void executeCheckout(true);
          }
        }}
      />
    </div>
  );
}
