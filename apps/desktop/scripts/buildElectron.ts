import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

function loadBundledEnv(): Record<string, string> {
  const envPath = join(process.cwd(), '.env');
  const out: Record<string, string> = {};
  if (!existsSync(envPath)) return out;
  const raw = readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

async function run() {
  const env = loadBundledEnv();
  const bundledUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL || '';
  const bundledKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '';

  await build({
    entryPoints: ['electron/main.ts', 'electron/preload.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    outdir: 'dist-electron',
    external: ['electron', 'electron-updater', 'node:sqlite'],
    sourcemap: true,
    define: {
      'process.env.__BUNDLED_SUPABASE_URL__': JSON.stringify(bundledUrl),
      'process.env.__BUNDLED_SUPABASE_ANON_KEY__': JSON.stringify(bundledKey),
    },
  });
  console.log('Electron main & preload bundled cleanly.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
