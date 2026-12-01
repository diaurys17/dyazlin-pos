import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, toAppError, type AppErrorCode } from './errors';
import { idbGetValue, idbSetValue } from './localDeviceStore';
import {
  assertCanDeleteUsuario,
  calculateCartTotals,
  calculateCashChange,
  calculateCuadreVariance,
  canPerformAction,
  generateCompactBarcode,
  generateUniqueFolio,
  generateVoucherCode,
  isSupportUser,
  normalizeMultilineText,
  prepareUsuarioSave,
  roundMoney,
} from './logic';
import type {
  AccionPermiso,
  CanalVenta,
  Categoria,
  Cliente,
  ClienteInput,
  CrearPedidoInput,
  CrearVentaInput,
  DeleteUsuarioResult,
  DevolucionVale,
  EstadoEnvioPedido,
  EtiquetaPrintItem,
  LoteProductosInput,
  MetodoPago,
  PedidoTiktok,
  PosRepository,
  PrinterOption,
  Producto,
  ProductoInput,
  RegistrarDevolucionInput,
  ResumenReportes,
  SaveUsuarioInput,
  SyncStatus,
  TiendaConfig,
  TurnoCaja,
  UpdaterState,
  Usuario,
  Venta,
} from './types';

export interface WebHardwareCallbacks {
  printReceipt?: (venta: Venta, config: TiendaConfig) => Promise<void>;
  printShippingLabel?: (pedido: PedidoTiktok, config: TiendaConfig) => Promise<void>;
  printCashClose?: (turno: TurnoCaja, config: TiendaConfig) => Promise<void>;
  printVale?: (vale: DevolucionVale, config: TiendaConfig) => Promise<void>;
  printLabels?: (items: EtiquetaPrintItem[], config: TiendaConfig) => Promise<void>;
  printHtml?: (html: string) => Promise<void>;
}

export class SupabasePosRepository implements PosRepository {
  readonly mode = 'WEB_CLOUD' as const;

  constructor(
    private readonly client: SupabaseClient,
    private readonly hardware: WebHardwareCallbacks = {}
  ) {}

  private fail(err: unknown, overrideCodeIfMissing?: AppErrorCode): never {
    if (err && !(err instanceof AppError)) {
      console.error('[SupabasePosRepo]', err);
    }
    const appErr = toAppError(err);
    if (appErr.code === 'ERR_GENERIC_000' && overrideCodeIfMissing) {
      throw new AppError(overrideCodeIfMissing, { technical: appErr.technical });
    }
    throw appErr;
  }

  private mapUsuario(row: Record<string, unknown>): Usuario {
    return {
      ...(row as unknown as Usuario),
      activo: Boolean(row.activo),
      telefono: String(row.telefono ?? ''),
      notas: String(row.notas ?? ''),
      permisos: (row.permisos as Usuario['permisos']) ?? null,
      es_protegido: Boolean(row.es_protegido),
      ultimo_acceso: (row.ultimo_acceso as string | null) ?? null,
    };
  }

  async loginWithPin(username: string, pin: string): Promise<Usuario> {
    const cleanUser = username.trim().toLowerCase();
    const cleanPin = pin.trim();
    if (!cleanUser || !cleanPin) {
      throw new AppError('ERR_USER_001');
    }
    const { data, error } = await this.client
      .from('usuarios')
      .select('*')
      .eq('username', cleanUser)
      .eq('pin_caja', cleanPin)
      .eq('activo', true)
      .single();

    if (error || !data) {
      if (error) console.error('[SupabasePosRepo:loginWithPin]', error);
      const netCheck = toAppError(error);
      if (netCheck.code === 'ERR_SYNC_001') throw netCheck;
      throw new AppError('ERR_USER_001');
    }
    const now = new Date().toISOString();
    await this.client.from('usuarios').update({ ultimo_acceso: now }).eq('id', data.id);
    return this.mapUsuario({ ...(data as Record<string, unknown>), ultimo_acceso: now });
  }

  async listUsuarios(): Promise<Usuario[]> {
    const { data, error } = await this.client
      .from('usuarios')
      .select('*')
      .order('es_protegido', { ascending: false })
      .order('activo', { ascending: false })
      .order('nombre');
    if (error) this.fail(error, 'ERR_SYNC_002');
    return ((data ?? []) as Record<string, unknown>[]).map((r) => this.mapUsuario(r));
  }

  async saveUsuario(usuario: SaveUsuarioInput): Promise<Usuario> {
    if (isSupportUser(usuario.username)) {
      throw new AppError('ERR_USER_006', {
        message: 'La cuenta técnica "@soporte" es estrictamente local e inmutable.',
      });
    }
    const allUsers = await this.listUsuarios();
    const prepared = prepareUsuarioSave(usuario, allUsers, new Date().toISOString(), () =>
      crypto.randomUUID()
    );
    if (isSupportUser(prepared)) {
      throw new AppError('ERR_USER_006', {
        message: 'La cuenta técnica "@soporte" es estrictamente local e inmutable.',
      });
    }
    const { data, error } = await this.client.from('usuarios').upsert(prepared).select().single();
    if (error) this.fail(error, 'ERR_SYNC_002');
    return this.mapUsuario(data as Record<string, unknown>);
  }

  async deleteUsuario(usuarioId: string, actorId: string): Promise<DeleteUsuarioResult> {
    const allUsers = await this.listUsuarios();
    const target = assertCanDeleteUsuario(
      allUsers.find((u) => u.id === usuarioId),
      actorId,
      allUsers
    );
    if (isSupportUser(target)) {
      throw new AppError('ERR_USER_006', {
        message: 'La cuenta técnica "@soporte" es inmutable y no se puede eliminar.',
      });
    }

    const [ventasRef, turnosRef, pedidosRef, devRef] = await Promise.all([
      this.client.from('ventas').select('id', { count: 'exact', head: true }).eq('usuario_id', target.id),
      this.client.from('turnos_caja').select('id', { count: 'exact', head: true }).eq('usuario_id', target.id),
      this.client.from('pedidos_tiktok').select('id', { count: 'exact', head: true }).eq('creado_por', target.id),
      this.client.from('devoluciones_vales').select('id', { count: 'exact', head: true }).eq('autorizado_por_admin_id', target.id),
    ]);

    const hasHistory =
      (ventasRef.count ?? 0) > 0 ||
      (turnosRef.count ?? 0) > 0 ||
      (pedidosRef.count ?? 0) > 0 ||
      (devRef.count ?? 0) > 0;

    if (hasHistory) {
      const { error } = await this.client
        .from('usuarios')
        .update({ activo: false, updated_at: new Date().toISOString() })
        .eq('id', target.id);
      if (error) this.fail(error, 'ERR_SYNC_002');
      return {
        mode: 'DEACTIVATED',
        message: `${target.nombre} tiene ventas, turnos o pedidos en el historial; se suspendió para proteger los recibos y ya no aparece en el login.`,
      };
    }

    const { error } = await this.client.from('usuarios').delete().eq('id', target.id);
    if (error) this.fail(error, 'ERR_SYNC_002');
    return {
      mode: 'DELETED',
      message: `${target.nombre} fue eliminado permanentemente.`,
    };
  }

  async verifyAdminPin(pin: string, accionRequerida?: AccionPermiso): Promise<Usuario | null> {
    const cleanPin = pin.trim();
    if (!cleanPin) return null;
    const { data } = await this.client
      .from('usuarios')
      .select('*')
      .eq('pin_caja', cleanPin)
      .eq('activo', true);

    const candidates = ((data ?? []) as Record<string, unknown>[]).map((r) => this.mapUsuario(r));
    const required = accionRequerida ?? 'VER_REPORTES_FINANCIEROS';
    const match = candidates.find((u) =>
      accionRequerida ? canPerformAction(u, required) : u.rol === 'ADMIN'
    );
    return match ?? null;
  }

  async getConfig(): Promise<TiendaConfig> {
    const { data, error } = await this.client
      .from('tienda_config')
      .select('*')
      .eq('id', 'default')
      .single();
    if (error) this.fail(error, 'ERR_SYNC_002');
    if (!data) {
      throw new AppError('ERR_SYNC_002', {
        message: 'No se pudo cargar la configuración de la tienda.',
        hint: 'Verifica tu conexión a internet o revisa si la tabla tienda_config está inicializada.',
      });
    }
    const cfg = data as TiendaConfig;
    return {
      ...cfg,
      pie_ticket: normalizeMultilineText(cfg.pie_ticket),
    };
  }

  async updateConfig(patch: Partial<TiendaConfig>): Promise<TiendaConfig> {
    const cleanPatch =
      typeof patch.pie_ticket === 'string'
        ? { ...patch, pie_ticket: normalizeMultilineText(patch.pie_ticket) }
        : patch;
    const { data, error } = await this.client
      .from('tienda_config')
      .update({ ...cleanPatch, updated_at: new Date().toISOString() })
      .eq('id', 'default')
      .select()
      .single();
    if (error) this.fail(error, 'ERR_SYNC_002');
    const cfg = data as TiendaConfig;
    return {
      ...cfg,
      pie_ticket: normalizeMultilineText(cfg.pie_ticket),
    };
  }

  async listCategorias(): Promise<Categoria[]> {
    const { data, error } = await this.client
      .from('categorias')
      .select('*')
      .eq('activo', true)
      .order('nombre');
    if (error) this.fail(error, 'ERR_SYNC_002');
    return (data ?? []) as Categoria[];
  }

  async saveCategoria(nombre: string, prefijo_sku: string): Promise<Categoria> {
    const { data, error } = await this.client
      .from('categorias')
      .insert({
        id: crypto.randomUUID(),
        nombre: nombre.trim(),
        prefijo_sku: prefijo_sku.trim().toUpperCase().slice(0, 4) || 'GEN',
        activo: true,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();
    if (error) this.fail(error, 'ERR_STOCK_004');
    return data as Categoria;
  }

  async listProductos(filtros?: {
    query?: string;
    categoria_id?: string;
    solo_disponibles?: boolean;
  }): Promise<Producto[]> {
    let q = this.client
      .from('productos')
      .select('*, categorias(nombre)')
      .eq('activo', true)
      .order('created_at', { ascending: false })
      .limit(500);

    if (filtros?.categoria_id) {
      q = q.eq('categoria_id', filtros.categoria_id);
    }
    if (filtros?.solo_disponibles) {
      q = q.gt('stock_disponible', 0);
    }
    if (filtros?.query?.trim()) {
      const term = filtros.query.trim();
      q = q.or(`nombre.ilike.%${term}%,codigo_barras.ilike.%${term}%,talla.ilike.%${term}%`);
    }

    const { data, error } = await q;
    if (error) this.fail(error);

    return (data ?? []).map((row: Record<string, unknown>) => ({
      ...(row as unknown as Producto),
      categoria_nombre: (row.categorias as { nombre?: string } | null)?.nombre ?? undefined,
    }));
  }

  async findProductoByBarcode(codigo: string): Promise<Producto | null> {
    const { data, error } = await this.client
      .from('productos')
      .select('*, categorias(nombre)')
      .eq('codigo_barras', codigo.trim().toUpperCase())
      .eq('activo', true)
      .maybeSingle();

    if (error || !data) return null;
    const row = data as Record<string, unknown>;
    return {
      ...(row as unknown as Producto),
      categoria_nombre: (row.categorias as { nombre?: string } | null)?.nombre ?? undefined,
    };
  }

  async saveProducto(input: ProductoInput): Promise<Producto> {
    const now = new Date().toISOString();
    const id = input.id ?? crypto.randomUUID();
    const codigo = (input.codigo_barras?.trim() || generateCompactBarcode('DY')).toUpperCase();

    const payload = {
      id,
      codigo_barras: codigo,
      nombre: input.nombre.trim(),
      categoria_id: input.categoria_id ?? null,
      talla: (input.talla ?? 'Única').trim(),
      color: (input.color ?? '').trim(),
      es_pieza_unica: input.es_pieza_unica,
      costo_compra: roundMoney(input.costo_compra),
      precio_detalle: roundMoney(input.precio_detalle),
      precio_mayor: roundMoney(input.precio_mayor || input.precio_detalle),
      minimo_mayor: Math.max(1, input.minimo_mayor ?? 3),
      stock_total: Math.max(0, Math.floor(input.stock_total)),
      activo: true,
      updated_at: now,
    };

    const { data, error } = await this.client.from('productos').upsert(payload).select().single();
    if (error) this.fail(error);
    return data as Producto;
  }

  async crearLoteProductos(input: LoteProductosInput): Promise<Producto[]> {
    const now = new Date().toISOString();
    let prefix = 'DY';
    if (input.categoria_id) {
      const { data: cat } = await this.client
        .from('categorias')
        .select('prefijo_sku')
        .eq('id', input.categoria_id)
        .maybeSingle();
      if (cat?.prefijo_sku) prefix = cat.prefijo_sku;
    }

    const baseSeed = Math.floor(1000 + Math.random() * 8000);
    const rows: Record<string, unknown>[] = [];

    if (input.modo_lote === 'MISMO_CODIGO') {
      rows.push({
        id: crypto.randomUUID(),
        codigo_barras: generateCompactBarcode(prefix, baseSeed),
        nombre: input.nombre_base.trim(),
        categoria_id: input.categoria_id,
        talla: input.talla.trim() || 'Única',
        color: input.color.trim(),
        es_pieza_unica: false,
        costo_compra: roundMoney(input.costo_compra),
        precio_detalle: roundMoney(input.precio_detalle),
        precio_mayor: roundMoney(input.precio_mayor || input.precio_detalle),
        minimo_mayor: Math.max(1, input.minimo_mayor),
        stock_total: Math.max(1, Math.floor(input.cantidad_piezas)),
        stock_reservado: 0,
        activo: true,
        created_at: now,
        updated_at: now,
      });
    } else {
      const qty = Math.max(1, Math.min(200, Math.floor(input.cantidad_piezas)));
      for (let i = 0; i < qty; i += 1) {
        rows.push({
          id: crypto.randomUUID(),
          codigo_barras: generateCompactBarcode(prefix, baseSeed + i),
          nombre: `${input.nombre_base.trim()} #${i + 1}`,
          categoria_id: input.categoria_id,
          talla: input.talla.trim() || 'Única',
          color: input.color.trim(),
          es_pieza_unica: true,
          costo_compra: roundMoney(input.costo_compra),
          precio_detalle: roundMoney(input.precio_detalle),
          precio_mayor: roundMoney(input.precio_mayor || input.precio_detalle),
          minimo_mayor: Math.max(1, input.minimo_mayor),
          stock_total: 1,
          stock_reservado: 0,
          activo: true,
          created_at: now,
          updated_at: now,
        });
      }
    }

    const { data, error } = await this.client.from('productos').insert(rows).select();
    if (error) this.fail(error);
    return (data ?? []) as Producto[];
  }

  async ajustarStock(
    productoId: string,
    delta: number,
    motivo: string,
    usuarioId: string
  ): Promise<Producto> {
    const { data: prod, error: fetchErr } = await this.client
      .from('productos')
      .select('*')
      .eq('id', productoId)
      .single();
    if (fetchErr) this.fail(fetchErr, 'ERR_STOCK_003');
    if (!prod) throw new AppError('ERR_STOCK_003');

    const nuevoTotal = Math.max(0, (prod.stock_total as number) + delta);
    const { data: updated, error: updErr } = await this.client
      .from('productos')
      .update({ stock_total: nuevoTotal, updated_at: new Date().toISOString() })
      .eq('id', productoId)
      .select()
      .single();
    if (updErr) this.fail(updErr);

    await this.client.from('movimientos_inventario').insert({
      id: crypto.randomUUID(),
      producto_id: productoId,
      tipo: 'AJUSTE_ADMIN',
      cantidad_delta: delta,
      motivo,
      usuario_id: usuarioId,
      created_at: new Date().toISOString(),
    });

    return updated as Producto;
  }

  private normalizeCliente(row: Record<string, unknown>): Cliente {
    return {
      ...(row as unknown as Cliente),
      notas: typeof row.notas === 'string' ? row.notas : '',
    };
  }

  async listClientes(query?: string): Promise<Cliente[]> {
    let q = this.client.from('clientes').select('*').order('nombre').limit(200);
    if (query?.trim()) {
      const t = query.trim();
      q = q.or(`nombre.ilike.%${t}%,usuario_tiktok.ilike.%${t}%,whatsapp.ilike.%${t}%`);
    }
    const { data, error } = await q;
    if (error) this.fail(error);
    return (data ?? []).map((row) => this.normalizeCliente(row as Record<string, unknown>));
  }

  async saveCliente(input: ClienteInput): Promise<Cliente> {
    const now = new Date().toISOString();
    const basePayload = {
      id: input.id ?? crypto.randomUUID(),
      nombre: input.nombre.trim(),
      usuario_tiktok: (input.usuario_tiktok ?? '').trim(),
      whatsapp: (input.whatsapp ?? '').trim(),
      direccion: (input.direccion ?? '').trim(),
      ciudad_provincia: (input.ciudad_provincia ?? '').trim(),
      rnc_cedula: input.rnc_cedula?.trim() || null,
      updated_at: now,
    };
    const shouldIncludeNotas = input.notas !== undefined || !input.id;
    const payload = shouldIncludeNotas
      ? { ...basePayload, notas: (input.notas ?? '').trim() }
      : basePayload;

    const { data, error } = await this.client.from('clientes').upsert(payload).select().single();
    if (error && shouldIncludeNotas && /notas/i.test(error.message)) {
      const retry = await this.client.from('clientes').upsert(basePayload).select().single();
      if (retry.error) this.fail(retry.error);
      return this.normalizeCliente(retry.data as Record<string, unknown>);
    }
    if (error) this.fail(error);
    return this.normalizeCliente(data as Record<string, unknown>);
  }

  async getTurnoActivo(usuarioId?: string): Promise<TurnoCaja | null> {
    let q = this.client.from('turnos_caja').select('*, usuarios(nombre)').eq('estado', 'ABIERTO');
    if (usuarioId) q = q.eq('usuario_id', usuarioId);
    const { data } = await q.order('fecha_apertura', { ascending: false }).limit(1).maybeSingle();
    if (!data) return null;
    const row = data as Record<string, unknown>;
    return {
      ...(row as unknown as TurnoCaja),
      usuario_nombre: (row.usuarios as { nombre?: string } | null)?.nombre,
    };
  }

  async abrirTurno(usuarioId: string, fondoInicial: number): Promise<TurnoCaja> {
    const payload = {
      id: crypto.randomUUID(),
      usuario_id: usuarioId,
      fecha_apertura: new Date().toISOString(),
      fondo_inicial: roundMoney(fondoInicial),
      efectivo_esperado: 0,
      tarjeta_esperado: 0,
      transferencia_esperado: 0,
      estado: 'ABIERTO',
    };
    const { data, error } = await this.client.from('turnos_caja').insert(payload).select().single();
    if (error) this.fail(error);
    return data as TurnoCaja;
  }

  async cerrarTurno(
    turnoId: string,
    conteo: {
      efectivo_contado: number;
      tarjeta_contado: number;
      transferencia_contado: number;
      notas_cierre?: string;
    }
  ): Promise<TurnoCaja> {
    const { data: turno, error: fetchErr } = await this.client
      .from('turnos_caja')
      .select('*')
      .eq('id', turnoId)
      .single();
    if (fetchErr) this.fail(fetchErr, 'ERR_CAJA_001');
    if (!turno) throw new AppError('ERR_CAJA_001');

    const variance = calculateCuadreVariance(turno as TurnoCaja, conteo);
    const { data: closed, error } = await this.client
      .from('turnos_caja')
      .update({
        fecha_cierre: new Date().toISOString(),
        efectivo_contado: roundMoney(conteo.efectivo_contado),
        tarjeta_contado: roundMoney(conteo.tarjeta_contado),
        transferencia_contado: roundMoney(conteo.transferencia_contado),
        diferencia: variance.diferencia_total,
        notas_cierre: conteo.notas_cierre ?? null,
        estado: 'CERRADO',
      })
      .eq('id', turnoId)
      .select()
      .single();

    if (error) this.fail(error);
    return closed as TurnoCaja;
  }

  async crearVenta(input: CrearVentaInput): Promise<Venta> {
    const config = await this.getConfig();
    const summary = calculateCartTotals(input.items, {
      descuentoGlobal: input.descuento_global,
      costoEnvio: input.costo_envio,
      modoFiscal: config.modo_fiscal,
      tasaItbis: config.tasa_itbis,
    });

    const ventaId = crypto.randomUUID();
    const numeroTicket = generateUniqueFolio('T');
    const montoEfectivo =
      input.metodo_pago === 'EFECTIVO'
        ? summary.total
        : roundMoney(input.monto_efectivo ?? 0);
    const montoTarjeta =
      input.metodo_pago === 'TARJETA' ? summary.total : roundMoney(input.monto_tarjeta ?? 0);
    const montoTransferencia =
      input.metodo_pago === 'TRANSFERENCIA'
        ? summary.total
        : roundMoney(input.monto_transferencia ?? 0);
    const montoVale =
      input.metodo_pago === 'VALE' ? summary.total : roundMoney(input.monto_vale ?? 0);

    const efectivoRecibido = input.efectivo_recibido ?? montoEfectivo;
    const cambioDevuelto =
      montoEfectivo > 0 ? calculateCashChange(montoEfectivo, efectivoRecibido) : 0;

    const ventaPayload = {
      id: ventaId,
      numero_ticket: numeroTicket,
      canal: input.canal,
      cliente_id: input.cliente_id ?? null,
      usuario_id: input.usuario_id,
      turno_caja_id: input.turno_caja_id ?? null,
      subtotal: summary.subtotal,
      descuento_total: summary.descuento_total,
      itbis_total: summary.itbis_total,
      costo_envio: summary.costo_envio,
      total: summary.total,
      metodo_pago: input.metodo_pago,
      monto_efectivo: montoEfectivo,
      monto_tarjeta: montoTarjeta,
      monto_transferencia: montoTransferencia,
      monto_vale: montoVale,
      vale_codigo_usado: input.vale_codigo_usado ?? null,
      referencia_transferencia: input.referencia_transferencia ?? null,
      cambio_devuelto: cambioDevuelto,
      estado: 'COMPLETADA',
      tipo_comprobante: input.tipo_comprobante ?? 'INT',
      created_at: new Date().toISOString(),
    };

    const itemsPayload = summary.items.map((item) => ({
      id: crypto.randomUUID(),
      venta_id: ventaId,
      ...item,
    }));

    const { error } = await this.client.rpc('rpc_crear_venta_atomica', {
      p_venta: ventaPayload,
      p_items: itemsPayload,
      p_strict_stock: true,
    });
    if (error) this.fail(error);

    return {
      ...ventaPayload,
      ncf_ecf: null,
      dgii_estado: null,
      dgii_track_id: null,
      dgii_qr_url: null,
      items: itemsPayload,
    } as Venta;
  }

  async listVentas(filtros?: {
    fecha_desde?: string;
    fecha_hasta?: string;
    canal?: CanalVenta;
  }): Promise<Venta[]> {
    let q = this.client
      .from('ventas')
      .select('*, venta_items(*), clientes(nombre), usuarios(nombre)')
      .order('created_at', { ascending: false })
      .limit(200);

    if (filtros?.canal) q = q.eq('canal', filtros.canal);
    if (filtros?.fecha_desde) q = q.gte('created_at', filtros.fecha_desde);
    if (filtros?.fecha_hasta) q = q.lte('created_at', filtros.fecha_hasta);

    const { data, error } = await q;
    if (error) this.fail(error);

    return (data ?? []).map((row: Record<string, unknown>) => ({
      ...(row as unknown as Venta),
      items: (row.venta_items as Venta['items']) ?? [],
      cliente_nombre: (row.clientes as { nombre?: string } | null)?.nombre,
      usuario_nombre: (row.usuarios as { nombre?: string } | null)?.nombre,
    }));
  }

  async getVentaByTicket(numeroTicket: string): Promise<Venta | null> {
    const { data } = await this.client
      .from('ventas')
      .select('*, venta_items(*), clientes(nombre), usuarios(nombre)')
      .eq('numero_ticket', numeroTicket.trim().toUpperCase())
      .maybeSingle();
    if (!data) return null;
    const row = data as Record<string, unknown>;
    return {
      ...(row as unknown as Venta),
      items: (row.venta_items as Venta['items']) ?? [],
      cliente_nombre: (row.clientes as { nombre?: string } | null)?.nombre,
      usuario_nombre: (row.usuarios as { nombre?: string } | null)?.nombre,
    };
  }

  async anularVenta(ventaId: string, adminId: string, motivo: string): Promise<Venta> {
    const { error } = await this.client.rpc('rpc_anular_venta_atomica', {
      p_venta_id: ventaId,
      p_admin_id: adminId,
      p_motivo: motivo,
    });
    if (error) this.fail(error);

    const { data } = await this.client
      .from('ventas')
      .select('*, venta_items(*)')
      .eq('id', ventaId)
      .single();
    return data as Venta;
  }

  async registrarDevolucion(input: RegistrarDevolucionInput): Promise<DevolucionVale> {
    const venta = await this.client
      .from('ventas')
      .select('*, venta_items(*), clientes(nombre)')
      .eq('id', input.venta_original_id)
      .single();
    if (venta.error) this.fail(venta.error, 'ERR_TICKET_001');
    if (!venta.data) {
      throw new AppError('ERR_TICKET_001');
    }
    if (venta.data.estado === 'ANULADA') {
      throw new AppError('ERR_TICKET_002', {
        message: 'No se puede devolver una prenda de una venta anulada.',
      });
    }

    const item = (
      venta.data.venta_items as Array<{
        producto_id: string;
        cantidad: number;
        precio_unitario: number;
        nombre_snapshot: string;
        talla_snapshot: string;
      }>
    ).find((i) => i.producto_id === input.producto_id);
    if (!item) {
      throw new AppError('ERR_TICKET_003', {
        message: 'Esa prenda no pertenece a este ticket.',
      });
    }
    if (input.cantidad > item.cantidad) {
      throw new AppError('ERR_TICKET_003', {
        message: `Solo se vendieron ${item.cantidad} unidad(es) en este ticket.`,
        hint: `Baja la cantidad a ${item.cantidad} o menos para continuar.`,
      });
    }

    const montoCredito = roundMoney(item.precio_unitario * input.cantidad);
    const dbVale = {
      id: crypto.randomUUID(),
      venta_original_id: input.venta_original_id,
      autorizado_por_admin_id: input.autorizado_por_admin_id,
      cliente_id: (venta.data.cliente_id as string | null) ?? null,
      tipo: input.tipo,
      monto_credito: montoCredito,
      saldo_disponible: input.tipo === 'SALDO_A_FAVOR' ? montoCredito : 0,
      codigo_vale: generateVoucherCode(),
      motivo: input.motivo,
      created_at: new Date().toISOString(),
    };

    const { error } = await this.client.from('devoluciones_vales').insert(dbVale);
    if (error) this.fail(error);

    await this.ajustarStock(
      input.producto_id,
      input.cantidad,
      `Devolución ${dbVale.codigo_vale}: ${input.motivo}`,
      input.autorizado_por_admin_id
    );

    const authUser = await this.client
      .from('usuarios')
      .select('nombre')
      .eq('id', input.autorizado_por_admin_id)
      .maybeSingle();

    return {
      ...dbVale,
      numero_ticket_origen: String(venta.data.numero_ticket ?? ''),
      prenda_devuelta: `${input.cantidad}x ${item.nombre_snapshot} (${item.talla_snapshot})`,
      cliente_nombre: (venta.data.clientes as { nombre?: string } | null)?.nombre,
      autorizado_por_nombre: (authUser.data as { nombre?: string } | null)?.nombre,
    };
  }

  private mapValeRow(row: Record<string, unknown>): DevolucionVale {
    const ventaJoin = row.ventas as {
      numero_ticket?: string;
      venta_items?: Array<{ nombre_snapshot: string; talla_snapshot: string }>;
    } | null;
    const singleItem =
      ventaJoin?.venta_items && ventaJoin.venta_items.length === 1 ? ventaJoin.venta_items[0] : null;
    return {
      ...(row as unknown as DevolucionVale),
      numero_ticket_origen: ventaJoin?.numero_ticket,
      prenda_devuelta: singleItem
        ? `${singleItem.nombre_snapshot} (${singleItem.talla_snapshot})`
        : undefined,
      cliente_nombre: (row.clientes as { nombre?: string } | null)?.nombre,
      autorizado_por_nombre: (row.usuarios as { nombre?: string } | null)?.nombre,
    };
  }

  async buscarVale(codigoVale: string): Promise<DevolucionVale | null> {
    const { data } = await this.client
      .from('devoluciones_vales')
      .select('*, ventas(numero_ticket, venta_items(nombre_snapshot, talla_snapshot)), clientes(nombre), usuarios(nombre)')
      .eq('codigo_vale', codigoVale.trim().toUpperCase())
      .gt('saldo_disponible', 0)
      .maybeSingle();
    return data ? this.mapValeRow(data as Record<string, unknown>) : null;
  }

  async listValesActivos(query?: string): Promise<DevolucionVale[]> {
    const { data, error } = await this.client
      .from('devoluciones_vales')
      .select('*, ventas(numero_ticket, venta_items(nombre_snapshot, talla_snapshot)), clientes(nombre), usuarios(nombre)')
      .eq('tipo', 'SALDO_A_FAVOR')
      .gt('saldo_disponible', 0)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) this.fail(error);
    const list = (data ?? []).map((row) => this.mapValeRow(row as Record<string, unknown>));
    const q = query?.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (v) =>
        v.codigo_vale.toLowerCase().includes(q) ||
        (v.numero_ticket_origen ?? '').toLowerCase().includes(q) ||
        (v.cliente_nombre ?? '').toLowerCase().includes(q) ||
        v.motivo.toLowerCase().includes(q)
    );
  }

  async listPedidos(estadoEnvio?: EstadoEnvioPedido): Promise<PedidoTiktok[]> {
    let q = this.client
      .from('pedidos_tiktok')
      .select('*, clientes(*), pedido_items(*), usuarios(nombre)')
      .order('created_at', { ascending: false })
      .limit(200);

    if (estadoEnvio) q = q.eq('estado_envio', estadoEnvio);
    const { data, error } = await q;
    if (error) this.fail(error);

    return (data ?? []).map((row: Record<string, unknown>) => ({
      ...(row as unknown as PedidoTiktok),
      cliente: row.clientes
        ? this.normalizeCliente(row.clientes as Record<string, unknown>)
        : (undefined as unknown as Cliente),
      items: (row.pedido_items as PedidoTiktok['items']) ?? [],
      creado_por_nombre: (row.usuarios as { nombre?: string } | null)?.nombre,
    }));
  }

  async crearPedido(input: CrearPedidoInput): Promise<PedidoTiktok> {
    const cliente = await this.saveCliente(input.cliente);
    const summary = calculateCartTotals(input.items, { costoEnvio: input.costo_envio });
    const pedidoId = crypto.randomUUID();
    const numeroPedido = generateUniqueFolio('TK');
    const now = new Date().toISOString();

    const pedidoPayload = {
      id: pedidoId,
      numero_pedido: numeroPedido,
      cliente_id: cliente.id,
      creado_por: input.creado_por,
      estado_pago: input.estado_pago,
      monto_abonado: roundMoney(
        input.estado_pago === 'PAGADO' ? summary.total : input.monto_abonado ?? 0
      ),
      referencia_pago: input.referencia_pago?.trim() || null,
      estado_envio: 'APARTADO',
      tipo_entrega: input.tipo_entrega,
      empresa_envio: input.empresa_envio?.trim() ?? '',
      costo_envio: summary.costo_envio,
      subtotal_productos: summary.subtotal,
      total_pedido: summary.total,
      notas: input.notas?.trim() ?? '',
      fecha_limite_apartado: input.fecha_limite_apartado ?? null,
      venta_id: null,
      created_at: now,
      updated_at: now,
    };

    const itemsPayload = summary.items.map((i) => ({
      id: crypto.randomUUID(),
      pedido_id: pedidoId,
      producto_id: i.producto_id,
      codigo_snapshot: i.codigo_snapshot,
      nombre_snapshot: i.nombre_snapshot,
      talla_snapshot: i.talla_snapshot,
      cantidad: i.cantidad,
      precio_unitario: i.precio_unitario,
      subtotal: i.subtotal,
    }));

    const { error } = await this.client.rpc('rpc_crear_pedido_tiktok', {
      p_pedido: pedidoPayload,
      p_items: itemsPayload,
    });
    if (error) this.fail(error);

    return {
      ...pedidoPayload,
      cliente,
      items: itemsPayload,
    } as PedidoTiktok;
  }

  async actualizarPedido(
    pedidoId: string,
    patch: {
      estado_pago?: 'PENDIENTE' | 'ABONADO' | 'PAGADO';
      monto_abonado?: number;
      referencia_pago?: string;
      estado_envio?: EstadoEnvioPedido;
      empresa_envio?: string;
      notas?: string;
    }
  ): Promise<PedidoTiktok> {
    const { data, error } = await this.client
      .from('pedidos_tiktok')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', pedidoId)
      .select('*, clientes(*), pedido_items(*)')
      .single();
    if (error) this.fail(error, 'ERR_TICKET_004');
    const row = data as Record<string, unknown>;
    return {
      ...(row as unknown as PedidoTiktok),
      cliente: row.clientes
        ? this.normalizeCliente(row.clientes as Record<string, unknown>)
        : (undefined as unknown as Cliente),
      items: (row.pedido_items as PedidoTiktok['items']) ?? [],
    };
  }

  async cancelarPedido(pedidoId: string, usuarioId: string): Promise<PedidoTiktok> {
    const { error } = await this.client.rpc('rpc_cancelar_pedido_tiktok', {
      p_pedido_id: pedidoId,
      p_usuario_id: usuarioId,
    });
    if (error) this.fail(error, 'ERR_TICKET_005');
    const list = await this.listPedidos();
    const found = list.find((p) => p.id === pedidoId);
    if (!found) throw new AppError('ERR_TICKET_004');
    return found;
  }

  async completarPedidoComoVenta(
    pedidoId: string,
    usuarioId: string,
    turnoCajaId: string | null,
    metodoPago: MetodoPago,
    referencia?: string
  ): Promise<{ pedido: PedidoTiktok; venta: Venta }> {
    const { data, error } = await this.client.rpc('rpc_completar_pedido_como_venta', {
      p_pedido_id: pedidoId,
      p_usuario_id: usuarioId,
      p_turno_id: turnoCajaId,
      p_metodo_pago: metodoPago,
      p_referencia: referencia ?? null,
    });
    if (error) this.fail(error, 'ERR_TICKET_005');
    const raw = data as { pedido: { id: string }; venta: { numero_ticket: string } };
    const pedidos = await this.listPedidos();
    const enrichedPedido = pedidos.find((p) => p.id === raw.pedido.id);
    const enrichedVenta = await this.getVentaByTicket(raw.venta.numero_ticket);
    if (!enrichedPedido || !enrichedVenta) {
      return data as { pedido: PedidoTiktok; venta: Venta };
    }
    return { pedido: enrichedPedido, venta: enrichedVenta };
  }

  async getResumenReportes(fechaInicio: string, fechaFin: string): Promise<ResumenReportes> {
    const ventas = await this.listVentas({ fecha_desde: fechaInicio, fecha_hasta: fechaFin });
    const completadas = ventas.filter((v) => v.estado !== 'ANULADA');

    let totalVentas = 0;
    let ventasTienda = 0;
    let ventasTiktok = 0;
    let totalEfectivo = 0;
    let totalTarjeta = 0;
    let totalTransfer = 0;
    let costoMercancia = 0;

    const topMap = new Map<
      string,
      { producto_id: string; nombre: string; talla: string; cantidad: number; total_rd: number }
    >();

    for (const v of completadas) {
      totalVentas = roundMoney(totalVentas + v.total);
      if (v.canal === 'TIENDA_FISICA') ventasTienda = roundMoney(ventasTienda + v.total);
      else ventasTiktok = roundMoney(ventasTiktok + v.total);

      totalEfectivo = roundMoney(totalEfectivo + v.monto_efectivo);
      totalTarjeta = roundMoney(totalTarjeta + v.monto_tarjeta);
      totalTransfer = roundMoney(totalTransfer + v.monto_transferencia);

      for (const item of v.items ?? []) {
        costoMercancia = roundMoney(costoMercancia + item.costo_unitario_snapshot * item.cantidad);
        const existing = topMap.get(item.producto_id);
        if (existing) {
          existing.cantidad += item.cantidad;
          existing.total_rd = roundMoney(existing.total_rd + item.subtotal);
        } else {
          topMap.set(item.producto_id, {
            producto_id: item.producto_id,
            nombre: item.nombre_snapshot,
            talla: item.talla_snapshot,
            cantidad: item.cantidad,
            total_rd: item.subtotal,
          });
        }
      }
    }

    const { count: stockBajoCount } = await this.client
      .from('productos')
      .select('id', { count: 'exact', head: true })
      .eq('activo', true)
      .eq('es_pieza_unica', false)
      .lte('stock_disponible', 3);

    const { count: pendientesCount } = await this.client
      .from('pedidos_tiktok')
      .select('id', { count: 'exact', head: true })
      .in('estado_envio', ['APARTADO', 'EMPACADO']);

    return {
      fecha_inicio: fechaInicio,
      fecha_fin: fechaFin,
      total_ventas: totalVentas,
      cantidad_tickets: completadas.length,
      ventas_tienda_fisica: ventasTienda,
      ventas_tiktok_envios: ventasTiktok,
      total_efectivo: totalEfectivo,
      total_tarjeta: totalTarjeta,
      total_transferencia: totalTransfer,
      costo_mercancia_vendida: costoMercancia,
      ganancia_neta_estimada: roundMoney(totalVentas - costoMercancia),
      productos_mas_vendidos: [...topMap.values()].sort((a, b) => b.cantidad - a.cantidad).slice(0, 10),
      stock_bajo_count: stockBajoCount ?? 0,
      pedidos_tiktok_pendientes: pendientesCount ?? 0,
    };
  }

  async getSyncStatus(): Promise<SyncStatus> {
    return {
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      pendingCount: 0,
      lastSyncedAt: new Date().toISOString(),
      lastError: null,
    };
  }

  async triggerSyncNow(): Promise<SyncStatus> {
    return this.getSyncStatus();
  }

  async listPrinters(): Promise<PrinterOption[]> {
    return [{ name: 'BROWSER_PRINT', displayName: 'Impresión del Navegador / PDF', isDefault: true }];
  }

  async imprimirTicketVenta(venta: Venta): Promise<void> {
    const config = await this.getConfig();
    if (this.hardware.printReceipt) await this.hardware.printReceipt(venta, config);
  }

  async imprimirGuiaEnvio(pedido: PedidoTiktok): Promise<void> {
    const config = await this.getConfig();
    if (this.hardware.printShippingLabel) await this.hardware.printShippingLabel(pedido, config);
  }

  async imprimirCierreCaja(turno: TurnoCaja): Promise<void> {
    const config = await this.getConfig();
    if (this.hardware.printCashClose) await this.hardware.printCashClose(turno, config);
  }

  async imprimirVale(valeIdOrData: string | DevolucionVale): Promise<void> {
    let vale: DevolucionVale | null = null;
    if (typeof valeIdOrData === 'string') {
      const raw = valeIdOrData.trim();
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);
      const q = this.client
        .from('devoluciones_vales')
        .select('*, ventas(numero_ticket, venta_items(nombre_snapshot, talla_snapshot)), clientes(nombre), usuarios(nombre)');
      const { data } = await (isUuid ? q.eq('id', raw) : q.eq('codigo_vale', raw.toUpperCase())).maybeSingle();
      vale = data ? this.mapValeRow(data as Record<string, unknown>) : null;
    } else {
      vale = valeIdOrData;
    }
    if (!vale) {
      throw new AppError('ERR_VALE_001');
    }
    const config = await this.getConfig();
    if (this.hardware.printVale) await this.hardware.printVale(vale, config);
  }

  async imprimirEtiquetas(items: EtiquetaPrintItem[]): Promise<void> {
    const config = await this.getConfig();
    if (this.hardware.printLabels) await this.hardware.printLabels(items, config);
  }

  async imprimirHtml(html: string): Promise<void> {
    if (this.hardware.printHtml) await this.hardware.printHtml(html);
  }

  async abrirGaveta(): Promise<void> {
    throw new AppError('ERR_PRINT_002');
  }

  async getUpdaterState(): Promise<UpdaterState> {
    return {
      status: 'not-available',
      supported: false,
      currentVersion: 'web',
      message: 'La versión web/celular siempre está actualizada automáticamente al recargar.',
    };
  }

  async checkForUpdates(): Promise<UpdaterState> {
    return this.getUpdaterState();
  }

  async downloadUpdate(): Promise<UpdaterState> {
    return this.getUpdaterState();
  }

  async installUpdateNow(): Promise<void> {
    if (typeof window !== 'undefined') window.location.reload();
  }

  async getLocalState<T>(key: string): Promise<T | null> {
    return idbGetValue<T>(key);
  }

  async saveLocalState<T>(key: string, value: T | null): Promise<void> {
    await idbSetValue(key, value);
  }
}
