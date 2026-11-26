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

  it('reserva stock en pedidos TikTok, permite cancelar liberando stock y facturar al completar', () => {
    const store = createTempStore();
    const tiktokUser = store.loginWithPin('tiktok1', '0002');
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
});
