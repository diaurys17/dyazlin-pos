export type RolUsuario = 'ADMIN' | 'SUPERVISOR' | 'CAJERA' | 'TIKTOK';

export type ModoFiscal = 'INTERNO' | 'NCF' | 'ECF';

export type CanalVenta = 'TIENDA_FISICA' | 'TIKTOK_ENVIO';

export type TipoPrecio = 'DETALLE' | 'MAYOR' | 'MANUAL';

export type MetodoPago = 'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA' | 'MIXTO' | 'VALE';

export type EstadoVenta = 'COMPLETADA' | 'ANULADA' | 'DEVUELTA_PARCIAL';

export type EstadoPagoPedido = 'PENDIENTE' | 'ABONADO' | 'PAGADO';

export type EstadoEnvioPedido = 'APARTADO' | 'EMPACADO' | 'EN_RUTA' | 'ENTREGADO' | 'CANCELADO';

export type TipoEntregaPedido = 'RECOGER_TIENDA' | 'DELIVERY_LOCAL' | 'PAQUETERIA';

export type EstadoTurno = 'ABIERTO' | 'CERRADO';

export type TipoComprobante = 'INT' | 'B01' | 'B02' | 'E31' | 'E32' | 'E34';

export type AccionPermiso =
  | 'VER_COSTOS_GANANCIAS'
  | 'EDITAR_PRODUCTOS_PRECIOS'
  | 'ANULAR_VENTA'
  | 'AUTORIZAR_DEVOLUCION'
  | 'DESCUENTO_ILIMITADO'
  | 'GESTIONAR_USUARIOS'
  | 'CONFIGURAR_SISTEMA'
  | 'VER_REPORTES_FINANCIEROS'
  | 'ABRIR_GAVETA_MANUAL';

export interface TiendaConfig {
  id: string;
  nombre_tienda: string;
  eslogan: string;
  telefono: string;
  direccion: string;
  rnc: string | null;
  modo_fiscal: ModoFiscal;
  tasa_itbis: number; // 0 en modo INTERNO; 0.18 cuando activen DGII
  cuadre_caja_obligatorio: boolean;
  descuento_max_cajera_pct: number;
  impresora_recibos: string;
  impresora_recibos_tipo: 'WINDOWS_RAW' | 'NETWORK_IP' | 'BROWSER';
  impresora_recibos_ip: string | null;
  impresora_etiquetas: string;
  impresora_etiquetas_modo: 'TSPL_RAW' | 'WINDOWS_PRINT';
  abrir_gaveta_automatico: boolean;
  pie_ticket: string;
  updated_at: string;
}

export type PermisosPersonalizados = Partial<Record<AccionPermiso, boolean>>;

export interface Usuario {
  id: string;
  nombre: string;
  username: string;
  pin_caja: string; // PIN numérico de 4-6 dígitos para cambio ágil en caja
  rol: RolUsuario;
  activo: boolean;
  telefono: string;
  notas: string;
  permisos: PermisosPersonalizados | null;
  es_protegido: boolean;
  ultimo_acceso: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaveUsuarioInput {
  id?: string;
  nombre: string;
  username: string;
  pin_caja?: string;
  rol: RolUsuario;
  activo?: boolean;
  telefono?: string;
  notas?: string;
  permisos?: PermisosPersonalizados | null;
}

export interface DeleteUsuarioResult {
  mode: 'DELETED' | 'DEACTIVATED';
  message: string;
}

export interface Categoria {
  id: string;
  nombre: string;
  prefijo_sku: string;
  activo: boolean;
  updated_at: string;
}

export interface Producto {
  id: string;
  codigo_barras: string;
  nombre: string;
  categoria_id: string | null;
  categoria_nombre?: string;
  talla: string;
  color: string;
  es_pieza_unica: boolean;
  costo_compra: number;
  precio_detalle: number;
  precio_mayor: number;
  minimo_mayor: number;
  stock_total: number;
  stock_reservado: number;
  stock_disponible: number;
  imagen_url: string | null; // Reservado en null hasta futura actualización de fotos
  activo: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductoInput {
  id?: string;
  codigo_barras?: string;
  nombre: string;
  categoria_id?: string | null;
  talla?: string;
  color?: string;
  es_pieza_unica: boolean;
  costo_compra: number;
  precio_detalle: number;
  precio_mayor: number;
  minimo_mayor?: number;
  stock_total: number;
}

export interface LoteProductosInput {
  nombre_base: string;
  categoria_id: string | null;
  talla: string;
  color: string;
  costo_compra: number;
  precio_detalle: number;
  precio_mayor: number;
  minimo_mayor: number;
  cantidad_piezas: number;
  modo_lote: 'PIEZAS_UNICAS' | 'MISMO_CODIGO';
}

export interface Cliente {
  id: string;
  nombre: string;
  usuario_tiktok: string;
  whatsapp: string;
  direccion: string;
  ciudad_provincia: string;
  rnc_cedula: string | null; // Listo para futura actualización DGII
  notas: string; // Notas libres: tallas habituales, preferencias, etc.
  created_at: string;
  updated_at: string;
}

export interface ClienteInput {
  id?: string;
  nombre: string;
  usuario_tiktok?: string;
  whatsapp?: string;
  direccion?: string;
  ciudad_provincia?: string;
  rnc_cedula?: string | null;
  notas?: string;
}

export interface TurnoCaja {
  id: string;
  usuario_id: string;
  usuario_nombre?: string;
  fecha_apertura: string;
  fondo_inicial: number;
  fecha_cierre: string | null;
  efectivo_esperado: number;
  efectivo_contado: number | null;
  tarjeta_esperado: number;
  tarjeta_contado: number | null;
  transferencia_esperado: number;
  transferencia_contado: number | null;
  diferencia: number | null;
  notas_cierre: string | null;
  estado: EstadoTurno;
}

export interface CartItemInput {
  producto: Producto;
  cantidad: number;
  tipo_precio: TipoPrecio;
  precio_manual?: number;
  descuento_unitario?: number;
}

export interface VentaItem {
  id: string;
  venta_id: string;
  producto_id: string;
  codigo_snapshot: string;
  nombre_snapshot: string;
  talla_snapshot: string;
  cantidad: number;
  tipo_precio: TipoPrecio;
  precio_unitario: number;
  costo_unitario_snapshot: number;
  descuento: number;
  subtotal: number;
}

export interface Venta {
  id: string;
  numero_ticket: string;
  canal: CanalVenta;
  cliente_id: string | null;
  cliente_nombre?: string;
  usuario_id: string;
  usuario_nombre?: string;
  turno_caja_id: string | null;
  subtotal: number;
  descuento_total: number;
  itbis_total: number;
  costo_envio: number;
  total: number;
  metodo_pago: MetodoPago;
  monto_efectivo: number;
  monto_tarjeta: number;
  monto_transferencia: number;
  monto_vale: number;
  vale_codigo_usado: string | null;
  referencia_transferencia: string | null;
  cambio_devuelto: number;
  estado: EstadoVenta;
  // Campos fiscales reservados para futura actualización DGII e-CF
  tipo_comprobante: TipoComprobante;
  ncf_ecf: string | null;
  dgii_estado: string | null;
  dgii_track_id: string | null;
  dgii_qr_url: string | null;
  created_at: string;
  items?: VentaItem[];
}

export interface CrearVentaInput {
  canal: CanalVenta;
  cliente_id?: string | null;
  usuario_id: string;
  turno_caja_id?: string | null;
  items: CartItemInput[];
  descuento_global?: number;
  costo_envio?: number;
  metodo_pago: MetodoPago;
  monto_efectivo?: number;
  monto_tarjeta?: number;
  monto_transferencia?: number;
  monto_vale?: number;
  vale_codigo_usado?: string | null;
  referencia_transferencia?: string | null;
  efectivo_recibido?: number;
  tipo_comprobante?: TipoComprobante;
  rnc_cliente?: string | null;
}

export interface PedidoItem {
  id: string;
  pedido_id: string;
  producto_id: string;
  codigo_snapshot: string;
  nombre_snapshot: string;
  talla_snapshot: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
}

export interface PedidoTiktok {
  id: string;
  numero_pedido: string;
  cliente_id: string;
  cliente?: Cliente;
  creado_por: string;
  creado_por_nombre?: string;
  estado_pago: EstadoPagoPedido;
  monto_abonado: number;
  referencia_pago: string | null;
  estado_envio: EstadoEnvioPedido;
  tipo_entrega: TipoEntregaPedido;
  empresa_envio: string;
  costo_envio: number;
  subtotal_productos: number;
  total_pedido: number;
  notas: string;
  fecha_limite_apartado: string | null;
  venta_id: string | null;
  created_at: string;
  updated_at: string;
  items: PedidoItem[];
}

export interface CrearPedidoInput {
  cliente: ClienteInput;
  creado_por: string;
  items: CartItemInput[];
  estado_pago: EstadoPagoPedido;
  monto_abonado?: number;
  referencia_pago?: string;
  tipo_entrega: TipoEntregaPedido;
  empresa_envio?: string;
  costo_envio?: number;
  notas?: string;
  fecha_limite_apartado?: string | null;
}

export interface DevolucionVale {
  id: string;
  venta_original_id: string;
  autorizado_por_admin_id: string;
  cliente_id: string | null;
  tipo: 'CAMBIO_PRENDA' | 'SALDO_A_FAVOR';
  monto_credito: number;
  saldo_disponible: number;
  codigo_vale: string;
  motivo: string;
  created_at: string;
  numero_ticket_origen?: string;
  prenda_devuelta?: string;
  cliente_nombre?: string;
  autorizado_por_nombre?: string;
}

export interface RegistrarDevolucionInput {
  venta_original_id: string;
  autorizado_por_admin_id: string;
  producto_id: string;
  cantidad: number;
  tipo: 'CAMBIO_PRENDA' | 'SALDO_A_FAVOR';
  motivo: string;
}

export interface ResumenReportes {
  fecha_inicio: string;
  fecha_fin: string;
  total_ventas: number;
  cantidad_tickets: number;
  ventas_tienda_fisica: number;
  ventas_tiktok_envios: number;
  total_efectivo: number;
  total_tarjeta: number;
  total_transferencia: number;
  costo_mercancia_vendida: number;
  ganancia_neta_estimada: number;
  productos_mas_vendidos: Array<{
    producto_id: string;
    nombre: string;
    talla: string;
    cantidad: number;
    total_rd: number;
  }>;
  stock_bajo_count: number;
  pedidos_tiktok_pendientes: number;
}

export interface SyncStatus {
  online: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface PrinterOption {
  name: string;
  displayName: string;
  isDefault: boolean;
}

export interface EtiquetaPrintItem {
  codigo_barras: string;
  nombre: string;
  talla: string;
  precio_detalle: number;
  copias: number;
}

export interface HeldTicket {
  id: string;
  label: string;
  items: CartItemInput[];
  descuentoValor: number;
  descuentoModo: 'RD' | 'PCT';
  clienteId: string;
  createdAt: string;
}

export interface PosDraftState {
  cart: CartItemInput[];
  heldTickets: HeldTicket[];
  descuentoValor: number;
  descuentoModo: 'RD' | 'PCT';
  clienteId: string;
  ownerUserId: string | null;
  draftSessionId?: string;
  updatedAt: string;
}

export interface DemoDataSeedResult {
  productosInsertados: number;
  clientesInsertados: number;
  pedidosInsertados: number;
  valesInsertados: number;
  valeCodigo: string;
}

export interface DemoDataClearResult {
  productosEliminados: number;
  clientesEliminados: number;
  pedidosEliminados: number;
  valesEliminados: number;
  ventasEliminadas: number;
  turnosEliminados: number;
}

export interface SandboxStatus {
  active: boolean;
  supported: boolean;
  dbName: string;
  syncPaused: boolean;
  devToolsEnabled: boolean;
}

export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error';

export interface UpdaterState {
  status: UpdaterStatus;
  supported: boolean;
  currentVersion: string;
  availableVersion?: string;
  releaseNotes?: string;
  progressPercent?: number;
  message: string;
}

export interface PosRepository {
  readonly mode: 'DESKTOP_OFFLINE_FIRST' | 'WEB_CLOUD';

  // Auth & Users
  loginWithPin(username: string, pin: string): Promise<Usuario>;
  logoutSession?(): Promise<void>;
  listUsuarios(): Promise<Usuario[]>;
  saveUsuario(usuario: SaveUsuarioInput): Promise<Usuario>;
  deleteUsuario(usuarioId: string, actorId: string): Promise<DeleteUsuarioResult>;
  verifyAdminPin(pin: string, accionRequerida?: AccionPermiso): Promise<Usuario | null>;

  // Config & Categories
  getConfig(): Promise<TiendaConfig>;
  updateConfig(patch: Partial<TiendaConfig>): Promise<TiendaConfig>;
  listCategorias(): Promise<Categoria[]>;
  saveCategoria(nombre: string, prefijo_sku: string): Promise<Categoria>;

  // Inventory
  listProductos(filtros?: { query?: string; categoria_id?: string; solo_disponibles?: boolean }): Promise<Producto[]>;
  findProductoByBarcode(codigo: string): Promise<Producto | null>;
  saveProducto(input: ProductoInput): Promise<Producto>;
  crearLoteProductos(input: LoteProductosInput): Promise<Producto[]>;
  ajustarStock(productoId: string, delta: number, motivo: string, usuarioId: string): Promise<Producto>;

  // Clients
  listClientes(query?: string): Promise<Cliente[]>;
  saveCliente(input: ClienteInput): Promise<Cliente>;

  // POS Sales & Cash Register
  getTurnoActivo(usuarioId?: string): Promise<TurnoCaja | null>;
  abrirTurno(usuarioId: string, fondoInicial: number): Promise<TurnoCaja>;
  cerrarTurno(
    turnoId: string,
    conteo: {
      efectivo_contado: number;
      tarjeta_contado: number;
      transferencia_contado: number;
      notas_cierre?: string;
    }
  ): Promise<TurnoCaja>;
  crearVenta(input: CrearVentaInput): Promise<Venta>;
  listVentas(filtros?: { fecha_desde?: string; fecha_hasta?: string; canal?: CanalVenta }): Promise<Venta[]>;
  getVentaByTicket(numeroTicket: string): Promise<Venta | null>;
  anularVenta(ventaId: string, adminId: string, motivo: string): Promise<Venta>;

  // Returns / Vouchers
  registrarDevolucion(input: RegistrarDevolucionInput): Promise<DevolucionVale>;
  buscarVale(codigoVale: string): Promise<DevolucionVale | null>;
  listValesActivos(query?: string): Promise<DevolucionVale[]>;

  // TikTok & Shipping Orders
  listPedidos(estadoEnvio?: EstadoEnvioPedido): Promise<PedidoTiktok[]>;
  crearPedido(input: CrearPedidoInput): Promise<PedidoTiktok>;
  actualizarPedido(
    pedidoId: string,
    patch: {
      estado_pago?: EstadoPagoPedido;
      monto_abonado?: number;
      referencia_pago?: string;
      estado_envio?: EstadoEnvioPedido;
      empresa_envio?: string;
      notas?: string;
    },
    usuarioId: string
  ): Promise<PedidoTiktok>;
  cancelarPedido(pedidoId: string, usuarioId: string): Promise<PedidoTiktok>;
  completarPedidoComoVenta(
    pedidoId: string,
    usuarioId: string,
    turnoCajaId: string | null,
    metodoPago: MetodoPago,
    referencia?: string
  ): Promise<{ pedido: PedidoTiktok; venta: Venta }>;

  // Reports
  getResumenReportes(fechaInicio: string, fechaFin: string): Promise<ResumenReportes>;

  // Sync & Hardware (graceful on Web PWA)
  getSyncStatus(): Promise<SyncStatus>;
  triggerSyncNow(): Promise<SyncStatus>;
  listPrinters(): Promise<PrinterOption[]>;
  imprimirTicketVenta(venta: Venta): Promise<void>;
  imprimirGuiaEnvio(pedido: PedidoTiktok): Promise<void>;
  imprimirCierreCaja(turno: TurnoCaja): Promise<void>;
  imprimirVale(valeIdOrData: string | DevolucionVale): Promise<void>;
  imprimirEtiquetas(items: EtiquetaPrintItem[]): Promise<void>;
  imprimirHtml?(html: string): Promise<void>;
  abrirGaveta(): Promise<void>;
  getUpdaterState?(): Promise<UpdaterState>;
  checkForUpdates(): Promise<UpdaterState>;
  downloadUpdate?(): Promise<UpdaterState>;
  installUpdateNow(): Promise<void>;
  onUpdaterStateChange?(cb: (state: UpdaterState) => void): () => void;

  // Estado local del equipo (borrador de carrito / F8 en disco o IndexedDB)
  getLocalState?<T>(key: string): Promise<T | null>;
  saveLocalState?<T>(key: string, value: T | null): Promise<void>;

  // Herramientas exclusivas de Soporte / Modo Pruebas Sandbox (solo base de datos local)
  seedDemoData?(): Promise<DemoDataSeedResult>;
  clearDemoData?(): Promise<DemoDataClearResult>;
  getSandboxStatus?(): Promise<SandboxStatus>;
  setSandboxMode?(enabled: boolean): Promise<SandboxStatus>;
  resetSandboxData?(): Promise<DemoDataSeedResult>;
}
