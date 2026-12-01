import { formatDateDO, formatRD, normalizeMultilineText } from './logic';
import type {
  DevolucionVale,
  EtiquetaPrintItem,
  PedidoTiktok,
  TiendaConfig,
  TurnoCaja,
  Venta,
} from './types';

const LINE_WIDTH = 48;

export function sanitizeThermalText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ñ/g, 'n')
    .replace(/Ñ/g, 'N')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function padRight(text: string, len: number): string {
  const clean = sanitizeThermalText(text);
  if (clean.length >= len) return clean.slice(0, len);
  return clean + ' '.repeat(len - clean.length);
}

function rowColumns(left: string, right: string, width = LINE_WIDTH): string {
  const r = sanitizeThermalText(right);
  const maxLeft = Math.max(4, width - r.length - 1);
  const l = padRight(left, maxLeft);
  return l + ' '.repeat(Math.max(1, width - l.length - r.length)) + r;
}

function centerText(text: string, width = LINE_WIDTH): string {
  const clean = sanitizeThermalText(text).slice(0, width);
  const leftPad = Math.floor((width - clean.length) / 2);
  return ' '.repeat(Math.max(0, leftPad)) + clean;
}

function divider(char = '-', width = LINE_WIDTH): string {
  return char.repeat(width);
}

const ESC = 0x1b;
const GS = 0x1d;

export const ESC_POS_INIT = [ESC, 0x40];
export const ESC_POS_ALIGN_LEFT = [ESC, 0x61, 0x00];
export const ESC_POS_ALIGN_CENTER = [ESC, 0x61, 0x01];
export const ESC_POS_BOLD_ON = [ESC, 0x45, 0x01];
export const ESC_POS_BOLD_OFF = [ESC, 0x45, 0x00];
export const ESC_POS_DOUBLE_ON = [GS, 0x21, 0x11];
export const ESC_POS_NORMAL_SIZE = [GS, 0x21, 0x00];
export const ESC_POS_CUT = [GS, 0x56, 0x42, 0x03];
export const ESC_POS_OPEN_DRAWER_PIN2 = [ESC, 0x70, 0x00, 0x19, 0xfa];
export const ESC_POS_OPEN_DRAWER_PIN5 = [ESC, 0x70, 0x01, 0x19, 0xfa];

export function buildOpenDrawerBytes(): Uint8Array {
  return new Uint8Array([...ESC_POS_INIT, ...ESC_POS_OPEN_DRAWER_PIN2, ...ESC_POS_OPEN_DRAWER_PIN5]);
}

function pushText(bytes: number[], line: string): void {
  const clean = sanitizeThermalText(line);
  for (let i = 0; i < clean.length; i += 1) {
    bytes.push(clean.charCodeAt(i));
  }
  bytes.push(0x0a);
}

export function buildEscPosReceipt(
  venta: Venta,
  config: Pick<
    TiendaConfig,
    'nombre_tienda' | 'eslogan' | 'telefono' | 'direccion' | 'rnc' | 'pie_ticket' | 'abrir_gaveta_automatico'
  >,
  options: { openDrawer?: boolean } = {}
): Uint8Array {
  const bytes: number[] = [...ESC_POS_INIT];

  bytes.push(...ESC_POS_ALIGN_CENTER, ...ESC_POS_BOLD_ON, ...ESC_POS_DOUBLE_ON);
  pushText(bytes, '[ DY ]');
  pushText(bytes, config.nombre_tienda);
  bytes.push(...ESC_POS_NORMAL_SIZE, ...ESC_POS_BOLD_OFF);

  if (config.eslogan) pushText(bytes, `* ${config.eslogan} *`);
  if (config.direccion) pushText(bytes, config.direccion);
  if (config.telefono) pushText(bytes, `Tel: ${config.telefono}`);
  if (config.rnc) pushText(bytes, `RNC: ${config.rnc}`);

  bytes.push(...ESC_POS_ALIGN_LEFT);
  pushText(bytes, divider('='));
  pushText(
    bytes,
    rowColumns(
      `Ticket: ${venta.numero_ticket}`,
      venta.canal === 'TIKTOK_ENVIO' ? 'TIKTOK / ENVIO' : 'BOUTIQUE'
    )
  );
  pushText(bytes, `Fecha: ${formatDateDO(venta.created_at)}`);
  if (venta.usuario_nombre) pushText(bytes, `Atendido por: ${venta.usuario_nombre}`);
  if (venta.cliente_nombre) pushText(bytes, `Clienta: ${venta.cliente_nombre}`);
  if (venta.ncf_ecf) {
    pushText(bytes, `${venta.tipo_comprobante}: ${venta.ncf_ecf}`);
  }
  pushText(bytes, divider('-'));
  pushText(bytes, rowColumns('CANT  PRENDA / TALLA', 'IMPORTE'));
  pushText(bytes, divider('-'));

  for (const item of venta.items ?? []) {
    const desc = `${item.cantidad}x ${item.nombre_snapshot} [${item.talla_snapshot}]`;
    pushText(bytes, rowColumns(desc, formatRD(item.subtotal)));
    if (item.tipo_precio === 'MAYOR') {
      pushText(bytes, `   * Precio Mayor (${formatRD(item.precio_unitario)} c/u)`);
    }
    if (item.descuento > 0) {
      pushText(bytes, `   * Desc: -${formatRD(item.descuento)}`);
    }
  }

  pushText(bytes, divider('-'));
  pushText(bytes, rowColumns('Subtotal:', formatRD(venta.subtotal)));
  if (venta.descuento_total > 0) {
    pushText(bytes, rowColumns('Descuento:', `-${formatRD(venta.descuento_total)}`));
  }
  if (venta.itbis_total > 0) {
    pushText(bytes, rowColumns('ITBIS:', formatRD(venta.itbis_total)));
  }
  if (venta.costo_envio > 0) {
    pushText(bytes, rowColumns('Envio:', formatRD(venta.costo_envio)));
  }

  bytes.push(...ESC_POS_BOLD_ON, ...ESC_POS_DOUBLE_ON);
  pushText(bytes, rowColumns('TOTAL:', formatRD(venta.total), 24));
  bytes.push(...ESC_POS_NORMAL_SIZE, ...ESC_POS_BOLD_OFF);

  pushText(bytes, divider('-'));
  pushText(bytes, rowColumns('Metodo Pago:', venta.metodo_pago));
  if (venta.monto_efectivo > 0) pushText(bytes, rowColumns('Efectivo:', formatRD(venta.monto_efectivo)));
  if (venta.monto_tarjeta > 0) pushText(bytes, rowColumns('Tarjeta:', formatRD(venta.monto_tarjeta)));
  if (venta.monto_transferencia > 0) {
    pushText(bytes, rowColumns('Transferencia:', formatRD(venta.monto_transferencia)));
    if (venta.referencia_transferencia) pushText(bytes, `Ref Transf: ${venta.referencia_transferencia}`);
  }
  if (venta.monto_vale > 0) pushText(bytes, rowColumns('Vale aplicado:', formatRD(venta.monto_vale)));
  if (venta.cambio_devuelto > 0) pushText(bytes, rowColumns('Devuelta:', formatRD(venta.cambio_devuelto)));

  if (venta.dgii_qr_url) {
    pushText(bytes, divider('-'));
    pushText(bytes, centerText(`DGII e-CF: ${venta.dgii_qr_url}`));
  }

  pushText(bytes, divider('='));
  bytes.push(...ESC_POS_ALIGN_CENTER);
  if (config.pie_ticket) {
    for (const line of normalizeMultilineText(config.pie_ticket).split('\n')) {
      pushText(bytes, line);
    }
  }
  pushText(bytes, '');
  pushText(bytes, '');
  bytes.push(...ESC_POS_CUT);

  const shouldKickDrawer =
    (options.openDrawer ?? config.abrir_gaveta_automatico) &&
    (venta.monto_efectivo > 0 || venta.metodo_pago === 'EFECTIVO');
  if (shouldKickDrawer) {
    bytes.push(...ESC_POS_OPEN_DRAWER_PIN2, ...ESC_POS_OPEN_DRAWER_PIN5);
  }

  return new Uint8Array(bytes);
}

export function buildEscPosShippingLabel(
  pedido: PedidoTiktok,
  config: Pick<TiendaConfig, 'nombre_tienda' | 'telefono'>
): Uint8Array {
  const bytes: number[] = [...ESC_POS_INIT];

  bytes.push(...ESC_POS_ALIGN_CENTER, ...ESC_POS_BOLD_ON, ...ESC_POS_DOUBLE_ON);
  pushText(bytes, 'GUIA DE ENVIO');
  bytes.push(...ESC_POS_NORMAL_SIZE);
  pushText(bytes, `[ DY ] ${config.nombre_tienda}`);
  bytes.push(...ESC_POS_BOLD_OFF);
  if (config.telefono) pushText(bytes, `Tel Tienda: ${config.telefono}`);

  bytes.push(...ESC_POS_ALIGN_LEFT);
  pushText(bytes, divider('='));
  bytes.push(...ESC_POS_BOLD_ON);
  pushText(bytes, `PEDIDO: ${pedido.numero_pedido}`);
  pushText(bytes, `DESTINATARIO: ${pedido.cliente?.nombre ?? 'Clienta TikTok'}`);
  bytes.push(...ESC_POS_BOLD_OFF);
  if (pedido.cliente?.usuario_tiktok) pushText(bytes, `TikTok: ${pedido.cliente.usuario_tiktok}`);
  if (pedido.cliente?.whatsapp) pushText(bytes, `WhatsApp: ${pedido.cliente.whatsapp}`);
  if (pedido.cliente?.ciudad_provincia) pushText(bytes, `Ciudad/Prov: ${pedido.cliente.ciudad_provincia}`);
  if (pedido.cliente?.direccion) pushText(bytes, `Direccion: ${pedido.cliente.direccion}`);

  pushText(bytes, divider('-'));
  pushText(bytes, `Entrega: ${pedido.tipo_entrega}`);
  if (pedido.empresa_envio) pushText(bytes, `Transporte: ${pedido.empresa_envio}`);
  pushText(bytes, `Estado Pago: ${pedido.estado_pago}`);

  const pendienteCobro = Math.max(0, pedido.total_pedido - pedido.monto_abonado);
  if (pendienteCobro > 0) {
    bytes.push(...ESC_POS_BOLD_ON);
    pushText(bytes, rowColumns('PENDIENTE COBRAR:', formatRD(pendienteCobro)));
    bytes.push(...ESC_POS_BOLD_OFF);
  } else {
    pushText(bytes, 'PAGADO COMPLETAMENTE');
  }

  pushText(bytes, divider('-'));
  pushText(bytes, `PRENDAS (${pedido.items.reduce((acc, i) => acc + i.cantidad, 0)}):`);
  for (const item of pedido.items) {
    pushText(bytes, `- ${item.cantidad}x ${item.nombre_snapshot} (${item.talla_snapshot})`);
  }
  if (pedido.notas) {
    pushText(bytes, divider('-'));
    pushText(bytes, `Notas: ${pedido.notas}`);
  }
  pushText(bytes, divider('='));
  pushText(bytes, '');
  pushText(bytes, '');
  bytes.push(...ESC_POS_CUT);
  return new Uint8Array(bytes);
}

export function buildEscPosCashClose(
  turno: TurnoCaja,
  config: Pick<TiendaConfig, 'nombre_tienda'>
): Uint8Array {
  const bytes: number[] = [...ESC_POS_INIT];
  bytes.push(...ESC_POS_ALIGN_CENTER, ...ESC_POS_BOLD_ON);
  pushText(bytes, `[ DY ] ${config.nombre_tienda}`);
  pushText(bytes, 'CIERRE / CUADRE DE CAJA');
  bytes.push(...ESC_POS_BOLD_OFF, ...ESC_POS_ALIGN_LEFT);

  pushText(bytes, divider('='));
  pushText(bytes, `Cajero/a: ${turno.usuario_nombre ?? turno.usuario_id}`);
  pushText(bytes, `Apertura: ${formatDateDO(turno.fecha_apertura)}`);
  pushText(bytes, `Cierre:   ${formatDateDO(turno.fecha_cierre)}`);
  pushText(bytes, divider('-'));
  pushText(bytes, rowColumns('Fondo Inicial:', formatRD(turno.fondo_inicial)));
  pushText(bytes, rowColumns('Ventas Efectivo:', formatRD(turno.efectivo_esperado)));
  pushText(bytes, rowColumns('Ventas Tarjeta:', formatRD(turno.tarjeta_esperado)));
  pushText(bytes, rowColumns('Ventas Transf.:', formatRD(turno.transferencia_esperado)));
  pushText(bytes, divider('-'));
  pushText(bytes, rowColumns('Efectivo Contado:', formatRD(turno.efectivo_contado ?? 0)));
  pushText(bytes, rowColumns('Tarjeta Contado:', formatRD(turno.tarjeta_contado ?? 0)));
  pushText(bytes, rowColumns('Transf. Contada:', formatRD(turno.transferencia_contado ?? 0)));
  pushText(bytes, divider('-'));
  bytes.push(...ESC_POS_BOLD_ON);
  pushText(bytes, rowColumns('Diferencia Total:', formatRD(turno.diferencia ?? 0)));
  bytes.push(...ESC_POS_BOLD_OFF);
  if (turno.notas_cierre) pushText(bytes, `Notas: ${turno.notas_cierre}`);
  pushText(bytes, divider('='));
  pushText(bytes, '');
  pushText(bytes, 'Firma Cajero/a: _____________________');
  pushText(bytes, '');
  pushText(bytes, 'Firma Admin:    _____________________');
  pushText(bytes, '');
  bytes.push(...ESC_POS_CUT);
  return new Uint8Array(bytes);
}

/**
 * Comandos ESC/POS 80mm para imprimir Vale / Nota de Crédito con estética boutique.
 */
export function buildValeEscPos(
  vale: DevolucionVale,
  config: Pick<
    TiendaConfig,
    'nombre_tienda' | 'eslogan' | 'telefono' | 'direccion' | 'rnc' | 'pie_ticket'
  >
): Uint8Array {
  const bytes: number[] = [...ESC_POS_INIT];

  bytes.push(...ESC_POS_ALIGN_CENTER, ...ESC_POS_BOLD_ON, ...ESC_POS_DOUBLE_ON);
  pushText(bytes, '[ DY ]');
  pushText(bytes, config.nombre_tienda);
  bytes.push(...ESC_POS_NORMAL_SIZE, ...ESC_POS_BOLD_OFF);

  if (config.eslogan) pushText(bytes, `* ${config.eslogan} *`);
  if (config.direccion) pushText(bytes, config.direccion);
  if (config.telefono) pushText(bytes, `Tel: ${config.telefono}`);
  if (config.rnc) pushText(bytes, `RNC: ${config.rnc}`);

  pushText(bytes, divider('='));
  bytes.push(...ESC_POS_BOLD_ON);
  pushText(bytes, 'VALE / NOTA DE CREDITO');
  pushText(bytes, '');
  bytes.push(...ESC_POS_DOUBLE_ON);
  pushText(bytes, vale.codigo_vale);
  pushText(bytes, `FAVOR: ${formatRD(vale.saldo_disponible)}`);
  bytes.push(...ESC_POS_NORMAL_SIZE, ...ESC_POS_BOLD_OFF);

  if (vale.monto_credito !== vale.saldo_disponible) {
    pushText(bytes, `Monto original: ${formatRD(vale.monto_credito)}`);
  }

  bytes.push(...ESC_POS_ALIGN_LEFT);
  pushText(bytes, divider('-'));
  pushText(bytes, `Fecha emision: ${formatDateDO(vale.created_at)}`);
  pushText(
    bytes,
    `Ticket origen: ${vale.numero_ticket_origen ?? vale.venta_original_id.slice(0, 8)}`
  );
  pushText(
    bytes,
    `Prenda devuelta: ${vale.prenda_devuelta?.trim() || 'Registrada en inventario'}`
  );
  if (vale.cliente_nombre) pushText(bytes, `Clienta: ${vale.cliente_nombre}`);
  if (vale.autorizado_por_nombre) pushText(bytes, `Autorizado por: ${vale.autorizado_por_nombre}`);
  if (vale.motivo) pushText(bytes, `Motivo: ${vale.motivo}`);

  pushText(bytes, divider('-'));
  bytes.push(...ESC_POS_ALIGN_CENTER, ...ESC_POS_BOLD_ON);
  pushText(bytes, 'CONDICION DE USO EN CAJA');
  bytes.push(...ESC_POS_BOLD_OFF);
  pushText(bytes, 'Presentar este codigo al pagar');
  pushText(bytes, 'con metodo de pago VALE en');
  pushText(bytes, config.nombre_tienda);
  pushText(bytes, 'No canjeable por dinero en efectivo.');

  pushText(bytes, divider('='));
  if (config.pie_ticket) {
    for (const line of normalizeMultilineText(config.pie_ticket).split('\n')) {
      pushText(bytes, line);
    }
  }
  pushText(bytes, '');
  pushText(bytes, '');
  bytes.push(...ESC_POS_CUT);
  return new Uint8Array(bytes);
}

/**
 * Comandos TSPL calibrados a 1.25" x 1.00" (31.75mm x 25.4mm) con monograma DY.
 */
export function buildTsplLabels(
  items: EtiquetaPrintItem[],
  nombreTiendaCorto = "DY D'YAZLIN"
): string {
  const cmds: string[] = [
    'SIZE 31.75 mm, 25.4 mm',
    'GAP 2.5 mm, 0 mm',
    'DIRECTION 1',
    'REFERENCE 0,0',
    'SET CUTTER OFF',
  ];

  const storeHeader = sanitizeThermalText(nombreTiendaCorto).slice(0, 12);

  for (const item of items) {
    const copias = Math.max(1, Math.min(500, Math.floor(item.copias)));
    const talla = sanitizeThermalText(item.talla || 'U').slice(0, 6);
    const nombre = sanitizeThermalText(item.nombre).slice(0, 20);
    const codigo = sanitizeThermalText(item.codigo_barras).slice(0, 14);
    const precio = `RD$ ${Math.round(item.precio_detalle).toLocaleString('en-US')}`;

    cmds.push('CLS');
    cmds.push(`TEXT 10,8,"1",0,1,1,"DY|${storeHeader} T:${talla}"`);
    cmds.push(`TEXT 10,30,"1",0,1,1,"${nombre}"`);
    cmds.push(`BARCODE 12,52,"128",62,1,0,2,4,"${codigo}"`);
    cmds.push(`TEXT 10,148,"3",0,1,1,"${precio}"`);
    cmds.push(`PRINT 1,${copias}`);
  }

  return cmds.join('\r\n') + '\r\n';
}

function wrap80mmHtml(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { size: 80mm auto; margin: 2mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 11.5px; width: 74mm; margin: 0 auto; color: #111; }
  .center { text-align: center; }
  .serif { font-family: Georgia, 'Times New Roman', serif; }
  .monogram { display:inline-block; border:1.5px solid #111; padding:3px 8px; font-weight:bold; font-size:15px; letter-spacing:2px; margin-bottom:4px; }
  .line { border-top: 1px dotted #444; margin: 7px 0; }
  .line-strong { border-top: 1.5px solid #111; margin: 7px 0; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  .row-val { text-align: right; white-space: nowrap; }
  .badge { border: 1px solid #000; padding: 0 3px; font-size: 10px; font-weight: bold; }
</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

/**
 * Ticket térmico 80mm estilizado para impresión HTML / respaldo.
 */
export function buildReceiptHtml(
  venta: Venta,
  config: Pick<TiendaConfig, 'nombre_tienda' | 'eslogan' | 'telefono' | 'direccion' | 'rnc' | 'pie_ticket'>
): string {
  const rows = (venta.items ?? [])
    .map(
      (i) => `
      <tr>
        <td style="padding:3px 0;">
          <b>${i.cantidad}x</b> ${escapeHtml(i.nombre_snapshot)}
          <span class="badge">${escapeHtml(i.talla_snapshot)}</span>
        </td>
        <td class="row-val" style="padding:3px 0;font-weight:bold;">${formatRD(i.subtotal)}</td>
      </tr>`
    )
    .join('');

  return wrap80mmHtml(
    `Ticket ${venta.numero_ticket}`,
    `
  <div class="center">
    <div class="monogram serif">DY</div>
    <div class="serif" style="font-size:16px;font-weight:bold;letter-spacing:1px;">${escapeHtml(config.nombre_tienda)}</div>
    ${config.eslogan ? `<div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;">• ${escapeHtml(config.eslogan)} •</div>` : ''}
    ${config.direccion ? `<div style="font-size:10px;margin-top:2px;">${escapeHtml(config.direccion)}</div>` : ''}
    ${config.telefono ? `<div style="font-size:10px;">Tel: ${escapeHtml(config.telefono)}</div>` : ''}
    ${config.rnc ? `<div style="font-size:10px;">RNC: ${escapeHtml(config.rnc)}</div>` : ''}
  </div>
  <div class="line"></div>
  <div style="font-size:10.5px;"><b>Ticket:</b> ${escapeHtml(venta.numero_ticket)} &nbsp;|&nbsp; ${venta.canal === 'TIKTOK_ENVIO' ? 'TikTok / Envío' : 'Tienda'}</div>
  <div style="font-size:10.5px;"><b>Fecha:</b> ${escapeHtml(formatDateDO(venta.created_at))}</div>
  ${venta.cliente_nombre ? `<div style="font-size:10.5px;"><b>Clienta:</b> ${escapeHtml(venta.cliente_nombre)}</div>` : ''}
  <div class="line"></div>
  <table>${rows}</table>
  <div class="line"></div>
  <table>
    <tr><td>Subtotal:</td><td class="row-val">${formatRD(venta.subtotal)}</td></tr>
    ${venta.descuento_total > 0 ? `<tr><td>Descuento:</td><td class="row-val">-${formatRD(venta.descuento_total)}</td></tr>` : ''}
    ${venta.costo_envio > 0 ? `<tr><td>Envío:</td><td class="row-val">${formatRD(venta.costo_envio)}</td></tr>` : ''}
    <tr style="font-size:14px;font-weight:900;"><td>TOTAL:</td><td class="row-val">${formatRD(venta.total)}</td></tr>
  </table>
  <div class="line"></div>
  <div style="font-size:10.5px;">Pago: <b>${escapeHtml(venta.metodo_pago)}</b> ${venta.cambio_devuelto > 0 ? `| Cambio: ${formatRD(venta.cambio_devuelto)}` : ''}</div>
  <div class="line"></div>
  <div class="center" style="font-size:10px;">${escapeHtml(normalizeMultilineText(config.pie_ticket)).replace(/\n/g, '<br/>')}</div>`
  );
}

/**
 * Guía de envío 80mm estilizada para impresión HTML limpia (Windows / PDF).
 */
export function buildShippingLabelHtml(
  pedido: PedidoTiktok,
  config: Pick<TiendaConfig, 'nombre_tienda' | 'telefono'>
): string {
  const totalPrendas = pedido.items.reduce((acc, i) => acc + i.cantidad, 0);
  const pendienteCobro = Math.max(0, pedido.total_pedido - pedido.monto_abonado);
  const itemsHtml = pedido.items
    .map(
      (i) => `
      <tr>
        <td style="padding:2.5px 0;">
          <b>${i.cantidad}x</b> ${escapeHtml(i.nombre_snapshot)}
          <span class="badge">${escapeHtml(i.talla_snapshot)}</span>
        </td>
      </tr>`
    )
    .join('');

  return wrap80mmHtml(
    `Guía ${pedido.numero_pedido}`,
    `
  <div class="center">
    <div style="font-size:15px;font-weight:900;letter-spacing:1.2px;">GUÍA DE ENVÍO</div>
    <div class="serif" style="font-size:13px;font-weight:bold;margin-top:2px;">[ DY ] ${escapeHtml(config.nombre_tienda)}</div>
    ${config.telefono ? `<div style="font-size:10px;">Tel Tienda: ${escapeHtml(config.telefono)}</div>` : ''}
  </div>
  <div class="line-strong"></div>
  <div style="font-size:11.5px;font-weight:bold;">PEDIDO: ${escapeHtml(pedido.numero_pedido)}</div>
  <div style="font-size:12px;font-weight:900;margin-top:2px;">DESTINATARIO: ${escapeHtml(pedido.cliente?.nombre ?? 'Clienta TikTok')}</div>
  ${pedido.cliente?.usuario_tiktok ? `<div style="font-size:10.5px;"><b>TikTok:</b> ${escapeHtml(pedido.cliente.usuario_tiktok)}</div>` : ''}
  ${pedido.cliente?.whatsapp ? `<div style="font-size:10.5px;"><b>WhatsApp:</b> ${escapeHtml(pedido.cliente.whatsapp)}</div>` : ''}
  ${pedido.cliente?.ciudad_provincia ? `<div style="font-size:10.5px;"><b>Ciudad/Prov:</b> ${escapeHtml(pedido.cliente.ciudad_provincia)}</div>` : ''}
  ${pedido.cliente?.direccion ? `<div style="font-size:10.5px;"><b>Dirección:</b> ${escapeHtml(pedido.cliente.direccion)}</div>` : ''}
  <div class="line"></div>
  <table>
    <tr><td>Entrega:</td><td class="row-val"><b>${escapeHtml(pedido.tipo_entrega)}</b></td></tr>
    ${pedido.empresa_envio ? `<tr><td>Transporte:</td><td class="row-val">${escapeHtml(pedido.empresa_envio)}</td></tr>` : ''}
    <tr><td>Estado Pago:</td><td class="row-val"><b>${escapeHtml(pedido.estado_pago)}</b></td></tr>
    ${
      pendienteCobro > 0
        ? `<tr style="font-size:12.5px;font-weight:900;"><td>PENDIENTE COBRAR:</td><td class="row-val">${formatRD(pendienteCobro)}</td></tr>`
        : `<tr><td colspan="2" style="padding-top:3px;font-weight:bold;">PAGADO COMPLETAMENTE</td></tr>`
    }
  </table>
  <div class="line"></div>
  <div style="font-size:11px;font-weight:bold;margin-bottom:2px;">PRENDAS (${totalPrendas}):</div>
  <table>${itemsHtml}</table>
  ${
    pedido.notas
      ? `<div class="line"></div><div style="font-size:10.5px;"><b>Notas:</b> ${escapeHtml(normalizeMultilineText(pedido.notas)).replace(/\n/g, '<br/>')}</div>`
      : ''
  }
  <div class="line-strong"></div>`
  );
}

/**
 * Reporte de Cierre / Cuadre de Caja 80mm estilizado para impresión HTML limpia (Windows / PDF).
 */
export function buildCashCloseHtml(
  turno: TurnoCaja,
  config: Pick<TiendaConfig, 'nombre_tienda'>
): string {
  return wrap80mmHtml(
    `Cuadre de Caja ${turno.id.slice(0, 8)}`,
    `
  <div class="center">
    <div class="monogram serif">DY</div>
    <div class="serif" style="font-size:14px;font-weight:bold;">${escapeHtml(config.nombre_tienda)}</div>
    <div style="font-size:12px;font-weight:900;letter-spacing:0.8px;margin-top:2px;">CIERRE / CUADRE DE CAJA</div>
  </div>
  <div class="line-strong"></div>
  <div style="font-size:10.5px;"><b>Cajero/a:</b> ${escapeHtml(turno.usuario_nombre ?? turno.usuario_id)}</div>
  <div style="font-size:10.5px;"><b>Apertura:</b> ${escapeHtml(formatDateDO(turno.fecha_apertura))}</div>
  <div style="font-size:10.5px;"><b>Cierre:</b> ${escapeHtml(formatDateDO(turno.fecha_cierre))}</div>
  <div class="line"></div>
  <table>
    <tr><td>Fondo Inicial:</td><td class="row-val">${formatRD(turno.fondo_inicial)}</td></tr>
    <tr><td>Ventas Efectivo:</td><td class="row-val">${formatRD(turno.efectivo_esperado)}</td></tr>
    <tr><td>Ventas Tarjeta:</td><td class="row-val">${formatRD(turno.tarjeta_esperado)}</td></tr>
    <tr><td>Ventas Transf.:</td><td class="row-val">${formatRD(turno.transferencia_esperado)}</td></tr>
  </table>
  <div class="line"></div>
  <table>
    <tr><td>Efectivo Contado:</td><td class="row-val">${formatRD(turno.efectivo_contado ?? 0)}</td></tr>
    <tr><td>Tarjeta Contado:</td><td class="row-val">${formatRD(turno.tarjeta_contado ?? 0)}</td></tr>
    <tr><td>Transf. Contada:</td><td class="row-val">${formatRD(turno.transferencia_contado ?? 0)}</td></tr>
  </table>
  <div class="line"></div>
  <table>
    <tr style="font-size:13px;font-weight:900;"><td>Diferencia Total:</td><td class="row-val">${formatRD(turno.diferencia ?? 0)}</td></tr>
  </table>
  ${
    turno.notas_cierre
      ? `<div class="line"></div><div style="font-size:10.5px;"><b>Notas:</b> ${escapeHtml(normalizeMultilineText(turno.notas_cierre)).replace(/\n/g, '<br/>')}</div>`
      : ''
  }
  <div class="line-strong"></div>
  <div style="margin-top:14px;font-size:10.5px;">Firma Cajero/a: _____________________</div>
  <div style="margin-top:16px;font-size:10.5px;">Firma Admin: &nbsp;&nbsp;&nbsp;_____________________</div>`
  );
}

/**
 * Vale / Nota de Crédito 80mm estilizado para impresión HTML / PDF.
 */
export function buildValeHtml(
  vale: DevolucionVale,
  config: Pick<
    TiendaConfig,
    'nombre_tienda' | 'eslogan' | 'telefono' | 'direccion' | 'rnc' | 'pie_ticket'
  >
): string {
  const ticketOrigen = vale.numero_ticket_origen ?? vale.venta_original_id.slice(0, 8);
  const prendaDevuelta = vale.prenda_devuelta?.trim() || 'Registrada en inventario';

  return wrap80mmHtml(
    `Vale ${vale.codigo_vale}`,
    `
  <div class="center">
    <div class="monogram serif">DY</div>
    <div class="serif" style="font-size:16px;font-weight:bold;letter-spacing:1px;">${escapeHtml(config.nombre_tienda)}</div>
    ${config.eslogan ? `<div style="font-size:10px;letter-spacing:1.2px;text-transform:uppercase;">• ${escapeHtml(config.eslogan)} •</div>` : ''}
    ${config.direccion ? `<div style="font-size:10px;margin-top:2px;">${escapeHtml(config.direccion)}</div>` : ''}
    ${config.telefono ? `<div style="font-size:10px;">Tel: ${escapeHtml(config.telefono)}</div>` : ''}
    ${config.rnc ? `<div style="font-size:10px;">RNC: ${escapeHtml(config.rnc)}</div>` : ''}
  </div>
  <div class="line-strong"></div>
  <div class="center" style="font-size:12px;font-weight:900;letter-spacing:1px;">VALE / NOTA DE CRÉDITO</div>
  <div style="border:2px solid #111;border-radius:6px;padding:8px 6px;margin:7px 0;text-align:center;">
    <div style="font-family:Consolas,'Courier New',monospace;font-size:18px;font-weight:900;letter-spacing:1.5px;">${escapeHtml(vale.codigo_vale)}</div>
    <div style="font-size:15px;font-weight:900;margin-top:4px;">A FAVOR: ${formatRD(vale.saldo_disponible)}</div>
    ${
      vale.monto_credito !== vale.saldo_disponible
        ? `<div style="font-size:10px;margin-top:2px;">Monto original: ${formatRD(vale.monto_credito)}</div>`
        : ''
    }
  </div>
  <table>
    <tr><td style="padding:2px 0;"><b>Fecha emisión:</b></td><td class="row-val">${escapeHtml(formatDateDO(vale.created_at))}</td></tr>
    <tr><td style="padding:2px 0;"><b>Ticket origen:</b></td><td class="row-val">${escapeHtml(ticketOrigen)}</td></tr>
    <tr><td style="padding:2px 0;vertical-align:top;"><b>Prenda devuelta:</b></td><td style="text-align:right;padding:2px 0 2px 6px;">${escapeHtml(prendaDevuelta)}</td></tr>
    ${vale.cliente_nombre ? `<tr><td style="padding:2px 0;"><b>Clienta:</b></td><td class="row-val">${escapeHtml(vale.cliente_nombre)}</td></tr>` : ''}
    ${vale.autorizado_por_nombre ? `<tr><td style="padding:2px 0;"><b>Autorizado por:</b></td><td class="row-val">${escapeHtml(vale.autorizado_por_nombre)}</td></tr>` : ''}
    ${vale.motivo ? `<tr><td style="padding:2px 0;vertical-align:top;"><b>Motivo:</b></td><td style="text-align:right;padding:2px 0 2px 6px;">${escapeHtml(vale.motivo)}</td></tr>` : ''}
  </table>
  <div style="border:1px dashed #444;padding:6px;margin:8px 0;font-size:10px;line-height:1.35;text-align:center;">
    <div style="font-weight:900;letter-spacing:0.4px;margin-bottom:2px;">CONDICIÓN DE USO EN CAJA</div>
    Presenta este código al pagar con el método <b>VALE</b>.
    Válido únicamente en <b>${escapeHtml(config.nombre_tienda)}</b>. No canjeable por efectivo.
  </div>
  <div class="line"></div>
  <div class="center" style="font-size:10px;">${escapeHtml(normalizeMultilineText(config.pie_ticket)).replace(/\n/g, '<br/>')}</div>`
  );
}

/**
 * Factura Digital Boutique (Fondo Crema Marfil #FAF8F5 + Marco Dorado #C5A059)
 * Ideal para enviar como PDF o captura por WhatsApp a clientas de TikTok/Redes.
 */
export function buildDigitalBoutiqueInvoiceHtml(
  doc:
    | { kind: 'VENTA'; venta: Venta }
    | { kind: 'PEDIDO'; pedido: PedidoTiktok },
  config: Pick<TiendaConfig, 'nombre_tienda' | 'eslogan' | 'telefono' | 'direccion' | 'pie_ticket'>
): string {
  const isVenta = doc.kind === 'VENTA';
  const folio = isVenta ? doc.venta.numero_ticket : doc.pedido.numero_pedido;
  const fecha = isVenta ? doc.venta.created_at : doc.pedido.created_at;
  const clienta = isVenta
    ? doc.venta.cliente_nombre || 'Clienta Boutique'
    : doc.pedido.cliente?.nombre || 'Clienta TikTok';
  const subMeta = isVenta
    ? `Pago: ${doc.venta.metodo_pago}`
    : `${doc.pedido.tipo_entrega}${doc.pedido.empresa_envio ? ` • ${doc.pedido.empresa_envio}` : ''} (${doc.pedido.estado_pago})`;
  const items = isVenta ? doc.venta.items ?? [] : doc.pedido.items;
  const subtotal = isVenta ? doc.venta.subtotal : doc.pedido.subtotal_productos;
  const descuento = isVenta ? doc.venta.descuento_total : 0;
  const envio = isVenta ? doc.venta.costo_envio : doc.pedido.costo_envio;
  const total = isVenta ? doc.venta.total : doc.pedido.total_pedido;

  const itemRows = items
    .map(
      (it) => `
      <tr>
        <td style="padding:10px 8px;border-bottom:1px solid #EAE2D3;">
          <div style="font-weight:700;color:#1F1E1C;">${escapeHtml(it.nombre_snapshot)}</div>
          <div style="font-size:11px;color:#7A756D;">Código: ${escapeHtml(it.codigo_snapshot)} • Talla: <b>${escapeHtml(it.talla_snapshot)}</b></div>
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #EAE2D3;text-align:center;">${it.cantidad}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #EAE2D3;text-align:right;">${formatRD(it.precio_unitario)}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #EAE2D3;text-align:right;font-weight:700;">${formatRD(it.subtotal)}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4; margin: 14mm; }
  body { margin:0; padding:24px; background:#FAF8F5; color:#1F1E1C; font-family: 'Segoe UI', Arial, sans-serif; }
  .frame { max-width:640px; margin:0 auto; background:#FFFFFF; border:2px solid #C5A059; border-radius:16px; padding:32px; box-shadow:0 10px 30px rgba(31,30,28,0.06); }
  .header { text-align:center; border-bottom:1px solid #E8DFCE; padding-bottom:18px; margin-bottom:20px; }
  .monogram { display:inline-flex; align-items:center; justify-content:center; width:52px; height:52px; border-radius:12px; border:1.5px solid #C5A059; background:#FAF8F5; font-family:Georgia, serif; font-size:22px; font-weight:bold; color:#C5A059; letter-spacing:1px; }
  .title { font-family:Georgia, 'Times New Roman', serif; font-size:26px; font-weight:bold; letter-spacing:2px; margin:10px 0 2px; color:#1F1E1C; }
  .sub { font-size:11px; letter-spacing:3px; text-transform:uppercase; color:#C5A059; font-weight:bold; }
  .meta-grid { display:flex; justify-content:space-between; background:#FAF8F5; border:1px solid #EAE2D3; border-radius:10px; padding:14px 16px; font-size:12px; margin-bottom:20px; }
  table { width:100%; border-collapse:collapse; font-size:12.5px; }
  th { text-align:left; font-size:11px; text-transform:uppercase; letter-spacing:1px; color:#7A756D; border-bottom:1.5px solid #C5A059; padding:8px; }
  .totals { margin-top:18px; margin-left:auto; width:260px; font-size:13px; }
  .totals div { display:flex; justify-content:space-between; padding:4px 0; }
  .grand { border-top:1.5px solid #C5A059; margin-top:6px; padding-top:8px !important; font-size:17px; font-weight:900; color:#1F1E1C; }
  .footer { margin-top:26px; text-align:center; font-size:11px; color:#7A756D; border-top:1px solid #EAE2D3; padding-top:14px; }
</style>
</head>
<body>
  <div class="frame">
    <div class="header">
      <div class="monogram">DY</div>
      <div class="title">${escapeHtml(config.nombre_tienda)}</div>
      <div class="sub">• ${escapeHtml(config.eslogan || 'Variedades')} •</div>
      <div style="font-size:11px;color:#7A756D;margin-top:6px;">
        ${escapeHtml(config.direccion)} ${config.telefono ? `• Tel: ${escapeHtml(config.telefono)}` : ''}
      </div>
    </div>

    <div class="meta-grid">
      <div>
        <div style="color:#7A756D;font-size:10px;text-transform:uppercase;font-weight:bold;">Clienta</div>
        <div style="font-weight:bold;font-size:14px;margin-top:2px;">${escapeHtml(clienta)}</div>
        <div style="color:#7A756D;margin-top:2px;">${escapeHtml(subMeta)}</div>
      </div>
      <div style="text-align:right;">
        <div style="color:#7A756D;font-size:10px;text-transform:uppercase;font-weight:bold;">Comprobante</div>
        <div style="font-weight:bold;font-size:14px;color:#C5A059;margin-top:2px;">${escapeHtml(folio)}</div>
        <div style="color:#7A756D;margin-top:2px;">${escapeHtml(formatDateDO(fecha))}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Prenda</th>
          <th style="text-align:center;">Cant.</th>
          <th style="text-align:right;">Precio</th>
          <th style="text-align:right;">Total</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
    </table>

    <div class="totals">
      <div><span style="color:#7A756D;">Subtotal</span><span>${formatRD(subtotal)}</span></div>
      ${descuento > 0 ? `<div><span style="color:#7A756D;">Descuento</span><span>-${formatRD(descuento)}</span></div>` : ''}
      ${envio > 0 ? `<div><span style="color:#7A756D;">Envío</span><span>${formatRD(envio)}</span></div>` : ''}
      <div class="grand"><span>TOTAL</span><span style="color:#A68139;">${formatRD(total)}</span></div>
    </div>

    <div class="footer">
      ${escapeHtml(normalizeMultilineText(config.pie_ticket)).replace(/\n/g, '<br/>')}
    </div>
  </div>
</body>
</html>`;
}

export function buildLabelsHtml(
  items: Array<EtiquetaPrintItem & { barcodeSvg: string }>,
  nombreTiendaCorto = "D'YAZLIN"
): string {
  const pages: string[] = [];
  for (const item of items) {
    const copies = Math.max(1, Math.min(500, Math.floor(item.copias)));
    for (let c = 0; c < copies; c += 1) {
      pages.push(`
      <div class="label">
        <div class="top">
          <span class="brand"><b class="dy">DY</b> ${escapeHtml(nombreTiendaCorto)}</span>
          <span class="size">${escapeHtml(item.talla || 'U')}</span>
        </div>
        <div class="name">${escapeHtml(item.nombre)}</div>
        <div class="bc">${item.barcodeSvg}</div>
        <div class="price">${formatRD(item.precio_detalle)}</div>
      </div>`);
    }
  }

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<style>
  @page { size: 1.25in 1in; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 0; font-family: 'Segoe UI', Arial, sans-serif; color: #000; }
  .label {
    width: 1.25in;
    height: 1in;
    padding: 0.04in 0.05in;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    page-break-after: always;
    overflow: hidden;
  }
  .top { display: flex; justify-content: space-between; align-items: center; font-size: 7pt; font-weight: 700; }
  .dy { font-family: Georgia, serif; border: 1px solid #000; padding: 0 2px; font-size: 6.5pt; }
  .size { background: #000; color: #fff; padding: 0 3px; border-radius: 2px; font-size: 6.5pt; }
  .name { font-size: 6.8pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bc { display: flex; justify-content: center; align-items: center; flex: 1; overflow: hidden; }
  .bc svg { width: 100%; max-height: 0.4in; }
  .price { font-size: 9.5pt; font-weight: 900; text-align: center; line-height: 1; }
</style>
</head>
<body>${pages.join('')}</body>
</html>`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
