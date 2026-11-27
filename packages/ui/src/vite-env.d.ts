// Ambient types for import.meta.env.DEV in @yazlin/ui matching Vite's client.d.ts modifiers
interface ImportMetaEnv {
  DEV: boolean;
  PROD: boolean;
  MODE: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
