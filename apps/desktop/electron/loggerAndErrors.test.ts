import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { AppError, ERROR_CATALOG, type AppErrorCode } from '@yazlin/shared';
import { LocalRotatingLogger } from './logger';
import { SqlitePosStore } from './db/sqliteRepo';

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === 'dist-electron' || entry === 'release') {
      continue;
    }
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      collectSourceFiles(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) {
      acc.push(full);
    }
  }
  return acc;
}

const tempDirs: string[] = [];
const openStores: SqlitePosStore[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function createTempStore(): SqlitePosStore {
  const dir = makeTempDir('yazlin-err-pos-');
  const store = new SqlitePosStore(join(dir, 'pos.sqlite'));
  openStores.push(store);
  return store;
}

function expectAppErrorCode(fn: () => unknown, expectedCode: AppErrorCode): AppError {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    const appErr = err as AppError;
    expect(appErr.code).toBe(expectedCode);
    expect(appErr.message.trim().length).toBeGreaterThan(0);
    expect(appErr.hint.trim().length).toBeGreaterThan(0);
    return appErr;
  }
  expect.fail(`Se esperaba AppError con código ${expectedCode}`);
}

afterEach(() => {
  while (openStores.length > 0) {
    try {
      openStores.pop()?.db.close();
    } catch {
      // ignore if already closed
    }
  }
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('LocalRotatingLogger', () => {
  it('escribe el log en pos.log y redacta PINs, claves y JWTs', () => {
    const dir = makeTempDir('yazlin-logger-');
    const logger = new LocalRotatingLogger(dir, 64 * 1024, 3);

    logger.info('auth', 'Intento de login', {
      username: 'cajera1',
      pin: '4821',
      pin_caja: '9911',
      token: 'tok-super-secreto',
      detalle: 'pin_caja=7744',
    });
    logger.error(
      'sync',
      new Error('Error con header eyJhbGciOiJIUzI1NiJ9.payloadSecreto123456 en petición')
    );

    expect(existsSync(logger.logFilePath)).toBe(true);
    const rawLog = readFileSync(logger.logFilePath, 'utf8');
    expect(rawLog).toContain('[INFO] [auth]');
    expect(rawLog).toContain('[ERROR] [sync]');
    expect(rawLog).not.toContain('4821');
    expect(rawLog).not.toContain('9911');
    expect(rawLog).not.toContain('tok-super-secreto');
    expect(rawLog).not.toContain('7744');
    expect(rawLog).not.toContain('payloadSecreto123456');
    expect(rawLog).toContain('[REDACTED]');
    expect(rawLog).toContain('[JWT_REDACTED]');
  });

  it('rota el archivo pos.log cuando supera maxBytes respetando el límite de respaldos', () => {
    const dir = makeTempDir('yazlin-logger-rot-');
    const logger = new LocalRotatingLogger(dir, 160, 2);

    for (let i = 0; i < 8; i += 1) {
      logger.info('rotacion', `Entrada de prueba número ${i} con relleno suficiente para rotar`);
    }

    expect(existsSync(logger.logFilePath)).toBe(true);
    expect(existsSync(`${logger.logFilePath}.1`)).toBe(true);
    expect(existsSync(`${logger.logFilePath}.2`)).toBe(true);
    expect(existsSync(`${logger.logFilePath}.3`)).toBe(false);
  });
});

describe('SqlitePosStore códigos AppError', () => {
  it('lanza códigos estables ERR_USER_*, ERR_STOCK_* y ERR_TICKET_* según la regla violada', () => {
    const store = createTempStore();
    const admin = store.loginWithPin('duena', '1234');
    const secondAdmin = store.saveUsuario({
      nombre: 'Sub Admin',
      username: 'subadmin',
      pin_caja: '5678',
      rol: 'ADMIN',
    });

    expectAppErrorCode(() => store.loginWithPin('duena', '9999'), 'ERR_USER_001');
    expectAppErrorCode(() => store.deleteUsuario(admin.id, admin.id), 'ERR_USER_007');
    expectAppErrorCode(() => store.deleteUsuario(admin.id, secondAdmin.id), 'ERR_USER_006');

    const prenda = store.saveProducto({
      codigo_barras: 'DY-DUP-001',
      nombre: 'Blusa Satín Vino',
      talla: 'M',
      es_pieza_unica: false,
      costo_compra: 400,
      precio_detalle: 950,
      precio_mayor: 780,
      stock_total: 2,
    });

    expectAppErrorCode(
      () =>
        store.saveProducto({
          codigo_barras: 'DY-DUP-001',
          nombre: 'Otra Prenda',
          talla: 'S',
          es_pieza_unica: false,
          costo_compra: 300,
          precio_detalle: 700,
          precio_mayor: 600,
          stock_total: 1,
        }),
      'ERR_STOCK_002'
    );

    expectAppErrorCode(
      () =>
        store.crearVenta({
          canal: 'TIENDA_FISICA',
          usuario_id: admin.id,
          items: [{ producto: prenda, cantidad: 5, tipo_precio: 'DETALLE' }],
          metodo_pago: 'EFECTIVO',
        }),
      'ERR_STOCK_001'
    );

    const venta = store.crearVenta({
      canal: 'TIENDA_FISICA',
      usuario_id: admin.id,
      items: [{ producto: prenda, cantidad: 1, tipo_precio: 'DETALLE' }],
      metodo_pago: 'EFECTIVO',
    });

    expectAppErrorCode(
      () =>
        store.registrarDevolucion({
          venta_original_id: venta.id,
          autorizado_por_admin_id: admin.id,
          producto_id: prenda.id,
          cantidad: 2,
          tipo: 'SALDO_A_FAVOR',
          motivo: 'Prueba exceso',
        }),
      'ERR_TICKET_003'
    );

    store.anularVenta(venta.id, admin.id, 'Prueba anulación');

    expectAppErrorCode(() => store.anularVenta(venta.id, admin.id, 'Segunda vez'), 'ERR_TICKET_002');
  });
});

describe('Integridad de códigos ERR_* en todo el monorepo', () => {
  it('todo código ERR_* referenciado en packages/ y apps/ existe en ERROR_CATALOG', () => {
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
    const files = [
      ...collectSourceFiles(join(repoRoot, 'packages')),
      ...collectSourceFiles(join(repoRoot, 'apps')),
    ];
    const usedCodes = new Set<string>();

    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      const matches = content.match(/\bERR_[A-Z]+_\d{3}\b/g) ?? [];
      for (const code of matches) {
        usedCodes.add(code);
        expect(code in ERROR_CATALOG, `Código no registrado ${code} en ${file}`).toBe(true);
      }
    }

    expect(usedCodes.size).toBeGreaterThanOrEqual(15);
  });
});
