// @ts-ignore node:sqlite está integrado en Node 22.5+ / Electron 35+
import type { DatabaseSync } from 'node:sqlite';
import {
  roundMoney,
  toAppError,
  type DemoDataClearResult,
  type DemoDataSeedResult,
} from '@yazlin/shared';

interface DemoProductSpec {
  id: string;
  codigo_barras: string;
  nombre: string;
  categoria_id: string;
  talla: string;
  color: string;
  es_pieza_unica: number;
  costo_compra: number;
  precio_detalle: number;
  precio_mayor: number;
  minimo_mayor: number;
  stock_total: number;
}

const CAT_BLUSAS = 'aaaa1111-1111-1111-1111-111111111111';
const CAT_JEANS = 'aaaa2222-2222-2222-2222-222222222222';
const CAT_VESTIDOS = 'aaaa3333-3333-3333-3333-333333333333';
const CAT_CONJUNTOS = 'aaaa4444-4444-4444-4444-444444444444';
const CAT_ACCESORIOS = 'aaaa5555-5555-5555-5555-555555555555';
const CAT_VARIADA = 'aaaa6666-6666-6666-6666-666666666666';

const DEMO_PRODUCTS: readonly DemoProductSpec[] = [
  // Matriz Blusas S / M / L y colores (4 prendas)
  {
    id: 'd3000001-0000-4000-8000-000000000001',
    codigo_barras: 'BLU-SED-S-VIN',
    nombre: 'Blusa Seda Satín (Vino)',
    categoria_id: CAT_BLUSAS,
    talla: 'S',
    color: 'Vino',
    es_pieza_unica: 0,
    costo_compra: 380,
    precio_detalle: 950,
    precio_mayor: 780,
    minimo_mayor: 3,
    stock_total: 6,
  },
  {
    id: 'd3000001-0000-4000-8000-000000000002',
    codigo_barras: 'BLU-SED-M-VIN',
    nombre: 'Blusa Seda Satín (Vino)',
    categoria_id: CAT_BLUSAS,
    talla: 'M',
    color: 'Vino',
    es_pieza_unica: 0,
    costo_compra: 380,
    precio_detalle: 950,
    precio_mayor: 780,
    minimo_mayor: 3,
    stock_total: 8,
  },
  {
    id: 'd3000001-0000-4000-8000-000000000003',
    codigo_barras: 'BLU-SED-L-NEG',
    nombre: 'Blusa Seda Satín (Negro)',
    categoria_id: CAT_BLUSAS,
    talla: 'L',
    color: 'Negro',
    es_pieza_unica: 0,
    costo_compra: 380,
    precio_detalle: 950,
    precio_mayor: 780,
    minimo_mayor: 3,
    stock_total: 5,
  },
  {
    id: 'd3000001-0000-4000-8000-000000000004',
    codigo_barras: 'BLU-RIB-M-BLA',
    nombre: 'Blusa Rib Manga Larga (Blanco)',
    categoria_id: CAT_BLUSAS,
    talla: 'M',
    color: 'Blanco',
    es_pieza_unica: 0,
    costo_compra: 320,
    precio_detalle: 850,
    precio_mayor: 700,
    minimo_mayor: 3,
    stock_total: 7,
  },
  // Jeans (2 prendas)
  {
    id: 'd3000001-0000-4000-8000-000000000005',
    codigo_barras: 'JEA-MOM-08',
    nombre: 'Jean Mom Tiro Alto',
    categoria_id: CAT_JEANS,
    talla: '8',
    color: 'Azul Claro',
    es_pieza_unica: 0,
    costo_compra: 650,
    precio_detalle: 1650,
    precio_mayor: 1400,
    minimo_mayor: 3,
    stock_total: 5,
  },
  {
    id: 'd3000001-0000-4000-8000-000000000006',
    codigo_barras: 'JEA-STR-10',
    nombre: 'Jean Stretch Levantacola',
    categoria_id: CAT_JEANS,
    talla: '10',
    color: 'Azul Oscuro',
    es_pieza_unica: 0,
    costo_compra: 680,
    precio_detalle: 1750,
    precio_mayor: 1500,
    minimo_mayor: 3,
    stock_total: 6,
  },
  // Sets / Conjuntos (2 prendas)
  {
    id: 'd3000001-0000-4000-8000-000000000007',
    codigo_barras: 'CON-LIN-M',
    nombre: 'Set Lino Blazer & Short',
    categoria_id: CAT_CONJUNTOS,
    talla: 'M',
    color: 'Beige',
    es_pieza_unica: 0,
    costo_compra: 900,
    precio_detalle: 2200,
    precio_mayor: 1850,
    minimo_mayor: 3,
    stock_total: 4,
  },
  {
    id: 'd3000001-0000-4000-8000-000000000008',
    codigo_barras: 'CON-DEP-S',
    nombre: 'Set Deportivo Ribbed',
    categoria_id: CAT_CONJUNTOS,
    talla: 'S',
    color: 'Rosa Palo',
    es_pieza_unica: 0,
    costo_compra: 600,
    precio_detalle: 1450,
    precio_mayor: 1200,
    minimo_mayor: 3,
    stock_total: 5,
  },
  // 4 Piezas Únicas con código de barras corto (1001..1004)
  {
    id: 'd3000001-0000-4000-8000-000000000009',
    codigo_barras: '1001',
    nombre: 'Vestido Cóctel Lentejuelas',
    categoria_id: CAT_VESTIDOS,
    talla: 'S',
    color: 'Dorado',
    es_pieza_unica: 1,
    costo_compra: 950,
    precio_detalle: 2400,
    precio_mayor: 2400,
    minimo_mayor: 1,
    stock_total: 1,
  },
  {
    id: 'd3000001-0000-4000-8000-000000000010',
    codigo_barras: '1002',
    nombre: 'Chaqueta Denim Oversize Paca',
    categoria_id: CAT_VARIADA,
    talla: 'M',
    color: 'Azul Vintage',
    es_pieza_unica: 1,
    costo_compra: 550,
    precio_detalle: 1350,
    precio_mayor: 1350,
    minimo_mayor: 1,
    stock_total: 1,
  },
  {
    id: 'd3000001-0000-4000-8000-000000000011',
    codigo_barras: '1003',
    nombre: 'Enterizo Palazzo Seda',
    categoria_id: CAT_VESTIDOS,
    talla: 'L',
    color: 'Esmeralda',
    es_pieza_unica: 1,
    costo_compra: 850,
    precio_detalle: 2100,
    precio_mayor: 2100,
    minimo_mayor: 1,
    stock_total: 1,
  },
  {
    id: 'd3000001-0000-4000-8000-000000000012',
    codigo_barras: '1004',
    nombre: 'Cartera Tote Boutique',
    categoria_id: CAT_ACCESORIOS,
    talla: 'Única',
    color: 'Negro',
    es_pieza_unica: 1,
    costo_compra: 600,
    precio_detalle: 1500,
    precio_mayor: 1500,
    minimo_mayor: 1,
    stock_total: 1,
  },
];

const DEMO_CLIENTS = [
  {
    id: 'd3000002-0000-4000-8000-000000000001',
    nombre: 'Camila Peralta',
    usuario_tiktok: '@camilaperalta.do',
    whatsapp: '8095550142',
    direccion: 'Calle del Sol #48, Los Jardines',
    ciudad_provincia: 'Santiago',
  },
  {
    id: 'd3000002-0000-4000-8000-000000000002',
    nombre: 'Yuleidy Martínez',
    usuario_tiktok: '@yuleidym_style',
    whatsapp: '8295550188',
    direccion: 'Av. Abraham Lincoln #204, Piantini',
    ciudad_provincia: 'Santo Domingo',
  },
  {
    id: 'd3000002-0000-4000-8000-000000000003',
    nombre: 'Massiel Rodríguez',
    usuario_tiktok: '@massielrd',
    whatsapp: '8495550195',
    direccion: 'Urb. Las Colinas #15',
    ciudad_provincia: 'La Vega',
  },
] as const;

const DEMO_PEDIDOS = [
  {
    id: 'd3000003-0000-4000-8000-000000000001',
    numero_pedido: 'TK-DEMO-01',
    cliente_id: DEMO_CLIENTS[0].id,
    estado_pago: 'PENDIENTE',
    monto_abonado: 0,
    referencia_pago: null as string | null,
    tipo_entrega: 'PAQUETERIA',
    empresa_envio: 'Caribe Tours',
    costo_envio: 250,
    notas: 'Pedido demo pendiente de pago (apartado en vivo)',
    items: [
      {
        id: 'd3000004-0000-4000-8000-000000000001',
        codigo: 'BLU-SED-S-VIN',
        nombre: 'Blusa Seda Satín (Vino)',
        talla: 'S',
        cantidad: 1,
        precio_unitario: 950,
      },
      {
        id: 'd3000004-0000-4000-8000-000000000002',
        codigo: 'CON-LIN-M',
        nombre: 'Set Lino Blazer & Short',
        talla: 'M',
        cantidad: 1,
        precio_unitario: 2200,
      },
    ],
  },
  {
    id: 'd3000003-0000-4000-8000-000000000002',
    numero_pedido: 'TK-DEMO-02',
    cliente_id: DEMO_CLIENTS[1].id,
    estado_pago: 'ABONADO',
    monto_abonado: 500,
    referencia_pago: 'Transferencia Banreservas #4419',
    tipo_entrega: 'DELIVERY_LOCAL',
    empresa_envio: 'Mensajería Propia',
    costo_envio: 150,
    notas: 'Pedido demo con abono de RD$ 500',
    items: [
      {
        id: 'd3000004-0000-4000-8000-000000000003',
        codigo: 'JEA-MOM-08',
        nombre: 'Jean Mom Tiro Alto',
        talla: '8',
        cantidad: 1,
        precio_unitario: 1650,
      },
    ],
  },
] as const;

const DEMO_VALE_ID = 'd3000005-0000-4000-8000-000000000001';
const DEMO_VALE_CODIGO = 'VALE-DEMO10';
const DEMO_VALE_VENTA_ID = 'd3000006-0000-4000-8000-000000000001';

const sqlPlaceholders = (count: number): string => Array(count).fill('?').join(', ');

function insertDemoProducts(db: DatabaseSync, now: string): {
  inserted: number;
  prodIdByCode: Map<string, string>;
} {
  const existingCats = new Set(
    (db.prepare(`SELECT id FROM categorias`).all() as Array<{ id: string }>).map((r) => r.id)
  );
  const findProd = db.prepare(
    `SELECT id FROM productos WHERE id = ? OR UPPER(codigo_barras) = UPPER(?)`
  );
  const insertProd = db.prepare(
    `INSERT INTO productos (
      id, codigo_barras, nombre, categoria_id, talla, color, es_pieza_unica,
      costo_compra, precio_detalle, precio_mayor, minimo_mayor,
      stock_total, stock_reservado, imagen_url, activo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 1, ?, ?)`
  );

  let inserted = 0;
  const prodIdByCode = new Map<string, string>();
  for (const p of DEMO_PRODUCTS) {
    const existing = findProd.get(p.id, p.codigo_barras) as { id: string } | undefined;
    if (existing) {
      prodIdByCode.set(p.codigo_barras, existing.id);
      continue;
    }
    insertProd.run(
      p.id,
      p.codigo_barras,
      p.nombre,
      existingCats.has(p.categoria_id) ? p.categoria_id : null,
      p.talla,
      p.color,
      p.es_pieza_unica,
      p.costo_compra,
      p.precio_detalle,
      p.precio_mayor,
      p.minimo_mayor,
      p.stock_total,
      now,
      now
    );
    prodIdByCode.set(p.codigo_barras, p.id);
    inserted += 1;
  }
  return { inserted, prodIdByCode };
}

function insertDemoClients(db: DatabaseSync, now: string): number {
  const findCli = db.prepare(`SELECT id FROM clientes WHERE id = ?`);
  const insertCli = db.prepare(
    `INSERT INTO clientes (
      id, nombre, usuario_tiktok, whatsapp, direccion, ciudad_provincia, rnc_cedula, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)`
  );

  let inserted = 0;
  for (const c of DEMO_CLIENTS) {
    if (findCli.get(c.id)) continue;
    insertCli.run(c.id, c.nombre, c.usuario_tiktok, c.whatsapp, c.direccion, c.ciudad_provincia, now, now);
    inserted += 1;
  }
  return inserted;
}

function insertDemoPedidos(
  db: DatabaseSync,
  actorId: string,
  prodIdByCode: Map<string, string>,
  now: string
): number {
  const findPed = db.prepare(
    `SELECT id FROM pedidos_tiktok WHERE id = ? OR UPPER(numero_pedido) = UPPER(?)`
  );
  const insertPed = db.prepare(
    `INSERT INTO pedidos_tiktok (
      id, numero_pedido, cliente_id, creado_por, estado_pago, monto_abonado,
      referencia_pago, estado_envio, tipo_entrega, empresa_envio, costo_envio,
      subtotal_productos, total_pedido, notas, fecha_limite_apartado, venta_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'APARTADO', ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`
  );
  const insertPedItem = db.prepare(
    `INSERT INTO pedido_items (
      id, pedido_id, producto_id, codigo_snapshot, nombre_snapshot, talla_snapshot,
      cantidad, precio_unitario, subtotal
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const reserveProd = db.prepare(
    `UPDATE productos SET stock_reservado = stock_reservado + ?, updated_at = ? WHERE id = ?`
  );

  let inserted = 0;
  for (const ped of DEMO_PEDIDOS) {
    if (findPed.get(ped.id, ped.numero_pedido)) continue;
    const subtotal = roundMoney(
      ped.items.reduce((acc, item) => acc + item.precio_unitario * item.cantidad, 0)
    );
    const total = roundMoney(subtotal + ped.costo_envio);
    insertPed.run(
      ped.id,
      ped.numero_pedido,
      ped.cliente_id,
      actorId,
      ped.estado_pago,
      ped.monto_abonado,
      ped.referencia_pago,
      ped.tipo_entrega,
      ped.empresa_envio,
      ped.costo_envio,
      subtotal,
      total,
      ped.notas,
      now,
      now
    );
    for (const item of ped.items) {
      const prodId = prodIdByCode.get(item.codigo)!;
      insertPedItem.run(
        item.id,
        ped.id,
        prodId,
        item.codigo,
        item.nombre,
        item.talla,
        item.cantidad,
        item.precio_unitario,
        roundMoney(item.precio_unitario * item.cantidad)
      );
      reserveProd.run(item.cantidad, now, prodId);
    }
    inserted += 1;
  }
  return inserted;
}

function insertDemoVale(db: DatabaseSync, actorId: string, now: string): number {
  const existing = db
    .prepare(`SELECT id FROM devoluciones_vales WHERE id = ? OR UPPER(codigo_vale) = UPPER(?)`)
    .get(DEMO_VALE_ID, DEMO_VALE_CODIGO);
  if (existing) return 0;

  db.prepare(
    `INSERT INTO devoluciones_vales (
      id, venta_original_id, autorizado_por_admin_id, cliente_id, tipo,
      monto_credito, saldo_disponible, codigo_vale, motivo, created_at
    ) VALUES (?, ?, ?, ?, 'SALDO_A_FAVOR', 500, 500, ?, 'Saldo a favor demo para pruebas en caja', ?)`
  ).run(DEMO_VALE_ID, DEMO_VALE_VENTA_ID, actorId, DEMO_CLIENTS[2].id, DEMO_VALE_CODIGO, now);
  return 1;
}

/**
 * Inserta datos demo idempotentes solo en SQLite local sin encolarlos en sync_queue.
 */
export function seedDemoStoreData(db: DatabaseSync): DemoDataSeedResult {
  const now = new Date().toISOString();
  const actorRow = db
    .prepare(`SELECT id FROM usuarios ORDER BY es_protegido DESC, created_at ASC LIMIT 1`)
    .get() as { id: string } | undefined;
  const actorId = actorRow?.id ?? '11111111-1111-1111-1111-111111111111';

  db.exec('BEGIN IMMEDIATE');
  try {
    const { inserted: productosInsertados, prodIdByCode } = insertDemoProducts(db, now);
    const clientesInsertados = insertDemoClients(db, now);
    const pedidosInsertados = insertDemoPedidos(db, actorId, prodIdByCode, now);
    const valesInsertados = insertDemoVale(db, actorId, now);
    db.exec('COMMIT');

    return {
      productosInsertados,
      clientesInsertados,
      pedidosInsertados,
      valesInsertados,
      valeCodigo: DEMO_VALE_CODIGO,
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw toAppError(err);
  }
}

/**
 * Elimina de SQLite local los registros creados por seedDemoStoreData y las ventas,
 * turnos, pedidos y vales de prueba vinculados a ellos, conservando intactos
 * tienda_config, usuarios y categorías.
 */
export function clearDemoStoreData(db: DatabaseSync): DemoDataClearResult {
  const demoProductIds = DEMO_PRODUCTS.map((p) => p.id);
  const demoBarcodes = DEMO_PRODUCTS.map((p) => p.codigo_barras);
  const demoClientIds = DEMO_CLIENTS.map((c) => c.id);
  const demoPedidoIds = DEMO_PEDIDOS.map((p) => p.id);
  const demoPedidoNumeros = DEMO_PEDIDOS.map((p) => p.numero_pedido);
  const uniqueIds = (values: Array<string | null | undefined>): string[] =>
    Array.from(new Set(values.filter((v): v is string => typeof v === 'string' && v.length > 0)));

  db.exec('BEGIN IMMEDIATE');
  try {
    const targetProdIds = uniqueIds(
      (
        db
          .prepare(
            `SELECT id FROM productos WHERE id IN (${sqlPlaceholders(demoProductIds.length)}) OR UPPER(codigo_barras) IN (${sqlPlaceholders(demoBarcodes.length)})`
          )
          .all(...demoProductIds, ...demoBarcodes) as Array<{ id: string }>
      ).map((r) => r.id)
    );

    const pedidoClauses = [
      `id IN (${sqlPlaceholders(demoPedidoIds.length)})`,
      `UPPER(numero_pedido) IN (${sqlPlaceholders(demoPedidoNumeros.length)})`,
      `cliente_id IN (${sqlPlaceholders(demoClientIds.length)})`,
    ];
    const pedidoParams: string[] = [...demoPedidoIds, ...demoPedidoNumeros, ...demoClientIds];
    if (targetProdIds.length > 0) {
      pedidoClauses.push(
        `id IN (SELECT pedido_id FROM pedido_items WHERE producto_id IN (${sqlPlaceholders(targetProdIds.length)}))`
      );
      pedidoParams.push(...targetProdIds);
    }

    const targetPedidoRows = db
      .prepare(`SELECT id, estado_envio, venta_id FROM pedidos_tiktok WHERE ${pedidoClauses.join(' OR ')}`)
      .all(...pedidoParams) as Array<{ id: string; estado_envio: string; venta_id: string | null }>;
    const targetPedidoIds = uniqueIds(targetPedidoRows.map((r) => r.id));

    for (const ped of targetPedidoRows) {
      if (ped.estado_envio !== 'APARTADO' && ped.estado_envio !== 'EMPACADO') continue;
      const items = db
        .prepare(`SELECT producto_id, cantidad FROM pedido_items WHERE pedido_id = ?`)
        .all(ped.id) as Array<{ producto_id: string; cantidad: number }>;
      for (const item of items) {
        if (targetProdIds.includes(item.producto_id)) continue;
        db.prepare(`UPDATE productos SET stock_reservado = MAX(0, stock_reservado - ?) WHERE id = ?`).run(
          item.cantidad,
          item.producto_id
        );
      }
    }

    const linkedPedidoVentaIds = uniqueIds(targetPedidoRows.map((p) => p.venta_id));
    const seedVentaIds = uniqueIds([DEMO_VALE_VENTA_ID, ...linkedPedidoVentaIds]);
    const ventaClauses = [
      `id IN (${sqlPlaceholders(seedVentaIds.length)})`,
      `cliente_id IN (${sqlPlaceholders(demoClientIds.length)})`,
      `UPPER(COALESCE(vale_codigo_usado, '')) = UPPER(?)`,
    ];
    const ventaParams: string[] = [...seedVentaIds, ...demoClientIds, DEMO_VALE_CODIGO];
    if (targetProdIds.length > 0) {
      ventaClauses.push(
        `id IN (SELECT venta_id FROM venta_items WHERE producto_id IN (${sqlPlaceholders(targetProdIds.length)}))`
      );
      ventaParams.push(...targetProdIds);
    }

    let targetVentaIds = uniqueIds(
      (
        db
          .prepare(`SELECT id FROM ventas WHERE ${ventaClauses.join(' OR ')}`)
          .all(...ventaParams) as Array<{ id: string }>
      ).map((r) => r.id)
    );

    const valeClauses = [
      `id = ?`,
      `UPPER(codigo_vale) = UPPER(?)`,
      `cliente_id IN (${sqlPlaceholders(demoClientIds.length)})`,
    ];
    const valeParams: string[] = [DEMO_VALE_ID, DEMO_VALE_CODIGO, ...demoClientIds];
    if (targetVentaIds.length > 0) {
      valeClauses.push(`venta_original_id IN (${sqlPlaceholders(targetVentaIds.length)})`);
      valeParams.push(...targetVentaIds);
    }

    const targetValeRows = db
      .prepare(`SELECT id, codigo_vale FROM devoluciones_vales WHERE ${valeClauses.join(' OR ')}`)
      .all(...valeParams) as Array<{ id: string; codigo_vale: string }>;
    const targetValeIds = uniqueIds(targetValeRows.map((v) => v.id));
    const targetValeCodes = uniqueIds(targetValeRows.map((v) => v.codigo_vale.toUpperCase()));

    if (targetValeCodes.length > 0) {
      const extraVentaIds = (
        db
          .prepare(
            `SELECT id FROM ventas WHERE UPPER(COALESCE(vale_codigo_usado, '')) IN (${sqlPlaceholders(targetValeCodes.length)})`
          )
          .all(...targetValeCodes) as Array<{ id: string }>
      ).map((r) => r.id);
      targetVentaIds = uniqueIds([...targetVentaIds, ...extraVentaIds]);
    }

    const affectedTurnoIds =
      targetVentaIds.length > 0
        ? uniqueIds(
            (
              db
                .prepare(
                  `SELECT DISTINCT turno_caja_id FROM ventas WHERE id IN (${sqlPlaceholders(targetVentaIds.length)}) AND turno_caja_id IS NOT NULL`
                )
                .all(...targetVentaIds) as Array<{ turno_caja_id: string | null }>
            ).map((r) => r.turno_caja_id)
          )
        : [];

    const movRefs = uniqueIds([...targetVentaIds, ...targetPedidoIds]);
    if (targetProdIds.length > 0) {
      db.prepare(
        `DELETE FROM movimientos_inventario WHERE producto_id IN (${sqlPlaceholders(targetProdIds.length)})`
      ).run(...targetProdIds);
    }
    if (movRefs.length > 0) {
      db.prepare(
        `DELETE FROM movimientos_inventario WHERE referencia_id IN (${sqlPlaceholders(movRefs.length)})`
      ).run(...movRefs);
    }

    const valesEliminados =
      targetValeIds.length > 0
        ? Number(
            db
              .prepare(`DELETE FROM devoluciones_vales WHERE id IN (${sqlPlaceholders(targetValeIds.length)})`)
              .run(...targetValeIds).changes
          )
        : 0;

    if (targetVentaIds.length > 0) {
      db.prepare(
        `DELETE FROM venta_items WHERE venta_id IN (${sqlPlaceholders(targetVentaIds.length)})`
      ).run(...targetVentaIds);
    }
    if (targetProdIds.length > 0) {
      db.prepare(
        `DELETE FROM venta_items WHERE producto_id IN (${sqlPlaceholders(targetProdIds.length)})`
      ).run(...targetProdIds);
    }

    const ventasEliminadas =
      targetVentaIds.length > 0
        ? Number(
            db
              .prepare(`DELETE FROM ventas WHERE id IN (${sqlPlaceholders(targetVentaIds.length)})`)
              .run(...targetVentaIds).changes
          )
        : 0;

    if (targetProdIds.length > 0) {
      db.prepare(
        `DELETE FROM pedido_items WHERE producto_id IN (${sqlPlaceholders(targetProdIds.length)})`
      ).run(...targetProdIds);
    }
    let pedidosEliminados = 0;
    if (targetPedidoIds.length > 0) {
      db.prepare(
        `DELETE FROM pedido_items WHERE pedido_id IN (${sqlPlaceholders(targetPedidoIds.length)})`
      ).run(...targetPedidoIds);
      pedidosEliminados = Number(
        db
          .prepare(`DELETE FROM pedidos_tiktok WHERE id IN (${sqlPlaceholders(targetPedidoIds.length)})`)
          .run(...targetPedidoIds).changes
      );
    }

    const productosEliminados =
      targetProdIds.length > 0
        ? Number(
            db
              .prepare(`DELETE FROM productos WHERE id IN (${sqlPlaceholders(targetProdIds.length)})`)
              .run(...targetProdIds).changes
          )
        : 0;

    const clientesEliminados = Number(
      db
        .prepare(
          `DELETE FROM clientes
           WHERE id IN (${sqlPlaceholders(demoClientIds.length)})
             AND id NOT IN (SELECT cliente_id FROM ventas WHERE cliente_id IS NOT NULL)
             AND id NOT IN (SELECT cliente_id FROM pedidos_tiktok)
             AND id NOT IN (SELECT cliente_id FROM devoluciones_vales WHERE cliente_id IS NOT NULL)`
        )
        .run(...demoClientIds).changes
    );

    const deletedTurnoIds: string[] = [];
    for (const turnoId of affectedTurnoIds) {
      const remaining = (
        db.prepare(`SELECT COUNT(*) AS c FROM ventas WHERE turno_caja_id = ?`).get(turnoId) as { c: number }
      ).c;
      if (remaining === 0) {
        const deleted = Number(db.prepare(`DELETE FROM turnos_caja WHERE id = ?`).run(turnoId).changes);
        if (deleted > 0) deletedTurnoIds.push(turnoId);
      } else {
        const sums = db
          .prepare(
            `SELECT
               COALESCE(SUM(monto_efectivo), 0) AS ef,
               COALESCE(SUM(monto_tarjeta), 0) AS tj,
               COALESCE(SUM(monto_transferencia), 0) AS tr
             FROM ventas
             WHERE turno_caja_id = ? AND estado != 'ANULADA'`
          )
          .get(turnoId) as { ef: number; tj: number; tr: number };
        db.prepare(
          `UPDATE turnos_caja
           SET efectivo_esperado = ?, tarjeta_esperado = ?, transferencia_esperado = ?
           WHERE id = ?`
        ).run(roundMoney(sums.ef), roundMoney(sums.tj), roundMoney(sums.tr), turnoId);
      }
    }

    // Si no queda ningún registro operativo real (productos/ventas/pedidos/vales), limpiar también turnos vacíos de prueba
    const remainingDataCount =
      (db.prepare(`SELECT COUNT(*) AS c FROM productos`).get() as { c: number }).c +
      (db.prepare(`SELECT COUNT(*) AS c FROM ventas`).get() as { c: number }).c +
      (db.prepare(`SELECT COUNT(*) AS c FROM pedidos_tiktok`).get() as { c: number }).c +
      (db.prepare(`SELECT COUNT(*) AS c FROM devoluciones_vales`).get() as { c: number }).c;
    if (remainingDataCount === 0) {
      const emptyTurnos = (
        db.prepare(`SELECT id FROM turnos_caja`).all() as Array<{ id: string }>
      ).map((r) => r.id);
      if (emptyTurnos.length > 0) {
        db.prepare(`DELETE FROM turnos_caja WHERE id IN (${sqlPlaceholders(emptyTurnos.length)})`).run(
          ...emptyTurnos
        );
        deletedTurnoIds.push(...emptyTurnos);
      }
    }

    const uniqueDeletedTurnos = uniqueIds(deletedTurnoIds);
    const syncRecordIds = uniqueIds([
      ...targetProdIds,
      ...demoClientIds,
      ...targetPedidoIds,
      ...targetVentaIds,
      ...targetValeIds,
      ...uniqueDeletedTurnos,
    ]);
    if (syncRecordIds.length > 0) {
      db.prepare(
        `DELETE FROM sync_queue WHERE record_id IN (${sqlPlaceholders(syncRecordIds.length)})`
      ).run(...syncRecordIds);
    }

    db.exec('COMMIT');
    return {
      productosEliminados,
      clientesEliminados,
      pedidosEliminados,
      valesEliminados,
      ventasEliminadas,
      turnosEliminados: uniqueDeletedTurnos.length,
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw toAppError(err);
  }
}
