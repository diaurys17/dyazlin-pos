import type { SupabaseClient } from '@supabase/supabase-js';
import { isSupportUser, SUPPORT_USER_ID, toAppError, type SyncStatus } from '@yazlin/shared';
import type { SqlitePosStore, SyncQueueRecord } from './sqliteRepo';

export interface SyncLogger {
  error: (scope: string, err: unknown, meta?: unknown) => void;
}

export class SyncEngine {
  private timer: NodeJS.Timeout | null = null;
  private syncing = false;
  private paused = false;
  private lastSyncedAt: string | null = null;
  private lastError: string | null = null;

  constructor(
    private readonly store: SqlitePosStore,
    private readonly supabase: SupabaseClient | null,
    private readonly logger?: SyncLogger
  ) {}

  start(): void {
    if (!this.supabase) return;
    if (!this.paused) {
      this.syncNow().catch(() => {});
    }
    if (!this.timer) {
      this.timer = setInterval(() => {
        if (!this.paused) {
          this.syncNow().catch(() => {});
        }
      }, 15_000);
    }

    // Escuchar usuarios, configuración, pedidos TikTok, productos, ventas, clientas y vales en vivo
    this.supabase
      .channel('pos-realtime-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'usuarios' }, () => {
        if (!this.paused && this.store.getPendingSyncCount() === 0) {
          this.pullConfigAndUsers().catch(() => {});
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tienda_config' }, () => {
        if (!this.paused && this.store.getPendingSyncCount() === 0) {
          this.pullConfigAndUsers().catch(() => {});
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'productos' }, () => {
        if (!this.paused && this.store.getPendingSyncCount() === 0) {
          this.pullProductos().catch(() => {});
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos_tiktok' }, () => {
        if (!this.paused && this.store.getPendingSyncCount() === 0) {
          this.pullPedidos().catch(() => {});
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clientes' }, () => {
        if (!this.paused && this.store.getPendingSyncCount() === 0) {
          this.pullClientes().catch(() => {});
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ventas' }, () => {
        if (!this.paused && this.store.getPendingSyncCount() === 0) {
          this.pullVentas().catch(() => {});
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'devoluciones_vales' }, () => {
        if (!this.paused && this.store.getPendingSyncCount() === 0) {
          this.pullDevoluciones().catch(() => {});
        }
      })
      .subscribe();
  }

  pause(): void {
    this.paused = true;
    this.stop();
  }

  resume(): void {
    this.paused = false;
    if (!this.supabase) return;
    if (!this.timer) {
      this.timer = setInterval(() => {
        if (!this.paused) {
          this.syncNow().catch(() => {});
        }
      }, 15_000);
    }
    this.syncNow().catch(() => {});
  }

  isPaused(): boolean {
    return this.paused;
  }

  isSyncing(): boolean {
    return this.syncing;
  }

  async waitUntilIdle(timeoutMs = 5000): Promise<void> {
    const start = Date.now();
    while (this.syncing && Date.now() - start < timeoutMs) {
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getStatus(): SyncStatus {
    if (this.paused) {
      return {
        online: false,
        pendingCount: 0,
        lastSyncedAt: this.lastSyncedAt,
        lastError: 'Nube pausada (Modo Pruebas Sandbox activo).',
      };
    }
    return {
      online: Boolean(this.supabase) && this.lastError === null,
      pendingCount: this.store.getPendingSyncCount(),
      lastSyncedAt: this.lastSyncedAt,
      lastError: this.lastError,
    };
  }

  async syncNow(): Promise<SyncStatus> {
    if (this.paused) {
      return this.getStatus();
    }
    if (!this.supabase) {
      return {
        online: false,
        pendingCount: this.store.getPendingSyncCount(),
        lastSyncedAt: this.lastSyncedAt,
        lastError: 'Supabase no configurado todavía (modo 100% local).',
      };
    }
    if (this.syncing) return this.getStatus();
    this.syncing = true;

    try {
      const pending = this.store.getPendingSyncItems();
      for (const item of pending) {
        try {
          await this.pushQueueItem(item);
          this.store.markSyncSuccess(item.id);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          // sync_queue.last_error conserva el detalle técnico; la UI recibe el mensaje humano.
          this.store.markSyncFailure(item.id, msg);
          this.logger?.error('SyncEngine:pushQueueItem', err, {
            op_type: item.op_type,
            record_id: item.record_id,
          });
          throw err;
        }
      }

      if (this.store.getPendingSyncCount() === 0) {
        await Promise.all([
          this.pullConfigAndUsers(),
          this.pullClientes(),
          this.pullProductos(),
          this.pullPedidos(),
          this.pullVentas(),
          this.pullDevoluciones(),
        ]);
      }

      this.lastSyncedAt = new Date().toISOString();
      this.lastError = null;
    } catch (err) {
      this.logger?.error('SyncEngine:syncNow', err);
      const appErr = toAppError(err);
      this.lastError =
        appErr.code === 'ERR_GENERIC_000'
          ? 'No pudimos sincronizar con la nube. Se reintentará automáticamente.'
          : appErr.message;
    } finally {
      this.syncing = false;
    }
    return this.getStatus();
  }

  private async pushQueueItem(item: SyncQueueRecord): Promise<void> {
    if (!this.supabase) return;
    const payload = JSON.parse(item.payload_json);

    switch (item.op_type) {
      case 'UPSERT_CONFIG': {
        const { error } = await this.supabase.from('tienda_config').upsert(payload);
        if (error) throw new Error(error.message);
        return;
      }
      case 'UPSERT_USUARIO': {
        const { permisos_json: rawPermisosJson, ...rest } = payload as Record<string, unknown>;
        if (isSupportUser(String(rest.username ?? ''))) {
          return;
        }
        let permisos = rest.permisos ?? null;
        if (!permisos && typeof rawPermisosJson === 'string' && rawPermisosJson.trim()) {
          try {
            permisos = JSON.parse(rawPermisosJson);
          } catch {
            permisos = null;
          }
        }
        const clean = { ...rest, permisos };
        const { error } = await this.supabase.from('usuarios').upsert(clean);
        if (error) throw new Error(error.message);
        return;
      }
      case 'DELETE_USUARIO': {
        const targetId = String((payload as { id?: string }).id ?? item.record_id);
        if (targetId === SUPPORT_USER_ID || targetId === this.store.getSupportUser()?.id) {
          return;
        }
        const { error } = await this.supabase.from('usuarios').delete().eq('id', targetId);
        if (error) {
          if (error.code === '23503' || /foreign key/i.test(error.message)) {
            const { error: errSoft } = await this.supabase
              .from('usuarios')
              .update({ activo: false, updated_at: new Date().toISOString() })
              .eq('id', targetId);
            if (errSoft) throw new Error(errSoft.message);
            return;
          }
          throw new Error(error.message);
        }
        return;
      }
      case 'UPSERT_CATEGORIA': {
        const { error } = await this.supabase.from('categorias').upsert(payload);
        if (error) throw new Error(error.message);
        return;
      }
      case 'UPSERT_PRODUCTO': {
        const { stock_disponible: _drop, categoria_nombre: _drop2, ...clean } = payload;
        const { error } = await this.supabase.from('productos').upsert(clean);
        if (error) throw new Error(error.message);
        return;
      }
      case 'UPSERT_PRODUCTOS_LOTE': {
        const rows = (payload as Array<Record<string, unknown>>).map(
          ({ stock_disponible: _d1, categoria_nombre: _d2, ...rest }) => rest
        );
        const { error } = await this.supabase.from('productos').upsert(rows);
        if (error) throw new Error(error.message);
        return;
      }
      case 'UPSERT_CLIENTE': {
        const { error } = await this.supabase.from('clientes').upsert(payload);
        if (error && /notas/i.test(error.message)) {
          const { notas: _drop, ...fallback } = payload as Record<string, unknown>;
          const retry = await this.supabase.from('clientes').upsert(fallback);
          if (retry.error) throw new Error(retry.error.message);
          return;
        }
        if (error) throw new Error(error.message);
        return;
      }
      case 'UPSERT_TURNO': {
        const { usuario_nombre: _drop, ...clean } = payload;
        const { error } = await this.supabase.from('turnos_caja').upsert(clean);
        if (error) throw new Error(error.message);
        return;
      }
      case 'CREAR_VENTA': {
        // p_strict_stock = false al reenviar ventas hechas offline para no trabar la cola
        const { error } = await this.supabase.rpc('rpc_crear_venta_atomica', {
          ...payload,
          p_strict_stock: false,
        });
        if (error) throw new Error(error.message);
        return;
      }
      case 'ANULAR_VENTA': {
        const { error } = await this.supabase.rpc('rpc_anular_venta_atomica', payload);
        if (error) throw new Error(error.message);
        return;
      }
      case 'CREAR_PEDIDO': {
        const { error } = await this.supabase.rpc('rpc_crear_pedido_tiktok', payload);
        if (error) throw new Error(error.message);
        return;
      }
      case 'ACTUALIZAR_PEDIDO': {
        const { id, ...patch } = payload;
        const { error } = await this.supabase.from('pedidos_tiktok').update(patch).eq('id', id);
        if (error) throw new Error(error.message);
        return;
      }
      case 'CANCELAR_PEDIDO': {
        const { error } = await this.supabase.rpc('rpc_cancelar_pedido_tiktok', payload);
        if (error) throw new Error(error.message);
        return;
      }
      case 'COMPLETAR_PEDIDO': {
        const { error } = await this.supabase.rpc('rpc_completar_pedido_como_venta', payload);
        if (error) throw new Error(error.message);
        return;
      }
      case 'CREAR_DEVOLUCION': {
        const { error } = await this.supabase.from('devoluciones_vales').upsert(payload);
        if (error) throw new Error(error.message);
        return;
      }
      default:
        return;
    }
  }

  private async pullConfigAndUsers(): Promise<void> {
    if (!this.supabase) return;
    const [{ data: cfg }, { data: users }, { data: cats }] = await Promise.all([
      this.supabase.from('tienda_config').select('*').eq('id', 'default').maybeSingle(),
      this.supabase.from('usuarios').select('*'),
      this.supabase.from('categorias').select('*'),
    ]);

    if (cfg) {
      this.store.db
        .prepare(
          `UPDATE tienda_config SET
            nombre_tienda = ?, eslogan = ?, telefono = ?, direccion = ?, rnc = ?,
            modo_fiscal = ?, tasa_itbis = ?, cuadre_caja_obligatorio = ?,
            descuento_max_cajera_pct = ?, pie_ticket = ?, updated_at = ?
           WHERE id = 'default' AND updated_at < ?`
        )
        .run(
          cfg.nombre_tienda,
          cfg.eslogan,
          cfg.telefono,
          cfg.direccion,
          cfg.rnc,
          cfg.modo_fiscal,
          cfg.tasa_itbis,
          cfg.cuadre_caja_obligatorio ? 1 : 0,
          cfg.descuento_max_cajera_pct,
          cfg.pie_ticket,
          cfg.updated_at,
          cfg.updated_at
        );
    }

    if (cats && cats.length > 0) {
      const stmt = this.store.db.prepare(
        `INSERT INTO categorias (id, nombre, prefijo_sku, activo, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           nombre = excluded.nombre, prefijo_sku = excluded.prefijo_sku,
           activo = excluded.activo, updated_at = excluded.updated_at`
      );
      for (const c of cats) {
        stmt.run(c.id, c.nombre, c.prefijo_sku, c.activo ? 1 : 0, c.updated_at);
      }
    }

    if (users && users.length > 0) {
      const stmt = this.store.db.prepare(
        `INSERT INTO usuarios (
           id, nombre, username, pin_caja, rol, activo, telefono, notas,
           permisos_json, es_protegido, ultimo_acceso, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           nombre = excluded.nombre,
           username = excluded.username,
           pin_caja = excluded.pin_caja,
           rol = excluded.rol,
           activo = excluded.activo,
           telefono = excluded.telefono,
           notas = excluded.notas,
           permisos_json = excluded.permisos_json,
           es_protegido = excluded.es_protegido,
           ultimo_acceso = COALESCE(excluded.ultimo_acceso, usuarios.ultimo_acceso),
           updated_at = excluded.updated_at`
      );
      this.store.db.exec('BEGIN IMMEDIATE');
      try {
        for (const u of users) {
          if (isSupportUser(String(u.username ?? ''))) continue;
          const permisosJson = u.permisos ? JSON.stringify(u.permisos) : null;
          stmt.run(
            u.id,
            u.nombre,
            u.username,
            u.pin_caja,
            u.rol,
            u.activo ? 1 : 0,
            u.telefono ?? '',
            u.notas ?? '',
            permisosJson,
            u.es_protegido ? 1 : 0,
            u.ultimo_acceso ?? null,
            u.created_at,
            u.updated_at
          );
        }

        // Reconciliar eliminaciones remotas cuando no hay cambios locales pendientes
        const remoteIds = new Set(users.map((u) => String(u.id)));
        const localUsers = this.store.listUsuarios();
        for (const local of localUsers) {
          if (remoteIds.has(local.id) || local.es_protegido || isSupportUser(local)) continue;
          if (!this.store.hasUsuarioHistory(local.id)) {
            this.store.db
              .prepare(`UPDATE movimientos_inventario SET usuario_id = NULL WHERE usuario_id = ?`)
              .run(local.id);
            this.store.db.prepare(`DELETE FROM usuarios WHERE id = ?`).run(local.id);
          } else if (local.activo) {
            this.store.db
              .prepare(`UPDATE usuarios SET activo = 0 WHERE id = ?`)
              .run(local.id);
          }
        }
        this.store.db.exec('COMMIT');
      } catch {
        this.store.db.exec('ROLLBACK');
      }
    }
  }

  private async pullClientes(): Promise<void> {
    if (!this.supabase) return;
    const { data } = await this.supabase.from('clientes').select('*').limit(500);
    if (!data || data.length === 0) return;

    const stmt = this.store.db.prepare(
      `INSERT INTO clientes (id, nombre, usuario_tiktok, whatsapp, direccion, ciudad_provincia, rnc_cedula, notas, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         nombre = excluded.nombre, usuario_tiktok = excluded.usuario_tiktok,
         whatsapp = excluded.whatsapp, direccion = excluded.direccion,
         ciudad_provincia = excluded.ciudad_provincia, rnc_cedula = excluded.rnc_cedula,
         notas = CASE WHEN ? = 1 THEN excluded.notas ELSE clientes.notas END,
         updated_at = excluded.updated_at
       WHERE excluded.updated_at > clientes.updated_at`
    );
    this.store.db.exec('BEGIN IMMEDIATE');
    try {
      for (const c of data) {
        const hasRemoteNotas = Object.prototype.hasOwnProperty.call(c, 'notas');
        stmt.run(
          c.id,
          c.nombre,
          c.usuario_tiktok ?? '',
          c.whatsapp ?? '',
          c.direccion ?? '',
          c.ciudad_provincia ?? '',
          c.rnc_cedula ?? null,
          typeof c.notas === 'string' ? c.notas : '',
          c.created_at,
          c.updated_at,
          hasRemoteNotas ? 1 : 0
        );
      }
      this.store.db.exec('COMMIT');
    } catch {
      this.store.db.exec('ROLLBACK');
    }
  }

  private async pullProductos(): Promise<void> {
    if (!this.supabase) return;
    const { data } = await this.supabase.from('productos').select('*').limit(1000);
    if (!data || data.length === 0) return;

    const stmt = this.store.db.prepare(
      `INSERT INTO productos (
        id, codigo_barras, nombre, categoria_id, talla, color, es_pieza_unica,
        costo_compra, precio_detalle, precio_mayor, minimo_mayor, stock_total,
        stock_reservado, imagen_url, activo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        codigo_barras = excluded.codigo_barras,
        nombre = excluded.nombre,
        categoria_id = excluded.categoria_id,
        talla = excluded.talla,
        color = excluded.color,
        es_pieza_unica = excluded.es_pieza_unica,
        costo_compra = excluded.costo_compra,
        precio_detalle = excluded.precio_detalle,
        precio_mayor = excluded.precio_mayor,
        minimo_mayor = excluded.minimo_mayor,
        stock_total = excluded.stock_total,
        stock_reservado = excluded.stock_reservado,
        imagen_url = excluded.imagen_url,
        activo = excluded.activo,
        updated_at = excluded.updated_at
      WHERE excluded.updated_at > productos.updated_at`
    );

    this.store.db.exec('BEGIN IMMEDIATE');
    try {
      for (const p of data) {
        stmt.run(
          p.id,
          p.codigo_barras,
          p.nombre,
          p.categoria_id,
          p.talla,
          p.color,
          p.es_pieza_unica ? 1 : 0,
          p.costo_compra,
          p.precio_detalle,
          p.precio_mayor,
          p.minimo_mayor,
          p.stock_total,
          p.stock_reservado,
          p.imagen_url,
          p.activo ? 1 : 0,
          p.created_at,
          p.updated_at
        );
      }
      this.store.db.exec('COMMIT');
    } catch {
      this.store.db.exec('ROLLBACK');
    }
  }

  private async pullPedidos(): Promise<void> {
    if (!this.supabase) return;
    const { data: pedidos } = await this.supabase
      .from('pedidos_tiktok')
      .select('*, clientes(*), pedido_items(*)')
      .order('created_at', { ascending: false })
      .limit(200);
    if (!pedidos || pedidos.length === 0) return;

    this.store.db.exec('BEGIN IMMEDIATE');
    try {
      const cliStmt = this.store.db.prepare(
        `INSERT INTO clientes (id, nombre, usuario_tiktok, whatsapp, direccion, ciudad_provincia, rnc_cedula, notas, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           nombre = excluded.nombre, usuario_tiktok = excluded.usuario_tiktok,
           whatsapp = excluded.whatsapp, direccion = excluded.direccion,
           ciudad_provincia = excluded.ciudad_provincia,
           notas = CASE WHEN ? = 1 THEN excluded.notas ELSE clientes.notas END,
           updated_at = excluded.updated_at`
      );
      const pedStmt = this.store.db.prepare(
        `INSERT INTO pedidos_tiktok (
          id, numero_pedido, cliente_id, creado_por, estado_pago, monto_abonado,
          referencia_pago, estado_envio, tipo_entrega, empresa_envio, costo_envio,
          subtotal_productos, total_pedido, notas, fecha_limite_apartado, venta_id,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          estado_pago = excluded.estado_pago, monto_abonado = excluded.monto_abonado,
          referencia_pago = excluded.referencia_pago, estado_envio = excluded.estado_envio,
          empresa_envio = excluded.empresa_envio, notas = excluded.notas,
          venta_id = excluded.venta_id, updated_at = excluded.updated_at
        WHERE excluded.updated_at >= pedidos_tiktok.updated_at`
      );
      const itemStmt = this.store.db.prepare(
        `INSERT OR IGNORE INTO pedido_items (
          id, pedido_id, producto_id, codigo_snapshot, nombre_snapshot,
          talla_snapshot, cantidad, precio_unitario, subtotal
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const ped of pedidos) {
        const c = ped.clientes as {
          id: string;
          nombre: string;
          usuario_tiktok?: string;
          whatsapp?: string;
          direccion?: string;
          ciudad_provincia?: string;
          rnc_cedula?: string | null;
          notas?: string;
          created_at: string;
          updated_at: string;
        } | null;
        if (c) {
          const hasRemoteNotas = Object.prototype.hasOwnProperty.call(c, 'notas');
          cliStmt.run(
            c.id,
            c.nombre,
            c.usuario_tiktok ?? '',
            c.whatsapp ?? '',
            c.direccion ?? '',
            c.ciudad_provincia ?? '',
            c.rnc_cedula ?? null,
            typeof c.notas === 'string' ? c.notas : '',
            c.created_at,
            c.updated_at,
            hasRemoteNotas ? 1 : 0
          );
        }
        pedStmt.run(
          ped.id,
          ped.numero_pedido,
          ped.cliente_id,
          ped.creado_por,
          ped.estado_pago,
          ped.monto_abonado,
          ped.referencia_pago,
          ped.estado_envio,
          ped.tipo_entrega,
          ped.empresa_envio,
          ped.costo_envio,
          ped.subtotal_productos,
          ped.total_pedido,
          ped.notas,
          ped.fecha_limite_apartado,
          ped.venta_id,
          ped.created_at,
          ped.updated_at
        );
        const pedidoItems = (ped.pedido_items ?? []) as Array<{
          id: string;
          pedido_id: string;
          producto_id: string;
          codigo_snapshot: string;
          nombre_snapshot: string;
          talla_snapshot: string;
          cantidad: number;
          precio_unitario: number;
          subtotal: number;
        }>;
        for (const it of pedidoItems) {
          itemStmt.run(
            it.id,
            it.pedido_id,
            it.producto_id,
            it.codigo_snapshot,
            it.nombre_snapshot,
            it.talla_snapshot,
            it.cantidad,
            it.precio_unitario,
            it.subtotal
          );
        }
      }
      this.store.db.exec('COMMIT');
    } catch {
      this.store.db.exec('ROLLBACK');
    }
  }

  private async pullVentas(): Promise<void> {
    if (!this.supabase) return;
    const { data: ventas } = await this.supabase
      .from('ventas')
      .select('*, venta_items(*)')
      .order('created_at', { ascending: false })
      .limit(200);
    if (!ventas || ventas.length === 0) return;

    this.store.db.exec('BEGIN IMMEDIATE');
    try {
      const ventaStmt = this.store.db.prepare(
        `INSERT INTO ventas (
          id, numero_ticket, canal, cliente_id, usuario_id, turno_caja_id,
          subtotal, descuento_total, itbis_total, costo_envio, total,
          metodo_pago, monto_efectivo, monto_tarjeta, monto_transferencia,
          monto_vale, vale_codigo_usado, referencia_transferencia, cambio_devuelto,
          estado, tipo_comprobante, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET estado = excluded.estado`
      );
      const itemStmt = this.store.db.prepare(
        `INSERT OR IGNORE INTO venta_items (
          id, venta_id, producto_id, codigo_snapshot, nombre_snapshot, talla_snapshot,
          cantidad, tipo_precio, precio_unitario, costo_unitario_snapshot, descuento, subtotal
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const v of ventas) {
        ventaStmt.run(
          v.id,
          v.numero_ticket,
          v.canal,
          v.cliente_id,
          v.usuario_id,
          v.turno_caja_id,
          v.subtotal,
          v.descuento_total,
          v.itbis_total,
          v.costo_envio,
          v.total,
          v.metodo_pago,
          v.monto_efectivo,
          v.monto_tarjeta,
          v.monto_transferencia,
          v.monto_vale,
          v.vale_codigo_usado,
          v.referencia_transferencia,
          v.cambio_devuelto,
          v.estado,
          v.tipo_comprobante ?? 'INT',
          v.created_at
        );
        const items = (v.venta_items ?? []) as Array<{
          id: string;
          venta_id: string;
          producto_id: string;
          codigo_snapshot: string;
          nombre_snapshot: string;
          talla_snapshot: string;
          cantidad: number;
          tipo_precio: string;
          precio_unitario: number;
          costo_unitario_snapshot: number;
          descuento: number;
          subtotal: number;
        }>;
        for (const it of items) {
          itemStmt.run(
            it.id,
            it.venta_id,
            it.producto_id,
            it.codigo_snapshot,
            it.nombre_snapshot,
            it.talla_snapshot,
            it.cantidad,
            it.tipo_precio,
            it.precio_unitario,
            it.costo_unitario_snapshot,
            it.descuento,
            it.subtotal
          );
        }
      }
      this.store.db.exec('COMMIT');
    } catch {
      this.store.db.exec('ROLLBACK');
    }
  }

  private async pullDevoluciones(): Promise<void> {
    if (!this.supabase) return;
    const { data } = await this.supabase.from('devoluciones_vales').select('*').limit(200);
    if (!data || data.length === 0) return;

    const stmt = this.store.db.prepare(
      `INSERT INTO devoluciones_vales (
        id, venta_original_id, autorizado_por_admin_id, cliente_id, tipo,
        monto_credito, saldo_disponible, codigo_vale, motivo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET saldo_disponible = excluded.saldo_disponible`
    );
    this.store.db.exec('BEGIN IMMEDIATE');
    try {
      for (const dv of data) {
        stmt.run(
          dv.id,
          dv.venta_original_id,
          dv.autorizado_por_admin_id,
          dv.cliente_id,
          dv.tipo,
          dv.monto_credito,
          dv.saldo_disponible,
          dv.codigo_vale,
          dv.motivo,
          dv.created_at
        );
      }
      this.store.db.exec('COMMIT');
    } catch {
      this.store.db.exec('ROLLBACK');
    }
  }
}
