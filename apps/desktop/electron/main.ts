import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, Menu, type WebContents } from 'electron';
import { autoUpdater } from 'electron-updater';
import {
  AppError,
  createSupabasePosClient,
  toAppError,
  toIpcFailureEnvelope,
  toIpcSuccessEnvelope,
  type IpcResultEnvelope,
} from '@yazlin/shared';
import { SqlitePosStore } from './db/sqliteRepo';
import { SyncEngine } from './db/syncEngine';
import { HardwarePrinterService } from './hardware/printerService';
import { LocalRotatingLogger } from './logger';

function loadEnvIfPresent(): void {
  const candidates = [
    join(process.cwd(), '.env'),
    join(app.getAppPath(), '.env'),
    join(app.getPath('userData'), '.env'),
  ];
  for (const envPath of candidates) {
    if (!existsSync(envPath)) continue;
    const raw = readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (key && !process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

let mainWindow: BrowserWindow | null = null;
let store: SqlitePosStore;
let syncEngine: SyncEngine;
let printerService: HardwarePrinterService;
let logger: LocalRotatingLogger;

function handlePos<Args extends unknown[], R>(
  channel: string,
  fn: (...args: Args) => Promise<R> | R
): void {
  ipcMain.handle(channel, async (_e, ...args): Promise<IpcResultEnvelope<R>> => {
    try {
      const data = await fn(...(args as Args));
      return toIpcSuccessEnvelope(data);
    } catch (err) {
      const appErr = toAppError(err);
      logger?.error(`IPC:${channel} [${appErr.code}]`, err, { args });
      return toIpcFailureEnvelope(appErr);
    }
  });
}

function hardenProductionWebContents(contents: WebContents): void {
  if (!app.isPackaged) return;

  contents.on('devtools-opened', () => {
    contents.closeDevTools();
  });

  contents.on('before-input-event', (event, input) => {
    const key = input.key.toUpperCase();
    const isDevToolsCombo =
      (input.control || input.meta) && input.shift && (key === 'I' || key === 'J' || key === 'C');
    const isModifiedF12 =
      key === 'F12' && (input.control || input.meta || input.shift || input.alt);

    if (isDevToolsCombo || isModifiedF12) {
      event.preventDefault();
      return;
    }

    // Mantiene F12 sin modificadores llegando al renderer para Cobrar (F12);
    // webPreferences.devTools = false y devtools-opened impiden abrir DevTools.
    if (key === 'F12' && contents.isDevToolsOpened()) {
      contents.closeDevTools();
    }
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 680,
    autoHideMenuBar: true,
    title: "D'Yazlin Variedades — POS",
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.maximize();

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(): void {
  handlePos('pos:loginWithPin', (u: string, p: string) => store.loginWithPin(u, p));
  handlePos('pos:listUsuarios', () => store.listUsuarios());
  handlePos('pos:saveUsuario', (u: Parameters<SqlitePosStore['saveUsuario']>[0]) => store.saveUsuario(u));
  handlePos('pos:deleteUsuario', (id: string, actorId: string) => store.deleteUsuario(id, actorId));
  handlePos('pos:verifyAdminPin', (p: string, accion?: Parameters<SqlitePosStore['verifyAdminPin']>[1]) =>
    store.verifyAdminPin(p, accion)
  );

  handlePos('pos:getConfig', () => store.getConfig());
  handlePos('pos:updateConfig', (patch: Parameters<SqlitePosStore['updateConfig']>[0]) =>
    store.updateConfig(patch)
  );
  handlePos('pos:listCategorias', () => store.listCategorias());
  handlePos('pos:saveCategoria', (nombre: string, pref: string) =>
    store.saveCategoria(nombre, pref)
  );

  handlePos('pos:listProductos', (f?: Parameters<SqlitePosStore['listProductos']>[0]) =>
    store.listProductos(f)
  );
  handlePos('pos:findProductoByBarcode', (c: string) => store.findProductoByBarcode(c));
  handlePos('pos:saveProducto', (input: Parameters<SqlitePosStore['saveProducto']>[0]) =>
    store.saveProducto(input)
  );
  handlePos('pos:crearLoteProductos', (input: Parameters<SqlitePosStore['crearLoteProductos']>[0]) =>
    store.crearLoteProductos(input)
  );
  handlePos('pos:ajustarStock', (id: string, d: number, m: string, u: string) =>
    store.ajustarStock(id, d, m, u)
  );

  handlePos('pos:listClientes', (q?: string) => store.listClientes(q));
  handlePos('pos:saveCliente', (input: Parameters<SqlitePosStore['saveCliente']>[0]) =>
    store.saveCliente(input)
  );

  handlePos('pos:getTurnoActivo', (u?: string) => store.getTurnoActivo(u));
  handlePos('pos:abrirTurno', (u: string, f: number) => store.abrirTurno(u, f));
  handlePos('pos:cerrarTurno', (id: string, c: Parameters<SqlitePosStore['cerrarTurno']>[1]) =>
    store.cerrarTurno(id, c)
  );
  handlePos('pos:crearVenta', (input: Parameters<SqlitePosStore['crearVenta']>[0]) =>
    store.crearVenta(input)
  );
  handlePos('pos:listVentas', (f?: Parameters<SqlitePosStore['listVentas']>[0]) =>
    store.listVentas(f)
  );
  handlePos('pos:getVentaByTicket', (t: string) => store.getVentaByTicket(t));
  handlePos('pos:anularVenta', (v: string, a: string, m: string) => store.anularVenta(v, a, m));

  handlePos('pos:registrarDevolucion', (i: Parameters<SqlitePosStore['registrarDevolucion']>[0]) =>
    store.registrarDevolucion(i)
  );
  handlePos('pos:buscarVale', (c: string) => store.buscarVale(c));

  handlePos('pos:listPedidos', (est?: Parameters<SqlitePosStore['listPedidos']>[0]) =>
    store.listPedidos(est)
  );
  handlePos('pos:crearPedido', (i: Parameters<SqlitePosStore['crearPedido']>[0]) =>
    store.crearPedido(i)
  );
  handlePos('pos:actualizarPedido', (id: string, patch: Parameters<SqlitePosStore['actualizarPedido']>[1]) =>
    store.actualizarPedido(id, patch)
  );
  handlePos('pos:cancelarPedido', (id: string, u: string) => store.cancelarPedido(id, u));
  handlePos(
    'pos:completarPedidoComoVenta',
    (
      p: string,
      u: string,
      t: string | null,
      m: Parameters<SqlitePosStore['completarPedidoComoVenta']>[3],
      r?: string
    ) => store.completarPedidoComoVenta(p, u, t, m, r)
  );

  handlePos('pos:getResumenReportes', (i: string, f: string) => store.getResumenReportes(i, f));

  handlePos('pos:getSyncStatus', () => syncEngine.getStatus());
  handlePos('pos:triggerSyncNow', () => syncEngine.syncNow());

  handlePos('pos:listPrinters', () => printerService.listPrinters());
  handlePos('pos:imprimirTicketVenta', (venta: Parameters<HardwarePrinterService['imprimirTicketVenta']>[0]) =>
    printerService.imprimirTicketVenta(venta, store.getConfig())
  );
  handlePos('pos:imprimirGuiaEnvio', (ped: Parameters<HardwarePrinterService['imprimirGuiaEnvio']>[0]) =>
    printerService.imprimirGuiaEnvio(ped, store.getConfig())
  );
  handlePos('pos:imprimirCierreCaja', (turno: Parameters<HardwarePrinterService['imprimirCierreCaja']>[0]) =>
    printerService.imprimirCierreCaja(turno, store.getConfig())
  );
  handlePos(
    'pos:imprimirEtiquetas',
    async (items: Parameters<HardwarePrinterService['imprimirEtiquetas']>[0], htmlFallback?: string) => {
      const cfg = store.getConfig();
      if (cfg.impresora_etiquetas_modo === 'WINDOWS_PRINT' && htmlFallback) {
        const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
        try {
          await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlFallback)}`);
          await new Promise<void>((resolve, reject) => {
            win.webContents.print(
              {
                silent: Boolean(cfg.impresora_etiquetas),
                printBackground: true,
                deviceName: cfg.impresora_etiquetas || undefined,
              },
              (ok, err) => (ok ? resolve() : reject(new Error(err)))
            );
          });
        } finally {
          win.close();
        }
        return;
      }
      await printerService.imprimirEtiquetas(items, cfg);
    }
  );
  handlePos('pos:imprimirHtml', (html: string) => printerService.imprimirHtmlDialogo(html));
  handlePos('pos:abrirGaveta', () => printerService.abrirGaveta(store.getConfig()));

  handlePos('pos:checkForUpdates', async () => {
    if (!app.isPackaged) {
      return {
        supported: false,
        available: false,
        message: 'Modo desarrollo: el actualizador automático funciona en el instalador .exe publicado.',
      };
    }
    try {
      autoUpdater.autoDownload = true;
      const result = await autoUpdater.checkForUpdates();
      if (result && result.updateInfo.version !== app.getVersion()) {
        return {
          supported: true,
          available: true,
          version: result.updateInfo.version,
          message: `Nueva versión ${result.updateInfo.version} lista para instalar.`,
        };
      }
      return {
        supported: true,
        available: false,
        message: `Ya tienes la última versión (${app.getVersion()}).`,
      };
    } catch (err) {
      logger?.error('Updater:checkForUpdates', err);
      return {
        supported: true,
        available: false,
        message: 'No pudimos buscar actualizaciones en este momento. Verifica tu conexión a internet.',
      };
    }
  });

  handlePos('pos:installUpdateNow', () => {
    if (app.isPackaged) {
      autoUpdater.quitAndInstall();
    }
  });

  handlePos('pos:getLocalState', (key: string) => store.getLocalState(key));
  handlePos('pos:saveLocalState', (key: string, value: unknown) =>
    store.saveLocalState(key, value)
  );
  handlePos('pos:seedDemoData', () => {
    if (app.isPackaged) {
      throw new AppError('ERR_GENERIC_000', {
        message: 'Herramienta demo disponible solo en modo desarrollo.',
      });
    }
    return store.seedDemoData();
  });
  handlePos('pos:clearDemoData', () => {
    if (app.isPackaged) {
      throw new AppError('ERR_GENERIC_000', {
        message: 'Herramienta demo disponible solo en modo desarrollo.',
      });
    }
    return store.clearDemoData();
  });
}

app.whenReady().then(() => {
  loadEnvIfPresent();
  Menu.setApplicationMenu(null);
  app.on('browser-window-created', (_event, win) => {
    win.setMenuBarVisibility(false);
    hardenProductionWebContents(win.webContents);
  });
  logger = new LocalRotatingLogger(join(app.getPath('userData'), 'logs'));
  const dbPath = join(app.getPath('userData'), 'dyazlin-pos.sqlite');
  store = new SqlitePosStore(dbPath);

  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.__BUNDLED_SUPABASE_URL__ ||
    '';
  const supabaseKey =
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.__BUNDLED_SUPABASE_ANON_KEY__ ||
    '';
  const supabase = createSupabasePosClient({ url: supabaseUrl, anonKey: supabaseKey });

  syncEngine = new SyncEngine(store, supabase, logger);
  syncEngine.start();

  printerService = new HardwarePrinterService(() => mainWindow);
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  syncEngine?.stop();
  store?.close();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
