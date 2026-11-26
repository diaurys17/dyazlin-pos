import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import { build } from 'esbuild';

async function start() {
  const server = await createServer();
  await server.listen();
  const address = server.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 5173;
  const url = `http://localhost:${port}`;

  await build({
    entryPoints: ['electron/main.ts', 'electron/preload.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    outdir: 'dist-electron',
    external: ['electron', 'electron-updater', 'node:sqlite'],
    sourcemap: true,
  });

  const electronBin = process.platform === 'win32' ? 'electron.cmd' : 'electron';
  const child = spawn(electronBin, ['.'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, VITE_DEV_SERVER_URL: url },
  });

  child.on('close', () => {
    server.close();
    process.exit(0);
  });
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
