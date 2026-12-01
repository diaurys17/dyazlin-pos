import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  Cloud,
  CloudOff,
  HelpCircle,
  LogOut,
  Moon,
  RefreshCcw,
  Shirt,
  ShoppingCart,
  Sun,
  Users,
  Video,
} from 'lucide-react';
import {
  canPerformAction,
  HELP_TEXTS,
  isSupportUser,
  matchesShortcut,
  ROLE_LABELS,
  type PosRepository,
  type SandboxStatus,
  type ShortcutId,
  type SyncStatus,
  type TiendaConfig,
  type TurnoCaja,
  type Usuario,
} from '@yazlin/shared';
import { BrandLogo } from './components/BrandLogo';
import { CommandPaletteModal, type CommandPaletteItem } from './components/CommandPaletteModal';
import { HelpTooltip } from './components/HelpTooltip';
import { ShortcutsHelpModal } from './components/ShortcutsHelpModal';
import { PosDraftProvider, usePosDraft } from './context/PosDraftContext';
import { LoginScreen } from './screens/LoginScreen';
import { PosScreen } from './screens/PosScreen';
import { TiktokOrdersScreen } from './screens/TiktokOrdersScreen';
import { InventoryScreen } from './screens/InventoryScreen';
import { ClientsVipScreen } from './screens/ClientsVipScreen';
import { ReturnsScreen } from './screens/ReturnsScreen';
import { CashRegisterScreen } from './screens/CashRegisterScreen';
import { ReportsAndSettingsScreen } from './screens/ReportsAndSettingsScreen';

type TabId =
  | 'POS'
  | 'TIKTOK'
  | 'INVENTARIO'
  | 'CLIENTAS'
  | 'DEVOLUCIONES'
  | 'CAJA'
  | 'REPORTES';

interface PosAppShellProps {
  repo: PosRepository;
  defaultTab?: TabId;
}

const THEME_STORAGE_KEY = 'yazlin_theme_mode';

const PREVENTED_BROWSER_SHORTCUTS: readonly ShortcutId[] = [
  'TOGGLE_HELP',
  'FOCUS_SEARCH',
  'HOLD_OR_VIEW_TICKETS',
  'CLEAR_CART',
  'CHECKOUT',
  'OPEN_COMMAND_PALETTE',
];

export function preventDefaultIfPosShortcut(e: KeyboardEvent): boolean {
  if (PREVENTED_BROWSER_SHORTCUTS.some((id) => matchesShortcut(e, id))) {
    e.preventDefault();
    return true;
  }
  return false;
}

export function PosAppShell({ repo, defaultTab }: PosAppShellProps) {
  const [user, setUser] = useState<Usuario | null>(null);
  const [dbEpoch, setDbEpoch] = useState(0);
  const [sandboxStatus, setSandboxStatus] = useState<SandboxStatus>(() => ({
    active: false,
    supported: repo.mode === 'DESKTOP_OFFLINE_FIRST',
    dbName: 'dyazlin-pos.sqlite',
    syncPaused: false,
    devToolsEnabled: false,
  }));

  return (
    <PosDraftProvider repo={repo} activeUserId={user?.id ?? null} dbEpoch={dbEpoch}>
      <PosAppShellInner
        repo={repo}
        defaultTab={defaultTab}
        user={user}
        setUser={setUser}
        dbEpoch={dbEpoch}
        sandboxStatus={sandboxStatus}
        setSandboxStatus={setSandboxStatus}
        onEnvironmentReloaded={() => setDbEpoch((prev) => prev + 1)}
      />
    </PosDraftProvider>
  );
}

function SandboxTopBanner({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex shrink-0 items-center justify-center gap-2 bg-amber-400 px-3 py-1.5 text-center text-xs font-black tracking-wide text-[#1F1E1C] shadow-xs"
    >
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span>
        MODO PRUEBAS (SANDBOX) ACTIVO — Base de datos aislada y nube pausada. No afecta los datos reales de la tienda.
      </span>
    </div>
  );
}

function PosAppShellInner({
  repo,
  defaultTab,
  user,
  setUser,
  dbEpoch,
  sandboxStatus,
  setSandboxStatus,
  onEnvironmentReloaded,
}: PosAppShellProps & {
  user: Usuario | null;
  setUser: (user: Usuario | null) => void;
  dbEpoch: number;
  sandboxStatus: SandboxStatus;
  setSandboxStatus: (status: SandboxStatus) => void;
  onEnvironmentReloaded: () => void;
}) {
  const { cart, heldTickets } = usePosDraft();
  const [config, setConfig] = useState<TiendaConfig | null>(null);
  const [turnoActivo, setTurnoActivo] = useState<TurnoCaja | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>(defaultTab ?? 'POS');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const hasSession = Boolean(user && config);
  const sessionStateRef = useRef({ hasSession, paletteOpen });
  sessionStateRef.current = { hasSession, paletteOpen };
  const [theme, setTheme] = useState<'boutique' | 'gala'>(() =>
    typeof localStorage !== 'undefined' && localStorage.getItem(THEME_STORAGE_KEY) === 'gala'
      ? 'gala'
      : 'boutique'
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    online: true,
    pendingCount: 0,
    lastSyncedAt: null,
    lastError: null,
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      if (theme === 'gala') {
        document.documentElement.setAttribute('data-theme', 'gala');
      } else {
        document.documentElement.removeAttribute('data-theme');
      }
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
  }, [theme]);

  useEffect(() => {
    repo.getConfig().then(setConfig).catch(console.error);
    repo.getSandboxStatus?.().then(setSandboxStatus).catch(() => {});
    const refreshSync = () => {
      repo.getSyncStatus().then(setSyncStatus).catch(() => {});
      repo.getSandboxStatus?.().then(setSandboxStatus).catch(() => {});
    };
    refreshSync();
    const timer = setInterval(refreshSync, 5000);
    return () => clearInterval(timer);
  }, [repo, setSandboxStatus]);

  const handleLogout = () => {
    setPaletteOpen(false);
    setShortcutsOpen(false);
    setTurnoActivo(null);
    void repo.logoutSession?.().catch(() => {});
    setUser(null);
  };

  const handleSandboxChanged = async (next: SandboxStatus) => {
    setSandboxStatus(next);
    try {
      const [nextCfg, nextSync, usuarios] = await Promise.all([
        repo.getConfig(),
        repo.getSyncStatus(),
        repo.listUsuarios().catch(() => [] as Usuario[]),
      ]);
      setConfig(nextCfg);
      setSyncStatus(nextSync);
      let resolvedUserId = user?.id ?? null;
      if (user && isSupportUser(user)) {
        const supportRow = usuarios.find((u) => isSupportUser(u));
        if (supportRow) {
          setUser(supportRow);
          resolvedUserId = supportRow.id;
        }
      }
      if (resolvedUserId) {
        const nextTurno = await repo.getTurnoActivo(resolvedUserId).catch(() => null);
        setTurnoActivo(nextTurno);
      } else {
        setTurnoActivo(null);
      }
    } finally {
      onEnvironmentReloaded();
    }
  };

  useEffect(() => {
    if (!user?.id) return;
    repo.getTurnoActivo(user.id).then(setTurnoActivo).catch(() => {});
    if (!defaultTab) {
      setActiveTab(user.rol === 'TIKTOK' ? 'TIKTOK' : 'POS');
    }
  }, [user?.id, repo, defaultTab]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      preventDefaultIfPosShortcut(e);

      if (matchesShortcut(e, 'OPEN_COMMAND_PALETTE')) {
        if (!sessionStateRef.current.hasSession) return;
        setShortcutsOpen(false);
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (matchesShortcut(e, 'TOGGLE_HELP')) {
        setPaletteOpen(false);
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (matchesShortcut(e, 'OPEN_SHORTCUTS_SHEET')) {
        if (sessionStateRef.current.paletteOpen) return;
        e.preventDefault();
        setShortcutsOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const canOpenAdminArea = user
    ? canPerformAction(user, 'VER_REPORTES_FINANCIEROS') ||
      canPerformAction(user, 'GESTIONAR_USUARIOS') ||
      canPerformAction(user, 'CONFIGURAR_SISTEMA')
    : false;

  const navItems: Array<{ id: TabId; label: string; icon: typeof ShoppingCart; show: boolean }> = [
    { id: 'POS', label: 'Caja', icon: ShoppingCart, show: true },
    { id: 'TIKTOK', label: 'TikTok & Envíos', icon: Video, show: true },
    { id: 'INVENTARIO', label: 'Ropa & Matriz', icon: Shirt, show: true },
    { id: 'CLIENTAS', label: 'Clientas VIP', icon: Users, show: true },
    { id: 'DEVOLUCIONES', label: 'Cambios / Vales', icon: RefreshCcw, show: true },
    { id: 'CAJA', label: 'Cuadre', icon: Calculator, show: true },
    {
      id: 'REPORTES',
      label: user && canPerformAction(user, 'VER_REPORTES_FINANCIEROS') ? 'Admin / Ajustes' : 'Usuarios / Ajustes',
      icon: BarChart3,
      show: canOpenAdminArea,
    },
  ];

  const paletteItems = useMemo<CommandPaletteItem[]>(() => {
    if (!hasSession) return [];
    const tabKeywords: Record<TabId, string[]> = {
      POS: ['pos', 'venta', 'facturar', 'cobrar', 'carrito'],
      TIKTOK: ['tiktok', 'pedidos', 'envios', 'apartados', 'paqueteria'],
      INVENTARIO: ['inventario', 'stock', 'prendas', 'matriz', 'etiquetas', 'stickers'],
      CLIENTAS: ['clientes', 'clientas', 'vip', 'whatsapp'],
      DEVOLUCIONES: ['cambios', 'devoluciones', 'vales', 'nota credito', 'talla'],
      CAJA: ['cuadre', 'cierre', 'turno', 'arqueo', 'tickets'],
      REPORTES: ['admin', 'ajustes', 'reportes', 'usuarios', 'impresora', 'configuracion'],
    };

    const tabEntries: CommandPaletteItem[] = navItems
      .filter((n) => n.show)
      .map(({ id, label, icon }) => ({
        id: `nav-${id}`,
        label,
        description: `Ir a la pantalla ${label}`,
        category: 'Pantallas',
        keywords: tabKeywords[id],
        icon,
        active: activeTab === id,
        onSelect: () => setActiveTab(id),
      }));

    const quickActions: CommandPaletteItem[] = [
      {
        id: 'action-theme',
        label: theme === 'boutique' ? 'Cambiar a modo Oscuro (Gala)' : 'Cambiar a modo Claro (Boutique)',
        description: 'Alterna entre apariencia clara y oscura',
        category: 'Acciones',
        keywords: ['tema', 'claro', 'oscuro', 'gala', 'modo', 'color'],
        icon: theme === 'boutique' ? Moon : Sun,
        onSelect: () => setTheme((prev) => (prev === 'boutique' ? 'gala' : 'boutique')),
      },
      {
        id: 'action-shortcuts',
        label: 'Atajos y Ayuda (F1)',
        description: 'Ver guía rápida de atajos de teclado',
        category: 'Acciones',
        keywords: ['atajos', 'ayuda', 'teclado', 'f1', 'guia'],
        icon: HelpCircle,
        shortcutHint: 'F1',
        onSelect: () => setShortcutsOpen(true),
      },
      {
        id: 'action-logout',
        label: 'Cerrar sesión (Salir)',
        description: 'Volver a la pantalla de selección de usuario',
        category: 'Acciones',
        keywords: ['salir', 'cerrar sesion', 'logout', 'usuario', 'pin'],
        icon: LogOut,
        onSelect: handleLogout,
      },
    ];

    return [...tabEntries, ...quickActions];
  }, [hasSession, navItems, activeTab, theme]);

  if (!user || !config) {
    return (
      <div className="flex min-h-screen flex-col">
        <SandboxTopBanner active={sandboxStatus.active} />
        <div className="flex-1">
          <LoginScreen
            repo={repo}
            config={config}
            onLoggedIn={(loggedUser) => setUser(loggedUser)}
          />
        </div>
        <ShortcutsHelpModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      </div>
    );
  }

  return (
    <div className="boutique-canvas flex h-screen w-screen flex-col overflow-hidden">
      <SandboxTopBanner active={sandboxStatus.active} />
      {/* Barra Superior Minimalista Boutique */}
      <header className="boutique-card flex shrink-0 items-center justify-between border-x-0 border-t-0 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <BrandLogo variant="monogram" className="h-10 w-10 shrink-0" />
          <div>
            <div className="font-editorial text-lg font-bold leading-none tracking-wider">
              {config.nombre_tienda}
            </div>
            <div className="text-boutique-secondary mt-0.5 flex items-center gap-2 text-[11px] font-semibold">
              <span>
                {user.nombre} • <b className="text-gold">{ROLE_LABELS[user.rol]}</b>
              </span>
              <span
                className={`hidden rounded-full px-2 py-0.5 text-[10px] font-bold sm:inline-block ${
                  turnoActivo
                    ? 'bg-emerald-500/15 text-emerald-700'
                    : 'bg-amber-500/15 text-amber-700'
                }`}
              >
                {turnoActivo ? 'Caja Abierta' : 'Caja Cerrada'}
              </span>
            </div>
          </div>
        </div>

        {/* Navegación Desktop */}
        <nav className="hidden items-center gap-1 lg:flex">
          {navItems
            .filter((n) => n.show)
            .map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                    active
                      ? 'bg-gold-soft border border-[#C5A059] shadow-xs'
                      : 'text-boutique-secondary hover:bg-[#C5A059]/10'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#C5A059]' : ''}`} />
                  {label}
                  {id === 'POS' && (cart.length > 0 || heldTickets.length > 0) && (
                    <span
                      title={`${cart.length} línea(s) en carrito • ${heldTickets.length} venta(s) en espera (F8)`}
                      className="rounded-full bg-[#C5A059] px-1.5 py-0.5 text-[10px] font-black leading-none text-[#1F1E1C]"
                    >
                      {heldTickets.length > 0 ? `F8:${heldTickets.length}` : cart.length}
                    </span>
                  )}
                </button>
              );
            })}
        </nav>

        <div className="flex items-center gap-2">
          {/* Botón (?) Atajos y Ayuda Rápida */}
          <button
            type="button"
            onClick={() => setShortcutsOpen((prev) => !prev)}
            title="Atajos de teclado y ayuda (F1 o ?)"
            aria-label="Abrir atajos de teclado y ayuda (F1 o ?)"
            aria-haspopup="dialog"
            aria-expanded={shortcutsOpen}
            className="boutique-muted flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition hover:border-[#C5A059] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A059]/60 lg:min-h-[34px] lg:min-w-0"
          >
            <HelpCircle className="h-3.5 w-3.5 text-[#C5A059]" />
            <span className="hidden xl:inline">Atajos</span>
            <kbd className="text-gold hidden rounded border border-[#C5A059]/40 px-1 font-mono text-[10px] font-black sm:inline">
              ?
            </kbd>
          </button>

          {/* Toggle Modo Claro / Modo Oscuro */}
          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'boutique' ? 'gala' : 'boutique'))}
            title={theme === 'boutique' ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro'}
            className="boutique-muted flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition hover:border-[#C5A059]"
          >
            {theme === 'boutique' ? (
              <>
                <Moon className="h-3.5 w-3.5 text-[#C5A059]" />
                <span className="hidden xl:inline">Oscuro</span>
              </>
            ) : (
              <>
                <Sun className="h-3.5 w-3.5 text-[#D4B16A]" />
                <span className="hidden xl:inline">Claro</span>
              </>
            )}
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => repo.triggerSyncNow().then(setSyncStatus).catch(() => {})}
              disabled={sandboxStatus.active}
              title={
                sandboxStatus.active
                  ? 'Nube pausada (Modo Pruebas Sandbox activo)'
                  : syncStatus.online
                    ? syncStatus.pendingCount > 0
                      ? `Guardando ${syncStatus.pendingCount} cambios en la nube`
                      : 'Todo guardado y conectado en la nube'
                    : `Trabajando sin internet (${syncStatus.pendingCount} cambios por subir al volver la señal)`
              }
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                sandboxStatus.active
                  ? 'bg-amber-500/20 text-amber-800'
                  : syncStatus.online
                    ? 'bg-emerald-500/15 text-emerald-700'
                    : 'bg-amber-500/15 text-amber-700'
              }`}
            >
              {sandboxStatus.active ? (
                <CloudOff className="h-3.5 w-3.5" />
              ) : syncStatus.online ? (
                <Cloud className="h-3.5 w-3.5" />
              ) : (
                <CloudOff className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {sandboxStatus.active
                  ? 'Nube pausada'
                  : syncStatus.online
                    ? syncStatus.pendingCount > 0
                      ? `Subiendo (${syncStatus.pendingCount})`
                      : 'Nube al día'
                    : `Sin internet (${syncStatus.pendingCount})`}
              </span>
            </button>
            <HelpTooltip
              title={HELP_TEXTS.shell.cloudSync.title}
              text={HELP_TEXTS.shell.cloudSync.text}
            />
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="boutique-card flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold transition hover:border-[#C5A059]"
          >
            <LogOut className="h-3.5 w-3.5 text-[#C5A059]" />
            <span className="hidden sm:inline">Salir</span>
          </button>
        </div>
      </header>

      {/* Área Principal */}
      <main key={dbEpoch} className="flex-1 overflow-hidden p-3 sm:p-5">
        {activeTab === 'POS' && (
          <PosScreen
            repo={repo}
            user={user}
            config={config}
            turnoActivo={turnoActivo}
            onTurnoChanged={setTurnoActivo}
          />
        )}
        {activeTab === 'TIKTOK' && (
          <TiktokOrdersScreen repo={repo} user={user} config={config} turnoActivo={turnoActivo} />
        )}
        {activeTab === 'INVENTARIO' && <InventoryScreen repo={repo} user={user} />}
        {activeTab === 'CLIENTAS' && <ClientsVipScreen repo={repo} config={config} />}
        {activeTab === 'DEVOLUCIONES' && <ReturnsScreen repo={repo} user={user} />}
        {activeTab === 'CAJA' && (
          <CashRegisterScreen
            repo={repo}
            user={user}
            config={config}
            turnoActivo={turnoActivo}
            onTurnoChanged={setTurnoActivo}
          />
        )}
        {activeTab === 'REPORTES' && (
          <ReportsAndSettingsScreen
            repo={repo}
            user={user}
            config={config}
            sandboxStatus={sandboxStatus}
            onSandboxChanged={handleSandboxChanged}
            onConfigUpdated={setConfig}
            onUserUpdated={setUser}
          />
        )}
      </main>

      {/* Navegación Móvil / Tablet Inferior */}
      <nav className="boutique-card flex shrink-0 justify-around border-x-0 border-b-0 py-1.5 lg:hidden">
        {navItems
          .filter((n) => n.show)
          .map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`relative flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-bold ${
                  active ? 'text-[#C5A059]' : 'text-boutique-secondary'
                }`}
              >
                <Icon className="h-4 w-4" />
                {id === 'POS' && (cart.length > 0 || heldTickets.length > 0) && (
                  <span
                    aria-label="Venta en curso o en espera"
                    className="absolute right-1.5 top-0.5 h-2 w-2 rounded-full bg-[#C5A059]"
                  />
                )}
                <span className="max-w-[58px] truncate">{label}</span>
              </button>
            );
          })}
      </nav>

      <CommandPaletteModal
        open={paletteOpen}
        items={paletteItems}
        onClose={() => setPaletteOpen(false)}
      />
      <ShortcutsHelpModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
