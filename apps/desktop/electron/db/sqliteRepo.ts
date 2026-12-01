import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore node:sqlite está integrado en Node 22.5+ / Electron 35+
import { DatabaseSync } from 'node:sqlite';
import {
  AppError,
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
  SUPPORT_DEFAULT_PIN,
  SUPPORT_USER_ID,
  SUPPORT_USERNAME,
  toAppError,
  type AccionPermiso,
  type CanalVenta,
  type Categoria,
  type Cliente,
  type ClienteInput,
  type CrearPedidoInput,
  type CrearVentaInput,
  type DeleteUsuarioResult,
  type DemoDataClearResult,
  type DemoDataSeedResult,
  type DevolucionVale,
  type EstadoEnvioPedido,
  type LoteProductosInput,
  type MetodoPago,
  type PedidoTiktok,
  type PermisosPersonalizados,
  type Producto,
  type ProductoInput,
  type RegistrarDevolucionInput,
  type ResumenReportes,
  type SandboxStatus,
  type SaveUsuarioInput,
  type TiendaConfig,
  type TurnoCaja,
  type Usuario,
  type Venta,
} from '@yazlin/shared';
import { clearDemoStoreData, seedDemoStoreData } from './demoSeed';

export interface SyncQueueRecord {
  id: string;
  op_type:
    | 'UPSERT_CONFIG'
    | 'UPSERT_USUARIO'
    | 'DELETE_USUARIO'
    | 'UPSERT_CATEGORIA'
    | 'UPSERT_PRODUCTO'
    | 'UPSERT_PRODUCTOS_LOTE'
    | 'UPSERT_CLIENTE'
    | 'UPSERT_TURNO'
    | 'CREAR_VENTA'
    | 'ANULAR_VENTA'
    | 'CREAR_PEDIDO'
    | 'ACTUALIZAR_PEDIDO'
    | 'CANCELAR_PEDIDO'
    | 'COMPLETAR_PEDIDO'
    | 'CREAR_DEVOLUCION'
    | 'AJUSTAR_STOCK';
  record_id: string;
  payload_json: string;
  attempts: number;
  last_error: string | null;
  created_at: string;
}

export class SqlitePosStore {
  private readonly primaryDbPath: string;
  private readonly sandboxDbPath: string;
  private _db!: DatabaseSync;
  private sandboxActive = false;

  get db(): DatabaseSync {
    return this._db;
  }

  constructor(dbPath: string, sandboxDbPath?: string) {
    this.primaryDbPath = dbPath;
    this.sandboxDbPath = sandboxDbPath ?? join(dirname(dbPath), 'yazlin-pos-sandbox.sqlite');
    this.openDatabase(this.primaryDbPath);
  }

  private openDatabase(filePath: string): void {
    mkdirSync(dirname(filePath), { recursive: true });
    this._db = new DatabaseSync(filePath);
    this._db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.initSchema();
    this.migrateSchema();
    this.seedDefaults();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tienda_config (
        id TEXT PRIMARY KEY,
        nombre_tienda TEXT NOT NULL,
        eslogan TEXT NOT NULL,
        telefono TEXT NOT NULL,
        direccion TEXT NOT NULL,
        rnc TEXT,
        modo_fiscal TEXT NOT NULL DEFAULT 'INTERNO',
        tasa_itbis REAL NOT NULL DEFAULT 0,
        cuadre_caja_obligatorio INTEGER NOT NULL DEFAULT 1,
        descuento_max_cajera_pct REAL NOT NULL DEFAULT 10,
        impresora_recibos TEXT NOT NULL DEFAULT '',
        impresora_recibos_tipo TEXT NOT NULL DEFAULT 'WINDOWS_RAW',
        impresora_recibos_ip TEXT,
        impresora_etiquetas TEXT NOT NULL DEFAULT '',
        impresora_etiquetas_modo TEXT NOT NULL DEFAULT 'TSPL_RAW',
        abrir_gaveta_automatico INTEGER NOT NULL DEFAULT 1,
        pie_ticket TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS usuarios (
        id TEXT PRIMARY KEY,
        nombre TEXT NOT NULL,
        username TEXT NOT NULL UNIQUE,
        pin_caja TEXT NOT NULL,
        rol TEXT NOT NULL,
        activo INTEGER NOT NULL DEFAULT 1,
        telefono TEXT NOT NULL DEFAULT '',
        notas TEXT NOT NULL DEFAULT '',
        permisos_json TEXT,
        es_protegido INTEGER NOT NULL DEFAULT 0,
        ultimo_acceso TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS categorias (
        id TEXT PRIMARY KEY,
        nombre TEXT NOT NULL UNIQUE,
        prefijo_sku TEXT NOT NULL DEFAULT 'DY',
        activo INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS productos (
        id TEXT PRIMARY KEY,
        codigo_barras TEXT NOT NULL UNIQUE,
        nombre TEXT NOT NULL,
        categoria_id TEXT REFERENCES categorias(id),
        talla TEXT NOT NULL DEFAULT 'Única',
        color TEXT NOT NULL DEFAULT '',
        es_pieza_unica INTEGER NOT NULL DEFAULT 0,
        costo_compra REAL NOT NULL DEFAULT 0,
        precio_detalle REAL NOT NULL DEFAULT 0,
        precio_mayor REAL NOT NULL DEFAULT 0,
        minimo_mayor INTEGER NOT NULL DEFAULT 3,
        stock_total INTEGER NOT NULL DEFAULT 0,
        stock_reservado INTEGER NOT NULL DEFAULT 0,
        imagen_url TEXT,
        activo INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_prod_codigo ON productos(codigo_barras);

      CREATE TABLE IF NOT EXISTS clientes (
        id TEXT PRIMARY KEY,
        nombre TEXT NOT NULL,
        usuario_tiktok TEXT NOT NULL DEFAULT '',
        whatsapp TEXT NOT NULL DEFAULT '',
        direccion TEXT NOT NULL DEFAULT '',
        ciudad_provincia TEXT NOT NULL DEFAULT '',
        rnc_cedula TEXT,
        notas TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS turnos_caja (
        id TEXT PRIMARY KEY,
        usuario_id TEXT NOT NULL,
        fecha_apertura TEXT NOT NULL,
        fondo_inicial REAL NOT NULL DEFAULT 0,
        fecha_cierre TEXT,
        efectivo_esperado REAL NOT NULL DEFAULT 0,
        efectivo_contado REAL,
        tarjeta_esperado REAL NOT NULL DEFAULT 0,
        tarjeta_contado REAL,
        transferencia_esperado REAL NOT NULL DEFAULT 0,
        transferencia_contado REAL,
        diferencia REAL,
        notas_cierre TEXT,
        estado TEXT NOT NULL DEFAULT 'ABIERTO'
      );

      CREATE TABLE IF NOT EXISTS ventas (
        id TEXT PRIMARY KEY,
        numero_ticket TEXT NOT NULL UNIQUE,
        canal TEXT NOT NULL,
        cliente_id TEXT,
        usuario_id TEXT NOT NULL,
        turno_caja_id TEXT,
        subtotal REAL NOT NULL,
        descuento_total REAL NOT NULL,
        itbis_total REAL NOT NULL,
        costo_envio REAL NOT NULL,
        total REAL NOT NULL,
        metodo_pago TEXT NOT NULL,
        monto_efectivo REAL NOT NULL,
        monto_tarjeta REAL NOT NULL,
        monto_transferencia REAL NOT NULL,
        monto_vale REAL NOT NULL,
        vale_codigo_usado TEXT,
        referencia_transferencia TEXT,
        cambio_devuelto REAL NOT NULL,
        estado TEXT NOT NULL,
        tipo_comprobante TEXT NOT NULL DEFAULT 'INT',
        ncf_ecf TEXT,
        dgii_estado TEXT,
        dgii_track_id TEXT,
        dgii_qr_url TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS venta_items (
        id TEXT PRIMARY KEY,
        venta_id TEXT NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
        producto_id TEXT NOT NULL,
        codigo_snapshot TEXT NOT NULL,
        nombre_snapshot TEXT NOT NULL,
        talla_snapshot TEXT NOT NULL,
        cantidad INTEGER NOT NULL,
        tipo_precio TEXT NOT NULL,
        precio_unitario REAL NOT NULL,
        costo_unitario_snapshot REAL NOT NULL,
        descuento REAL NOT NULL,
        subtotal REAL NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pedidos_tiktok (
        id TEXT PRIMARY KEY,
        numero_pedido TEXT NOT NULL UNIQUE,
        cliente_id TEXT NOT NULL,
        creado_por TEXT NOT NULL,
        estado_pago TEXT NOT NULL,
        monto_abonado REAL NOT NULL DEFAULT 0,
        referencia_pago TEXT,
        estado_envio TEXT NOT NULL,
        tipo_entrega TEXT NOT NULL,
        empresa_envio TEXT NOT NULL DEFAULT '',
        costo_envio REAL NOT NULL DEFAULT 0,
        subtotal_productos REAL NOT NULL DEFAULT 0,
        total_pedido REAL NOT NULL DEFAULT 0,
        notas TEXT NOT NULL DEFAULT '',
        fecha_limite_apartado TEXT,
        venta_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pedido_items (
        id TEXT PRIMARY KEY,
        pedido_id TEXT NOT NULL REFERENCES pedidos_tiktok(id) ON DELETE CASCADE,
        producto_id TEXT NOT NULL,
        codigo_snapshot TEXT NOT NULL,
        nombre_snapshot TEXT NOT NULL,
        talla_snapshot TEXT NOT NULL,
        cantidad INTEGER NOT NULL,
        precio_unitario REAL NOT NULL,
        subtotal REAL NOT NULL
      );

      CREATE TABLE IF NOT EXISTS devoluciones_vales (
        id TEXT PRIMARY KEY,
        venta_original_id TEXT NOT NULL,
        autorizado_por_admin_id TEXT NOT NULL,
        cliente_id TEXT,
        tipo TEXT NOT NULL,
        monto_credito REAL NOT NULL,
        saldo_disponible REAL NOT NULL,
        codigo_vale TEXT NOT NULL UNIQUE,
        motivo TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS movimientos_inventario (
        id TEXT PRIMARY KEY,
        producto_id TEXT NOT NULL,
        tipo TEXT NOT NULL,
        cantidad_delta INTEGER NOT NULL,
        motivo TEXT NOT NULL,
        usuario_id TEXT,
        referencia_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sync_queue (
        id TEXT PRIMARY KEY,
        op_type TEXT NOT NULL,
        record_id TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_local_state (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  private migrateSchema(): void {
    const cols = this.db.prepare(`PRAGMA table_info(usuarios)`).all() as Array<{ name: string }>;
    const existingCols = new Set(cols.map((c) => c.name));
    if (!existingCols.has('telefono')) {
      this.db.exec(`ALTER TABLE usuarios ADD COLUMN telefono TEXT NOT NULL DEFAULT '';`);
    }
    if (!existingCols.has('notas')) {
      this.db.exec(`ALTER TABLE usuarios ADD COLUMN notas TEXT NOT NULL DEFAULT '';`);
    }
    if (!existingCols.has('permisos_json')) {
      this.db.exec(`ALTER TABLE usuarios ADD COLUMN permisos_json TEXT;`);
    }
    if (!existingCols.has('es_protegido')) {
      this.db.exec(`ALTER TABLE usuarios ADD COLUMN es_protegido INTEGER NOT NULL DEFAULT 0;`);
    }
    if (!existingCols.has('ultimo_acceso')) {
      this.db.exec(`ALTER TABLE usuarios ADD COLUMN ultimo_acceso TEXT;`);
    }
    // Migración: campo notas para clientas VIP
    const clienteCols = this.db.prepare(`PRAGMA table_info(clientes)`).all() as Array<{ name: string }>;
    const clienteColSet = new Set(clienteCols.map((c) => c.name));
    if (!clienteColSet.has('notas')) {
      try {
        this.db.exec(`ALTER TABLE clientes ADD COLUMN notas TEXT DEFAULT '';`);
      } catch {
        // Ignorar si la columna ya existe
      }
    }
    this.db
      .prepare(
        `UPDATE usuarios SET es_protegido = 1 WHERE id = '11111111-1111-1111-1111-111111111111'`
      )
      .run();
    this.db
      .prepare(
        `UPDATE tienda_config SET pie_ticket = replace(pie_ticket, '\\n', char(10)) WHERE instr(pie_ticket, '\\n') > 0`
      )
      .run();
    this.db
      .prepare(
        `DELETE FROM sync_queue
         WHERE op_type IN ('UPSERT_USUARIO', 'DELETE_USUARIO')
           AND (record_id = ? OR LOWER(payload_json) LIKE '%"username":"soporte"%')`
      )
      .run(SUPPORT_USER_ID);
  }

  private resolveSupportPin(): string {
    const taken = new Set(
      (
        this.db
          .prepare(`SELECT pin_caja FROM usuarios WHERE LOWER(username) <> ?`)
          .all(SUPPORT_USERNAME) as Array<{ pin_caja: string }>
      ).map((r) => String(r.pin_caja ?? '').trim())
    );
    if (!taken.has(SUPPORT_DEFAULT_PIN)) return SUPPORT_DEFAULT_PIN;
    for (const candidate of ['999998', '999997', '999996', '999995', '999994', '888889']) {
      if (!taken.has(candidate)) return candidate;
    }
    let fallback = 999900;
    while (taken.has(String(fallback)) && fallback > 100000) {
      fallback -= 1;
    }
    return String(fallback);
  }

  private ensureSoporteUser(): void {
    const now = new Date().toISOString();
    const existing = this.db
      .prepare(`SELECT * FROM usuarios WHERE LOWER(username) = ? LIMIT 1`)
      .get(SUPPORT_USERNAME) as Record<string, unknown> | undefined;

    if (!existing) {
      const idBusy = this.db
        .prepare(`SELECT id FROM usuarios WHERE id = ?`)
        .get(SUPPORT_USER_ID);
      const id = idBusy ? randomUUID() : SUPPORT_USER_ID;
      const pin = this.resolveSupportPin();
      this.db
        .prepare(
          `INSERT INTO usuarios (
             id, nombre, username, pin_caja, rol, activo, telefono, notas,
             permisos_json, es_protegido, ultimo_acceso, created_at, updated_at
           ) VALUES (?, ?, ?, ?, 'ADMIN', 1, '', ?, NULL, 1, NULL, ?, ?)`
        )
        .run(
          id,
          'Soporte Técnico',
          SUPPORT_USERNAME,
          pin,
          'Cuenta técnica protegida para soporte y sandbox',
          now,
          now
        );
      return;
    }

    this.db
      .prepare(
        `UPDATE usuarios
         SET nombre = 'Soporte Técnico',
             username = ?,
             rol = 'ADMIN',
             activo = 1,
             permisos_json = NULL,
             es_protegido = 1,
             updated_at = ?
         WHERE id = ?
           AND (
             nombre <> 'Soporte Técnico'
             OR username <> ?
             OR rol <> 'ADMIN'
             OR activo <> 1
             OR permisos_json IS NOT NULL
             OR es_protegido <> 1
           )`
      )
      .run(SUPPORT_USERNAME, now, existing.id as string, SUPPORT_USERNAME);
  }

  private seedDefaults(): void {
    const now = new Date().toISOString();
    const cfgRow = this.db.prepare(`SELECT id FROM tienda_config WHERE id = 'default'`).get();
    if (!cfgRow) {
      this.db
        .prepare(
          `INSERT INTO tienda_config (
            id, nombre_tienda, eslogan, telefono, direccion, rnc, modo_fiscal,
            tasa_itbis, cuadre_caja_obligatorio, descuento_max_cajera_pct,
            impresora_recibos, impresora_recibos_tipo, impresora_recibos_ip,
            impresora_etiquetas, impresora_etiquetas_modo, abrir_gaveta_automatico,
            pie_ticket, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          'default',
          "D'YAZLIN VARIEDADES",
          'Moda, Estilo y Variedades',
          '',
          'Santiago de los Caballeros, RD',
          null,
          'INTERNO',
          0,
          1,
          10,
          '',
          'WINDOWS_RAW',
          null,
          '',
          'TSPL_RAW',
          1,
          'Gracias por su compra!\nCambios dentro de 7 dias con etiqueta y ticket.',
          now
        );
    }

    const userCount = this.db.prepare(`SELECT COUNT(*) AS c FROM usuarios`).get() as { c: number };
    if (userCount.c === 0) {
      const insertUser = this.db.prepare(
        `INSERT INTO usuarios (id, nombre, username, pin_caja, rol, activo, telefono, notas, permisos_json, es_protegido, ultimo_acceso, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, '', '', NULL, ?, NULL, ?, ?)`
      );
      insertUser.run(
        '11111111-1111-1111-1111-111111111111',
        'Administradora',
        'duena',
        '1234',
        'ADMIN',
        1,
        now,
        now
      );
      insertUser.run(
        '33333333-3333-3333-3333-333333333333',
        'Cajero',
        'caja1',
        '0001',
        'CAJERA',
        0,
        now,
        now
      );
    }

    const catCount = this.db.prepare(`SELECT COUNT(*) AS c FROM categorias`).get() as { c: number };
    if (catCount.c === 0) {
      const insertCat = this.db.prepare(
        `INSERT INTO categorias (id, nombre, prefijo_sku, activo, updated_at) VALUES (?, ?, ?, 1, ?)`
      );
      insertCat.run('aaaa1111-1111-1111-1111-111111111111', 'Blusas y Tops', 'BLU', now);
      insertCat.run('aaaa2222-2222-2222-2222-222222222222', 'Jeans y Pantalones', 'JEA', now);
      insertCat.run('aaaa3333-3333-3333-3333-333333333333', 'Vestidos', 'VES', now);
      insertCat.run('aaaa4444-4444-4444-4444-444444444444', 'Conjuntos', 'CON', now);
      insertCat.run('aaaa5555-5555-5555-5555-555555555555', 'Carteras y Accesorios', 'ACC', now);
      insertCat.run('aaaa6666-6666-6666-6666-666666666666', 'Ropa Variada / Paca', 'VAR', now);
    }

    this.ensureSoporteUser();
  }

  private enqueueSync(opType: SyncQueueRecord['op_type'], recordId: string, payload: unknown): void {
    this.db
      .prepare(
        `INSERT INTO sync_queue (id, op_type, record_id, payload_json, attempts, last_error, created_at)
         VALUES (?, ?, ?, ?, 0, NULL, ?)`
      )
      .run(randomUUID(), opType, recordId, JSON.stringify(payload), new Date().toISOString());
  }

  private mapConfig(row: Record<string, unknown>): TiendaConfig {
    return {
      ...(row as unknown as TiendaConfig),
      pie_ticket: normalizeMultilineText(String(row.pie_ticket ?? '')),
      cuadre_caja_obligatorio: Boolean(row.cuadre_caja_obligatorio),
      abrir_gaveta_automatico: Boolean(row.abrir_gaveta_automatico),
    };
  }

  private mapProducto(row: Record<string, unknown>): Producto {
    const stockTotal = Number(row.stock_total ?? 0);
    const stockReservado = Number(row.stock_reservado ?? 0);
    return {
      ...(row as unknown as Producto),
      es_pieza_unica: Boolean(row.es_pieza_unica),
      activo: Boolean(row.activo),
      stock_total: stockTotal,
      stock_reservado: stockReservado,
      stock_disponible: Math.max(0, stockTotal - stockReservado),
    };
  }

  private mapUsuario(row: Record<string, unknown>): Usuario {
    let permisos: PermisosPersonalizados | null = null;
    if (typeof row.permisos_json === 'string' && row.permisos_json.trim()) {
      try {
        permisos = JSON.parse(row.permisos_json) as PermisosPersonalizados;
      } catch {
        permisos = null;
      }
    }
    return {
      ...(row as unknown as Usuario),
      activo: Boolean(row.activo),
      telefono: String(row.telefono ?? ''),
      notas: String(row.notas ?? ''),
      permisos,
      es_protegido: Boolean(row.es_protegido),
      ultimo_acceso: (row.ultimo_acceso as string | null) ?? null,
    };
  }

  loginWithPin(username: string, pin: string): Usuario {
    const cleanUsername = username.trim().toLowerCase();
    const cleanPin = pin.trim();
    if (!cleanUsername || !cleanPin) {
      throw new AppError('ERR_USER_001');
    }
    const row = this.db
      .prepare(`SELECT * FROM usuarios WHERE username = ? AND pin_caja = ? AND activo = 1`)
      .get(cleanUsername, cleanPin) as Record<string, unknown> | undefined;
    if (!row) {
      throw new AppError('ERR_USER_001');
    }
    const now = new Date().toISOString();
    this.db.prepare(`UPDATE usuarios SET ultimo_acceso = ? WHERE id = ?`).run(now, row.id as string);
    return this.mapUsuario({ ...row, ultimo_acceso: now });
  }

  listUsuarios(): Usuario[] {
    const rows = this.db
      .prepare(`SELECT * FROM usuarios ORDER BY es_protegido DESC, activo DESC, nombre ASC`)
      .all() as Record<string, unknown>[];
    return rows.map((r) => this.mapUsuario(r));
  }

  saveUsuario(input: SaveUsuarioInput): Usuario {
    const allUsers = this.listUsuarios();
    const now = new Date().toISOString();
    const prepared = prepareUsuarioSave(input, allUsers, now, () => randomUUID());
    const permisosJson = prepared.permisos ? JSON.stringify(prepared.permisos) : null;

    this.db
      .prepare(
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
           updated_at = excluded.updated_at`
      )
      .run(
        prepared.id,
        prepared.nombre,
        prepared.username,
        prepared.pin_caja,
        prepared.rol,
        prepared.activo ? 1 : 0,
        prepared.telefono,
        prepared.notas,
        permisosJson,
        prepared.es_protegido ? 1 : 0,
        prepared.ultimo_acceso,
        prepared.created_at,
        prepared.updated_at
      );

    const saved = this.mapUsuario(
      this.db.prepare(`SELECT * FROM usuarios WHERE id = ?`).get(prepared.id) as Record<
        string,
        unknown
      >
    );
    if (!isSupportUser(saved)) {
      this.enqueueSync('UPSERT_USUARIO', prepared.id, saved);
    }
    return saved;
  }

  hasUsuarioHistory(usuarioId: string): boolean {
    const vCount = (
      this.db.prepare(`SELECT COUNT(*) AS c FROM ventas WHERE usuario_id = ?`).get(usuarioId) as {
        c: number;
      }
    ).c;
    const tCount = (
      this.db
        .prepare(`SELECT COUNT(*) AS c FROM turnos_caja WHERE usuario_id = ?`)
        .get(usuarioId) as { c: number }
    ).c;
    const pCount = (
      this.db
        .prepare(`SELECT COUNT(*) AS c FROM pedidos_tiktok WHERE creado_por = ?`)
        .get(usuarioId) as { c: number }
    ).c;
    const dCount = (
      this.db
        .prepare(`SELECT COUNT(*) AS c FROM devoluciones_vales WHERE autorizado_por_admin_id = ?`)
        .get(usuarioId) as { c: number }
    ).c;
    return vCount + tCount + pCount + dCount > 0;
  }

  deleteUsuario(usuarioId: string, actorId: string): DeleteUsuarioResult {
    const allUsers = this.listUsuarios();
    const target = assertCanDeleteUsuario(
      allUsers.find((u) => u.id === usuarioId),
      actorId,
      allUsers
    );
    const now = new Date().toISOString();

    if (this.hasUsuarioHistory(target.id)) {
      this.db
        .prepare(`UPDATE usuarios SET activo = 0, updated_at = ? WHERE id = ?`)
        .run(now, target.id);
      const updated = this.mapUsuario(
        this.db.prepare(`SELECT * FROM usuarios WHERE id = ?`).get(target.id) as Record<
          string,
          unknown
        >
      );
      this.enqueueSync('UPSERT_USUARIO', target.id, updated);
      return {
        mode: 'DEACTIVATED',
        message: `${target.nombre} tiene ventas, turnos o pedidos en el historial; se suspendió para proteger los recibos y ya no aparece en el login.`,
      };
    }

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(`UPDATE movimientos_inventario SET usuario_id = NULL WHERE usuario_id = ?`)
        .run(target.id);
      this.db.prepare(`DELETE FROM usuarios WHERE id = ?`).run(target.id);
      if (!isSupportUser(target)) {
        this.enqueueSync('DELETE_USUARIO', target.id, { id: target.id });
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw toAppError(err);
    }

    return {
      mode: 'DELETED',
      message: `${target.nombre} fue eliminado permanentemente.`,
    };
  }

  verifyAdminPin(pin: string, accionRequerida?: AccionPermiso): Usuario | null {
    const cleanPin = pin.trim();
    if (!cleanPin) return null;
    const rows = this.db
      .prepare(`SELECT * FROM usuarios WHERE pin_caja = ? AND activo = 1`)
      .all(cleanPin) as Record<string, unknown>[];
    const candidates = rows.map((r) => this.mapUsuario(r));
    const required = accionRequerida ?? 'VER_REPORTES_FINANCIEROS';
    return (
      candidates.find((u) =>
        accionRequerida ? canPerformAction(u, required) : u.rol === 'ADMIN'
      ) ?? null
    );
  }

  getConfig(): TiendaConfig {
    const row = this.db.prepare(`SELECT * FROM tienda_config WHERE id = 'default'`).get() as Record<string, unknown>;
    return this.mapConfig(row);
  }

  updateConfig(patch: Partial<TiendaConfig>): TiendaConfig {
    const curr = this.getConfig();
    const merged: TiendaConfig = {
      ...curr,
      ...patch,
      pie_ticket: normalizeMultilineText(patch.pie_ticket ?? curr.pie_ticket),
      updated_at: new Date().toISOString(),
    };
    this.db
      .prepare(
        `UPDATE tienda_config SET
          nombre_tienda = ?, eslogan = ?, telefono = ?, direccion = ?, rnc = ?,
          modo_fiscal = ?, tasa_itbis = ?, cuadre_caja_obligatorio = ?, descuento_max_cajera_pct = ?,
          impresora_recibos = ?, impresora_recibos_tipo = ?, impresora_recibos_ip = ?,
          impresora_etiquetas = ?, impresora_etiquetas_modo = ?, abrir_gaveta_automatico = ?,
          pie_ticket = ?, updated_at = ?
         WHERE id = 'default'`
      )
      .run(
        merged.nombre_tienda,
        merged.eslogan,
        merged.telefono,
        merged.direccion,
        merged.rnc,
        merged.modo_fiscal,
        merged.tasa_itbis,
        merged.cuadre_caja_obligatorio ? 1 : 0,
        merged.descuento_max_cajera_pct,
        merged.impresora_recibos,
        merged.impresora_recibos_tipo,
        merged.impresora_recibos_ip,
        merged.impresora_etiquetas,
        merged.impresora_etiquetas_modo,
        merged.abrir_gaveta_automatico ? 1 : 0,
        merged.pie_ticket,
        merged.updated_at
      );
    this.enqueueSync('UPSERT_CONFIG', 'default', merged);
    return merged;
  }

  listCategorias(): Categoria[] {
    const rows = this.db
      .prepare(`SELECT * FROM categorias WHERE activo = 1 ORDER BY nombre`)
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({ ...(r as unknown as Categoria), activo: Boolean(r.activo) }));
  }

  saveCategoria(nombre: string, prefijo_sku: string): Categoria {
    const id = randomUUID();
    const now = new Date().toISOString();
    const pref = prefijo_sku.trim().toUpperCase().slice(0, 4) || 'GEN';
    try {
      this.db
        .prepare(`INSERT INTO categorias (id, nombre, prefijo_sku, activo, updated_at) VALUES (?, ?, ?, 1, ?)`)
        .run(id, nombre.trim(), pref, now);
    } catch (err) {
      throw toAppError(err);
    }
    const cat: Categoria = { id, nombre: nombre.trim(), prefijo_sku: pref, activo: true, updated_at: now };
    this.enqueueSync('UPSERT_CATEGORIA', id, cat);
    return cat;
  }

  listProductos(filtros?: { query?: string; categoria_id?: string; solo_disponibles?: boolean }): Producto[] {
    const conditions = ['p.activo = 1'];
    const params: (string | number)[] = [];

    if (filtros?.categoria_id) {
      conditions.push('p.categoria_id = ?');
      params.push(filtros.categoria_id);
    }
    if (filtros?.solo_disponibles) {
      conditions.push('(p.stock_total - p.stock_reservado) > 0');
    }
    if (filtros?.query?.trim()) {
      const like = `%${filtros.query.trim()}%`;
      conditions.push('(p.nombre LIKE ? OR p.codigo_barras LIKE ? OR p.talla LIKE ? OR p.color LIKE ?)');
      params.push(like, like, like, like);
    }

    const sql = `
      SELECT p.*, c.nombre AS categoria_nombre
      FROM productos p
      LEFT JOIN categorias c ON c.id = p.categoria_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY p.created_at DESC
      LIMIT 500
    `;
    const rows = this.db.prepare(sql).all(...params) as Record<string, unknown>[];
    return rows.map((r) => this.mapProducto(r));
  }

  findProductoByBarcode(codigo: string): Producto | null {
    const row = this.db
      .prepare(
        `SELECT p.*, c.nombre AS categoria_nombre
         FROM productos p
         LEFT JOIN categorias c ON c.id = p.categoria_id
         WHERE UPPER(p.codigo_barras) = ? AND p.activo = 1`
      )
      .get(codigo.trim().toUpperCase()) as Record<string, unknown> | undefined;
    return row ? this.mapProducto(row) : null;
  }

  saveProducto(input: ProductoInput): Producto {
    const now = new Date().toISOString();
    const id = input.id ?? randomUUID();
    const codigo = (input.codigo_barras?.trim() || generateCompactBarcode('DY')).toUpperCase();
    const conflict = this.db
      .prepare(`SELECT id, nombre FROM productos WHERE UPPER(codigo_barras) = ? AND id != ?`)
      .get(codigo, id) as { id: string; nombre: string } | undefined;
    if (conflict) {
      throw new AppError('ERR_STOCK_002', {
        message: `El código de barras "${codigo}" ya pertenece a "${conflict.nombre}".`,
      });
    }
    const precioDetalle = roundMoney(input.precio_detalle);
    const precioMayor = roundMoney(input.precio_mayor || precioDetalle);

    this.db
      .prepare(
        `INSERT INTO productos (
          id, codigo_barras, nombre, categoria_id, talla, color, es_pieza_unica,
          costo_compra, precio_detalle, precio_mayor, minimo_mayor, stock_total,
          stock_reservado, imagen_url, activo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 1, ?, ?)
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
          updated_at = excluded.updated_at`
      )
      .run(
        id,
        codigo,
        input.nombre.trim(),
        input.categoria_id ?? null,
        (input.talla ?? 'Única').trim(),
        (input.color ?? '').trim(),
        input.es_pieza_unica ? 1 : 0,
        roundMoney(input.costo_compra),
        precioDetalle,
        precioMayor,
        Math.max(1, input.minimo_mayor ?? 3),
        Math.max(0, Math.floor(input.stock_total)),
        now,
        now
      );

    const saved = this.mapProducto(
      this.db.prepare(`SELECT * FROM productos WHERE id = ?`).get(id) as Record<string, unknown>
    );
    this.enqueueSync('UPSERT_PRODUCTO', id, saved);
    return saved;
  }

  crearLoteProductos(input: LoteProductosInput): Producto[] {
    const now = new Date().toISOString();
    let prefix = 'DY';
    if (input.categoria_id) {
      const cat = this.db
        .prepare(`SELECT prefijo_sku FROM categorias WHERE id = ?`)
        .get(input.categoria_id) as { prefijo_sku?: string } | undefined;
      if (cat?.prefijo_sku) prefix = cat.prefijo_sku;
    }

    const baseSeed = Math.floor(1000 + Math.random() * 8000);
    const created: Producto[] = [];

    const insertStmt = this.db.prepare(
      `INSERT INTO productos (
        id, codigo_barras, nombre, categoria_id, talla, color, es_pieza_unica,
        costo_compra, precio_detalle, precio_mayor, minimo_mayor, stock_total,
        stock_reservado, imagen_url, activo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 1, ?, ?)`
    );

    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (input.modo_lote === 'MISMO_CODIGO') {
        const id = randomUUID();
        const code = generateCompactBarcode(prefix, baseSeed);
        const qty = Math.max(1, Math.floor(input.cantidad_piezas));
        insertStmt.run(
          id,
          code,
          input.nombre_base.trim(),
          input.categoria_id,
          input.talla.trim() || 'Única',
          input.color.trim(),
          0,
          roundMoney(input.costo_compra),
          roundMoney(input.precio_detalle),
          roundMoney(input.precio_mayor || input.precio_detalle),
          Math.max(1, input.minimo_mayor),
          qty,
          now,
          now
        );
        created.push(
          this.mapProducto(
            this.db.prepare(`SELECT * FROM productos WHERE id = ?`).get(id) as Record<string, unknown>
          )
        );
      } else {
        const qty = Math.max(1, Math.min(200, Math.floor(input.cantidad_piezas)));
        for (let i = 0; i < qty; i += 1) {
          const id = randomUUID();
          const code = generateCompactBarcode(prefix, baseSeed + i);
          insertStmt.run(
            id,
            code,
            `${input.nombre_base.trim()} #${i + 1}`,
            input.categoria_id,
            input.talla.trim() || 'Única',
            input.color.trim(),
            1,
            roundMoney(input.costo_compra),
            roundMoney(input.precio_detalle),
            roundMoney(input.precio_mayor || input.precio_detalle),
            Math.max(1, input.minimo_mayor),
            1,
            now,
            now
          );
          created.push(
            this.mapProducto(
              this.db.prepare(`SELECT * FROM productos WHERE id = ?`).get(id) as Record<string, unknown>
            )
          );
        }
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw toAppError(err);
    }

    this.enqueueSync('UPSERT_PRODUCTOS_LOTE', created[0]?.id ?? randomUUID(), created);
    return created;
  }

  ajustarStock(productoId: string, delta: number, motivo: string, usuarioId: string): Producto {
    const now = new Date().toISOString();
    const row = this.db.prepare(`SELECT * FROM productos WHERE id = ?`).get(productoId) as
      | Record<string, unknown>
      | undefined;
    if (!row) throw new AppError('ERR_STOCK_003');
    const nuevoTotal = Math.max(0, Number(row.stock_total) + delta);

    this.db
      .prepare(`UPDATE productos SET stock_total = ?, updated_at = ? WHERE id = ?`)
      .run(nuevoTotal, now, productoId);
    this.db
      .prepare(
        `INSERT INTO movimientos_inventario (id, producto_id, tipo, cantidad_delta, motivo, usuario_id, created_at)
         VALUES (?, ?, 'AJUSTE_ADMIN', ?, ?, ?, ?)`
      )
      .run(randomUUID(), productoId, delta, motivo, usuarioId, now);

    const updated = this.mapProducto(
      this.db.prepare(`SELECT * FROM productos WHERE id = ?`).get(productoId) as Record<string, unknown>
    );
    this.enqueueSync('UPSERT_PRODUCTO', productoId, updated);
    return updated;
  }

  private mapCliente(row: Record<string, unknown>): Cliente {
    return {
      ...(row as unknown as Cliente),
      notas: typeof row.notas === 'string' ? row.notas : '',
    };
  }

  listClientes(query?: string): Cliente[] {
    if (query?.trim()) {
      const t = `%${query.trim()}%`;
      const rows = this.db
        .prepare(
          `SELECT * FROM clientes
           WHERE nombre LIKE ? OR usuario_tiktok LIKE ? OR whatsapp LIKE ? OR notas LIKE ?
           ORDER BY nombre LIMIT 200`
        )
        .all(t, t, t, t) as Array<Record<string, unknown>>;
      return rows.map((r) => this.mapCliente(r));
    }
    const rows = this.db
      .prepare(`SELECT * FROM clientes ORDER BY nombre LIMIT 200`)
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapCliente(r));
  }

  saveCliente(input: ClienteInput): Cliente {
    const now = new Date().toISOString();
    const id = input.id ?? randomUUID();
    const hasNotas = input.notas !== undefined;
    this.db
      .prepare(
        `INSERT INTO clientes (id, nombre, usuario_tiktok, whatsapp, direccion, ciudad_provincia, rnc_cedula, notas, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           nombre = excluded.nombre,
           usuario_tiktok = excluded.usuario_tiktok,
           whatsapp = excluded.whatsapp,
           direccion = excluded.direccion,
           ciudad_provincia = excluded.ciudad_provincia,
           rnc_cedula = excluded.rnc_cedula,
           notas = CASE WHEN ? = 1 THEN excluded.notas ELSE clientes.notas END,
           updated_at = excluded.updated_at`
      )
      .run(
        id,
        input.nombre.trim(),
        (input.usuario_tiktok ?? '').trim(),
        (input.whatsapp ?? '').trim(),
        (input.direccion ?? '').trim(),
        (input.ciudad_provincia ?? '').trim(),
        input.rnc_cedula?.trim() || null,
        (input.notas ?? '').trim(),
        now,
        now,
        hasNotas ? 1 : 0
      );

    const saved = this.mapCliente(
      this.db.prepare(`SELECT * FROM clientes WHERE id = ?`).get(id) as Record<string, unknown>
    );
    this.enqueueSync('UPSERT_CLIENTE', id, saved);
    return saved;
  }

  getTurnoActivo(usuarioId?: string): TurnoCaja | null {
    const sql = usuarioId
      ? `SELECT t.*, u.nombre AS usuario_nombre FROM turnos_caja t LEFT JOIN usuarios u ON u.id = t.usuario_id WHERE t.estado = 'ABIERTO' AND t.usuario_id = ? ORDER BY t.fecha_apertura DESC LIMIT 1`
      : `SELECT t.*, u.nombre AS usuario_nombre FROM turnos_caja t LEFT JOIN usuarios u ON u.id = t.usuario_id WHERE t.estado = 'ABIERTO' ORDER BY t.fecha_apertura DESC LIMIT 1`;
    const row = usuarioId ? this.db.prepare(sql).get(usuarioId) : this.db.prepare(sql).get();
    return (row as unknown as TurnoCaja) ?? null;
  }

  abrirTurno(usuarioId: string, fondoInicial: number): TurnoCaja {
    const id = randomUUID();
    const now = new Date().toISOString();
    const fondo = roundMoney(fondoInicial);
    this.db
      .prepare(
        `INSERT INTO turnos_caja (id, usuario_id, fecha_apertura, fondo_inicial, efectivo_esperado, tarjeta_esperado, transferencia_esperado, estado)
         VALUES (?, ?, ?, ?, 0, 0, 0, 'ABIERTO')`
      )
      .run(id, usuarioId, now, fondo);

    const turno = this.db.prepare(`SELECT * FROM turnos_caja WHERE id = ?`).get(id) as unknown as TurnoCaja;
    this.enqueueSync('UPSERT_TURNO', id, turno);
    return turno;
  }

  cerrarTurno(
    turnoId: string,
    conteo: {
      efectivo_contado: number;
      tarjeta_contado: number;
      transferencia_contado: number;
      notas_cierre?: string;
    }
  ): TurnoCaja {
    const turno = this.db.prepare(`SELECT * FROM turnos_caja WHERE id = ?`).get(turnoId) as unknown as
      | TurnoCaja
      | undefined;
    if (!turno) throw new AppError('ERR_CAJA_001');

    const variance = calculateCuadreVariance(turno, conteo);
    const now = new Date().toISOString();

    this.db
      .prepare(
        `UPDATE turnos_caja SET
          fecha_cierre = ?, efectivo_contado = ?, tarjeta_contado = ?,
          transferencia_contado = ?, diferencia = ?, notas_cierre = ?, estado = 'CERRADO'
         WHERE id = ?`
      )
      .run(
        now,
        roundMoney(conteo.efectivo_contado),
        roundMoney(conteo.tarjeta_contado),
        roundMoney(conteo.transferencia_contado),
        variance.diferencia_total,
        conteo.notas_cierre ?? null,
        turnoId
      );

    const closed = this.db
      .prepare(
        `SELECT t.*, u.nombre AS usuario_nombre FROM turnos_caja t LEFT JOIN usuarios u ON u.id = t.usuario_id WHERE t.id = ?`
      )
      .get(turnoId) as unknown as TurnoCaja;
    this.enqueueSync('UPSERT_TURNO', turnoId, closed);
    return closed;
  }

  crearVenta(input: CrearVentaInput): Venta {
    const config = this.getConfig();
    const summary = calculateCartTotals(input.items, {
      descuentoGlobal: input.descuento_global,
      costoEnvio: input.costo_envio,
      modoFiscal: config.modo_fiscal,
      tasaItbis: config.tasa_itbis,
    });

    const ventaId = randomUUID();
    const numeroTicket = generateUniqueFolio('T');
    const now = new Date().toISOString();

    const montoEfectivo =
      input.metodo_pago === 'EFECTIVO' ? summary.total : roundMoney(input.monto_efectivo ?? 0);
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
      created_at: now,
    };

    const itemsPayload = summary.items.map((item) => ({
      id: randomUUID(),
      venta_id: ventaId,
      ...item,
    }));

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO ventas (
            id, numero_ticket, canal, cliente_id, usuario_id, turno_caja_id,
            subtotal, descuento_total, itbis_total, costo_envio, total,
            metodo_pago, monto_efectivo, monto_tarjeta, monto_transferencia,
            monto_vale, vale_codigo_usado, referencia_transferencia, cambio_devuelto,
            estado, tipo_comprobante, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETADA', ?, ?)`
        )
        .run(
          ventaPayload.id,
          ventaPayload.numero_ticket,
          ventaPayload.canal,
          ventaPayload.cliente_id,
          ventaPayload.usuario_id,
          ventaPayload.turno_caja_id,
          ventaPayload.subtotal,
          ventaPayload.descuento_total,
          ventaPayload.itbis_total,
          ventaPayload.costo_envio,
          ventaPayload.total,
          ventaPayload.metodo_pago,
          ventaPayload.monto_efectivo,
          ventaPayload.monto_tarjeta,
          ventaPayload.monto_transferencia,
          ventaPayload.monto_vale,
          ventaPayload.vale_codigo_usado,
          ventaPayload.referencia_transferencia,
          ventaPayload.cambio_devuelto,
          ventaPayload.tipo_comprobante,
          ventaPayload.created_at
        );

      const insItem = this.db.prepare(
        `INSERT INTO venta_items (
          id, venta_id, producto_id, codigo_snapshot, nombre_snapshot, talla_snapshot,
          cantidad, tipo_precio, precio_unitario, costo_unitario_snapshot, descuento, subtotal
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const getProd = this.db.prepare(
        `SELECT nombre, stock_total, stock_reservado FROM productos WHERE id = ?`
      );
      const updProd = this.db.prepare(
        `UPDATE productos SET stock_total = MAX(0, stock_total - ?), updated_at = ? WHERE id = ?`
      );
      const insMov = this.db.prepare(
        `INSERT INTO movimientos_inventario (id, producto_id, tipo, cantidad_delta, motivo, usuario_id, referencia_id, created_at)
         VALUES (?, ?, 'VENTA_TIENDA', ?, ?, ?, ?, ?)`
      );

      for (const item of itemsPayload) {
        const prod = getProd.get(item.producto_id) as
          | { nombre: string; stock_total: number; stock_reservado: number }
          | undefined;
        if (!prod) {
          throw new AppError('ERR_STOCK_003', {
            message: `No encontramos la prenda "${item.nombre_snapshot}" en inventario.`,
          });
        }
        const disp = Math.max(0, prod.stock_total - prod.stock_reservado);
        if (disp < item.cantidad) {
          throw new AppError('ERR_STOCK_001', {
            message: `Stock disponible insuficiente para "${prod.nombre}" (disponible: ${disp}, pedido: ${item.cantidad}).`,
          });
        }
        insItem.run(
          item.id,
          item.venta_id,
          item.producto_id,
          item.codigo_snapshot,
          item.nombre_snapshot,
          item.talla_snapshot,
          item.cantidad,
          item.tipo_precio,
          item.precio_unitario,
          item.costo_unitario_snapshot,
          item.descuento,
          item.subtotal
        );
        updProd.run(item.cantidad, now, item.producto_id);
        insMov.run(
          randomUUID(),
          item.producto_id,
          -item.cantidad,
          `Ticket ${numeroTicket}`,
          input.usuario_id,
          ventaId,
          now
        );
      }

      if (input.turno_caja_id) {
        this.db
          .prepare(
            `UPDATE turnos_caja SET
              efectivo_esperado = efectivo_esperado + ?,
              tarjeta_esperado = tarjeta_esperado + ?,
              transferencia_esperado = transferencia_esperado + ?
             WHERE id = ? AND estado = 'ABIERTO'`
          )
          .run(montoEfectivo, montoTarjeta, montoTransferencia, input.turno_caja_id);
      }

      if (input.vale_codigo_usado && montoVale > 0) {
        this.db
          .prepare(
            `UPDATE devoluciones_vales SET saldo_disponible = MAX(0, saldo_disponible - ?) WHERE codigo_vale = ?`
          )
          .run(montoVale, input.vale_codigo_usado);
      }

      // Si el cobro proviene de caja física, limpiar el carrito activo del borrador
      // dentro de la misma transacción atómica (conservando ventas en espera F8).
      if (input.canal === 'TIENDA_FISICA') {
        const draftRow = this.db
          .prepare(`SELECT value_json FROM app_local_state WHERE key = 'pos_draft_state'`)
          .get() as { value_json?: string } | undefined;
        if (draftRow?.value_json) {
          try {
            const parsed = JSON.parse(draftRow.value_json) as Record<string, unknown>;
            const nextDraft = {
              ...parsed,
              cart: [],
              descuentoValor: 0,
              descuentoModo: 'RD',
              clienteId: '',
              ownerUserId: null,
              updatedAt: now,
            };
            this.db
              .prepare(
                `UPDATE app_local_state SET value_json = ?, updated_at = ? WHERE key = 'pos_draft_state'`
              )
              .run(JSON.stringify(nextDraft), now);
          } catch {
            this.db.prepare(`DELETE FROM app_local_state WHERE key = 'pos_draft_state'`).run();
          }
        }
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw toAppError(err);
    }

    this.enqueueSync('CREAR_VENTA', ventaId, { p_venta: ventaPayload, p_items: itemsPayload });
    return {
      ...ventaPayload,
      ncf_ecf: null,
      dgii_estado: null,
      dgii_track_id: null,
      dgii_qr_url: null,
      items: itemsPayload,
    } as Venta;
  }

  listVentas(filtros?: { fecha_desde?: string; fecha_hasta?: string; canal?: CanalVenta }): Venta[] {
    const conds = ['1=1'];
    const params: string[] = [];
    if (filtros?.canal) {
      conds.push('v.canal = ?');
      params.push(filtros.canal);
    }
    if (filtros?.fecha_desde) {
      conds.push('v.created_at >= ?');
      params.push(filtros.fecha_desde);
    }
    if (filtros?.fecha_hasta) {
      conds.push('v.created_at <= ?');
      params.push(filtros.fecha_hasta);
    }

    const rows = this.db
      .prepare(
        `SELECT v.*, c.nombre AS cliente_nombre, u.nombre AS usuario_nombre
         FROM ventas v
         LEFT JOIN clientes c ON c.id = v.cliente_id
         LEFT JOIN usuarios u ON u.id = v.usuario_id
         WHERE ${conds.join(' AND ')}
         ORDER BY v.created_at DESC LIMIT 200`
      )
      .all(...params) as Record<string, unknown>[];

    const getItems = this.db.prepare(`SELECT * FROM venta_items WHERE venta_id = ?`);
    return rows.map((r) => ({
      ...(r as unknown as Venta),
      items: getItems.all(r.id as string) as unknown as Venta['items'],
    }));
  }

  getVentaByTicket(numeroTicket: string): Venta | null {
    const row = this.db
      .prepare(
        `SELECT v.*, c.nombre AS cliente_nombre, u.nombre AS usuario_nombre
         FROM ventas v
         LEFT JOIN clientes c ON c.id = v.cliente_id
         LEFT JOIN usuarios u ON u.id = v.usuario_id
         WHERE UPPER(v.numero_ticket) = ?`
      )
      .get(numeroTicket.trim().toUpperCase()) as Record<string, unknown> | undefined;
    if (!row) return null;
    const items = this.db
      .prepare(`SELECT * FROM venta_items WHERE venta_id = ?`)
      .all(row.id as string) as unknown as Venta['items'];
    return { ...(row as unknown as Venta), items };
  }

  anularVenta(ventaId: string, adminId: string, motivo: string): Venta {
    const now = new Date().toISOString();
    const venta = this.db.prepare(`SELECT * FROM ventas WHERE id = ?`).get(ventaId) as unknown as
      | Venta
      | undefined;
    if (!venta || venta.estado === 'ANULADA') {
      throw new AppError('ERR_TICKET_002', {
        message: 'Esta venta ya fue anulada o no existe.',
      });
    }

    const items = this.db
      .prepare(`SELECT * FROM venta_items WHERE venta_id = ?`)
      .all(ventaId) as Array<{ producto_id: string; cantidad: number }>;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare(`UPDATE ventas SET estado = 'ANULADA' WHERE id = ?`).run(ventaId);
      for (const item of items) {
        this.db
          .prepare(`UPDATE productos SET stock_total = stock_total + ?, updated_at = ? WHERE id = ?`)
          .run(item.cantidad, now, item.producto_id);
        this.db
          .prepare(
            `INSERT INTO movimientos_inventario (id, producto_id, tipo, cantidad_delta, motivo, usuario_id, referencia_id, created_at)
             VALUES (?, ?, 'ANULACION_VENTA', ?, ?, ?, ?, ?)`
          )
          .run(randomUUID(), item.producto_id, item.cantidad, motivo, adminId, ventaId, now);
      }

      if (venta.turno_caja_id) {
        this.db
          .prepare(
            `UPDATE turnos_caja SET
              efectivo_esperado = MAX(0, efectivo_esperado - ?),
              tarjeta_esperado = MAX(0, tarjeta_esperado - ?),
              transferencia_esperado = MAX(0, transferencia_esperado - ?)
             WHERE id = ? AND estado = 'ABIERTO'`
          )
          .run(
            venta.monto_efectivo,
            venta.monto_tarjeta,
            venta.monto_transferencia,
            venta.turno_caja_id
          );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw toAppError(err);
    }

    this.enqueueSync('ANULAR_VENTA', ventaId, { p_venta_id: ventaId, p_admin_id: adminId, p_motivo: motivo });
    return { ...venta, estado: 'ANULADA' };
  }

  registrarDevolucion(input: RegistrarDevolucionInput): DevolucionVale {
    const ventaRow = this.db.prepare(`SELECT * FROM ventas WHERE id = ?`).get(input.venta_original_id) as
      | Record<string, unknown>
      | undefined;
    if (!ventaRow) {
      throw new AppError('ERR_TICKET_001');
    }
    if (ventaRow.estado === 'ANULADA') {
      throw new AppError('ERR_TICKET_002', {
        message: 'No se puede devolver una prenda de una venta anulada.',
      });
    }

    const item = this.db
      .prepare(`SELECT * FROM venta_items WHERE venta_id = ? AND producto_id = ?`)
      .get(input.venta_original_id, input.producto_id) as
      | { precio_unitario: number; cantidad: number; nombre_snapshot: string; talla_snapshot: string }
      | undefined;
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

    const now = new Date().toISOString();
    const montoCredito = roundMoney(item.precio_unitario * input.cantidad);
    const dbVale = {
      id: randomUUID(),
      venta_original_id: input.venta_original_id,
      autorizado_por_admin_id: input.autorizado_por_admin_id,
      cliente_id: (ventaRow.cliente_id as string | null) ?? null,
      tipo: input.tipo,
      monto_credito: montoCredito,
      saldo_disponible: input.tipo === 'SALDO_A_FAVOR' ? montoCredito : 0,
      codigo_vale: generateVoucherCode(),
      motivo: input.motivo,
      created_at: now,
    };

    this.db
      .prepare(
        `INSERT INTO devoluciones_vales (id, venta_original_id, autorizado_por_admin_id, cliente_id, tipo, monto_credito, saldo_disponible, codigo_vale, motivo, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        dbVale.id,
        dbVale.venta_original_id,
        dbVale.autorizado_por_admin_id,
        dbVale.cliente_id,
        dbVale.tipo,
        dbVale.monto_credito,
        dbVale.saldo_disponible,
        dbVale.codigo_vale,
        dbVale.motivo,
        dbVale.created_at
      );

    this.ajustarStock(
      input.producto_id,
      input.cantidad,
      `Devolución ${dbVale.codigo_vale}: ${input.motivo}`,
      input.autorizado_por_admin_id
    );
    this.enqueueSync('CREAR_DEVOLUCION', dbVale.id, dbVale);

    const cliRow = dbVale.cliente_id
      ? (this.db.prepare(`SELECT nombre FROM clientes WHERE id = ?`).get(dbVale.cliente_id) as
          | { nombre: string }
          | undefined)
      : undefined;
    const authRow = this.db
      .prepare(`SELECT nombre FROM usuarios WHERE id = ?`)
      .get(dbVale.autorizado_por_admin_id) as { nombre: string } | undefined;

    return {
      ...dbVale,
      numero_ticket_origen: String(ventaRow.numero_ticket ?? ''),
      prenda_devuelta: `${input.cantidad}x ${item.nombre_snapshot} (${item.talla_snapshot})`,
      cliente_nombre: cliRow?.nombre,
      autorizado_por_nombre: authRow?.nombre,
    };
  }

  private getValeSelectSql(whereClause: string): string {
    return `
      SELECT
        d.*,
        v.numero_ticket AS numero_ticket_origen,
        c.nombre AS cliente_nombre,
        u.nombre AS autorizado_por_nombre,
        COALESCE(
          (
            SELECT CAST(ABS(m.cantidad_delta) AS TEXT) || 'x ' || p.nombre || ' (' || p.talla || ')'
            FROM movimientos_inventario m
            JOIN productos p ON p.id = m.producto_id
            WHERE m.motivo LIKE ('Devolución ' || d.codigo_vale || ':%')
            ORDER BY m.created_at DESC
            LIMIT 1
          ),
          (
            SELECT CASE
              WHEN COUNT(*) = 1 THEN MAX(vi.nombre_snapshot || ' (' || vi.talla_snapshot || ')')
              ELSE NULL
            END
            FROM venta_items vi
            WHERE vi.venta_id = d.venta_original_id
          ),
          ''
        ) AS prenda_devuelta
      FROM devoluciones_vales d
      LEFT JOIN ventas v ON v.id = d.venta_original_id
      LEFT JOIN clientes c ON c.id = d.cliente_id
      LEFT JOIN usuarios u ON u.id = d.autorizado_por_admin_id
      WHERE ${whereClause}
    `;
  }

  private mapVale(row: Record<string, unknown>): DevolucionVale {
    return {
      ...(row as unknown as DevolucionVale),
      numero_ticket_origen: (row.numero_ticket_origen as string | null) ?? undefined,
      prenda_devuelta: (row.prenda_devuelta as string | null)?.trim() || undefined,
      cliente_nombre: (row.cliente_nombre as string | null) ?? undefined,
      autorizado_por_nombre: (row.autorizado_por_nombre as string | null) ?? undefined,
    };
  }

  buscarVale(codigoVale: string): DevolucionVale | null {
    const row = this.db
      .prepare(this.getValeSelectSql(`UPPER(d.codigo_vale) = ? AND d.saldo_disponible > 0`))
      .get(codigoVale.trim().toUpperCase()) as Record<string, unknown> | undefined;
    return row ? this.mapVale(row) : null;
  }

  getValeByIdOrCode(valeIdOrCode: string): DevolucionVale | null {
    const raw = valeIdOrCode.trim();
    if (!raw) return null;
    const row = this.db
      .prepare(this.getValeSelectSql(`d.id = ? OR UPPER(d.codigo_vale) = ?`))
      .get(raw, raw.toUpperCase()) as Record<string, unknown> | undefined;
    return row ? this.mapVale(row) : null;
  }

  listValesActivos(query?: string): DevolucionVale[] {
    if (query?.trim()) {
      const t = `%${query.trim()}%`;
      const rows = this.db
        .prepare(
          `${this.getValeSelectSql(
            `d.tipo = 'SALDO_A_FAVOR' AND d.saldo_disponible > 0
             AND (UPPER(d.codigo_vale) LIKE UPPER(?) OR COALESCE(v.numero_ticket, '') LIKE ? OR COALESCE(c.nombre, '') LIKE ? OR d.motivo LIKE ?)`
          )} ORDER BY d.created_at DESC LIMIT 100`
        )
        .all(t, t, t, t) as Array<Record<string, unknown>>;
      return rows.map((r) => this.mapVale(r));
    }

    const rows = this.db
      .prepare(
        `${this.getValeSelectSql(
          `d.tipo = 'SALDO_A_FAVOR' AND d.saldo_disponible > 0`
        )} ORDER BY d.created_at DESC LIMIT 100`
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapVale(r));
  }

  listPedidos(estadoEnvio?: EstadoEnvioPedido): PedidoTiktok[] {
    const rows = estadoEnvio
      ? (this.db
          .prepare(`SELECT * FROM pedidos_tiktok WHERE estado_envio = ? ORDER BY created_at DESC LIMIT 200`)
          .all(estadoEnvio) as Record<string, unknown>[])
      : (this.db
          .prepare(`SELECT * FROM pedidos_tiktok ORDER BY created_at DESC LIMIT 200`)
          .all() as Record<string, unknown>[]);

    const getCli = this.db.prepare(`SELECT * FROM clientes WHERE id = ?`);
    const getItems = this.db.prepare(`SELECT * FROM pedido_items WHERE pedido_id = ?`);

    return rows.map((r) => {
      const cliRow = getCli.get(r.cliente_id as string) as Record<string, unknown> | undefined;
      return {
        ...(r as unknown as PedidoTiktok),
        cliente: cliRow ? this.mapCliente(cliRow) : (undefined as unknown as Cliente),
        items: getItems.all(r.id as string) as unknown as PedidoTiktok['items'],
      };
    });
  }

  crearPedido(input: CrearPedidoInput): PedidoTiktok {
    const cliente = this.saveCliente(input.cliente);
    const summary = calculateCartTotals(input.items, { costoEnvio: input.costo_envio });
    const pedidoId = randomUUID();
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
      estado_envio: 'APARTADO' as const,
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
      id: randomUUID(),
      pedido_id: pedidoId,
      producto_id: i.producto_id,
      codigo_snapshot: i.codigo_snapshot,
      nombre_snapshot: i.nombre_snapshot,
      talla_snapshot: i.talla_snapshot,
      cantidad: i.cantidad,
      precio_unitario: i.precio_unitario,
      subtotal: i.subtotal,
    }));

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO pedidos_tiktok (
            id, numero_pedido, cliente_id, creado_por, estado_pago, monto_abonado,
            referencia_pago, estado_envio, tipo_entrega, empresa_envio, costo_envio,
            subtotal_productos, total_pedido, notas, fecha_limite_apartado, venta_id,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
        )
        .run(
          pedidoPayload.id,
          pedidoPayload.numero_pedido,
          pedidoPayload.cliente_id,
          pedidoPayload.creado_por,
          pedidoPayload.estado_pago,
          pedidoPayload.monto_abonado,
          pedidoPayload.referencia_pago,
          pedidoPayload.estado_envio,
          pedidoPayload.tipo_entrega,
          pedidoPayload.empresa_envio,
          pedidoPayload.costo_envio,
          pedidoPayload.subtotal_productos,
          pedidoPayload.total_pedido,
          pedidoPayload.notas,
          pedidoPayload.fecha_limite_apartado,
          now,
          now
        );

      for (const item of itemsPayload) {
        const prod = this.db
          .prepare(`SELECT stock_total, stock_reservado, nombre FROM productos WHERE id = ?`)
          .get(item.producto_id) as { stock_total: number; stock_reservado: number; nombre: string };
        const disp = Math.max(0, prod.stock_total - prod.stock_reservado);
        if (disp < item.cantidad) {
          throw new AppError('ERR_STOCK_001', {
            message: `Stock disponible insuficiente para "${prod.nombre}" (disponible: ${disp}).`,
          });
        }

        this.db
          .prepare(`UPDATE productos SET stock_reservado = stock_reservado + ?, updated_at = ? WHERE id = ?`)
          .run(item.cantidad, now, item.producto_id);

        this.db
          .prepare(
            `INSERT INTO pedido_items (id, pedido_id, producto_id, codigo_snapshot, nombre_snapshot, talla_snapshot, cantidad, precio_unitario, subtotal)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            item.id,
            item.pedido_id,
            item.producto_id,
            item.codigo_snapshot,
            item.nombre_snapshot,
            item.talla_snapshot,
            item.cantidad,
            item.precio_unitario,
            item.subtotal
          );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw toAppError(err);
    }

    this.enqueueSync('CREAR_PEDIDO', pedidoId, { p_pedido: pedidoPayload, p_items: itemsPayload });
    return { ...pedidoPayload, cliente, items: itemsPayload };
  }

  actualizarPedido(
    pedidoId: string,
    patch: {
      estado_pago?: 'PENDIENTE' | 'ABONADO' | 'PAGADO';
      monto_abonado?: number;
      referencia_pago?: string;
      estado_envio?: EstadoEnvioPedido;
      empresa_envio?: string;
      notas?: string;
    }
  ): PedidoTiktok {
    const now = new Date().toISOString();
    const fields: string[] = ['updated_at = ?'];
    const values: (string | number | null)[] = [now];

    for (const [k, v] of Object.entries(patch)) {
      if (v !== undefined) {
        fields.push(`${k} = ?`);
        values.push(v);
      }
    }
    values.push(pedidoId);

    this.db.prepare(`UPDATE pedidos_tiktok SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    this.enqueueSync('ACTUALIZAR_PEDIDO', pedidoId, { id: pedidoId, ...patch, updated_at: now });
    const found = this.listPedidos().find((p) => p.id === pedidoId);
    if (!found) throw new AppError('ERR_TICKET_004');
    return found;
  }

  cancelarPedido(pedidoId: string, usuarioId: string): PedidoTiktok {
    const now = new Date().toISOString();
    const ped = this.db.prepare(`SELECT * FROM pedidos_tiktok WHERE id = ?`).get(pedidoId) as unknown as
      | PedidoTiktok
      | undefined;
    if (!ped || ped.estado_envio === 'CANCELADO' || ped.venta_id) {
      throw new AppError('ERR_TICKET_005');
    }

    const items = this.db
      .prepare(`SELECT * FROM pedido_items WHERE pedido_id = ?`)
      .all(pedidoId) as Array<{ producto_id: string; cantidad: number }>;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(`UPDATE pedidos_tiktok SET estado_envio = 'CANCELADO', updated_at = ? WHERE id = ?`)
        .run(now, pedidoId);

      for (const item of items) {
        this.db
          .prepare(
            `UPDATE productos SET stock_reservado = MAX(0, stock_reservado - ?), updated_at = ? WHERE id = ?`
          )
          .run(item.cantidad, now, item.producto_id);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw toAppError(err);
    }

    this.enqueueSync('CANCELAR_PEDIDO', pedidoId, { p_pedido_id: pedidoId, p_usuario_id: usuarioId });
    const found = this.listPedidos().find((p) => p.id === pedidoId);
    if (!found) throw new AppError('ERR_TICKET_004');
    return found;
  }

  completarPedidoComoVenta(
    pedidoId: string,
    usuarioId: string,
    turnoCajaId: string | null,
    metodoPago: MetodoPago,
    referencia?: string
  ): { pedido: PedidoTiktok; venta: Venta } {
    const now = new Date().toISOString();
    const pedido = this.listPedidos().find((p) => p.id === pedidoId);
    if (!pedido || pedido.venta_id || pedido.estado_envio === 'CANCELADO') {
      throw new AppError('ERR_TICKET_005');
    }

    const ventaId = randomUUID();
    const numeroTicket = generateUniqueFolio('T');
    const mEf = metodoPago === 'EFECTIVO' ? pedido.total_pedido : 0;
    const mTar = metodoPago === 'TARJETA' ? pedido.total_pedido : 0;
    const mTrans = metodoPago !== 'EFECTIVO' && metodoPago !== 'TARJETA' ? pedido.total_pedido : 0;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO ventas (
            id, numero_ticket, canal, cliente_id, usuario_id, turno_caja_id,
            subtotal, descuento_total, itbis_total, costo_envio, total,
            metodo_pago, monto_efectivo, monto_tarjeta, monto_transferencia,
            monto_vale, vale_codigo_usado, referencia_transferencia, cambio_devuelto,
            estado, tipo_comprobante, created_at
          ) VALUES (?, ?, 'TIKTOK_ENVIO', ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, 0, NULL, ?, 0, 'COMPLETADA', 'INT', ?)`
        )
        .run(
          ventaId,
          numeroTicket,
          pedido.cliente_id,
          usuarioId,
          turnoCajaId,
          pedido.subtotal_productos,
          pedido.costo_envio,
          pedido.total_pedido,
          metodoPago,
          mEf,
          mTar,
          mTrans,
          referencia ?? null,
          now
        );

      for (const item of pedido.items) {
        const prod = this.db
          .prepare(`SELECT costo_compra FROM productos WHERE id = ?`)
          .get(item.producto_id) as { costo_compra: number } | undefined;

        this.db
          .prepare(
            `UPDATE productos SET
              stock_reservado = MAX(0, stock_reservado - ?),
              stock_total = MAX(0, stock_total - ?),
              updated_at = ?
             WHERE id = ?`
          )
          .run(item.cantidad, item.cantidad, now, item.producto_id);

        this.db
          .prepare(
            `INSERT INTO venta_items (
              id, venta_id, producto_id, codigo_snapshot, nombre_snapshot, talla_snapshot,
              cantidad, tipo_precio, precio_unitario, costo_unitario_snapshot, descuento, subtotal
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'DETALLE', ?, ?, 0, ?)`
          )
          .run(
            randomUUID(),
            ventaId,
            item.producto_id,
            item.codigo_snapshot,
            item.nombre_snapshot,
            item.talla_snapshot,
            item.cantidad,
            item.precio_unitario,
            prod?.costo_compra ?? 0,
            item.subtotal
          );
      }

      if (turnoCajaId) {
        this.db
          .prepare(
            `UPDATE turnos_caja SET
              efectivo_esperado = efectivo_esperado + ?,
              tarjeta_esperado = tarjeta_esperado + ?,
              transferencia_esperado = transferencia_esperado + ?
             WHERE id = ? AND estado = 'ABIERTO'`
          )
          .run(mEf, mTar, mTrans, turnoCajaId);
      }

      const nextEstadoEnvio = pedido.estado_envio === 'APARTADO' ? 'EMPACADO' : pedido.estado_envio;
      this.db
        .prepare(
          `UPDATE pedidos_tiktok SET
            estado_pago = 'PAGADO', monto_abonado = total_pedido,
            estado_envio = ?, venta_id = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(nextEstadoEnvio, ventaId, now, pedidoId);

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw toAppError(err);
    }

    this.enqueueSync('COMPLETAR_PEDIDO', pedidoId, {
      p_pedido_id: pedidoId,
      p_usuario_id: usuarioId,
      p_turno_id: turnoCajaId,
      p_metodo_pago: metodoPago,
      p_referencia: referencia ?? null,
    });

    const updatedPedido = this.listPedidos().find((p) => p.id === pedidoId)!;
    const venta = this.getVentaByTicket(numeroTicket)!;
    return { pedido: updatedPedido, venta };
  }

  getResumenReportes(fechaInicio: string, fechaFin: string): ResumenReportes {
    const ventas = this.listVentas({ fecha_desde: fechaInicio, fecha_hasta: fechaFin }).filter(
      (v) => v.estado !== 'ANULADA'
    );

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

    for (const v of ventas) {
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

    const stockBajo = this.db
      .prepare(
        `SELECT COUNT(*) AS c FROM productos WHERE activo = 1 AND es_pieza_unica = 0 AND (stock_total - stock_reservado) <= 3`
      )
      .get() as { c: number };
    const pendientes = this.db
      .prepare(`SELECT COUNT(*) AS c FROM pedidos_tiktok WHERE estado_envio IN ('APARTADO', 'EMPACADO')`)
      .get() as { c: number };

    return {
      fecha_inicio: fechaInicio,
      fecha_fin: fechaFin,
      total_ventas: totalVentas,
      cantidad_tickets: ventas.length,
      ventas_tienda_fisica: ventasTienda,
      ventas_tiktok_envios: ventasTiktok,
      total_efectivo: totalEfectivo,
      total_tarjeta: totalTarjeta,
      total_transferencia: totalTransfer,
      costo_mercancia_vendida: costoMercancia,
      ganancia_neta_estimada: roundMoney(totalVentas - costoMercancia),
      productos_mas_vendidos: [...topMap.values()].sort((a, b) => b.cantidad - a.cantidad).slice(0, 10),
      stock_bajo_count: stockBajo.c,
      pedidos_tiktok_pendientes: pendientes.c,
    };
  }

  getPendingSyncItems(): SyncQueueRecord[] {
    return this.db
      .prepare(`SELECT * FROM sync_queue ORDER BY created_at ASC LIMIT 50`)
      .all() as unknown as SyncQueueRecord[];
  }

  getPendingSyncCount(): number {
    const row = this.db.prepare(`SELECT COUNT(*) AS c FROM sync_queue`).get() as { c: number };
    return row.c;
  }

  markSyncSuccess(id: string): void {
    this.db.prepare(`DELETE FROM sync_queue WHERE id = ?`).run(id);
  }

  markSyncFailure(id: string, errMsg: string): void {
    this.db
      .prepare(`UPDATE sync_queue SET attempts = attempts + 1, last_error = ? WHERE id = ?`)
      .run(errMsg.slice(0, 500), id);
  }

  getLocalState<T>(key: string): T | null {
    const row = this.db
      .prepare(`SELECT value_json FROM app_local_state WHERE key = ?`)
      .get(key) as { value_json: string } | undefined;
    if (!row?.value_json) return null;
    try {
      return JSON.parse(row.value_json) as T;
    } catch {
      return null;
    }
  }

  saveLocalState<T>(key: string, value: T | null): void {
    if (value === null || value === undefined) {
      this.db.prepare(`DELETE FROM app_local_state WHERE key = ?`).run(key);
      return;
    }
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO app_local_state (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value_json = excluded.value_json,
           updated_at = excluded.updated_at`
      )
      .run(key, JSON.stringify(value), now);
  }

  close(): void {
    try {
      this._db.close();
    } catch {
      // ignore already closed
    }
  }

  getSupportUser(): Usuario | null {
    const row = this.db
      .prepare(`SELECT * FROM usuarios WHERE LOWER(username) = ? LIMIT 1`)
      .get(SUPPORT_USERNAME) as Record<string, unknown> | undefined;
    return row ? this.mapUsuario(row) : null;
  }

  isSandboxActive(): boolean {
    return this.sandboxActive;
  }

  getSandboxStatus(devToolsEnabled = this.sandboxActive): SandboxStatus {
    const activePath = this.sandboxActive ? this.sandboxDbPath : this.primaryDbPath;
    return {
      active: this.sandboxActive,
      supported: true,
      dbName: basename(activePath),
      syncPaused: this.sandboxActive,
      devToolsEnabled,
    };
  }

  private isOperationalDataEmpty(): boolean {
    const tables = ['productos', 'clientes', 'pedidos_tiktok', 'ventas', 'devoluciones_vales'];
    return tables.every((t) => {
      const row = this.db.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get() as { c: number };
      return row.c === 0;
    });
  }

  setSandboxMode(enabled: boolean, devToolsEnabled = enabled): SandboxStatus {
    if (enabled === this.sandboxActive) {
      return this.getSandboxStatus(devToolsEnabled);
    }

    this.close();
    this.sandboxActive = enabled;
    this.openDatabase(enabled ? this.sandboxDbPath : this.primaryDbPath);

    if (enabled && this.isOperationalDataEmpty()) {
      this.seedDemoData();
    }
    return this.getSandboxStatus(devToolsEnabled);
  }

  resetSandboxData(): DemoDataSeedResult {
    if (!this.sandboxActive) {
      throw new AppError('ERR_GENERIC_000', {
        message: 'Activa el Modo Pruebas (Sandbox) antes de reiniciar sus datos.',
        hint: 'En la tienda real tus datos están protegidos y no se reinician con este botón.',
      });
    }

    this.close();
    for (const candidate of [
      this.sandboxDbPath,
      `${this.sandboxDbPath}-wal`,
      `${this.sandboxDbPath}-shm`,
    ]) {
      rmSync(candidate, { force: true });
    }
    this.openDatabase(this.sandboxDbPath);
    return this.seedDemoData();
  }

  seedDemoData(): DemoDataSeedResult {
    return seedDemoStoreData(this.db);
  }

  clearDemoData(): DemoDataClearResult {
    return clearDemoStoreData(this.db);
  }
}
