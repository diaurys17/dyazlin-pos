import {
  AppError,
  buildLabelsHtml,
  toAppError,
  unwrapIpcEnvelope,
  type DemoDataClearResult,
  type DemoDataSeedResult,
  type EtiquetaPrintItem,
  type IpcResultEnvelope,
  type PosRepository,
  type SandboxStatus,
  type UpdaterState,
} from '@yazlin/shared';
import { renderBarcodeSvgString } from '@yazlin/ui';

type EnvelopeBridge<T> = {
  [K in keyof T]: T[K] extends (...args: infer A) => Promise<infer R>
    ? (...args: A) => Promise<IpcResultEnvelope<R>>
    : T[K];
};

type ElectronPosBridge = EnvelopeBridge<
  Omit<
    PosRepository,
    | 'logoutSession'
    | 'imprimirEtiquetas'
    | 'imprimirHtml'
    | 'getUpdaterState'
    | 'downloadUpdate'
    | 'onUpdaterStateChange'
    | 'getLocalState'
    | 'saveLocalState'
    | 'seedDemoData'
    | 'clearDemoData'
    | 'getSandboxStatus'
    | 'setSandboxMode'
    | 'resetSandboxData'
  >
> & {
  logoutSession?: () => Promise<IpcResultEnvelope<void>>;
  imprimirEtiquetas: (
    items: EtiquetaPrintItem[],
    htmlFallback?: string
  ) => Promise<IpcResultEnvelope<void>>;
  imprimirHtml?: (html: string) => Promise<IpcResultEnvelope<void>>;
  getUpdaterState?: () => Promise<IpcResultEnvelope<UpdaterState>>;
  downloadUpdate?: () => Promise<IpcResultEnvelope<UpdaterState>>;
  onUpdaterStateChange?: (cb: (state: UpdaterState) => void) => () => void;
  getLocalState?: <T = unknown>(key: string) => Promise<IpcResultEnvelope<T | null>>;
  saveLocalState?: (key: string, value: unknown) => Promise<IpcResultEnvelope<void>>;
  seedDemoData?: () => Promise<IpcResultEnvelope<DemoDataSeedResult>>;
  clearDemoData?: () => Promise<IpcResultEnvelope<DemoDataClearResult>>;
  getSandboxStatus?: () => Promise<IpcResultEnvelope<SandboxStatus>>;
  setSandboxMode?: (enabled: boolean) => Promise<IpcResultEnvelope<SandboxStatus>>;
  resetSandboxData?: () => Promise<IpcResultEnvelope<DemoDataSeedResult>>;
};

declare global {
  interface Window {
    electronPos: ElectronPosBridge;
  }
}

export async function callIpcWithEnvelope<T>(
  fn: () => Promise<IpcResultEnvelope<T>>
): Promise<T> {
  try {
    const res = await fn();
    return unwrapIpcEnvelope(res);
  } catch (err) {
    throw toAppError(err);
  }
}

export function createDesktopRepository(): PosRepository {
  const api = window.electronPos;
  return {
    mode: 'DESKTOP_OFFLINE_FIRST',
    loginWithPin: (u, p) => callIpcWithEnvelope(() => api.loginWithPin(u, p)),
    logoutSession: () =>
      api.logoutSession ? callIpcWithEnvelope(() => api.logoutSession!()) : Promise.resolve(),
    listUsuarios: () => callIpcWithEnvelope(() => api.listUsuarios()),
    saveUsuario: (u) => callIpcWithEnvelope(() => api.saveUsuario(u)),
    deleteUsuario: (id, actorId) => callIpcWithEnvelope(() => api.deleteUsuario(id, actorId)),
    verifyAdminPin: (p, a) => callIpcWithEnvelope(() => api.verifyAdminPin(p, a)),

    getConfig: () => callIpcWithEnvelope(() => api.getConfig()),
    updateConfig: (patch) => callIpcWithEnvelope(() => api.updateConfig(patch)),
    listCategorias: () => callIpcWithEnvelope(() => api.listCategorias()),
    saveCategoria: (n, p) => callIpcWithEnvelope(() => api.saveCategoria(n, p)),

    listProductos: (f) => callIpcWithEnvelope(() => api.listProductos(f)),
    findProductoByBarcode: (c) => callIpcWithEnvelope(() => api.findProductoByBarcode(c)),
    saveProducto: (i) => callIpcWithEnvelope(() => api.saveProducto(i)),
    crearLoteProductos: (i) => callIpcWithEnvelope(() => api.crearLoteProductos(i)),
    ajustarStock: (id, d, m, u) => callIpcWithEnvelope(() => api.ajustarStock(id, d, m, u)),

    listClientes: (q) => callIpcWithEnvelope(() => api.listClientes(q)),
    saveCliente: (i) => callIpcWithEnvelope(() => api.saveCliente(i)),

    getTurnoActivo: (u) => callIpcWithEnvelope(() => api.getTurnoActivo(u)),
    abrirTurno: (u, f) => callIpcWithEnvelope(() => api.abrirTurno(u, f)),
    cerrarTurno: (id, c) => callIpcWithEnvelope(() => api.cerrarTurno(id, c)),
    crearVenta: (i) => callIpcWithEnvelope(() => api.crearVenta(i)),
    listVentas: (f) => callIpcWithEnvelope(() => api.listVentas(f)),
    getVentaByTicket: (t) => callIpcWithEnvelope(() => api.getVentaByTicket(t)),
    anularVenta: (v, a, m) => callIpcWithEnvelope(() => api.anularVenta(v, a, m)),

    registrarDevolucion: (i) => callIpcWithEnvelope(() => api.registrarDevolucion(i)),
    buscarVale: (c) => callIpcWithEnvelope(() => api.buscarVale(c)),
    listValesActivos: (q) => callIpcWithEnvelope(() => api.listValesActivos(q)),

    listPedidos: (e) => callIpcWithEnvelope(() => api.listPedidos(e)),
    crearPedido: (i) => callIpcWithEnvelope(() => api.crearPedido(i)),
    actualizarPedido: (id, patch, usuarioId) =>
      callIpcWithEnvelope(() => api.actualizarPedido(id, patch, usuarioId)),
    cancelarPedido: (id, u) => callIpcWithEnvelope(() => api.cancelarPedido(id, u)),
    completarPedidoComoVenta: (p, u, t, m, r) =>
      callIpcWithEnvelope(() => api.completarPedidoComoVenta(p, u, t, m, r)),

    getResumenReportes: (ini, fin) => callIpcWithEnvelope(() => api.getResumenReportes(ini, fin)),

    getSyncStatus: () => callIpcWithEnvelope(() => api.getSyncStatus()),
    triggerSyncNow: () => callIpcWithEnvelope(() => api.triggerSyncNow()),

    listPrinters: () => callIpcWithEnvelope(() => api.listPrinters()),
    imprimirTicketVenta: (v) => callIpcWithEnvelope(() => api.imprimirTicketVenta(v)),
    imprimirGuiaEnvio: (p) => callIpcWithEnvelope(() => api.imprimirGuiaEnvio(p)),
    imprimirCierreCaja: (t) => callIpcWithEnvelope(() => api.imprimirCierreCaja(t)),
    imprimirVale: (v) => callIpcWithEnvelope(() => api.imprimirVale(v)),
    imprimirEtiquetas: async (items) => {
      const cfg = await callIpcWithEnvelope(() => api.getConfig());
      const enriched = items.map((i) => ({
        ...i,
        barcodeSvg: renderBarcodeSvgString(i.codigo_barras),
      }));
      const htmlFallback = buildLabelsHtml(enriched, cfg.nombre_tienda);
      await callIpcWithEnvelope(() => api.imprimirEtiquetas(items, htmlFallback));
    },
    imprimirHtml: (html) =>
      api.imprimirHtml ? callIpcWithEnvelope(() => api.imprimirHtml!(html)) : Promise.resolve(),
    abrirGaveta: () => callIpcWithEnvelope(() => api.abrirGaveta()),

    getUpdaterState: () =>
      api.getUpdaterState
        ? callIpcWithEnvelope(() => api.getUpdaterState!())
        : callIpcWithEnvelope(() => api.checkForUpdates()),
    checkForUpdates: () => callIpcWithEnvelope(() => api.checkForUpdates()),
    downloadUpdate: () =>
      api.downloadUpdate
        ? callIpcWithEnvelope(() => api.downloadUpdate!())
        : callIpcWithEnvelope(() => api.checkForUpdates()),
    installUpdateNow: () => callIpcWithEnvelope(() => api.installUpdateNow()),
    onUpdaterStateChange: (cb) =>
      api.onUpdaterStateChange ? api.onUpdaterStateChange(cb) : () => {},

    getLocalState: <T>(key: string) =>
      api.getLocalState
        ? callIpcWithEnvelope<T | null>(() => api.getLocalState!<T>(key))
        : Promise.resolve(null),
    saveLocalState: (key, value) =>
      api.saveLocalState
        ? callIpcWithEnvelope(() => api.saveLocalState!(key, value))
        : Promise.resolve(),
    seedDemoData: () =>
      api.seedDemoData
        ? callIpcWithEnvelope(() => api.seedDemoData!())
        : Promise.reject(
            new AppError('ERR_GENERIC_000', {
              message: 'No pudimos conectar con el módulo local de datos demo.',
            })
          ),
    clearDemoData: () =>
      api.clearDemoData
        ? callIpcWithEnvelope(() => api.clearDemoData!())
        : Promise.reject(
            new AppError('ERR_GENERIC_000', {
              message: 'No pudimos conectar con el módulo local de datos demo.',
            })
          ),
    getSandboxStatus: () =>
      api.getSandboxStatus
        ? callIpcWithEnvelope(() => api.getSandboxStatus!())
        : Promise.resolve({
            active: false,
            supported: false,
            dbName: 'dyazlin-pos.sqlite',
            syncPaused: false,
            devToolsEnabled: false,
          }),
    setSandboxMode: (enabled) =>
      api.setSandboxMode
        ? callIpcWithEnvelope(() => api.setSandboxMode!(enabled))
        : Promise.reject(
            new AppError('ERR_GENERIC_000', {
              message: 'El Modo Pruebas (Sandbox) requiere reiniciar la app de Escritorio.',
            })
          ),
    resetSandboxData: () =>
      api.resetSandboxData
        ? callIpcWithEnvelope(() => api.resetSandboxData!())
        : Promise.reject(
            new AppError('ERR_GENERIC_000', {
              message: 'No pudimos conectar con el módulo local de Sandbox.',
            })
          ),
  };
}
