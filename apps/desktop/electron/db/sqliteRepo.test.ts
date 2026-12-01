import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SqlitePosStore } from './sqliteRepo';

const activeStores: SqlitePosStore[] = [];
const tempDirs: string[] = [];

function createTempStore(): SqlitePosStore {
  const dir = mkdtempSync(join(tmpdir(), 'yazlin-pos-test-'));
  tempDirs.push(dir);
  const store = new SqlitePosStore(join(dir, 'test.sqlite'));
  activeStores.push(store);
  return store;
}

afterEach(() => {
  while (activeStores.length > 0) {
    activeStores.pop()!.close();
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('SqlitePosStore (Offline-First)', () => {
  it('autentica usuarios seed, abre turno, crea lote de ropa y registra venta descontando stock', () => {
    const store = createTempStore();
    const admin = store.loginWithPin('duena', '1234');
    expect(admin.rol).toBe('ADMIN');

    const turno = store.abrirTurno(admin.id, 2000);
    expect(turno.estado).toBe('ABIERTO');

    const lote = store.crearLoteProductos({
      nombre_base: 'Blusa Paca Premium',
      categoria_id: 'aaaa1111-1111-1111-1111-111111111111',
      talla: 'M',
      color: 'Rojo',
      costo_compra: 150,
      precio_detalle: 450,
      precio_mayor: 350,
      minimo_mayor: 3,
      cantidad_piezas: 5,
      modo_lote: 'PIEZAS_UNICAS',
    });
    expect(lote).toHaveLength(5);
    expect(lote[0].stock_disponible).toBe(1);

    const venta = store.crearVenta({
      canal: 'TIENDA_FISICA',
      usuario_id: admin.id,
      turno_caja_id: turno.id,
      items: [{ producto: lote[0], cantidad: 1, tipo_precio: 'DETALLE' }],
      metodo_pago: 'EFECTIVO',
      efectivo_recibido: 500,
    });
    expect(venta.total).toBe(450);
    expect(venta.cambio_devuelto).toBe(50);

    const soldProd = store.findProductoByBarcode(lote[0].codigo_barras);
    expect(soldProd?.stock_disponible).toBe(0);
    expect(store.getPendingSyncCount()).toBeGreaterThanOrEqual(3);
  });

  it('inicia con solo 2 usuarios fundamentales y permite crear, editar, proteger admin y quitar usuarios', () => {
    const store = createTempStore();
    const iniciales = store.listUsuarios();
    expect(iniciales).toHaveLength(3);
    expect(iniciales.map((u) => u.username).sort()).toEqual(['caja1', 'duena', 'soporte']);

    const rootAdmin = store.loginWithPin('duena', '1234');
    expect(rootAdmin.es_protegido).toBe(true);
    expect(rootAdmin.ultimo_acceso).not.toBeNull();

    // Se puede modificar el admin (incluyendo nombre/PIN), sin perder su protección
    const adminEditado = store.saveUsuario({
      id: rootAdmin.id,
      nombre: 'Yazz Admin',
      username: 'duena',
      rol: 'ADMIN',
      telefono: '8095550000',
    });
    expect(adminEditado.nombre).toBe('Yazz Admin');
    expect(adminEditado.pin_caja).toBe('1234');

    // No se puede eliminar ni desactivar al admin principal
    expect(() => store.deleteUsuario(rootAdmin.id, '33333333-3333-3333-3333-333333333333')).toThrow(
      /no se puede eliminar/i
    );
    expect(() =>
      store.saveUsuario({
        id: rootAdmin.id,
        nombre: 'Yazz Admin',
        username: 'duena',
        rol: 'ADMIN',
        activo: false,
      })
    ).toThrow(/no se puede suspender/i);

    // Admin crea usuario TikTok con permiso personalizado y luego se elimina limpio (sin historial)
    const tiktokTemp = store.saveUsuario({
      nombre: 'Asistente Temporal',
      username: 'temp_tt',
      pin_caja: '4567',
      rol: 'TIKTOK',
      permisos: { EDITAR_PRODUCTOS_PRECIOS: true },
    });
    expect(store.loginWithPin('temp_tt', '4567').permisos?.EDITAR_PRODUCTOS_PRECIOS).toBe(true);
    const delClean = store.deleteUsuario(tiktokTemp.id, rootAdmin.id);
    expect(delClean.mode).toBe('DELETED');
    expect(store.listUsuarios().some((u) => u.id === tiktokTemp.id)).toBe(false);

    // Si el usuario tiene ventas, quitarlo lo suspende automáticamente sin dañar los recibos
    const caja = store.loginWithPin('caja1', '0001');
    const prod = store.saveProducto({
      nombre: 'Top Básico',
      talla: 'S',
      es_pieza_unica: false,
      costo_compra: 100,
      precio_detalle: 300,
      precio_mayor: 250,
      stock_total: 5,
    });
    store.crearVenta({
      canal: 'TIENDA_FISICA',
      usuario_id: caja.id,
      items: [{ producto: prod, cantidad: 1, tipo_precio: 'DETALLE' }],
      metodo_pago: 'EFECTIVO',
    });
    const delWithHistory = store.deleteUsuario(caja.id, rootAdmin.id);
    expect(delWithHistory.mode).toBe('DEACTIVATED');
    expect(() => store.loginWithPin('caja1', '0001')).toThrow();
  });

  it('reserva stock en pedidos TikTok, permite cancelar liberando stock y facturar al completar', () => {
    const store = createTempStore();
    const tiktokUser = store.saveUsuario({
      nombre: 'Asistente TikTok',
      username: 'tiktok1',
      pin_caja: '0002',
      rol: 'TIKTOK',
    });
    const prod = store.saveProducto({
      nombre: 'Jean Stretch Azul',
      talla: '10',
      es_pieza_unica: false,
      costo_compra: 400,
      precio_detalle: 950,
      precio_mayor: 780,
      stock_total: 4,
    });

    const pedido = store.crearPedido({
      cliente: {
        nombre: 'María Pérez',
        usuario_tiktok: '@mariap',
        whatsapp: '8095551234',
        ciudad_provincia: 'Santo Domingo',
      },
      creado_por: tiktokUser.id,
      items: [{ producto: prod, cantidad: 2, tipo_precio: 'DETALLE' }],
      estado_pago: 'PENDIENTE',
      tipo_entrega: 'PAQUETERIA',
      empresa_envio: 'Caribe Tours',
      costo_envio: 250,
    });
    expect(pedido.total_pedido).toBe(2150);

    const afterReserve = store.findProductoByBarcode(prod.codigo_barras);
    expect(afterReserve?.stock_reservado).toBe(2);
    expect(afterReserve?.stock_disponible).toBe(2);

    // Cancelar devuelve el stock a disponible
    store.cancelarPedido(pedido.id, tiktokUser.id);
    const afterCancel = store.findProductoByBarcode(prod.codigo_barras);
    expect(afterCancel?.stock_reservado).toBe(0);
    expect(afterCancel?.stock_disponible).toBe(4);

    // Nuevo pedido que sí se factura
    const pedido2 = store.crearPedido({
      cliente: { nombre: 'Ana Gómez', whatsapp: '8095559999' },
      creado_por: tiktokUser.id,
      items: [{ producto: afterCancel!, cantidad: 1, tipo_precio: 'DETALLE' }],
      estado_pago: 'PAGADO',
      tipo_entrega: 'DELIVERY_LOCAL',
      costo_envio: 150,
    });
    const { venta } = store.completarPedidoComoVenta(
      pedido2.id,
      tiktokUser.id,
      null,
      'TRANSFERENCIA',
      'REF-9988'
    );
    expect(venta.canal).toBe('TIKTOK_ENVIO');
    expect(venta.total).toBe(1100);

    const finalProd = store.findProductoByBarcode(prod.codigo_barras);
    expect(finalProd?.stock_total).toBe(3);
    expect(finalProd?.stock_reservado).toBe(0);
    expect(finalProd?.stock_disponible).toBe(3);
  });

  it('genera vale de saldo a favor al devolver prenda y lo descuenta al usarlo en otra venta', () => {
    const store = createTempStore();
    const admin = store.loginWithPin('duena', '1234');
    const prod = store.saveProducto({
      nombre: 'Vestido Floral',
      talla: 'S',
      es_pieza_unica: false,
      costo_compra: 500,
      precio_detalle: 1200,
      precio_mayor: 1000,
      stock_total: 3,
    });

    const venta1 = store.crearVenta({
      canal: 'TIENDA_FISICA',
      usuario_id: admin.id,
      items: [{ producto: prod, cantidad: 1, tipo_precio: 'DETALLE' }],
      metodo_pago: 'EFECTIVO',
    });

    const vale = store.registrarDevolucion({
      venta_original_id: venta1.id,
      autorizado_por_admin_id: admin.id,
      producto_id: prod.id,
      cantidad: 1,
      tipo: 'SALDO_A_FAVOR',
      motivo: 'Cambio por otra prenda luego',
    });
    expect(vale.saldo_disponible).toBe(1200);
    expect(store.findProductoByBarcode(prod.codigo_barras)?.stock_total).toBe(3);

    // Usar el vale en una nueva compra
    const venta2 = store.crearVenta({
      canal: 'TIENDA_FISICA',
      usuario_id: admin.id,
      items: [{ producto: prod, cantidad: 1, tipo_precio: 'DETALLE' }],
      metodo_pago: 'VALE',
      vale_codigo_usado: vale.codigo_vale,
    });
    expect(venta2.monto_vale).toBe(1200);
    expect(store.buscarVale(vale.codigo_vale)).toBeNull();
  });

  it('protege stock reservado en TikTok, impide códigos repetidos y valida devoluciones', () => {
    const store = createTempStore();
    const admin = store.loginWithPin('duena', '1234');
    const prod = store.saveProducto({
      codigo_barras: 'DY9001',
      nombre: 'Conjunto Gala',
      talla: 'M',
      es_pieza_unica: false,
      costo_compra: 400,
      precio_detalle: 1100,
      precio_mayor: 900,
      stock_total: 2,
    });

    // Impide asignar el mismo código de barras a otro producto distinto
    expect(() =>
      store.saveProducto({
        codigo_barras: 'DY9001',
        nombre: 'Otro Producto',
        es_pieza_unica: false,
        costo_compra: 100,
        precio_detalle: 300,
        precio_mayor: 250,
        stock_total: 1,
      })
    ).toThrow(/ya pertenece/i);

    // Reservar 2 unidades en TikTok -> disponible = 0
    store.crearPedido({
      cliente: { nombre: 'Clienta Live' },
      creado_por: admin.id,
      items: [{ producto: prod, cantidad: 2, tipo_precio: 'DETALLE' }],
      estado_pago: 'PENDIENTE',
      tipo_entrega: 'RECOGER_TIENDA',
    });

    // Intentar venderlo en tienda física debe fallar
    expect(() =>
      store.crearVenta({
        canal: 'TIENDA_FISICA',
        usuario_id: admin.id,
        items: [{ producto: prod, cantidad: 1, tipo_precio: 'DETALLE' }],
        metodo_pago: 'EFECTIVO',
      })
    ).toThrow(/Stock disponible insuficiente/i);

    // Crear otro producto, vender 1 unidad, anular venta y comprobar que impide devolver venta anulada
    const prod2 = store.saveProducto({
      codigo_barras: 'DY9002',
      nombre: 'Blusa Marfil',
      talla: 'S',
      es_pieza_unica: false,
      costo_compra: 200,
      precio_detalle: 600,
      precio_mayor: 500,
      stock_total: 2,
    });
    const venta = store.crearVenta({
      canal: 'TIENDA_FISICA',
      usuario_id: admin.id,
      items: [{ producto: prod2, cantidad: 1, tipo_precio: 'DETALLE' }],
      metodo_pago: 'EFECTIVO',
    });
    store.anularVenta(venta.id, admin.id, 'Prueba');
    expect(() =>
      store.registrarDevolucion({
        venta_original_id: venta.id,
        autorizado_por_admin_id: admin.id,
        producto_id: prod2.id,
        cantidad: 1,
        tipo: 'SALDO_A_FAVOR',
        motivo: 'Inválida',
      })
    ).toThrow(/venta anulada/i);
  });

  it('persiste el borrador del carrito y tickets en espera (F8) tras cerrar y reabrir SQLite', () => {
    const dir = mkdtempSync(join(tmpdir(), 'yazlin-pos-draft-'));
    tempDirs.push(dir);
    const dbFile = join(dir, 'draft.sqlite');

    const store1 = new SqlitePosStore(dbFile);
    const prod = store1.saveProducto({
      codigo_barras: 'DY7771',
      nombre: 'Vestido Satinado Dorado',
      talla: 'M',
      es_pieza_unica: false,
      costo_compra: 500,
      precio_detalle: 1450,
      precio_mayor: 1200,
      stock_total: 4,
    });

    store1.saveLocalState('pos_draft_state', {
      cart: [{ producto: prod, cantidad: 2, tipo_precio: 'DETALLE' }],
      heldTickets: [
        {
          id: 'hold-1',
          label: 'Ana Pérez',
          items: [{ producto: prod, cantidad: 1, tipo_precio: 'DETALLE' }],
          descuentoValor: 50,
          descuentoModo: 'RD',
          clienteId: '',
          createdAt: '02:10 p. m.',
        },
      ],
      descuentoValor: 100,
      descuentoModo: 'RD',
      clienteId: 'cli-1',
      updatedAt: new Date().toISOString(),
    });
    store1.close();

    // Reabrir nueva instancia sobre el mismo archivo
    const store2 = new SqlitePosStore(dbFile);
    activeStores.push(store2);
    const restored = store2.getLocalState<{
      cart: Array<{ cantidad: number }>;
      heldTickets: Array<{ id: string; label: string }>;
      descuentoValor: number;
    }>('pos_draft_state');

    expect(restored).not.toBeNull();
    expect(restored?.cart).toHaveLength(1);
    expect(restored?.cart[0].cantidad).toBe(2);
    expect(restored?.heldTickets).toHaveLength(1);
    expect(restored?.heldTickets[0].label).toBe('Ana Pérez');
    expect(restored?.descuentoValor).toBe(100);
  });

  it('limpia el carrito activo del borrador tras cobrar (cobrar → reiniciar → borrador vacío) conservando F8', () => {
    const dir = mkdtempSync(join(tmpdir(), 'yazlin-pos-clear-draft-'));
    tempDirs.push(dir);
    const dbFile = join(dir, 'sale-clear.sqlite');

    const store1 = new SqlitePosStore(dbFile);
    const admin = store1.loginWithPin('duena', '1234');
    const prod = store1.saveProducto({
      codigo_barras: 'DY8801',
      nombre: 'Blusa Seda Vino',
      talla: 'M',
      es_pieza_unica: false,
      costo_compra: 400,
      precio_detalle: 950,
      precio_mayor: 800,
      stock_total: 6,
    });

    store1.saveLocalState('pos_draft_state', {
      cart: [{ producto: prod, cantidad: 2, tipo_precio: 'DETALLE' }],
      heldTickets: [
        {
          id: 'hold-keep',
          label: 'Carmen',
          items: [{ producto: prod, cantidad: 1, tipo_precio: 'DETALLE' }],
          descuentoValor: 0,
          descuentoModo: 'RD',
          clienteId: '',
          createdAt: '03:00 p. m.',
        },
      ],
      descuentoValor: 50,
      descuentoModo: 'RD',
      clienteId: 'cli-x',
      ownerUserId: admin.id,
      updatedAt: new Date().toISOString(),
    });

    // Cobrar venta física dentro de tienda
    store1.crearVenta({
      canal: 'TIENDA_FISICA',
      usuario_id: admin.id,
      items: [{ producto: prod, cantidad: 2, tipo_precio: 'DETALLE' }],
      metodo_pago: 'EFECTIVO',
    });
    store1.close();

    // Reiniciar tienda y verificar que el carrito activo esté vacío y F8 siga intacto
    const store2 = new SqlitePosStore(dbFile);
    activeStores.push(store2);
    const afterReboot = store2.getLocalState<{
      cart: unknown[];
      heldTickets: Array<{ id: string }>;
      descuentoValor: number;
      clienteId: string;
    }>('pos_draft_state');

    expect(afterReboot?.cart).toEqual([]);
    expect(afterReboot?.descuentoValor).toBe(0);
    expect(afterReboot?.clienteId).toBe('');
    expect(afterReboot?.heldTickets).toHaveLength(1);
    expect(afterReboot?.heldTickets[0].id).toBe('hold-keep');
  });
});
