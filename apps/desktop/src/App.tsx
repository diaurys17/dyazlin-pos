import { useMemo } from 'react';
import { PosAppShell } from '@yazlin/ui';
import { createDesktopRepository } from './ipcRepo';

export function App() {
  const repo = useMemo(() => createDesktopRepository(), []);
  return <PosAppShell repo={repo} />;
}
