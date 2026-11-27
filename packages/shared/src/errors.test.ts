import { describe, expect, it } from 'vitest';
import {
  AppError,
  ERROR_CATALOG,
  HELP_TEXTS,
  toAppError,
  toIpcFailureEnvelope,
  toIpcSuccessEnvelope,
  unwrapIpcEnvelope,
  type AppErrorCode,
} from './index';

const ALLOWED_PREFIXES = new Set([
  'STOCK',
  'VALE',
  'TICKET',
  'CAJA',
  'USER',
  'SYNC',
  'PRINT',
  'GENERIC',
]);

describe('ERROR_CATALOG y mapeo AppError', () => {
  it('todos los códigos usan los prefijos aprobados y no duplican mensajes', () => {
    const keys = Object.keys(ERROR_CATALOG) as AppErrorCode[];
    expect(keys.length).toBeGreaterThanOrEqual(25);

    const seenMessages = new Set<string>();
    for (const code of keys) {
      const m = /^ERR_([A-Z]+)_(\d{3})$/.exec(code);
      expect(m, `Formato inválido de código: ${code}`).not.toBeNull();
      expect(ALLOWED_PREFIXES.has(m![1])).toBe(true);

      const entry = ERROR_CATALOG[code];
      expect(entry.message.trim().length).toBeGreaterThan(5);
      expect(entry.hint.trim().length).toBeGreaterThan(5);
      expect(seenMessages.has(entry.message), `Mensaje duplicado en ${code}`).toBe(false);
      seenMessages.add(entry.message);
    }
  });

  it('convierte errores SQL y desconocidos en ERR_GENERIC_000 sin filtrar texto técnico a la UI', () => {
    const sqlErr = toAppError(new Error('SQLITE_ERROR: near "SELECT" from usuarios_secretos'));
    expect(sqlErr).toBeInstanceOf(AppError);
    expect(sqlErr.code).toBe('ERR_GENERIC_000');
    expect(sqlErr.hint).toBe('Intenta de nuevo; si persiste, dile a soporte este código');
    expect(sqlErr.message).not.toMatch(/SQLITE|SELECT|usuarios_secretos/i);
    expect(sqlErr.hint).not.toMatch(/SQLITE|SELECT|usuarios_secretos/i);
    expect(sqlErr.technical).toContain('SQLITE_ERROR');

    const unknownObj = toAppError({ unexpected: 42 });
    expect(unknownObj.code).toBe('ERR_GENERIC_000');
    expect(unknownObj.hint).toBe('Intenta de nuevo; si persiste, dile a soporte este código');
  });

  it('convierte errores de red en ERR_SYNC_001 sin exponer URLs ni códigos de socket', () => {
    const fetchErr = toAppError(new Error('TypeError: Failed to fetch https://privado.supabase.co/rest/v1'));
    expect(fetchErr.code).toBe('ERR_SYNC_001');
    expect(fetchErr.message).not.toMatch(/failed to fetch|supabase\.co/i);
    expect(fetchErr.hint).not.toMatch(/failed to fetch|supabase\.co/i);

    const connErr = toAppError(new Error('connect ECONNREFUSED 127.0.0.1:5432'));
    expect(connErr.code).toBe('ERR_SYNC_001');
    expect(connErr.message).not.toMatch(/ECONNREFUSED|5432/);
  });

  it('el envelope IPC preserva code, message y hint tras serializar y omite technical', () => {
    const successPayload = JSON.parse(JSON.stringify(toIpcSuccessEnvelope({ total: 950 })));
    expect(unwrapIpcEnvelope(successPayload)).toEqual({ total: 950 });

    const internalErr = new AppError('ERR_STOCK_002', {
      technical: 'UNIQUE constraint failed: productos.codigo_barras',
    });
    const rawEnvelope = toIpcFailureEnvelope(internalErr);
    const jsonString = JSON.stringify(rawEnvelope);
    expect(jsonString).not.toContain('UNIQUE constraint failed');
    expect(jsonString).not.toContain('technical');

    const roundTripped = JSON.parse(jsonString);
    try {
      unwrapIpcEnvelope(roundTripped);
      expect.fail('unwrapIpcEnvelope debió lanzar AppError');
    } catch (caught) {
      expect(caught).toBeInstanceOf(AppError);
      const appErr = caught as AppError;
      expect(appErr.code).toBe('ERR_STOCK_002');
      expect(appErr.message).toBe(ERROR_CATALOG.ERR_STOCK_002.message);
      expect(appErr.hint).toBe(ERROR_CATALOG.ERR_STOCK_002.hint);
      expect(appErr.technical).toBeUndefined();
    }
  });
});

describe('HELP_TEXTS', () => {
  it('expone textos de ayuda y tooltips no vacíos por módulo', () => {
    expect(HELP_TEXTS.pos.searchPlaceholder).toContain('F2');
    expect(HELP_TEXTS.pos.discount.textForCap(15)).toContain('15%');
    expect(HELP_TEXTS.cashRegister.openingFloat.title.length).toBeGreaterThan(3);
    expect(HELP_TEXTS.returns.voucherCard.text.length).toBeGreaterThan(10);
  });
});
