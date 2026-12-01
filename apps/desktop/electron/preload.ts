import { contextBridge, ipcRenderer } from 'electron';

const invoke = <T>(channel: string, ...args: unknown[]): Promise<T> =>
  ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('electronPos', {
  loginWithPin: (username: string, pin: string) => invoke('pos:loginWithPin', username, pin),
  logoutSession: () => invoke('pos:logoutSession'),
  listUsuarios: () => invoke('pos:listUsuarios'),
  saveUsuario: (u: unknown) => invoke('pos:saveUsuario', u),
  deleteUsuario: (id: string, actorId: string) => invoke('pos:deleteUsuario', id, actorId),
  verifyAdminPin: (pin: string, accion?: unknown) => invoke('pos:verifyAdminPin', pin, accion),

  getConfig: () => invoke('pos:getConfig'),
  updateConfig: (patch: unknown) => invoke('pos:updateConfig', patch),
  listCategorias: () => invoke('pos:listCategorias'),
  saveCategoria: (nombre: string, prefijo: string) => invoke('pos:saveCategoria', nombre, prefijo),

  listProductos: (filtros?: unknown) => invoke('pos:listProductos', filtros),
  findProductoByBarcode: (codigo: string) => invoke('pos:findProductoByBarcode', codigo),
  saveProducto: (input: unknown) => invoke('pos:saveProducto', input),
  crearLoteProductos: (input: unknown) => invoke('pos:crearLoteProductos', input),
  ajustarStock: (productoId: string, delta: number, motivo: string, usuarioId: string) =>
    invoke('pos:ajustarStock', productoId, delta, motivo, usuarioId),

  listClientes: (query?: string) => invoke('pos:listClientes', query),
  saveCliente: (input: unknown) => invoke('pos:saveCliente', input),

  getTurnoActivo: (usuarioId?: string) => invoke('pos:getTurnoActivo', usuarioId),
  abrirTurno: (usuarioId: string, fondoInicial: number) =>
    invoke('pos:abrirTurno', usuarioId, fondoInicial),
  cerrarTurno: (turnoId: string, conteo: unknown) => invoke('pos:cerrarTurno', turnoId, conteo),
  crearVenta: (input: unknown) => invoke('pos:crearVenta', input),
  listVentas: (filtros?: unknown) => invoke('pos:listVentas', filtros),
  getVentaByTicket: (numeroTicket: string) => invoke('pos:getVentaByTicket', numeroTicket),
  anularVenta: (ventaId: string, adminId: string, motivo: string) =>
    invoke('pos:anularVenta', ventaId, adminId, motivo),

  registrarDevolucion: (input: unknown) => invoke('pos:registrarDevolucion', input),
  buscarVale: (codigo: string) => invoke('pos:buscarVale', codigo),
  listValesActivos: (query?: string) => invoke('pos:listValesActivos', query),

  listPedidos: (estado?: string) => invoke('pos:listPedidos', estado),
  crearPedido: (input: unknown) => invoke('pos:crearPedido', input),
  actualizarPedido: (pedidoId: string, patch: unknown) =>
    invoke('pos:actualizarPedido', pedidoId, patch),
  cancelarPedido: (pedidoId: string, usuarioId: string) =>
    invoke('pos:cancelarPedido', pedidoId, usuarioId),
  completarPedidoComoVenta: (
    pedidoId: string,
    usuarioId: string,
    turnoId: string | null,
    metodo: string,
    referencia?: string
  ) =>
    invoke('pos:completarPedidoComoVenta', pedidoId, usuarioId, turnoId, metodo, referencia),

  getResumenReportes: (inicio: string, fin: string) =>
    invoke('pos:getResumenReportes', inicio, fin),

  getSyncStatus: () => invoke('pos:getSyncStatus'),
  triggerSyncNow: () => invoke('pos:triggerSyncNow'),

  listPrinters: () => invoke('pos:listPrinters'),
  imprimirTicketVenta: (venta: unknown) => invoke('pos:imprimirTicketVenta', venta),
  imprimirGuiaEnvio: (pedido: unknown) => invoke('pos:imprimirGuiaEnvio', pedido),
  imprimirCierreCaja: (turno: unknown) => invoke('pos:imprimirCierreCaja', turno),
  imprimirVale: (valeIdOrData: unknown) => invoke('pos:imprimirVale', valeIdOrData),
  imprimirEtiquetas: (items: unknown, htmlFallback?: string) =>
    invoke('pos:imprimirEtiquetas', items, htmlFallback),
  imprimirHtml: (html: string) => invoke('pos:imprimirHtml', html),
  abrirGaveta: () => invoke('pos:abrirGaveta'),

  getUpdaterState: () => invoke('pos:getUpdaterState'),
  checkForUpdates: () => invoke('pos:checkForUpdates'),
  downloadUpdate: () => invoke('pos:downloadUpdate'),
  installUpdateNow: () => invoke('pos:installUpdateNow'),
  onUpdaterStateChange: (cb: (state: unknown) => void) => {
    const listener = (_event: unknown, state: unknown) => cb(state);
    ipcRenderer.on('pos:updaterState', listener);
    return () => {
      ipcRenderer.removeListener('pos:updaterState', listener);
    };
  },

  getLocalState: (key: string) => invoke('pos:getLocalState', key),
  saveLocalState: (key: string, value: unknown) => invoke('pos:saveLocalState', key, value),
  seedDemoData: () => invoke('pos:seedDemoData'),
  clearDemoData: () => invoke('pos:clearDemoData'),
  getSandboxStatus: () => invoke('pos:getSandboxStatus'),
  setSandboxMode: (enabled: boolean) => invoke('pos:setSandboxMode', enabled),
  resetSandboxData: () => invoke('pos:resetSandboxData'),
});
