import { useMemo, useState, type FormEvent } from 'react';
import { Cloud } from 'lucide-react';
import {
  buildLabelsHtml,
  buildReceiptHtml,
  buildValeHtml,
  createSupabasePosClient,
  SupabasePosRepository,
} from '@yazlin/shared';
import { BrandLogo, PosAppShell, renderBarcodeSvgString } from '@yazlin/ui';

const LS_URL_KEY = 'yazlin_supabase_url';
const LS_ANON_KEY = 'yazlin_supabase_anon_key';

function openPrintPopup(html: string): void {
  const w = window.open('', '_blank', 'width=420,height=640');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => {
    w.print();
  }, 250);
}

export function App() {
  const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

  const [url, setUrl] = useState(() => envUrl || localStorage.getItem(LS_URL_KEY) || '');
  const [anonKey, setAnonKey] = useState(() => envKey || localStorage.getItem(LS_ANON_KEY) || '');
  const [configured, setConfigured] = useState(() => Boolean((envUrl || localStorage.getItem(LS_URL_KEY)) && (envKey || localStorage.getItem(LS_ANON_KEY))));

  const repo = useMemo(() => {
    if (!configured || !url || !anonKey) return null;
    const client = createSupabasePosClient({ url, anonKey });
    if (!client) return null;
    return new SupabasePosRepository(client, {
      printReceipt: async (venta, config) => {
        openPrintPopup(buildReceiptHtml(venta, config));
      },
      printVale: async (vale, config) => {
        openPrintPopup(buildValeHtml(vale, config));
      },
      printLabels: async (items, config) => {
        const enriched = items.map((i) => ({
          ...i,
          barcodeSvg: renderBarcodeSvgString(i.codigo_barras),
        }));
        openPrintPopup(buildLabelsHtml(enriched, config.nombre_tienda));
      },
      printHtml: async (html) => {
        openPrintPopup(html);
      },
    });
  }, [configured, url, anonKey]);

  const handleSaveCloud = (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim() || !anonKey.trim()) return;
    localStorage.setItem(LS_URL_KEY, url.trim());
    localStorage.setItem(LS_ANON_KEY, anonKey.trim());
    setConfigured(true);
  };

  if (!repo) {
    return (
      <div className="boutique-canvas flex min-h-screen items-center justify-center p-4">
        <form
          onSubmit={handleSaveCloud}
          className="boutique-card w-full max-w-md space-y-4 rounded-3xl p-6 shadow-2xl"
        >
          <div className="flex flex-col items-center text-center">
            <BrandLogo variant="full" className="mb-3 h-24 w-24" />
            <h1 className="font-editorial text-2xl font-bold">Conectar Nube D&apos;Yazlin POS</h1>
            <p className="text-boutique-secondary mt-1 text-xs">
              Pega los datos de tu proyecto gratuito en <b>Supabase</b> para usar la app desde este
              celular o laptop.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold">Project URL (Supabase)</label>
            <input
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://xxxxxxxxxxxx.supabase.co"
              className="boutique-input w-full rounded-xl px-3 py-2.5 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold">Anon Public Key</label>
            <input
              required
              value={anonKey}
              onChange={(e) => setAnonKey(e.target.value)}
              placeholder="eyJhbGciOi..."
              className="boutique-input w-full rounded-xl px-3 py-2.5 text-xs"
            />
          </div>

          <button
            type="submit"
            className="btn-gold flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-black"
          >
            <Cloud className="h-4 w-4" /> Conectar y Entrar
          </button>
        </form>
      </div>
    );
  }

  return <PosAppShell repo={repo} defaultTab="TIKTOK" />;
}
