import { useEffect, useState, type FormEvent } from 'react';
import {
  BarChart3,
  CheckCircle2,
  DownloadCloud,
  Printer,
  RefreshCw,
  RotateCcw,
  Scale,
  Settings,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  canPerformAction,
  formatRD,
  getLocalDateInputValue,
  HELP_TEXTS,
  isSupportUser,
  localDateRangeToUtcIso,
  normalizeMultilineText,
  type PosRepository,
  type PrinterOption,
  type ResumenReportes,
  type SandboxStatus,
  type TiendaConfig,
  type UpdaterState,
  type Usuario,
} from '@yazlin/shared';
import { DevDemoToolsSection } from '../components/DevDemoToolsSection';
import { buildToastPayload, UiToastBanner, type UiToastState } from '../components/ErrorNotice';
import { HelpTooltip } from '../components/HelpTooltip';
import { UserManagementPanel } from '../components/UserManagementPanel';

type AdminSubTab = 'RESUMEN' | 'USUARIOS' | 'AJUSTES';

interface ReportsAndSettingsScreenProps {
  repo: PosRepository;
  user: Usuario;
  config: TiendaConfig;
  sandboxStatus?: SandboxStatus;
  onSandboxChanged?: (next: SandboxStatus, message: string) => Promise<void> | void;
  onConfigUpdated: (cfg: TiendaConfig) => void;
  onUserUpdated?: (user: Usuario) => void;
}

export function ReportsAndSettingsScreen({
  repo,
  user,
  config,
  sandboxStatus,
  onSandboxChanged,
  onConfigUpdated,
  onUserUpdated,
}: ReportsAndSettingsScreenProps) {
  const canSeeReports = canPerformAction(user, 'VER_REPORTES_FINANCIEROS');
  const canManageUsers = canPerformAction(user, 'GESTIONAR_USUARIOS');
  const canConfigureSystem = canPerformAction(user, 'CONFIGURAR_SISTEMA');
  const isSupportAccount = isSupportUser(user);
  const hasAnyAdminAccess = canSeeReports || canManageUsers || canConfigureSystem;

  const defaultSubTab: AdminSubTab = canSeeReports
    ? 'RESUMEN'
    : canManageUsers
      ? 'USUARIOS'
      : 'AJUSTES';
  const [subTab, setSubTab] = useState<AdminSubTab>(defaultSubTab);

  const todayStr = getLocalDateInputValue();
  const [fechaInicio, setFechaInicio] = useState(todayStr);
  const [fechaFin, setFechaFin] = useState(todayStr);
  const [resumen, setResumen] = useState<ResumenReportes | null>(null);

  const [localCfg, setLocalCfg] = useState<TiendaConfig>(() => ({
    ...config,
    pie_ticket: normalizeMultilineText(config.pie_ticket),
  }));
  const [printers, setPrinters] = useState<PrinterOption[]>([]);

  const [updaterState, setUpdaterState] = useState<UpdaterState>({
    status: 'idle',
    supported: repo.mode === 'DESKTOP_OFFLINE_FIRST',
    currentVersion: '1.0.0',
    message: 'Presiona "Buscar actualización" para comprobar si hay mejoras disponibles.',
  });
  const [toast, setToast] = useState<UiToastState>(null);

  const showToast = (type: 'ok' | 'err', payload: unknown) => {
    setToast(buildToastPayload(type, payload));
    setTimeout(() => setToast(null), 4500);
  };

  useEffect(() => {
    setLocalCfg({
      ...config,
      pie_ticket: normalizeMultilineText(config.pie_ticket),
    });
  }, [config]);

  useEffect(() => {
    if (subTab === 'RESUMEN' && !canSeeReports) setSubTab(defaultSubTab);
    if (subTab === 'USUARIOS' && !canManageUsers) setSubTab(defaultSubTab);
    if (subTab === 'AJUSTES' && !canConfigureSystem) setSubTab(defaultSubTab);
  }, [subTab, canSeeReports, canManageUsers, canConfigureSystem, defaultSubTab]);

  const loadReports = async () => {
    const { startIso, endIso } = localDateRangeToUtcIso(fechaInicio, fechaFin);
    const data = await repo.getResumenReportes(startIso, endIso);
    setResumen(data);
  };

  useEffect(() => {
    if (canSeeReports) {
      loadReports().catch(console.error);
    }
    if (canConfigureSystem) {
      repo.listPrinters().then(setPrinters).catch(() => {});
      repo.getUpdaterState?.().then(setUpdaterState).catch(() => {});
      return repo.onUpdaterStateChange?.(setUpdaterState);
    }
    return undefined;
  }, [repo, canSeeReports, canConfigureSystem, fechaInicio, fechaFin]);

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const updated = await repo.updateConfig(localCfg);
      onConfigUpdated(updated);
      showToast('ok', 'Configuración guardada.');
    } catch (err) {
      showToast('err', err);
    }
  };

  const handleCheckUpdate = async () => {
    setUpdaterState((prev) => ({
      ...prev,
      status: 'checking',
      progressPercent: undefined,
      message: 'Buscando mejoras...',
    }));
    try {
      const res = await repo.checkForUpdates();
      setUpdaterState(res);
    } catch (err) {
      showToast('err', err);
    }
  };

  const handleDownloadUpdate = async () => {
    setUpdaterState((prev) => ({
      ...prev,
      status: 'downloading',
      progressPercent: prev.progressPercent ?? 0,
      message: 'Descargando actualización... 0%',
    }));
    try {
      if (repo.downloadUpdate) {
        const res = await repo.downloadUpdate();
        setUpdaterState(res);
      }
    } catch (err) {
      showToast('err', err);
    }
  };

  const handleInstallUpdate = async () => {
    try {
      await repo.installUpdateNow();
    } catch (err) {
      showToast('err', err);
    }
  };

  if (!hasAnyAdminAccess) {
    return (
      <div className="boutique-card flex h-full flex-col items-center justify-center rounded-2xl p-10 text-center">
        <ShieldCheck className="text-gold mb-3 h-10 w-10 opacity-60" />
        <h2 className="font-editorial text-xl font-bold">Área Protegida de Administración</h2>
        <p className="text-boutique-secondary mt-1 max-w-sm text-xs">
          Los reportes financieros, la gestión de usuarios y la configuración están protegidos para
          perfiles autorizados.
        </p>
      </div>
    );
  }

  const maxChannel = Math.max(
    1,
    resumen?.ventas_tienda_fisica ?? 0,
    resumen?.ventas_tiktok_envios ?? 0
  );

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto pb-8">
      {/* Encabezado y Sub-pestañas Claras */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-editorial flex items-center gap-2 text-2xl font-bold">
            <BarChart3 className="h-5 w-5 text-[#C5A059]" />
            Administración y Control
          </h1>
          <p className="text-boutique-secondary text-xs">
            Dashboard financiero, gestión completa de usuarios/roles y ajustes de tienda.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canSeeReports && (
            <button
              type="button"
              onClick={() => setSubTab('RESUMEN')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                subTab === 'RESUMEN'
                  ? 'bg-gold-soft border border-[#C5A059] text-[#A68139]'
                  : 'boutique-card text-boutique-secondary hover:border-[#C5A059]/50'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" /> Resumen y Ventas
            </button>
          )}
          {canManageUsers && (
            <button
              type="button"
              onClick={() => setSubTab('USUARIOS')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                subTab === 'USUARIOS'
                  ? 'bg-gold-soft border border-[#C5A059] text-[#A68139]'
                  : 'boutique-card text-boutique-secondary hover:border-[#C5A059]/50'
              }`}
            >
              <Users className="h-3.5 w-3.5" /> Usuarios y Roles
            </button>
          )}
          {canConfigureSystem && (
            <button
              type="button"
              onClick={() => setSubTab('AJUSTES')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                subTab === 'AJUSTES'
                  ? 'bg-gold-soft border border-[#C5A059] text-[#A68139]'
                  : 'boutique-card text-boutique-secondary hover:border-[#C5A059]/50'
              }`}
            >
              <Settings className="h-3.5 w-3.5" /> Tienda, Recibos e Impresoras
            </button>
          )}
        </div>
      </div>

      {/* Panel Técnico y Modo Pruebas Sandbox (exclusivo @soporte en dev y producción) */}
      {isSupportAccount && (
        <DevDemoToolsSection
          repo={repo}
          currentUser={user}
          sandboxStatus={sandboxStatus}
          onSandboxChanged={onSandboxChanged}
          onCompleted={(msg) => {
            showToast('ok', msg);
            if (canSeeReports) {
              loadReports().catch(console.error);
            }
          }}
          onError={(err) => showToast('err', err)}
        />
      )}

      {/* Pestaña 1: Dashboard Ejecutivo */}
      {subTab === 'RESUMEN' && canSeeReports && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <input
              type="date"
              value={fechaInicio}
              onChange={(e) => setFechaInicio(e.target.value)}
              className="boutique-input rounded-xl px-3 py-1.5 text-xs font-semibold"
            />
            <span className="text-boutique-secondary text-xs">a</span>
            <input
              type="date"
              value={fechaFin}
              onChange={(e) => setFechaFin(e.target.value)}
              className="boutique-input rounded-xl px-3 py-1.5 text-xs font-semibold"
            />
          </div>

          {resumen && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="boutique-card rounded-2xl border-[#C5A059]/45 p-4 shadow-xs">
                  <div className="text-boutique-secondary text-[11px] font-bold uppercase">
                    Ventas Totales
                  </div>
                  <div className="mt-1 text-xl font-black text-[#A68139]">
                    {formatRD(resumen.total_ventas)}
                  </div>
                  <div className="text-boutique-secondary mt-1 text-[11px]">
                    {resumen.cantidad_tickets} ticket(s) • {resumen.stock_bajo_count} stock bajo
                  </div>
                </div>
                <div className="boutique-card rounded-2xl border-[#C5A059]/45 p-4 shadow-xs">
                  <div className="flex items-center gap-1 text-[11px] font-bold uppercase text-emerald-700">
                    <TrendingUp className="h-3.5 w-3.5" /> Ganancia Neta Est.
                    <HelpTooltip
                      title={HELP_TEXTS.reportsSettings.netProfit.title}
                      text={HELP_TEXTS.reportsSettings.netProfit.text}
                    />
                  </div>
                  <div className="mt-1 text-xl font-black text-emerald-700">
                    {formatRD(resumen.ganancia_neta_estimada)}
                  </div>
                  <div className="text-boutique-secondary mt-1 text-[11px]">
                    Costo ropa: {formatRD(resumen.costo_mercancia_vendida)}
                  </div>
                </div>
                <div className="boutique-card rounded-2xl border-[#C5A059]/45 p-4 shadow-xs">
                  <div className="text-boutique-secondary text-[11px] font-bold uppercase">
                    Tienda vs TikTok
                  </div>
                  <div className="mt-1 text-xs font-bold">
                    Tienda: {formatRD(resumen.ventas_tienda_fisica)}
                  </div>
                  <div className="text-xs font-bold text-[#A68139]">
                    TikTok: {formatRD(resumen.ventas_tiktok_envios)}
                  </div>
                </div>
                <div className="boutique-card rounded-2xl border-[#C5A059]/45 p-4 shadow-xs">
                  <div className="text-boutique-secondary text-[11px] font-bold uppercase">
                    Por Método Pago
                  </div>
                  <div className="mt-1 text-[11px] font-semibold">
                    Efectivo: {formatRD(resumen.total_efectivo)}
                  </div>
                  <div className="text-[11px] font-semibold">
                    Transf.: {formatRD(resumen.total_transferencia)} | Tarj.:{' '}
                    {formatRD(resumen.total_tarjeta)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="boutique-card rounded-2xl p-5 shadow-xs">
                  <h3 className="font-editorial mb-3 text-lg font-bold">
                    Rendimiento por Canal de Venta
                  </h3>
                  <div className="space-y-3 text-xs">
                    <div>
                      <div className="mb-1 flex justify-between font-bold">
                        <span>Tienda Física (Mostrador)</span>
                        <span>{formatRD(resumen.ventas_tienda_fisica)}</span>
                      </div>
                      <div className="boutique-muted h-3 w-full overflow-hidden rounded-full">
                        <div
                          className="h-full rounded-full bg-[#1F1E1C]"
                          style={{
                            width: `${Math.round((resumen.ventas_tienda_fisica / maxChannel) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between font-bold">
                        <span>TikTok Live &amp; Envíos</span>
                        <span className="text-[#A68139]">
                          {formatRD(resumen.ventas_tiktok_envios)}
                        </span>
                      </div>
                      <div className="boutique-muted h-3 w-full overflow-hidden rounded-full">
                        <div
                          className="h-full rounded-full bg-[#C5A059]"
                          style={{
                            width: `${Math.round((resumen.ventas_tiktok_envios / maxChannel) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="boutique-card rounded-2xl p-5 shadow-xs">
                  <h3 className="font-editorial mb-3 text-lg font-bold">Prendas Más Vendidas</h3>
                  {resumen.productos_mas_vendidos.length === 0 ? (
                    <p className="text-boutique-secondary text-xs">
                      No hay ventas registradas en este rango de fechas.
                    </p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {resumen.productos_mas_vendidos.slice(0, 5).map((item) => (
                        <div key={item.producto_id} className="flex items-center justify-between">
                          <span className="truncate pr-2 font-semibold">
                            {item.nombre} ({item.talla})
                          </span>
                          <span className="shrink-0 font-bold text-[#A68139]">
                            {item.cantidad} pzs • {formatRD(item.total_rd)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Pestaña 2: Gestión Completa de Usuarios y Roles */}
      {subTab === 'USUARIOS' && canManageUsers && (
        <UserManagementPanel
          repo={repo}
          currentUser={user}
          onCurrentUserUpdated={(updated) => onUserUpdated?.(updated)}
          onToast={showToast}
        />
      )}

      {/* Pestaña 3: Tienda, Impresoras, DGII y Actualizaciones */}
      {subTab === 'AJUSTES' && canConfigureSystem && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="boutique-card space-y-3 rounded-2xl p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <DownloadCloud className="h-5 w-5 text-[#C5A059]" />
                  <h2 className="font-editorial text-lg font-bold">
                    Actualización del Programa (1 Clic)
                  </h2>
                </div>
                <span className="boutique-muted rounded-full border border-[#C5A059]/40 px-2.5 py-0.5 text-[10px] font-bold">
                  Versión v{updaterState.currentVersion}
                </span>
              </div>

              <p className="text-boutique-secondary text-xs">
                Mantén el punto de venta al día sin perder tus ventas, inventario, clientes ni configuración de impresoras.
              </p>

              {/* Estado legible */}
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                  updaterState.supported &&
                  (updaterState.status === 'downloaded' ||
                    updaterState.status === 'not-available')
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600'
                    : updaterState.status === 'error'
                      ? 'border-amber-500/45 bg-amber-500/10 text-amber-600'
                      : 'boutique-muted border-[#C5A059]/30'
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  {updaterState.status === 'checking' && (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#C5A059]" />
                  )}
                  {updaterState.supported &&
                    (updaterState.status === 'downloaded' ||
                      updaterState.status === 'not-available') && (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    )}
                  <span>
                    {!updaterState.supported
                      ? updaterState.message
                      : updaterState.status === 'checking'
                        ? 'Buscando mejoras...'
                        : updaterState.status === 'not-available'
                          ? 'Tu sistema ya está en la última versión'
                          : updaterState.status === 'downloaded'
                            ? `Lista para reiniciar (v${updaterState.availableVersion ?? ''})`
                            : updaterState.message}
                  </span>
                </div>

                {updaterState.status === 'downloading' && (
                  <div className="mt-2 space-y-1">
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-black/15">
                      <div
                        className="h-full rounded-full bg-[#C5A059] transition-all duration-200"
                        style={{ width: `${updaterState.progressPercent ?? 0}%` }}
                      />
                    </div>
                    <div className="text-boutique-secondary flex justify-between text-[11px] font-semibold">
                      <span>Descargando paquete de actualización...</span>
                      <span>{updaterState.progressPercent ?? 0}%</span>
                    </div>
                  </div>
                )}

                {updaterState.releaseNotes &&
                  (updaterState.status === 'available' || updaterState.status === 'downloaded') && (
                    <div className="text-boutique-secondary mt-2 whitespace-pre-line border-t border-[#C5A059]/25 pt-2 text-[11px] leading-relaxed">
                      <b className="block text-[10px] uppercase tracking-wider text-[#A68139]">
                        Novedades v{updaterState.availableVersion}:
                      </b>
                      {updaterState.releaseNotes}
                    </div>
                  )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {updaterState.status !== 'downloading' && updaterState.status !== 'downloaded' && (
                  <button
                    type="button"
                    disabled={updaterState.status === 'checking'}
                    onClick={handleCheckUpdate}
                    className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1F1E1C] px-4 py-2 text-xs font-bold text-[#FAF8F5] ring-1 ring-[#C5A059] disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${updaterState.status === 'checking' ? 'animate-spin' : ''}`}
                    />
                    {updaterState.status === 'checking' ? 'Buscando mejoras...' : 'Buscar actualización'}
                  </button>
                )}

                {updaterState.status === 'available' && (
                  <button
                    type="button"
                    onClick={handleDownloadUpdate}
                    className="btn-gold flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black"
                  >
                    <DownloadCloud className="h-4 w-4" />
                    Descargar e instalar
                  </button>
                )}

                {updaterState.status === 'downloaded' && (
                  <button
                    type="button"
                    onClick={handleInstallUpdate}
                    className="btn-gold flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Reiniciar y aplicar actualización
                  </button>
                )}
              </div>
            </div>

            <div className="boutique-card rounded-2xl p-5 shadow-xs">
              <div className="mb-2 flex items-center gap-2">
                <Scale className="h-5 w-5 text-[#C5A059]" />
                <h2 className="font-editorial text-lg font-bold">
                  Tipo de Recibos y Facturación Fiscal (DGII)
                </h2>
                <HelpTooltip
                  title={HELP_TEXTS.reportsSettings.dgiiSection.title}
                  text={HELP_TEXTS.reportsSettings.dgiiSection.text}
                />
              </div>
              <p className="text-xs">
                Modo actual: <b>Recibo normal de tienda (sin impuestos / sin ITBIS)</b>.
              </p>
              <p className="text-boutique-secondary mt-2 text-[11px]">
                Tu sistema está listo para vender todos los días sin complicaciones. Cuando decidan
                emitir comprobantes fiscales o factura electrónica de la DGII, se podrá activar
                mediante una actualización sin perder tu inventario ni tus ventas.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleSaveConfig}
            className="boutique-card space-y-5 rounded-2xl p-5 shadow-xs"
          >
            <div className="border-b border-[#E7DFD0] pb-3">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-[#C5A059]" />
                <h2 className="font-editorial text-lg font-bold">
                  Datos de la Tienda, Recibos e Impresoras
                </h2>
              </div>
              <p className="text-boutique-secondary mt-1 text-[11px]">
                Lo que escribas aquí aparecerá automáticamente en los recibos impresos y facturas digitales.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                  Nombre de la Tienda
                </label>
                <input
                  value={localCfg.nombre_tienda}
                  onChange={(e) => setLocalCfg({ ...localCfg, nombre_tienda: e.target.value })}
                  placeholder="ej. D'YAZLIN VARIEDADES"
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                  Eslogan o frase corta
                </label>
                <input
                  value={localCfg.eslogan}
                  onChange={(e) => setLocalCfg({ ...localCfg, eslogan: e.target.value })}
                  placeholder="ej. Moda, Estilo y Variedades"
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                  Teléfono / WhatsApp
                </label>
                <input
                  value={localCfg.telefono}
                  onChange={(e) => setLocalCfg({ ...localCfg, telefono: e.target.value })}
                  placeholder="ej. 809-555-1234"
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                  Dirección
                </label>
                <input
                  value={localCfg.direccion}
                  onChange={(e) => setLocalCfg({ ...localCfg, direccion: e.target.value })}
                  placeholder="ej. Santiago de los Caballeros, RD"
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="boutique-muted space-y-2 rounded-2xl p-3.5">
                <label className="flex items-center gap-1.5 text-xs font-bold">
                  <Printer className="h-3.5 w-3.5 text-[#C5A059]" /> Impresora de Recibos (80mm)
                  <HelpTooltip
                    title={HELP_TEXTS.reportsSettings.receiptPrinter.title}
                    text={HELP_TEXTS.reportsSettings.receiptPrinter.text}
                  />
                </label>
                <p className="text-boutique-secondary text-[11px]">
                  {HELP_TEXTS.reportsSettings.receiptPrinterHelper}
                </p>
                <select
                  value={localCfg.impresora_recibos}
                  onChange={(e) => setLocalCfg({ ...localCfg, impresora_recibos: e.target.value })}
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                >
                  <option value="">Usar impresora predeterminada de Windows</option>
                  {printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.displayName || p.name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    value={localCfg.impresora_recibos_tipo}
                    onChange={(e) =>
                      setLocalCfg({
                        ...localCfg,
                        impresora_recibos_tipo: e.target
                          .value as TiendaConfig['impresora_recibos_tipo'],
                      })
                    }
                    className="boutique-input rounded-xl px-2.5 py-2 text-xs"
                  >
                    <option value="WINDOWS_RAW">Cable USB directo (Recomendado)</option>
                    <option value="NETWORK_IP">Por red / Wi-Fi de la tienda</option>
                    <option value="BROWSER">Impresora normal de Windows / PDF</option>
                  </select>
                  {localCfg.impresora_recibos_tipo === 'NETWORK_IP' && (
                    <input
                      value={localCfg.impresora_recibos_ip ?? ''}
                      onChange={(e) =>
                        setLocalCfg({ ...localCfg, impresora_recibos_ip: e.target.value })
                      }
                      placeholder="Dirección IP (ej. 192.168.1.200)"
                      className="boutique-input rounded-xl px-2.5 py-2 text-xs"
                    />
                  )}
                </div>
              </div>

              <div className="boutique-muted space-y-2 rounded-2xl p-3.5">
                <label className="flex items-center gap-1 text-xs font-bold">
                  <Printer className="h-3.5 w-3.5 text-[#C5A059]" /> Impresora de Etiquetas / Stickers
                </label>
                <p className="text-boutique-secondary text-[11px]">
                  {HELP_TEXTS.reportsSettings.labelPrinterHelper}
                </p>
                <select
                  value={localCfg.impresora_etiquetas}
                  onChange={(e) =>
                    setLocalCfg({ ...localCfg, impresora_etiquetas: e.target.value })
                  }
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                >
                  <option value="">Preguntar al imprimir / Predeterminada</option>
                  {printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.displayName || p.name}
                    </option>
                  ))}
                </select>
                <select
                  value={localCfg.impresora_etiquetas_modo}
                  onChange={(e) =>
                    setLocalCfg({
                      ...localCfg,
                      impresora_etiquetas_modo: e.target
                        .value as TiendaConfig['impresora_etiquetas_modo'],
                    })
                  }
                  className="boutique-input w-full rounded-xl px-2.5 py-2 text-xs"
                >
                  <option value="TSPL_RAW">Impresora térmica de etiquetas (Xprinter / 3nStar)</option>
                  <option value="WINDOWS_PRINT">Impresora normal de Windows (1.25&quot; × 1.00&quot;)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div>
                <label className="text-boutique-secondary mb-1 flex items-center gap-1 text-[11px] font-bold">
                  Descuento máximo de cajera sin clave (%)
                  <HelpTooltip
                    title={HELP_TEXTS.reportsSettings.cashierDiscountCap.title}
                    text={HELP_TEXTS.reportsSettings.cashierDiscountCap.text}
                  />
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={localCfg.descuento_max_cajera_pct}
                  onChange={(e) =>
                    setLocalCfg({
                      ...localCfg,
                      descuento_max_cajera_pct: Number(e.target.value || 0),
                    })
                  }
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs font-bold"
                />
                <p className="text-boutique-secondary mt-1 text-[11px]">
                  {HELP_TEXTS.reportsSettings.cashierDiscountHelper}
                </p>
              </div>

              <div className="lg:col-span-2">
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                  Mensaje final del recibo y políticas de cambio
                </label>
                <textarea
                  rows={3}
                  value={localCfg.pie_ticket}
                  onChange={(e) => setLocalCfg({ ...localCfg, pie_ticket: e.target.value })}
                  placeholder={'¡Gracias por su compra!\nCambios dentro de 7 días con etiqueta y ticket.'}
                  className="boutique-input w-full resize-y rounded-xl px-3 py-2 text-xs leading-relaxed"
                />
                <p className="text-boutique-secondary mt-1 text-[11px]">
                  {HELP_TEXTS.reportsSettings.footerHelper}
                </p>
                {localCfg.pie_ticket.trim() && (
                  <div className="boutique-muted mt-2 rounded-xl border border-dashed border-[#C5A059]/45 px-3 py-2 text-center text-[11px]">
                    <div className="text-boutique-secondary mb-1 text-[10px] font-bold uppercase tracking-wider">
                      Así saldrá al final del recibo:
                    </div>
                    {normalizeMultilineText(localCfg.pie_ticket)
                      .split('\n')
                      .map((line, idx) => (
                        <div key={idx} className="min-h-[1rem] font-medium">
                          {line || ' '}
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-5 pt-1 text-xs font-semibold">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={localCfg.cuadre_caja_obligatorio}
                  onChange={(e) =>
                    setLocalCfg({ ...localCfg, cuadre_caja_obligatorio: e.target.checked })
                  }
                  className="accent-[#C5A059]"
                />
                Pedir abrir caja con dinero inicial y hacer cuadre al cerrar turno
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={localCfg.abrir_gaveta_automatico}
                  onChange={(e) =>
                    setLocalCfg({ ...localCfg, abrir_gaveta_automatico: e.target.checked })
                  }
                  className="accent-[#C5A059]"
                />
                Abrir el cajón del dinero automáticamente al cobrar en efectivo
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="submit" className="btn-gold rounded-xl px-5 py-2.5 text-xs font-black">
                Guardar Configuración
              </button>
                <button
                type="button"
                onClick={() =>
                  repo
                    .abrirGaveta()
                    .then(() => showToast('ok', 'Se envió la señal para abrir la caja de dinero.'))
                    .catch((err) => showToast('err', err))
                }
                className="boutique-card rounded-xl px-4 py-2.5 text-xs font-bold hover:border-[#C5A059]"
              >
                Probar Abrir Caja de Dinero
              </button>
            </div>
          </form>
        </div>
      )}

      <UiToastBanner toast={toast} />
    </div>
  );
}
