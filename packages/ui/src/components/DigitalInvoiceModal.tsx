import { useState } from 'react';
import { Check, Copy, Printer, X } from 'lucide-react';
import {
  buildDigitalBoutiqueInvoiceHtml,
  formatDateDO,
  formatRD,
  type PedidoTiktok,
  type PosRepository,
  type TiendaConfig,
  type Venta,
} from '@yazlin/shared';
import { BrandLogo } from './BrandLogo';
import { HelpTooltip } from './HelpTooltip';

interface DigitalInvoiceModalProps {
  open: boolean;
  doc: { kind: 'VENTA'; venta: Venta } | { kind: 'PEDIDO'; pedido: PedidoTiktok } | null;
  config: TiendaConfig;
  repo?: PosRepository;
  onClose: () => void;
}

export function DigitalInvoiceModal({ open, doc, config, repo, onClose }: DigitalInvoiceModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open || !doc) return null;

  const isVenta = doc.kind === 'VENTA';
  const folio = isVenta ? doc.venta.numero_ticket : doc.pedido.numero_pedido;
  const fecha = isVenta ? doc.venta.created_at : doc.pedido.created_at;
  const clienta = isVenta
    ? doc.venta.cliente_nombre || 'Clienta Boutique'
    : doc.pedido.cliente?.nombre || 'Clienta TikTok';
  const items = isVenta ? doc.venta.items ?? [] : doc.pedido.items;
  const subtotal = isVenta ? doc.venta.subtotal : doc.pedido.subtotal_productos;
  const descuento = isVenta ? doc.venta.descuento_total : 0;
  const envio = isVenta ? doc.venta.costo_envio : doc.pedido.costo_envio;
  const total = isVenta ? doc.venta.total : doc.pedido.total_pedido;

  const handlePrintPdf = async () => {
    const html = buildDigitalBoutiqueInvoiceHtml(doc, config);
    if (repo?.imprimirHtml) {
      await repo.imprimirHtml(html);
      return;
    }
    const w = window.open('', '_blank', 'width=760,height=900');
    if (!w) return;
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 250);
  };

  const handleCopyWhatsApp = async () => {
    const lines = [
      `✨ *${config.nombre_tienda}* ✨`,
      `Comprobante: *${folio}*`,
      `Clienta: ${clienta}`,
      `Fecha: ${formatDateDO(fecha)}`,
      '',
      ...items.map(
        (i) => `• ${i.cantidad}x ${i.nombre_snapshot} (Talla ${i.talla_snapshot}) — ${formatRD(i.subtotal)}`
      ),
      '',
      ...(descuento > 0 ? [`Descuento: -${formatRD(descuento)}`] : []),
      ...(envio > 0 ? [`Envío: ${formatRD(envio)}`] : []),
      `*TOTAL: ${formatRD(total)}*`,
      '',
      '¡Gracias por preferirnos! 💛',
    ];
    await navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[#C5A059] bg-[#FAF8F5] text-[#1F1E1C] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E7DFD0] bg-white px-5 py-3">
          <span className="font-editorial text-lg font-bold tracking-wide">
            Factura Digital Boutique (WhatsApp / PDF)
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#7A756D] hover:bg-[#F3EFE7]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <div className="rounded-2xl border-2 border-[#C5A059] bg-white p-6 shadow-sm">
            <div className="border-b border-[#E7DFD0] pb-4 text-center">
              <BrandLogo variant="monogram" className="mx-auto h-12 w-12" />
              <div className="font-editorial mt-2 text-2xl font-bold tracking-widest text-[#1F1E1C]">
                {config.nombre_tienda}
              </div>
              <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-[#C5A059]">
                • {config.eslogan || 'Variedades'} •
              </div>
              <div className="mt-1 text-[11px] text-[#7A756D]">
                {config.direccion} {config.telefono ? `• Tel: ${config.telefono}` : ''}
              </div>
            </div>

            <div className="mt-4 flex justify-between rounded-xl border border-[#E7DFD0] bg-[#FAF8F5] px-4 py-3 text-xs">
              <div>
                <div className="text-[10px] font-bold uppercase text-[#7A756D]">Clienta</div>
                <div className="text-sm font-bold text-[#1F1E1C]">{clienta}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] font-bold uppercase text-[#7A756D]">Comprobante</div>
                <div className="font-mono text-sm font-black text-[#A68139]">{folio}</div>
                <div className="text-[10px] text-[#7A756D]">{formatDateDO(fecha)}</div>
              </div>
            </div>

            <div className="mt-4 divide-y divide-[#EFE8DA] text-xs">
              {items.map((it) => (
                <div key={it.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <div className="font-bold text-[#1F1E1C]">{it.nombre_snapshot}</div>
                    <div className="text-[11px] text-[#7A756D]">
                      {it.cantidad}x • Talla <b>{it.talla_snapshot}</b> • {formatRD(it.precio_unitario)} c/u
                    </div>
                  </div>
                  <div className="font-bold text-[#1F1E1C]">{formatRD(it.subtotal)}</div>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-1 border-t border-[#C5A059] pt-3 text-xs">
              <div className="flex justify-between text-[#7A756D]">
                <span>Subtotal</span>
                <span>{formatRD(subtotal)}</span>
              </div>
              {descuento > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Descuento</span>
                  <span>-{formatRD(descuento)}</span>
                </div>
              )}
              {envio > 0 && (
                <div className="flex justify-between text-[#7A756D]">
                  <span>Envío</span>
                  <span>{formatRD(envio)}</span>
                </div>
              )}
              <div className="flex justify-between pt-1 text-base font-black text-[#1F1E1C]">
                <span>TOTAL</span>
                <span className="text-[#A68139]">{formatRD(total)}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[#E7DFD0] bg-white px-5 py-3">
          <HelpTooltip
            title="Enviar Comprobante Digital"
            text="Copiar Texto WhatsApp deja el resumen listo para pegarlo en el chat de la clienta. Guardar PDF genera el comprobante elegante completo."
          />
          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#C5A059] bg-[#FAF8F5] px-4 py-2.5 text-xs font-bold text-[#1F1E1C] hover:bg-[#F3EFE7]"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-emerald-600" /> ¡Copiado para WhatsApp!
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-[#C5A059]" /> Copiar Texto WhatsApp
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="btn-gold flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-black"
          >
            <Printer className="h-4 w-4" /> Guardar PDF / Imprimir
          </button>
        </div>
      </div>
    </div>
  );
}
