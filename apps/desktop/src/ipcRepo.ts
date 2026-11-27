import {
  buildLabelsHtml,
  type EtiquetaPrintItem,
  type PosRepository,
} from '@yazlin/shared';
import { renderBarcodeSvgString } from '@yazlin/ui';

declare global {
  interface Window {
    electronPos: PosRepository & {
      imprimirEtiquetas: (items: EtiquetaPrintItem[], htmlFallback?: string) => Promise<void>;
    };
  }
}

export function createDesktopRepository(): PosRepository {
  const api = window.electronPos;
  return {
    mode: 'DESKTOP_OFFLINE_FIRST',
    loginWithPin: (u, p) => api.loginWithPin(u, p),
    listUsuarios: () => api.listUsuarios(),
    saveUsuario: (u) => api.saveUsuario(u),
    deleteUsuario: (id, actorId) => api.deleteUsuario(id, actorId),
    verifyAdminPin: (p, a) => api.verifyAdminPin(p, a),

    getConfig: () => api.getConfig(),
    updateConfig: (patch) => api.updateConfig(patch),
    listCategorias: () => api.listCategorias(),
    saveCategoria: (n, p) => api.saveCategoria(n, p),

    listProductos: (f) => api.listProductos(f),
    findProductoByBarcode: (c) => api.findProductoByBarcode(c),
    saveProducto: (i) => api.saveProducto(i),
    crearLoteProductos: (i) => api.crearLoteProductos(i),
    ajustarStock: (id, d, m, u) => api.ajustarStock(id, d, m, u),

    listClientes: (q) => api.listClientes(q),
    saveCliente: (i) => api.saveCliente(i),

    getTurnoActivo: (u) => api.getTurnoActivo(u),
    abrirTurno: (u, f) => api.abrirTurno(u, f),
    cerrarTurno: (id, c) => api.cerrarTurno(id, c),
    crearVenta: (i) => api.crearVenta(i),
    listVentas: (f) => api.listVentas(f),
    getVentaByTicket: (t) => api.getVentaByTicket(t),
    anularVenta: (v, a, m) => api.anularVenta(v, a, m),

    registrarDevolucion: (i) => api.registrarDevolucion(i),
    buscarVale: (c) => api.buscarVale(c),

    listPedidos: (e) => api.listPedidos(e),
    crearPedido: (i) => api.crearPedido(i),
    actualizarPedido: (id, patch, usuarioId) => api.actualizarPedido(id, patch, usuarioId),
    cancelarPedido: (id, u) => api.cancelarPedido(id, u),
    completarPedidoComoVenta: (p, u, t, m, r) => api.completarPedidoComoVenta(p, u, t, m, r),

    getResumenReportes: (ini, fin) => api.getResumenReportes(ini, fin),

    getSyncStatus: () => api.getSyncStatus(),
    triggerSyncNow: () => api.triggerSyncNow(),

    listPrinters: () => api.listPrinters(),
    imprimirTicketVenta: (v) => api.imprimirTicketVenta(v),
    imprimirGuiaEnvio: (p) => api.imprimirGuiaEnvio(p),
    imprimirCierreCaja: (t) => api.imprimirCierreCaja(t),
    imprimirEtiquetas: async (items) => {
      const cfg = await api.getConfig();
      const enriched = items.map((i) => ({
        ...i,
        barcodeSvg: renderBarcodeSvgString(i.codigo_barras),
      }));
      const htmlFallback = buildLabelsHtml(enriched, cfg.nombre_tienda);
      await api.imprimirEtiquetas(items, htmlFallback);
    },
    imprimirHtml: (html) => api.imprimirHtml?.(html) ?? Promise.resolve(),
    abrirGaveta: () => api.abrirGaveta(),

    checkForUpdates: () => api.checkForUpdates(),
    installUpdateNow: () => api.installUpdateNow(),

    getLocalState: (key) => api.getLocalState?.(key) ?? Promise.resolve(null),
    saveLocalState: (key, value) => api.saveLocalState?.(key, value) ?? Promise.resolve(),
  };
}
