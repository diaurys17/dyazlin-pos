import { describe, expect, it } from 'vitest';
import {
  assertCanDeleteUsuario,
  calculateCartTotals,
  calculateCashChange,
  calculateCuadreVariance,
  canPerformAction,
  compactCustomPermissions,
  generateCompactBarcode,
  humanizePosError,
  normalizeMultilineText,
  prepareUsuarioSave,
} from './logic';
import {
  classifyDraftRecovery,
  DRAFT_STALE_AGE_MS,
  idbGetValue,
  idbSetValue,
  normalizePosDraftState,
  reconcileDraftWithCatalog,
} from './localDeviceStore';
import {
  buildDigitalBoutiqueInvoiceHtml,
  buildEscPosReceipt,
  buildReceiptHtml,
  buildTsplLabels,
} from './templates';
import type { Producto, Usuario, Venta } from './types';

const sampleProduct: Producto = {
  id: 'p1',
  codigo_barras: 'DY00101',
  nombre: 'Blusa Rib Negra',
  categoria_id: 'cat1',
  talla: 'M',
  color: 'Negro',
  es_pieza_unica: false,
  costo_compra: 220,
  precio_detalle: 500,
  precio_mayor: 380,
  minimo_mayor: 3,
  stock_total: 20,
  stock_reservado: 2,
  stock_disponible: 18,
  imagen_url: null,
  activo: true,
  created_at: '2026-11-25T10:00:00Z',
  updated_at: '2026-11-25T10:00:00Z',
};

describe('Lógica de negocio D\'Yazlin POS', () => {
  it('aplica precio detalle y cambia automáticamente a precio mayor al alcanzar el mínimo', () => {
    const detalle = calculateCartTotals([
      { producto: sampleProduct, cantidad: 2, tipo_precio: 'DETALLE' },
    ]);
    expect(detalle.total).toBe(1000);
    expect(detalle.items[0].tipo_precio).toBe('DETALLE');

    const mayor = calculateCartTotals([
      { producto: sampleProduct, cantidad: 3, tipo_precio: 'DETALLE' },
    ]);
    expect(mayor.total).toBe(1140); // 3 * 380
    expect(mayor.items[0].tipo_precio).toBe('MAYOR');
  });

  it('mantiene ITBIS en 0 en modo INTERNO y lo calcula en modo ECF', () => {
    const interno = calculateCartTotals(
      [{ producto: sampleProduct, cantidad: 1, tipo_precio: 'DETALLE' }],
      { modoFiscal: 'INTERNO', tasaItbis: 0.18 }
    );
    expect(interno.itbis_total).toBe(0);
    expect(interno.total).toBe(500);

    const ecf = calculateCartTotals(
      [{ producto: sampleProduct, cantidad: 1, tipo_precio: 'DETALLE' }],
      { modoFiscal: 'ECF', tasaItbis: 0.18 }
    );
    expect(ecf.itbis_total).toBe(90);
    expect(ecf.total).toBe(590);
  });

  it('calcula cambio de efectivo y cuadre de caja correctamente', () => {
    expect(calculateCashChange(750, 1000)).toBe(250);
    expect(calculateCashChange(750, 700)).toBe(0);

    const cuadre = calculateCuadreVariance(
      {
        fondo_inicial: 2000,
        efectivo_esperado: 3500,
        tarjeta_esperado: 1500,
        transferencia_esperado: 800,
      },
      {
        efectivo_contado: 5400, // faltan 100 vs (2000 + 3500)
        tarjeta_contado: 1500,
        transferencia_contado: 800,
      }
    );
    expect(cuadre.diferencia_efectivo).toBe(-100);
    expect(cuadre.diferencia_total).toBe(-100);
  });

  it('separa permisos estrictamente entre roles y respeta permisos personalizados', () => {
    expect(canPerformAction('ADMIN', 'VER_COSTOS_GANANCIAS')).toBe(true);
    expect(canPerformAction('SUPERVISOR', 'ANULAR_VENTA')).toBe(true);
    expect(canPerformAction('SUPERVISOR', 'VER_REPORTES_FINANCIEROS')).toBe(false);
    expect(canPerformAction('CAJERA', 'VER_COSTOS_GANANCIAS')).toBe(false);
    expect(canPerformAction('TIKTOK', 'ANULAR_VENTA')).toBe(false);

    expect(
      canPerformAction(
        { rol: 'CAJERA', permisos: { EDITAR_PRODUCTOS_PRECIOS: true } },
        'EDITAR_PRODUCTOS_PRECIOS'
      )
    ).toBe(true);
    expect(
      canPerformAction({ rol: 'SUPERVISOR', permisos: { ANULAR_VENTA: false } }, 'ANULAR_VENTA')
    ).toBe(false);
    expect(compactCustomPermissions('CAJERA', { EDITAR_PRODUCTOS_PRECIOS: false })).toBeNull();
  });

  it('protege al admin principal y conserva el PIN al editar sin cambiar clave', () => {
    const rootAdmin: Usuario = {
      id: '11111111-1111-1111-1111-111111111111',
      nombre: 'Administradora',
      username: 'duena',
      pin_caja: '9999',
      rol: 'ADMIN',
      activo: true,
      telefono: '',
      notas: '',
      permisos: null,
      es_protegido: true,
      ultimo_acceso: null,
      created_at: '2026-11-26T00:00:00Z',
      updated_at: '2026-11-26T00:00:00Z',
    };
    const cashier: Usuario = {
      ...rootAdmin,
      id: '33333333-3333-3333-3333-333333333333',
      nombre: 'Cajero',
      username: 'caja1',
      pin_caja: '0001',
      rol: 'CAJERA',
      es_protegido: false,
    };

    const editedAdmin = prepareUsuarioSave(
      { id: rootAdmin.id, nombre: 'Dueña Principal', username: 'duena', rol: 'ADMIN' },
      [rootAdmin, cashier],
      '2026-11-26T01:00:00Z',
      () => 'unused'
    );
    expect(editedAdmin.pin_caja).toBe('9999');
    expect(editedAdmin.nombre).toBe('Dueña Principal');

    expect(() =>
      prepareUsuarioSave(
        { id: rootAdmin.id, nombre: 'Admin', username: 'duena', rol: 'CAJERA' },
        [rootAdmin, cashier],
        '2026-11-26T01:00:00Z',
        () => 'unused'
      )
    ).toThrow(/protegido/i);

    expect(() =>
      assertCanDeleteUsuario(rootAdmin, 'other-id', [rootAdmin, cashier])
    ).toThrow(/no se puede eliminar/i);
  });

  it('genera códigos compactos aptos para etiquetas de 1.25 x 1.00', () => {
    const code = generateCompactBarcode('BLU', 42);
    expect(code).toBe('BLU00042');
    expect(code.length).toBeLessThanOrEqual(10);
  });

  it('incluye pulso ESC/POS de apertura de gaveta RJ11 cuando hay pago en efectivo', () => {
    const venta: Venta = {
      id: 'v1',
      numero_ticket: 'T-000123',
      canal: 'TIENDA_FISICA',
      cliente_id: null,
      usuario_id: 'u1',
      turno_caja_id: 't1',
      subtotal: 500,
      descuento_total: 0,
      itbis_total: 0,
      costo_envio: 0,
      total: 500,
      metodo_pago: 'EFECTIVO',
      monto_efectivo: 500,
      monto_tarjeta: 0,
      monto_transferencia: 0,
      monto_vale: 0,
      vale_codigo_usado: null,
      referencia_transferencia: null,
      cambio_devuelto: 0,
      estado: 'COMPLETADA',
      tipo_comprobante: 'INT',
      ncf_ecf: null,
      dgii_estado: null,
      dgii_track_id: null,
      dgii_qr_url: null,
      created_at: '2026-11-25T15:00:00Z',
      items: [],
    };
    const bytes = buildEscPosReceipt(venta, {
      nombre_tienda: "D'YAZLIN VARIEDADES",
      eslogan: 'Moda y Estilo',
      telefono: '809-000-0000',
      direccion: 'Santiago',
      rnc: null,
      pie_ticket: 'Gracias por su compra',
      abrir_gaveta_automatico: true,
    });
    // Verifica que contenga ESC p (0x1b, 0x70) al final para abrir gaveta RJ11
    const hasDrawerKick = bytes.some((b, idx) => b === 0x1b && bytes[idx + 1] === 0x70);
    expect(hasDrawerKick).toBe(true);
  });

  it('genera comandos TSPL exactos para etiquetas de 1.25 x 1.00 pulgadas', () => {
    const tspl = buildTsplLabels([
      {
        codigo_barras: 'DY00101',
        nombre: 'Blusa Rib Negra',
        talla: 'M',
        precio_detalle: 500,
        copias: 4,
      },
    ]);
    expect(tspl).toContain('SIZE 31.75 mm, 25.4 mm');
    expect(tspl).toContain('BARCODE 12,52,"128"');
    expect(tspl).toContain('PRINT 1,4');
  });

  it('genera Factura Digital Boutique con marco dorado y monograma DY', () => {
    const venta: Venta = {
      id: 'v2',
      numero_ticket: 'T-999001',
      canal: 'TIENDA_FISICA',
      cliente_id: null,
      cliente_nombre: 'Laura Méndez',
      usuario_id: 'u1',
      turno_caja_id: 't1',
      subtotal: 1200,
      descuento_total: 0,
      itbis_total: 0,
      costo_envio: 0,
      total: 1200,
      metodo_pago: 'TRANSFERENCIA',
      monto_efectivo: 0,
      monto_tarjeta: 0,
      monto_transferencia: 1200,
      monto_vale: 0,
      vale_codigo_usado: null,
      referencia_transferencia: 'REF-1',
      cambio_devuelto: 0,
      estado: 'COMPLETADA',
      tipo_comprobante: 'INT',
      ncf_ecf: null,
      dgii_estado: null,
      dgii_track_id: null,
      dgii_qr_url: null,
      created_at: '2026-11-25T18:00:00Z',
      items: [],
    };
    const html = buildDigitalBoutiqueInvoiceHtml(
      { kind: 'VENTA', venta },
      {
        nombre_tienda: "D'YAZLIN VARIEDADES",
        eslogan: 'Variedades',
        telefono: '809-000-0000',
        direccion: 'Santiago',
        pie_ticket: 'Gracias',
      }
    );
    expect(html).toContain('#C5A059');
    expect(html).toContain('#FAF8F5');
    expect(html).toContain('Laura Méndez');

    expect(normalizeMultilineText('Hola\\nAdios')).toBe('Hola\nAdios');
    const htmlConSalto = buildReceiptHtml(venta, {
      nombre_tienda: "D'YAZLIN",
      eslogan: '',
      telefono: '',
      direccion: '',
      rnc: null,
      pie_ticket: 'Gracias!\\nVuelva pronto',
    });
    expect(htmlConSalto).not.toContain('\\n');
    expect(htmlConSalto).toContain('Gracias!<br/>Vuelva pronto');
  });

  it('humanizes raw network and database errors into actionable Spanish text', () => {
    expect(humanizePosError(new Error('TypeError: Failed to fetch'))).toContain(
      'No hay conexión con la nube'
    );
    expect(humanizePosError({ message: 'duplicate key value violates unique constraint "productos_codigo_barras_key"' })).toContain(
      'ya pertenece a otra prenda'
    );
    expect(humanizePosError('', 'Error de respaldo')).toBe('Error de respaldo');
  });

  it('normaliza borrador de caja, reconcilia stock/precios con avisos y clasifica recuperación', async () => {
    const rawDraft = normalizePosDraftState({
      cart: [
        { producto: sampleProduct, cantidad: 5, tipo_precio: 'DETALLE' },
        {
          producto: { ...sampleProduct, id: 'p-removed', nombre: 'Vestido Agotado' },
          cantidad: 1,
          tipo_precio: 'DETALLE',
        },
      ],
      heldTickets: [
        {
          id: 'h1',
          label: 'Clienta VIP',
          items: [{ producto: sampleProduct, cantidad: 4, tipo_precio: 'DETALLE' }],
          descuentoValor: 25,
          descuentoModo: 'RD',
          clienteId: '',
          createdAt: '01:55',
        },
        { id: 'empty-invalid', label: 'Vacío', items: [] },
      ],
      descuentoValor: -10,
      descuentoModo: 'PCT',
      ownerUserId: 'user-a',
    });

    expect(rawDraft.cart).toHaveLength(2);
    expect(rawDraft.heldTickets).toHaveLength(1);
    expect(rawDraft.descuentoValor).toBe(0);
    expect(rawDraft.ownerUserId).toBe('user-a');

    const updatedCatalog: Producto[] = [
      { ...sampleProduct, precio_detalle: 620, stock_disponible: 2 },
    ];
    const result = reconcileDraftWithCatalog(rawDraft, updatedCatalog);
    expect(result.changed).toBe(true);
    expect(result.draft.cart[0].cantidad).toBe(2);
    expect(result.draft.heldTickets[0].items[0].cantidad).toBe(2);
    expect(result.warnings.some((w) => w.includes('el precio cambió de RD$ 500 a RD$ 620'))).toBe(
      true
    );
    expect(result.warnings.some((w) => w.includes('Vestido Agotado'))).toBe(true);

    const nowMs = Date.parse('2026-11-27T12:00:00Z');
    const freshSameUser = { ...result.draft, updatedAt: '2026-11-27T11:30:00Z' };
    expect(classifyDraftRecovery(freshSameUser, 'user-a', nowMs).mode).toBe('AUTO_RESTORED');
    expect(classifyDraftRecovery(freshSameUser, 'user-b', nowMs).mode).toBe('CONFIRM_OTHER_USER');

    const staleDraft = {
      ...result.draft,
      updatedAt: new Date(nowMs - DRAFT_STALE_AGE_MS - 60_000).toISOString(),
    };
    expect(classifyDraftRecovery(staleDraft, 'user-a', nowMs).mode).toBe('CONFIRM_STALE');

    await idbSetValue('pos_draft_test', result.draft);
    const loaded = await idbGetValue<typeof result.draft>('pos_draft_test');
    expect(loaded?.heldTickets[0].id).toBe('h1');
    await idbSetValue('pos_draft_test', null);
    expect(await idbGetValue('pos_draft_test')).toBeNull();
  });
});
