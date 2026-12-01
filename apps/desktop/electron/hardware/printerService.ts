import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { app, BrowserWindow, shell, type PrintToPDFOptions } from 'electron';
import {
  AppError,
  buildCashCloseHtml,
  buildEscPosCashClose,
  buildEscPosReceipt,
  buildEscPosShippingLabel,
  buildOpenDrawerBytes,
  buildReceiptHtml,
  buildShippingLabelHtml,
  buildTsplLabels,
  buildValeEscPos,
  buildValeHtml,
  type DevolucionVale,
  type EtiquetaPrintItem,
  type PedidoTiktok,
  type PrinterOption,
  type TiendaConfig,
  type TurnoCaja,
  type Venta,
} from '@yazlin/shared';

const WINDOWS_RESERVED_NAME_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const ROOT_PDF_FOLDER = "D'Yazlin Variedades";

function sanitizeFilePart(raw: string | null | undefined, fallback = 'SinDato'): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 60);

  if (!cleaned || WINDOWS_RESERVED_NAME_RE.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

function formatLocalDate(isoOrNow?: string | null): string {
  const parsed = isoOrNow ? new Date(isoOrNow) : new Date();
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatLocalDateTime(isoOrNow?: string | null): string {
  const parsed = isoOrNow ? new Date(isoOrNow) : new Date();
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${formatLocalDate(date.toISOString())}_${hh}-${min}`;
}

function resolveUniquePdfPath(folderPath: string, fileName: string): string {
  const initialPath = join(folderPath, fileName);
  if (!existsSync(initialPath)) return initialPath;

  const dotIdx = fileName.lastIndexOf('.');
  const stem = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName;
  const ext = dotIdx > 0 ? fileName.slice(dotIdx) : '.pdf';
  for (let i = 2; i < 1000; i += 1) {
    const candidate = join(folderPath, `${stem}_${i}${ext}`);
    if (!existsSync(candidate)) return candidate;
  }
  return join(folderPath, `${stem}_${Date.now()}${ext}`);
}

function escapeSimpleHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const execFileAsync = promisify(execFile);

export class HardwarePrinterService {
  constructor(private readonly getMainWindow: () => BrowserWindow | null) {}

  async listPrinters(): Promise<PrinterOption[]> {
    const win = this.getMainWindow();
    if (!win) return [];
    const list = await win.webContents.getPrintersAsync();
    return list.map((p, idx) => ({
      name: p.name,
      displayName: p.displayName || p.name,
      isDefault: idx === 0,
    }));
  }

  private async resolvePrinterName(preferred: string): Promise<string> {
    if (preferred?.trim()) return preferred.trim();
    const list = await this.listPrinters();
    return list.find((p) => p.isDefault)?.name ?? list[0]?.name ?? '';
  }

  private sendRawTcp(ip: string, bytes: Uint8Array, port = 9100): Promise<void> {
    return new Promise((resolve, reject) => {
      const client = createConnection({ host: ip, port }, () => {
        client.write(Buffer.from(bytes), (err) => {
          client.end();
          if (err) reject(err);
          else resolve();
        });
      });
      client.setTimeout(4000, () => {
        client.destroy(
          new AppError('ERR_PRINT_001', {
            message: `La impresora de red (${ip}:${port}) no respondió a tiempo.`,
            technical: `TCP timeout connecting to ${ip}:${port}`,
          })
        );
      });
      client.on('error', reject);
    });
  }

  /**
   * Envía bytes RAW (ESC/POS o TSPL) directamente al Spooler de Windows (USB/Local)
   * usando winspool.drv sin necesidad de compilar módulos nativos C++.
   */
  private async sendRawWindowsSpooler(printerName: string, bytes: Uint8Array): Promise<void> {
    if (!printerName) {
      throw new AppError('ERR_PRINT_001', {
        message: 'No hay impresora seleccionada en Ajustes.',
      });
    }
    const tempFile = join(tmpdir(), `yazlin-raw-${Date.now()}.bin`);
    writeFileSync(tempFile, Buffer.from(bytes));

    const safePrinter = printerName.replace(/'/g, "''");
    const safePath = tempFile.replace(/'/g, "''");

    const psScript = `
$code = @"
using System;
using System.IO;
using System.Runtime.InteropServices;
public class RawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
  public class DOCINFOA {
    [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
  }
  [DllImport("winspool.Drv", EntryPoint = "OpenPrinterA", SetLastError = true, CharSet = CharSet.Ansi)]
  public static extern bool OpenPrinter([MarshalAs(UnmanagedType.LPStr)] string szPrinter, out IntPtr hPrinter, IntPtr pd);
  [DllImport("winspool.Drv", EntryPoint = "ClosePrinter", SetLastError = true)]
  public static extern bool ClosePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "StartDocPrinterA", SetLastError = true, CharSet = CharSet.Ansi)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, Int32 level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);
  [DllImport("winspool.Drv", EntryPoint = "EndDocPrinter", SetLastError = true)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "StartPagePrinter", SetLastError = true)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "EndPagePrinter", SetLastError = true)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "WritePrinter", SetLastError = true)]
  public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, Int32 dwCount, out Int32 dwWritten);

  public static void SendFile(string printerName, string filePath) {
    byte[] bytes = File.ReadAllBytes(filePath);
    IntPtr hPrinter;
    DOCINFOA di = new DOCINFOA();
    di.pDocName = "YazlinPOS";
    di.pDataType = "RAW";
    if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) throw new Exception("No se pudo abrir impresora: " + printerName);
    try {
      if (StartDocPrinter(hPrinter, 1, di)) {
        if (StartPagePrinter(hPrinter)) {
          IntPtr pUnmanaged = Marshal.AllocCoTaskMem(bytes.Length);
          try {
            Marshal.Copy(bytes, 0, pUnmanaged, bytes.Length);
            int written;
            WritePrinter(hPrinter, pUnmanaged, bytes.Length, out written);
          } finally { Marshal.FreeCoTaskMem(pUnmanaged); }
          EndPagePrinter(hPrinter);
        }
        EndDocPrinter(hPrinter);
      }
    } finally { ClosePrinter(hPrinter); }
  }
}
"@
Add-Type -TypeDefinition $code
[RawPrinter]::SendFile('${safePrinter}', '${safePath}')
`;

    try {
      await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
        windowsHide: true,
      });
    } finally {
      try {
        unlinkSync(tempFile);
      } catch {
        // ignore cleanup error
      }
    }
  }

  private isPdfOrPreviewPrinter(mode: string, deviceName: string): boolean {
    return mode === 'WINDOWS_PRINT' || mode === 'BROWSER' || /pdf/i.test(deviceName);
  }

  private async printToPdfAndSave(params: {
    html: string;
    subFolder: 'Tickets' | 'Guias_TikTok' | 'Cuadres' | 'Etiquetas' | 'Vales';
    fileName: string;
    pdfOptions: PrintToPDFOptions;
    deviceName: string;
    openAlways?: boolean;
  }): Promise<string> {
    const folderPath = join(app.getPath('documents'), ROOT_PDF_FOLDER, params.subFolder);
    mkdirSync(folderPath, { recursive: true });
    const filePath = resolveUniquePdfPath(folderPath, params.fileName);

    const win = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true },
    });

    try {
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(params.html)}`);
      await win.webContents
        .executeJavaScript('document.fonts ? document.fonts.ready.then(() => true) : true')
        .catch(() => true);

      const pdfBuffer = await win.webContents.printToPDF(params.pdfOptions);
      if (!pdfBuffer || pdfBuffer.length === 0) {
        throw new AppError('ERR_PRINT_001', {
          message: 'El archivo PDF se generó vacío.',
          technical: `printToPDF returned 0 bytes for ${params.fileName}`,
        });
      }
      writeFileSync(filePath, pdfBuffer);
    } finally {
      win.close();
    }

    if (params.openAlways || !app.isPackaged || /pdf/i.test(params.deviceName)) {
      await shell.openPath(filePath);
    }

    return filePath;
  }

  private async dispatchReceiptOutput(params: {
    config: TiendaConfig;
    subFolder: 'Tickets' | 'Guias_TikTok' | 'Cuadres' | 'Vales';
    fileName: string;
    buildHtml: () => string;
    buildEscPos: () => Uint8Array;
    openAlways?: boolean;
  }): Promise<void> {
    const { config } = params;
    if (config.impresora_recibos_tipo === 'NETWORK_IP' && config.impresora_recibos_ip) {
      await this.sendRawTcp(config.impresora_recibos_ip, params.buildEscPos());
      return;
    }

    const printerName = await this.resolvePrinterName(config.impresora_recibos);
    if (this.isPdfOrPreviewPrinter(config.impresora_recibos_tipo, printerName)) {
      await this.printToPdfAndSave({
        html: params.buildHtml(),
        subFolder: params.subFolder,
        fileName: params.fileName,
        deviceName: printerName,
        openAlways: params.openAlways,
        pdfOptions: {
          printBackground: true,
          pageSize: { width: 3.15, height: 11.69 },
          margins: { top: 0.08, bottom: 0.08, left: 0.08, right: 0.08 },
        },
      });
      return;
    }

    await this.sendRawWindowsSpooler(printerName, params.buildEscPos());
  }

  async imprimirTicketVenta(venta: Venta, config: TiendaConfig): Promise<void> {
    const ticket = sanitizeFilePart(venta.numero_ticket, 'SIN_TICKET');
    const fecha = formatLocalDate(venta.created_at);
    await this.dispatchReceiptOutput({
      config,
      subFolder: 'Tickets',
      fileName: `Ticket_${ticket}_${fecha}.pdf`,
      buildHtml: () => buildReceiptHtml(venta, config),
      buildEscPos: () => buildEscPosReceipt(venta, config),
    });
  }

  async imprimirGuiaEnvio(pedido: PedidoTiktok, config: TiendaConfig): Promise<void> {
    const numPedido = sanitizeFilePart(pedido.numero_pedido, 'SIN_PEDIDO');
    const cliente = sanitizeFilePart(pedido.cliente?.nombre ?? 'Clienta', 'Clienta');
    const fecha = formatLocalDate(pedido.created_at);
    await this.dispatchReceiptOutput({
      config,
      subFolder: 'Guias_TikTok',
      fileName: `Guia_${numPedido}_${cliente}_${fecha}.pdf`,
      buildHtml: () => buildShippingLabelHtml(pedido, config),
      buildEscPos: () => buildEscPosShippingLabel(pedido, config),
    });
  }

  async imprimirCierreCaja(turno: TurnoCaja, config: TiendaConfig): Promise<void> {
    const fechaHora = formatLocalDateTime(turno.fecha_cierre ?? turno.fecha_apertura);
    await this.dispatchReceiptOutput({
      config,
      subFolder: 'Cuadres',
      fileName: `Cuadre_${fechaHora}.pdf`,
      buildHtml: () => buildCashCloseHtml(turno, config),
      buildEscPos: () => buildEscPosCashClose(turno, config),
    });
  }

  async imprimirVale(vale: DevolucionVale, config: TiendaConfig): Promise<void> {
    const codigo = sanitizeFilePart(vale.codigo_vale, 'SIN_CODIGO');
    const fecha = formatLocalDate(vale.created_at);
    await this.dispatchReceiptOutput({
      config,
      subFolder: 'Vales',
      fileName: `Vale_${codigo}_${fecha}.pdf`,
      buildHtml: () => buildValeHtml(vale, config),
      buildEscPos: () => buildValeEscPos(vale, config),
      openAlways: true,
    });
  }

  async abrirGaveta(config: TiendaConfig): Promise<void> {
    const bytes = buildOpenDrawerBytes();
    if (config.impresora_recibos_tipo === 'NETWORK_IP' && config.impresora_recibos_ip) {
      await this.sendRawTcp(config.impresora_recibos_ip, bytes);
      return;
    }
    const printerName = await this.resolvePrinterName(config.impresora_recibos);
    await this.sendRawWindowsSpooler(printerName, bytes);
  }

  private buildSimpleLabelsFallback(items: EtiquetaPrintItem[], nombreTienda: string): string {
    const cards = items
      .flatMap((it) => {
        const copies = Math.max(1, Math.min(500, Math.floor(it.copias)));
        return Array.from({ length: copies }, () => `
          <div style="width:1.25in;height:1in;padding:0.05in;box-sizing:border-box;page-break-after:always;font-family:Arial,sans-serif;font-size:7pt;">
            <div><b>DY ${escapeSimpleHtml(nombreTienda)}</b> (${escapeSimpleHtml(it.talla || 'U')})</div>
            <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeSimpleHtml(it.nombre)}</div>
            <div style="font-family:monospace;font-size:8pt;margin:4px 0;">${escapeSimpleHtml(it.codigo_barras)}</div>
            <div style="font-size:9pt;font-weight:bold;">RD$ ${Math.round(it.precio_detalle).toLocaleString('en-US')}</div>
          </div>`);
      })
      .join('');
    return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8" /><style>@page{size:1.25in 1in;margin:0;}body{margin:0;}</style></head><body>${cards}</body></html>`;
  }

  async imprimirEtiquetas(
    items: EtiquetaPrintItem[],
    config: TiendaConfig,
    htmlFallback?: string
  ): Promise<void> {
    const printerName = await this.resolvePrinterName(config.impresora_etiquetas);
    if (this.isPdfOrPreviewPrinter(config.impresora_etiquetas_modo, printerName)) {
      const firstCode = sanitizeFilePart(items[0]?.codigo_barras ?? 'Etiqueta', 'Etiqueta');
      const codePart = items.length > 1 ? `${firstCode}_x${items.length}` : firstCode;
      const fecha = formatLocalDate();
      const html = htmlFallback?.trim() || this.buildSimpleLabelsFallback(items, config.nombre_tienda);

      await this.printToPdfAndSave({
        html,
        subFolder: 'Etiquetas',
        fileName: `Etiqueta_${codePart}_${fecha}.pdf`,
        deviceName: printerName,
        pdfOptions: {
          printBackground: true,
          preferCSSPageSize: true,
          margins: { top: 0, bottom: 0, left: 0, right: 0 },
        },
      });
      return;
    }

    const tspl = buildTsplLabels(items, config.nombre_tienda);
    await this.sendRawWindowsSpooler(printerName, Buffer.from(tspl, 'ascii'));
  }

  async imprimirHtmlDialogo(html: string): Promise<void> {
    const win = new BrowserWindow({
      width: 780,
      height: 920,
      title: 'Vista Previa de Comprobante — D\'Yazlin Variedades',
      webPreferences: { sandbox: true },
    });
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    win.webContents.print({ silent: false, printBackground: true });
  }
}
