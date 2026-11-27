import { execFile } from 'node:child_process';
import { writeFileSync, unlinkSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { BrowserWindow } from 'electron';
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
  type EtiquetaPrintItem,
  type PedidoTiktok,
  type PrinterOption,
  type TiendaConfig,
  type TurnoCaja,
  type Venta,
} from '@yazlin/shared';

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

  private async printSilentHtml(html: string, deviceName?: string): Promise<void> {
    const win = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true },
    });
    try {
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      await new Promise<void>((resolve, reject) => {
        win.webContents.print(
          {
            silent: Boolean(deviceName),
            printBackground: true,
            deviceName: deviceName || undefined,
          },
          (success, failureReason) => {
            if (success) resolve();
            else reject(new Error(failureReason || 'Error de impresión'));
          }
        );
      });
    } finally {
      win.close();
    }
  }

  private isHtmlReceiptMode(config: TiendaConfig): boolean {
    const mode = config.impresora_recibos_tipo as string;
    return mode === 'BROWSER' || mode === 'WINDOWS_PRINT';
  }

  private async dispatchReceiptOutput(
    config: TiendaConfig,
    buildHtml: () => string,
    buildEscPos: () => Uint8Array
  ): Promise<void> {
    if (this.isHtmlReceiptMode(config)) {
      const name = await this.resolvePrinterName(config.impresora_recibos);
      await this.printSilentHtml(buildHtml(), name);
      return;
    }

    const bytes = buildEscPos();
    if (config.impresora_recibos_tipo === 'NETWORK_IP' && config.impresora_recibos_ip) {
      await this.sendRawTcp(config.impresora_recibos_ip, bytes);
      return;
    }

    const printerName = await this.resolvePrinterName(config.impresora_recibos);
    await this.sendRawWindowsSpooler(printerName, bytes);
  }

  async imprimirTicketVenta(venta: Venta, config: TiendaConfig): Promise<void> {
    await this.dispatchReceiptOutput(
      config,
      () => buildReceiptHtml(venta, config),
      () => buildEscPosReceipt(venta, config)
    );
  }

  async imprimirGuiaEnvio(pedido: PedidoTiktok, config: TiendaConfig): Promise<void> {
    await this.dispatchReceiptOutput(
      config,
      () => buildShippingLabelHtml(pedido, config),
      () => buildEscPosShippingLabel(pedido, config)
    );
  }

  async imprimirCierreCaja(turno: TurnoCaja, config: TiendaConfig): Promise<void> {
    await this.dispatchReceiptOutput(
      config,
      () => buildCashCloseHtml(turno, config),
      () => buildEscPosCashClose(turno, config)
    );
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

  async imprimirEtiquetas(items: EtiquetaPrintItem[], config: TiendaConfig): Promise<void> {
    const tspl = buildTsplLabels(items, config.nombre_tienda);
    const printerName = await this.resolvePrinterName(config.impresora_etiquetas);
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
