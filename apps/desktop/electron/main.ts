import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain } from 'electron';
import { autoUpdater } from 'electron-updater';
import { createSupabasePosClient } from '@yazlin/shared';
import { SqlitePosStore } from './db/sqliteRepo';
import { SyncEngine } from './db/syncEngine';
import { HardwarePrinterService } from './hardware/printerService';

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
  ipcMain.handle('pos:loginWithPin', (_e, u, p) => store.loginWithPin(u, p));
  ipcMain.handle('pos:listUsuarios', () => store.listUsuarios());
  ipcMain.handle('pos:saveUsuario', (_e, u) => store.saveUsuario(u));
  ipcMain.handle('pos:deleteUsuario', (_e, id, actorId) => store.deleteUsuario(id, actorId));
  ipcMain.handle('pos:verifyAdminPin', (_e, p, accion) => store.verifyAdminPin(p, accion));

  ipcMain.handle('pos:getConfig', () => store.getConfig());
  ipcMain.handle('pos:updateConfig', (_e, patch) => store.updateConfig(patch));
  ipcMain.handle('pos:listCategorias', () => store.listCategorias());
  ipcMain.handle('pos:saveCategoria', (_e, nombre, pref) => store.saveCategoria(nombre, pref));

  ipcMain.handle('pos:listProductos', (_e, f) => store.listProductos(f));
  ipcMain.handle('pos:findProductoByBarcode', (_e, c) => store.findProductoByBarcode(c));
  ipcMain.handle('pos:saveProducto', (_e, input) => store.saveProducto(input));
  ipcMain.handle('pos:crearLoteProductos', (_e, input) => store.crearLoteProductos(input));
  ipcMain.handle('pos:ajustarStock', (_e, id, d, m, u) => store.ajustarStock(id, d, m, u));

  ipcMain.handle('pos:listClientes', (_e, q) => store.listClientes(q));
  ipcMain.handle('pos:saveCliente', (_e, input) => store.saveCliente(input));

  ipcMain.handle('pos:getTurnoActivo', (_e, u) => store.getTurnoActivo(u));
  ipcMain.handle('pos:abrirTurno', (_e, u, f) => store.abrirTurno(u, f));
  ipcMain.handle('pos:cerrarTurno', (_e, id, c) => store.cerrarTurno(id, c));
  ipcMain.handle('pos:crearVenta', (_e, input) => store.crearVenta(input));
  ipcMain.handle('pos:listVentas', (_e, f) => store.listVentas(f));
  ipcMain.handle('pos:getVentaByTicket', (_e, t) => store.getVentaByTicket(t));
  ipcMain.handle('pos:anularVenta', (_e, v, a, m) => store.anularVenta(v, a, m));

  ipcMain.handle('pos:registrarDevolucion', (_e, i) => store.registrarDevolucion(i));
  ipcMain.handle('pos:buscarVale', (_e, c) => store.buscarVale(c));

  ipcMain.handle('pos:listPedidos', (_e, est) => store.listPedidos(est));
  ipcMain.handle('pos:crearPedido', (_e, i) => store.crearPedido(i));
  ipcMain.handle('pos:actualizarPedido', (_e, id, patch) => store.actualizarPedido(id, patch));
  ipcMain.handle('pos:cancelarPedido', (_e, id, u) => store.cancelarPedido(id, u));
  ipcMain.handle('pos:completarPedidoComoVenta', (_e, p, u, t, m, r) =>
    store.completarPedidoComoVenta(p, u, t, m, r)
  );

  ipcMain.handle('pos:getResumenReportes', (_e, i, f) => store.getResumenReportes(i, f));

  ipcMain.handle('pos:getSyncStatus', () => syncEngine.getStatus());
  ipcMain.handle('pos:triggerSyncNow', () => syncEngine.syncNow());

  ipcMain.handle('pos:listPrinters', () => printerService.listPrinters());
  ipcMain.handle('pos:imprimirTicketVenta', (_e, venta) =>
    printerService.imprimirTicketVenta(venta, store.getConfig())
  );
  ipcMain.handle('pos:imprimirGuiaEnvio', (_e, ped) =>
    printerService.imprimirGuiaEnvio(ped, store.getConfig())
  );
  ipcMain.handle('pos:imprimirCierreCaja', (_e, turno) =>
    printerService.imprimirCierreCaja(turno, store.getConfig())
  );
  ipcMain.handle('pos:imprimirEtiquetas', async (_e, items, htmlFallback) => {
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
  });
  ipcMain.handle('pos:imprimirHtml', (_e, html) => printerService.imprimirHtmlDialogo(html));
  ipcMain.handle('pos:abrirGaveta', () => printerService.abrirGaveta(store.getConfig()));

  ipcMain.handle('pos:checkForUpdates', async () => {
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
      return {
        supported: true,
        available: false,
        message: `No se pudo comprobar actualizaciones: ${err instanceof Error ? err.message : 'Error de red'}`,
      };
    }
  });

  ipcMain.handle('pos:installUpdateNow', () => {
    if (app.isPackaged) {
      autoUpdater.quitAndInstall();
    }
  });

  ipcMain.handle('pos:getLocalState', (_e, key: string) => store.getLocalState(key));
  ipcMain.handle('pos:saveLocalState', (_e, key: string, value: unknown) =>
    store.saveLocalState(key, value)
  );
}

app.whenReady().then(() => {
  loadEnvIfPresent();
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

  syncEngine = new SyncEngine(store, supabase);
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
