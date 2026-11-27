import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { extractRawErrorDetail } from '@yazlin/shared';

const SENSITIVE_KEY_RE = /^(pin|pin_caja|password|pass|token|anonkey|supabasekey|authorization|secret|apikey|clave)$/i;

export function sanitizeForLog(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[MAX_DEPTH]';
  if (value === null || value === undefined) return value;

  if (typeof value === 'string') {
    return value
      .replace(/(pin(?:_caja)?\s*[:=]\s*["']?)(\d{4,6})(["']?)/gi, '$1[REDACTED]$3')
      .replace(/(eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,})/g, '[JWT_REDACTED]');
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeForLog(value.message, depth + 1),
      stack: value.stack ? sanitizeForLog(value.stack, depth + 1) : undefined,
    };
  }

  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeForLog(item, depth + 1));
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeForLog(v, depth + 1);
      }
    }
    return out;
  }

  return value;
}

export class LocalRotatingLogger {
  readonly logFilePath: string;

  constructor(
    private readonly logsDir: string,
    private readonly maxBytes = 512 * 1024,
    private readonly maxBackups = 3
  ) {
    mkdirSync(this.logsDir, { recursive: true });
    this.logFilePath = join(this.logsDir, 'pos.log');
  }

  private rotateIfNeeded(): void {
    try {
      if (!existsSync(this.logFilePath)) return;
      const stats = statSync(this.logFilePath);
      if (stats.size < this.maxBytes) return;

      for (let i = this.maxBackups; i >= 1; i -= 1) {
        const src = i === 1 ? this.logFilePath : `${this.logFilePath}.${i - 1}`;
        const dst = `${this.logFilePath}.${i}`;
        if (!existsSync(src)) continue;
        if (i === this.maxBackups && existsSync(dst)) {
          unlinkSync(dst);
        }
        renameSync(src, dst);
      }
    } catch {
      // No bloquear la app si falla rotación puntual
    }
  }

  private writeLine(level: 'INFO' | 'ERROR', scope: string, detail: unknown): void {
    try {
      mkdirSync(this.logsDir, { recursive: true });
      this.rotateIfNeeded();
      const safe = sanitizeForLog(detail);
      const serialized =
        typeof safe === 'string'
          ? safe
          : JSON.stringify(safe);
      const line = `[${new Date().toISOString()}] [${level}] [${scope}] ${serialized}\n`;
      appendFileSync(this.logFilePath, line, 'utf8');
    } catch {
      // Silencioso para no interrumpir flujos de caja
    }
  }

  info(scope: string, message: string, meta?: unknown): void {
    this.writeLine('INFO', scope, meta !== undefined ? { message, meta } : message);
  }

  error(scope: string, err: unknown, meta?: unknown): void {
    const rawDetail = extractRawErrorDetail(err);
    this.writeLine(
      'ERROR',
      scope,
      meta !== undefined ? { detail: rawDetail, meta } : { detail: rawDetail }
    );
  }
}
