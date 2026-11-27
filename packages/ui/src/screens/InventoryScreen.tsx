import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Grid3X3, Layers, Plus, Printer, Search, Shirt, Tag, X } from 'lucide-react';
import {
  canPerformAction,
  formatRD,
  generateCompactBarcode,
  type Categoria,
  type EtiquetaPrintItem,
  type PosRepository,
  type Producto,
  type Usuario,
} from '@yazlin/shared';
import { BarcodePreview } from '../components/BarcodePreview';
import { HelpTooltip } from '../components/HelpTooltip';

interface InventoryScreenProps {
  repo: PosRepository;
  user: Usuario;
}

const DEFAULT_SIZES = ['S', 'M', 'L', 'XL'];
const DEFAULT_COLORS = ['Blanco', 'Negro', 'Vino', 'Beige'];

export function InventoryScreen({ repo, user }: InventoryScreenProps) {
  const canSeeCosts = canPerformAction(user, 'VER_COSTOS_GANANCIAS');
  const canEditProducts = canPerformAction(user, 'EDITAR_PRODUCTOS_PRECIOS');

  const [productos, setProductos] = useState<Producto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState('');

  // Modal Prenda Individual
  const [singleModalOpen, setSingleModalOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [talla, setTalla] = useState('M');
  const [color, setColor] = useState('');
  const [esPiezaUnica, setEsPiezaUnica] = useState(false);
  const [costoCompra, setCostoCompra] = useState('0');
  const [precioDetalle, setPrecioDetalle] = useState('');
  const [precioMayor, setPrecioMayor] = useState('');
  const [minimoMayor, setMinimoMayor] = useState('3');
  const [stockTotal, setStockTotal] = useState('1');

  // Modal Ingreso Rápido por Lote / Paca
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchNombre, setBatchNombre] = useState('');
  const [batchCatId, setBatchCatId] = useState('');
  const [batchTalla, setBatchTalla] = useState('Surtida');
  const [batchColor, setBatchColor] = useState('Surtido');
  const [batchCosto, setBatchCosto] = useState('0');
  const [batchDetalle, setBatchDetalle] = useState('');
  const [batchMayor, setBatchMayor] = useState('');
  const [batchMinMayor, setBatchMinMayor] = useState('3');
  const [batchCantidad, setBatchCantidad] = useState('10');
  const [batchModo, setBatchModo] = useState<'PIEZAS_UNICAS' | 'MISMO_CODIGO'>('PIEZAS_UNICAS');

  // Modal Matriz Tallas x Colores
  const [matrixModalOpen, setMatrixModalOpen] = useState(false);
  const [matNombre, setMatNombre] = useState('');
  const [matCatId, setMatCatId] = useState('');
  const [matCosto, setMatCosto] = useState('0');
  const [matDetalle, setMatDetalle] = useState('');
  const [matMayor, setMatMayor] = useState('');
  const [matSizes, setMatSizes] = useState<string[]>(DEFAULT_SIZES);
  const [matColors, setMatColors] = useState<string[]>(DEFAULT_COLORS);
  const [matGrid, setMatGrid] = useState<Record<string, number>>({});
  const [newSizeText, setNewSizeText] = useState('');
  const [newColorText, setNewColorText] = useState('');

  // Modal Impresión de Etiquetas 1.25" x 1.00"
  const [printModalItems, setPrintModalItems] = useState<EtiquetaPrintItem[] | null>(null);

  // Nueva Categoría rápida
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatPrefix, setNewCatPrefix] = useState('');

  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const showToast = (type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4000);
  };

  const loadData = async () => {
    const [prods, cats] = await Promise.all([repo.listProductos(), repo.listCategorias()]);
    setProductos(prods);
    setCategorias(cats);
  };

  useEffect(() => {
    loadData().catch(console.error);
  }, [repo]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return productos.filter((p) => {
      if (catFilter && p.categoria_id !== catFilter) return false;
      if (!q) return true;
      return (
        p.codigo_barras.toLowerCase().includes(q) ||
        p.nombre.toLowerCase().includes(q) ||
        p.talla.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q)
      );
    });
  }, [productos, query, catFilter]);

  const openNewSingle = () => {
    setEditId(undefined);
    setCodigo('');
    setNombre('');
    setCategoriaId(categorias[0]?.id ?? '');
    setTalla('M');
    setColor('');
    setEsPiezaUnica(false);
    setCostoCompra('0');
    setPrecioDetalle('');
    setPrecioMayor('');
    setMinimoMayor('3');
    setStockTotal('1');
    setSingleModalOpen(true);
  };

  const openEditSingle = (p: Producto) => {
    setEditId(p.id);
    setCodigo(p.codigo_barras);
    setNombre(p.nombre);
    setCategoriaId(p.categoria_id ?? '');
    setTalla(p.talla);
    setColor(p.color);
    setEsPiezaUnica(p.es_pieza_unica);
    setCostoCompra(String(p.costo_compra));
    setPrecioDetalle(String(p.precio_detalle));
    setPrecioMayor(String(p.precio_mayor));
    setMinimoMayor(String(p.minimo_mayor));
    setStockTotal(String(p.stock_total));
    setSingleModalOpen(true);
  };

  const handleSaveSingle = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const saved = await repo.saveProducto({
        id: editId,
        codigo_barras: codigo || undefined,
        nombre,
        categoria_id: categoriaId || null,
        talla,
        color,
        es_pieza_unica: esPiezaUnica,
        costo_compra: Number(costoCompra || 0),
        precio_detalle: Number(precioDetalle || 0),
        precio_mayor: Number(precioMayor || precioDetalle || 0),
        minimo_mayor: Number(minimoMayor || 3),
        stock_total: Number(stockTotal || 0),
      });
      setSingleModalOpen(false);
      await loadData();
      showToast('ok', `Prenda "${saved.nombre}" guardada (${saved.codigo_barras}).`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error guardando prenda');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBatch = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await repo.crearLoteProductos({
        nombre_base: batchNombre,
        categoria_id: batchCatId || null,
        talla: batchTalla,
        color: batchColor,
        costo_compra: Number(batchCosto || 0),
        precio_detalle: Number(batchDetalle || 0),
        precio_mayor: Number(batchMayor || batchDetalle || 0),
        minimo_mayor: Number(batchMinMayor || 3),
        cantidad_piezas: Number(batchCantidad || 1),
        modo_lote: batchModo,
      });

      setBatchModalOpen(false);
      await loadData();
      showToast('ok', `¡Lote creado! Se registraron ${created.length} código(s).`);

      const toPrint: EtiquetaPrintItem[] = created.map((p) => ({
        codigo_barras: p.codigo_barras,
        nombre: p.nombre,
        talla: p.talla,
        precio_detalle: p.precio_detalle,
        copias: batchModo === 'MISMO_CODIGO' ? Math.max(1, Number(batchCantidad || 1)) : 1,
      }));
      setPrintModalItems(toPrint);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error creando lote');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateMatrix = async (e: FormEvent) => {
    e.preventDefault();
    const combos: Array<{ size: string; color: string; qty: number }> = [];
    for (const colorItem of matColors) {
      for (const sizeItem of matSizes) {
        const qty = Number(matGrid[`${colorItem}::${sizeItem}`] || 0);
        if (qty > 0) combos.push({ size: sizeItem, color: colorItem, qty });
      }
    }
    if (combos.length === 0) {
      showToast('err', 'Ingresa al menos una cantidad mayor a 0 en la cuadrícula.');
      return;
    }

    setBusy(true);
    try {
      const prefix = categorias.find((c) => c.id === matCatId)?.prefijo_sku ?? 'DY';
      const baseSeed = Math.floor(1000 + Math.random() * 8000);
      const created: Producto[] = [];

      for (let i = 0; i < combos.length; i += 1) {
        const c = combos[i];
        const saved = await repo.saveProducto({
          codigo_barras: generateCompactBarcode(prefix, baseSeed + i),
          nombre: `${matNombre.trim()} (${c.color})`,
          categoria_id: matCatId || null,
          talla: c.size,
          color: c.color,
          es_pieza_unica: false,
          costo_compra: Number(matCosto || 0),
          precio_detalle: Number(matDetalle || 0),
          precio_mayor: Number(matMayor || matDetalle || 0),
          minimo_mayor: 3,
          stock_total: c.qty,
        });
        created.push(saved);
      }

      setMatrixModalOpen(false);
      setMatGrid({});
      setMatNombre('');
      await loadData();
      showToast('ok', `Matriz creada con ${created.length} variantes.`);

      setPrintModalItems(
        created.map((p) => ({
          codigo_barras: p.codigo_barras,
          nombre: p.nombre,
          talla: p.talla,
          precio_detalle: p.precio_detalle,
          copias: Math.max(1, p.stock_total),
        }))
      );
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error creando matriz');
    } finally {
      setBusy(false);
    }
  };

  const handlePrintLabelsNow = async () => {
    if (!printModalItems) return;
    setBusy(true);
    try {
      await repo.imprimirEtiquetas(printModalItems);
      showToast('ok', 'Etiquetas enviadas a la impresora de stickers (1.25" × 1.00").');
      setPrintModalItems(null);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error imprimiendo stickers');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setBusy(true);
    try {
      const cat = await repo.saveCategoria(newCatName, newCatPrefix || newCatName.slice(0, 3));
      setCatModalOpen(false);
      setNewCatName('');
      setNewCatPrefix('');
      await loadData();
      showToast('ok', `Categoría "${cat.nombre}" (${cat.prefijo_sku}) agregada.`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error creando categoría');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-editorial flex items-center gap-2 text-2xl font-bold">
            <Shirt className="h-5 w-5 text-[#C5A059]" />
            Inventario, Matriz y Etiquetas
          </h1>
          <p className="text-boutique-secondary text-xs">
            Stickers calibrados a 1.25&quot; × 1.00&quot; con monograma DY • Stock real vs TikTok.
          </p>
        </div>

        {canEditProducts && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              className="boutique-card flex items-center gap-1 rounded-xl px-3 py-2.5 text-xs font-bold transition hover:border-[#C5A059]"
            >
              <Plus className="h-3.5 w-3.5 text-[#C5A059]" /> Categoría
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setMatCatId(categorias[0]?.id ?? '');
                  setMatrixModalOpen(true);
                }}
                className="boutique-card flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold transition hover:border-[#C5A059]"
              >
                <Grid3X3 className="h-4 w-4 text-[#C5A059]" /> Matriz Tallas × Colores
              </button>
              <HelpTooltip
                title="Matriz Tallas × Colores"
                text="Crea todas las combinaciones de tallas y colores de un mismo modelo en un solo cuadro e imprime sus stickers juntos."
              />
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setBatchCatId(categorias[0]?.id ?? '');
                  setBatchModalOpen(true);
                }}
                className="boutique-card flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold transition hover:border-[#C5A059]"
              >
                <Layers className="h-4 w-4 text-[#C5A059]" /> Lote / Paca Rápido
              </button>
              <HelpTooltip
                title="Ingreso por Lote o Paca"
                text="Ideal cuando llega mercancía nueva en cantidad: genera códigos únicos (para paca) o stock múltiple en segundos."
              />
            </div>
            <button
              type="button"
              onClick={openNewSingle}
              className="btn-gold flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-black"
            >
              <Plus className="h-4 w-4" /> Nueva Prenda
            </button>
          </div>
        )}
      </div>

      {/* Filtros */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="text-gold absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar código, prenda, talla o color..."
            className="boutique-input w-full rounded-xl py-2.5 pl-10 pr-4 text-xs font-medium"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="boutique-input rounded-xl px-3.5 py-2.5 text-xs font-semibold"
        >
          <option value="">Todas las categorías</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </div>

      {/* Tabla */}
      <div className="boutique-card flex-1 overflow-auto rounded-2xl shadow-xs">
        <table className="w-full min-w-[740px] border-collapse text-left text-xs">
          <thead className="sticky top-0 bg-[#1F1E1C] text-[11px] font-bold uppercase text-[#FAF8F5]">
            <tr>
              <th className="px-4 py-3">Código</th>
              <th className="px-4 py-3">Prenda / Talla</th>
              {canSeeCosts && <th className="px-4 py-3 text-right">Costo</th>}
              <th className="px-4 py-3 text-right">Detalle</th>
              <th className="px-4 py-3 text-right">Mayor</th>
              <th className="px-4 py-3 text-center">Total</th>
              <th className="px-4 py-3 text-center">
                <span className="inline-flex items-center justify-center gap-1">
                  TikTok Apart.
                  <HelpTooltip
                    title="Apartado en TikTok"
                    text="Unidades reservadas por pedidos de TikTok Live que aún están pendientes de facturar o entregar."
                  />
                </span>
              </th>
              <th className="px-4 py-3 text-center">
                <span className="inline-flex items-center justify-center gap-1">
                  Disponible
                  <HelpTooltip
                    title="Stock Disponible"
                    text="Cantidad libre para vender ahora mismo en tienda física o en nuevos apartados (Total menos Apartado)."
                  />
                </span>
              </th>
              <th className="px-4 py-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E7DFD0]/60">
            {filtered.map((p) => (
              <tr key={p.id} className="hover:bg-[#C5A059]/5">
                <td className="px-4 py-2.5 font-mono font-bold text-[#A68139]">
                  {p.codigo_barras}
                </td>
                <td className="px-4 py-2.5">
                  <div className="font-bold">{p.nombre}</div>
                  <div className="text-boutique-secondary text-[11px]">
                    Talla: <b>{p.talla}</b> {p.color ? `• ${p.color}` : ''}{' '}
                    {p.es_pieza_unica && '• Pieza única'}
                  </div>
                </td>
                {canSeeCosts && (
                  <td className="text-boutique-secondary px-4 py-2.5 text-right">
                    {formatRD(p.costo_compra)}
                  </td>
                )}
                <td className="px-4 py-2.5 text-right font-bold">{formatRD(p.precio_detalle)}</td>
                <td className="text-boutique-secondary px-4 py-2.5 text-right">
                  {formatRD(p.precio_mayor)}
                </td>
                <td className="px-4 py-2.5 text-center font-semibold">{p.stock_total}</td>
                <td className="px-4 py-2.5 text-center font-semibold text-amber-700">
                  {p.stock_reservado}
                </td>
                <td className="px-4 py-2.5 text-center">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                      p.stock_disponible <= 0
                        ? 'bg-rose-500/15 text-rose-700'
                        : p.stock_disponible <= 2
                          ? 'bg-amber-500/15 text-amber-700'
                          : 'bg-emerald-500/15 text-emerald-700'
                    }`}
                  >
                    {p.stock_disponible}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right">
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPrintModalItems([
                          {
                            codigo_barras: p.codigo_barras,
                            nombre: p.nombre,
                            talla: p.talla,
                            precio_detalle: p.precio_detalle,
                            copias: Math.max(1, p.stock_disponible || 1),
                          },
                        ])
                      }
                      className="boutique-card inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold hover:border-[#C5A059]"
                    >
                      <Tag className="h-3 w-3 text-[#C5A059]" /> Sticker
                    </button>
                    {canEditProducts && (
                      <button
                        type="button"
                        onClick={() => openEditSingle(p)}
                        className="boutique-muted rounded-lg px-2.5 py-1 text-[11px] font-bold"
                      >
                        Editar
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Modal Matriz Tallas x Colores */}
      {matrixModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateMatrix}
            className="boutique-card flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl p-6 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="font-editorial text-xl font-bold">
                  Inventario por Matriz (Tallas × Colores)
                </h2>
                <p className="text-boutique-secondary text-xs">
                  Crea todas las combinaciones de un modelo en una sola cuadrícula e imprime sus
                  stickers.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMatrixModalOpen(false)}
                className="text-boutique-secondary rounded-lg p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto pr-1">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  required
                  value={matNombre}
                  onChange={(e) => setMatNombre(e.target.value)}
                  placeholder="Nombre del modelo (ej. Blusa Seda Elegante) *"
                  className="boutique-input rounded-xl px-3 py-2 text-xs font-bold sm:col-span-2"
                />
                <select
                  value={matCatId}
                  onChange={(e) => setMatCatId(e.target.value)}
                  className="boutique-input rounded-xl px-3 py-2 text-xs"
                >
                  <option value="">Categoría General (DY)</option>
                  {categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} ({c.prefijo_sku})
                    </option>
                  ))}
                </select>
                {canSeeCosts && (
                  <input
                    type="number"
                    min="0"
                    value={matCosto}
                    onChange={(e) => setMatCosto(e.target.value)}
                    placeholder="Costo compra RD$"
                    className="boutique-input rounded-xl px-3 py-2 text-xs"
                  />
                )}
                <input
                  required
                  type="number"
                  min="0"
                  value={matDetalle}
                  onChange={(e) => setMatDetalle(e.target.value)}
                  placeholder="Precio Detalle RD$ *"
                  className="boutique-input rounded-xl px-3 py-2 text-xs font-bold"
                />
                <input
                  type="number"
                  min="0"
                  value={matMayor}
                  onChange={(e) => setMatMayor(e.target.value)}
                  placeholder="Precio Por Mayor RD$"
                  className="boutique-input rounded-xl px-3 py-2 text-xs"
                />
              </div>

              {/* Agregar talla o color */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="flex gap-1.5">
                  <input
                    value={newSizeText}
                    onChange={(e) => setNewSizeText(e.target.value.toUpperCase())}
                    placeholder="Agregar talla (ej. XXL)"
                    className="boutique-input flex-1 rounded-lg px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (newSizeText.trim() && !matSizes.includes(newSizeText.trim())) {
                        setMatSizes((prev) => [...prev, newSizeText.trim()]);
                        setNewSizeText('');
                      }
                    }}
                    className="boutique-muted rounded-lg px-3 text-xs font-bold"
                  >
                    + Talla
                  </button>
                </div>
                <div className="flex gap-1.5">
                  <input
                    value={newColorText}
                    onChange={(e) => setNewColorText(e.target.value)}
                    placeholder="Agregar color (ej. Dorado)"
                    className="boutique-input flex-1 rounded-lg px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (newColorText.trim() && !matColors.includes(newColorText.trim())) {
                        setMatColors((prev) => [...prev, newColorText.trim()]);
                        setNewColorText('');
                      }
                    }}
                    className="boutique-muted rounded-lg px-3 text-xs font-bold"
                  >
                    + Color
                  </button>
                </div>
              </div>

              {/* Cuadrícula Tallas x Colores */}
              <div className="overflow-x-auto rounded-xl border border-[#E7DFD0]">
                <table className="w-full border-collapse text-center text-xs">
                  <thead className="boutique-muted text-[11px] font-bold">
                    <tr>
                      <th className="px-3 py-2 text-left">Color \ Talla</th>
                      {matSizes.map((s) => (
                        <th key={s} className="px-2 py-2">
                          {s}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7DFD0]/70">
                    {matColors.map((col) => (
                      <tr key={col}>
                        <td className="px-3 py-2 text-left font-bold">{col}</td>
                        {matSizes.map((sz) => {
                          const key = `${col}::${sz}`;
                          return (
                            <td key={key} className="p-1.5">
                              <input
                                type="number"
                                min="0"
                                value={matGrid[key] || ''}
                                onChange={(e) =>
                                  setMatGrid((prev) => ({
                                    ...prev,
                                    [key]: Math.max(0, Number(e.target.value || 0)),
                                  }))
                                }
                                placeholder="0"
                                className="boutique-input w-14 rounded-lg px-1.5 py-1 text-center text-xs font-bold"
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMatrixModalOpen(false)}
                className="boutique-card rounded-xl px-4 py-2 text-xs font-bold"
              >
                Cancelar
              </button>
              <button type="submit" disabled={busy} className="btn-gold rounded-xl px-5 py-2 text-xs font-black">
                {busy ? 'Creando...' : 'Crear Matriz e Imprimir Stickers'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Prenda Individual */}
      {singleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveSingle}
            className="boutique-card w-full max-w-lg rounded-2xl p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-editorial text-xl font-bold">
                {editId ? 'Editar Prenda' : 'Nueva Prenda'}
              </h2>
              <button
                type="button"
                onClick={() => setSingleModalOpen(false)}
                className="text-boutique-secondary rounded-lg p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                  Código de Barras
                </label>
                <input
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                  placeholder="Ej. DY00105"
                  className="boutique-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                />
                <p className="text-boutique-secondary mt-0.5 text-[10px]">
                  Déjalo vacío para generar uno automático.
                </p>
              </div>
              <div>
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                  Categoría
                </label>
                <select
                  value={categoriaId}
                  onChange={(e) => setCategoriaId(e.target.value)}
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                >
                  <option value="">Sin categoría</option>
                  {categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                  Nombre de la Prenda *
                </label>
                <input
                  required
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej. Blusa Rib Manga Larga"
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">Talla</label>
                <input
                  value={talla}
                  onChange={(e) => setTalla(e.target.value)}
                  placeholder="Ej. S, M, L, 10, Única"
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">Color</label>
                <input
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder="Ej. Blanco, Vino, Negro"
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              {canSeeCosts && (
                <div>
                  <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                    Costo Compra (RD$)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={costoCompra}
                    onChange={(e) => setCostoCompra(e.target.value)}
                    placeholder="Ej. 350"
                    className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              )}
              <div>
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                  Precio Detalle (RD$) *
                </label>
                <input
                  required
                  type="number"
                  min="0"
                  value={precioDetalle}
                  onChange={(e) => setPrecioDetalle(e.target.value)}
                  placeholder="Ej. 950"
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-boutique-secondary mb-1 flex items-center gap-1 text-[11px] font-bold">
                  Precio Por Mayor (RD$)
                  <HelpTooltip
                    title="Precio Por Mayor"
                    text="Se aplica automáticamente cuando el cliente lleva el mínimo de piezas o cuando seleccionas Mayor en caja."
                  />
                </label>
                <input
                  type="number"
                  min="0"
                  value={precioMayor}
                  onChange={(e) => setPrecioMayor(e.target.value)}
                  placeholder="Ej. 780 (vacío = igual a detalle)"
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                  Stock Total
                </label>
                <input
                  type="number"
                  min="0"
                  value={stockTotal}
                  onChange={(e) => setStockTotal(e.target.value)}
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>

            <div className="mt-3 flex items-center gap-1.5">
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={esPiezaUnica}
                  onChange={(e) => setEsPiezaUnica(e.target.checked)}
                />
                Es pieza única / exclusiva (paca o modelo irrepetible)
              </label>
              <HelpTooltip
                title="Pieza Única"
                text="Márcala cuando solo existe una unidad irrepetible (ropa de paca o modelo exclusivo)."
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSingleModalOpen(false)}
                className="boutique-card rounded-xl px-4 py-2 text-xs font-bold"
              >
                Cancelar
              </button>
              <button type="submit" disabled={busy} className="btn-gold rounded-xl px-5 py-2 text-xs font-black">
                {busy ? 'Guardando...' : 'Guardar Prenda'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Ingreso Rápido por Lote / Paca */}
      {batchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateBatch}
            className="boutique-card w-full max-w-lg rounded-2xl p-6 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="font-editorial text-xl font-bold">Ingreso Rápido por Lote / Paca</h2>
                <p className="text-boutique-secondary text-xs">
                  Genera decenas de prendas y sus stickers 1.25&quot;×1.00&quot; en segundos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="text-boutique-secondary rounded-lg p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setBatchModo('PIEZAS_UNICAS')}
                  className={`rounded-xl border p-3 text-left text-xs ${
                    batchModo === 'PIEZAS_UNICAS'
                      ? 'bg-gold-soft border-[#C5A059]'
                      : 'boutique-card'
                  }`}
                >
                  <div className="font-black">Piezas Únicas (Ej. Paca)</div>
                  <div className="text-boutique-secondary mt-0.5 text-[11px]">
                    Crea N códigos distintos con stock 1 cada uno.
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setBatchModo('MISMO_CODIGO')}
                  className={`rounded-xl border p-3 text-left text-xs ${
                    batchModo === 'MISMO_CODIGO'
                      ? 'bg-gold-soft border-[#C5A059]'
                      : 'boutique-card'
                  }`}
                >
                  <div className="font-black">Modelo Repetido</div>
                  <div className="text-boutique-secondary mt-0.5 text-[11px]">
                    Crea 1 código con N unidades en stock y N stickers iguales.
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  required
                  value={batchNombre}
                  onChange={(e) => setBatchNombre(e.target.value)}
                  placeholder="Descripción Base (ej. Blusa Paca Premium) *"
                  className="boutique-input rounded-xl px-3 py-2 text-xs sm:col-span-2"
                />
                <select
                  value={batchCatId}
                  onChange={(e) => setBatchCatId(e.target.value)}
                  className="boutique-input rounded-xl px-3 py-2 text-xs"
                >
                  <option value="">General (DY)</option>
                  {categorias.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} ({c.prefijo_sku})
                    </option>
                  ))}
                </select>
                <input
                  required
                  type="number"
                  min="1"
                  max="200"
                  value={batchCantidad}
                  onChange={(e) => setBatchCantidad(e.target.value)}
                  placeholder="Cantidad *"
                  className="boutique-input rounded-xl px-3 py-2 text-xs font-black"
                />
                <input
                  value={batchTalla}
                  onChange={(e) => setBatchTalla(e.target.value)}
                  placeholder="Talla"
                  className="boutique-input rounded-xl px-3 py-2 text-xs"
                />
                <input
                  value={batchColor}
                  onChange={(e) => setBatchColor(e.target.value)}
                  placeholder="Color"
                  className="boutique-input rounded-xl px-3 py-2 text-xs"
                />
                <input
                  required
                  type="number"
                  min="0"
                  value={batchDetalle}
                  onChange={(e) => setBatchDetalle(e.target.value)}
                  placeholder="Precio Detalle RD$ *"
                  className="boutique-input rounded-xl px-3 py-2 text-xs font-bold"
                />
                <input
                  type="number"
                  min="0"
                  value={batchMayor}
                  onChange={(e) => setBatchMayor(e.target.value)}
                  placeholder="Precio Mayor RD$"
                  className="boutique-input rounded-xl px-3 py-2 text-xs"
                />
                {canSeeCosts && (
                  <input
                    type="number"
                    min="0"
                    value={batchCosto}
                    onChange={(e) => setBatchCosto(e.target.value)}
                    placeholder="Costo Unidad RD$"
                    className="boutique-input rounded-xl px-3 py-2 text-xs"
                  />
                )}
                <input
                  type="number"
                  min="2"
                  value={batchMinMayor}
                  onChange={(e) => setBatchMinMayor(e.target.value)}
                  placeholder="Mín. Piezas Mayor"
                  className="boutique-input rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="boutique-card rounded-xl px-4 py-2 text-xs font-bold"
              >
                Cancelar
              </button>
              <button type="submit" disabled={busy} className="btn-gold rounded-xl px-5 py-2 text-xs font-black">
                {busy ? 'Generando...' : 'Crear Lote e Imprimir Stickers'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Vista Previa / Impresión de Stickers 1.25" x 1.00" con Monograma DY */}
      {printModalItems && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="boutique-card w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="font-editorial text-xl font-bold">
                  Etiquetas Boutique (1.25&quot; × 1.00&quot;)
                </h2>
                <p className="text-boutique-secondary text-xs">
                  Diseño con monograma DY, talla destacada y código Code-128.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPrintModalItems(null)}
                className="text-boutique-secondary rounded-lg p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {printModalItems[0] && (
              <div className="mx-auto mb-4 flex w-56 flex-col items-center rounded-xl border-2 border-dashed border-[#C5A059] bg-white p-3 text-center text-[#1F1E1C]">
                <div className="flex w-full items-center justify-between text-[10px] font-bold">
                  <span>
                    <b className="font-editorial border border-[#1F1E1C] px-1">DY</b> D&apos;YAZLIN
                  </span>
                  <span className="rounded bg-[#1F1E1C] px-1.5 py-0.5 text-[9px] text-white">
                    {printModalItems[0].talla}
                  </span>
                </div>
                <div className="mt-0.5 w-full truncate text-[10px] font-medium">
                  {printModalItems[0].nombre}
                </div>
                <BarcodePreview code={printModalItems[0].codigo_barras} className="my-1 max-h-14 w-full" />
                <div className="text-sm font-black">{formatRD(printModalItems[0].precio_detalle)}</div>
              </div>
            )}

            <div className="max-h-44 space-y-2 overflow-y-auto">
              {printModalItems.map((item, idx) => (
                <div key={item.codigo_barras} className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-semibold">
                    {item.codigo_barras} — {item.nombre} ({item.talla})
                  </span>
                  <input
                    type="number"
                    min="1"
                    max="500"
                    value={item.copias}
                    onChange={(e) => {
                      const val = Math.max(1, Number(e.target.value || 1));
                      setPrintModalItems((prev) =>
                        prev ? prev.map((it, i) => (i === idx ? { ...it, copias: val } : it)) : null
                      );
                    }}
                    className="boutique-input w-16 rounded-lg px-2 py-1 text-center font-bold"
                  />
                </div>
              ))}
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setPrintModalItems(null)}
                className="boutique-card flex-1 rounded-xl py-2.5 text-xs font-bold"
              >
                Cerrar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handlePrintLabelsNow}
                className="btn-gold flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-black"
              >
                <Printer className="h-4 w-4" /> Imprimir Stickers
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Nueva Categoría */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveCategory}
            className="boutique-card w-full max-w-sm space-y-3 rounded-2xl p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-editorial text-xl font-bold">Nueva Categoría de Ropa</h2>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="text-boutique-secondary rounded-lg p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              required
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Nombre (ej. Zapatos, Trajes de Baño) *"
              className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
            />
            <div>
              <input
                maxLength={4}
                value={newCatPrefix}
                onChange={(e) => setNewCatPrefix(e.target.value.toUpperCase())}
                placeholder="Prefijo código (ej. ZAP)"
                className="boutique-input w-full rounded-xl px-3 py-2 font-mono text-xs uppercase"
              />
              <p className="text-boutique-secondary mt-1 text-[10px]">
                Letras iniciales para los códigos de barra automáticos (ej. ZAP00015).
              </p>
            </div>
            <button type="submit" disabled={busy} className="btn-gold w-full rounded-xl py-2.5 text-xs font-black">
              Guardar Categoría
            </button>
          </form>
        </div>
      )}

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
