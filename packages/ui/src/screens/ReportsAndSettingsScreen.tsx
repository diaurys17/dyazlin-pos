import { useEffect, useState, type FormEvent } from 'react';
import {
  BarChart3,
  DownloadCloud,
  Printer,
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
  localDateRangeToUtcIso,
  type PosRepository,
  type PrinterOption,
  type ResumenReportes,
  type TiendaConfig,
  type Usuario,
} from '@yazlin/shared';
import { UserManagementPanel } from '../components/UserManagementPanel';

type AdminSubTab = 'RESUMEN' | 'USUARIOS' | 'AJUSTES';

interface ReportsAndSettingsScreenProps {
  repo: PosRepository;
  user: Usuario;
  config: TiendaConfig;
  onConfigUpdated: (cfg: TiendaConfig) => void;
  onUserUpdated?: (user: Usuario) => void;
}

export function ReportsAndSettingsScreen({
  repo,
  user,
  config,
  onConfigUpdated,
  onUserUpdated,
}: ReportsAndSettingsScreenProps) {
  const canSeeReports = canPerformAction(user, 'VER_REPORTES_FINANCIEROS');
  const canManageUsers = canPerformAction(user, 'GESTIONAR_USUARIOS');
  const canConfigureSystem = canPerformAction(user, 'CONFIGURAR_SISTEMA');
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

  const [localCfg, setLocalCfg] = useState<TiendaConfig>(config);
  const [printers, setPrinters] = useState<PrinterOption[]>([]);

  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const showToast = (type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4500);
  };

  useEffect(() => {
    setLocalCfg(config);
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
    }
  }, [repo, canSeeReports, canConfigureSystem, fechaInicio, fechaFin]);

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const updated = await repo.updateConfig(localCfg);
      onConfigUpdated(updated);
      showToast('ok', 'Configuración guardada.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Error guardando configuración');
    }
  };

  const handleCheckUpdate = async () => {
    setUpdateMsg('Buscando actualizaciones...');
    const res = await repo.checkForUpdates();
    setUpdateMsg(res.message);
    setUpdateReady(Boolean(res.available));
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
              <Settings className="h-3.5 w-3.5" /> Tienda, Impresoras y DGII
            </button>
          )}
        </div>
      </div>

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
            <div className="boutique-card rounded-2xl p-5 shadow-xs">
              <div className="mb-2 flex items-center gap-2">
                <DownloadCloud className="h-5 w-5 text-[#C5A059]" />
                <h2 className="font-editorial text-lg font-bold">
                  Actualización del Programa (1 Clic)
                </h2>
              </div>
              <p className="text-boutique-secondary text-xs">
                Cuando se agreguen nuevas funciones (subida rápida de fotos o facturación
                electrónica DGII), presiona este botón para actualizar automáticamente.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCheckUpdate}
                  className="rounded-xl bg-[#1F1E1C] px-4 py-2 text-xs font-bold text-[#FAF8F5] ring-1 ring-[#C5A059]"
                >
                  Buscar Actualizaciones
                </button>
                {updateReady && (
                  <button
                    type="button"
                    onClick={() => repo.installUpdateNow()}
                    className="btn-gold rounded-xl px-4 py-2 text-xs font-black"
                  >
                    Instalar y Reiniciar Ahora
                  </button>
                )}
              </div>
              {updateMsg && <p className="mt-2 text-xs font-semibold">{updateMsg}</p>}
            </div>

            <div className="boutique-card rounded-2xl p-5 shadow-xs">
              <div className="mb-2 flex items-center gap-2">
                <Scale className="h-5 w-5 text-[#C5A059]" />
                <h2 className="font-editorial text-lg font-bold">
                  Módulo Legal / Facturación Electrónica (DGII RD)
                </h2>
              </div>
              <p className="text-xs">
                Estado actual: <b>Modo Interno ({localCfg.modo_fiscal})</b> — ITBIS en <b>0%</b>{' '}
                para operación informal inicial.
              </p>
              <p className="text-boutique-secondary mt-2 text-[11px]">
                Campos de RNC, NCF/e-CF (E31/E32/E34), ITBIS y código QR reservados en la base de
                datos para activarse mediante actualización cuando formalicen ante la DGII.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleSaveConfig}
            className="boutique-card space-y-4 rounded-2xl p-5 shadow-xs"
          >
            <div className="flex items-center gap-2 border-b border-[#E7DFD0] pb-3">
              <Settings className="h-4 w-4 text-[#C5A059]" />
              <h2 className="font-editorial text-lg font-bold">
                Configuración de Tienda, Caja e Impresoras
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                  Nombre Tienda
                </label>
                <input
                  value={localCfg.nombre_tienda}
                  onChange={(e) => setLocalCfg({ ...localCfg, nombre_tienda: e.target.value })}
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                  Teléfono
                </label>
                <input
                  value={localCfg.telefono}
                  onChange={(e) => setLocalCfg({ ...localCfg, telefono: e.target.value })}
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
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="text-boutique-secondary mb-1 flex items-center gap-1 text-[11px] font-bold">
                  <Printer className="h-3.5 w-3.5 text-[#C5A059]" /> Impresora de Recibos 80mm (Q-MAX)
                </label>
                <select
                  value={localCfg.impresora_recibos}
                  onChange={(e) => setLocalCfg({ ...localCfg, impresora_recibos: e.target.value })}
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                >
                  <option value="">Impresora predeterminada de Windows</option>
                  {printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.displayName || p.name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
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
                    <option value="WINDOWS_RAW">USB / Windows RAW (ESC/POS)</option>
                    <option value="NETWORK_IP">Red LAN IP (Puerto 9100)</option>
                    <option value="BROWSER">Driver Windows / PDF</option>
                  </select>
                  {localCfg.impresora_recibos_tipo === 'NETWORK_IP' && (
                    <input
                      value={localCfg.impresora_recibos_ip ?? ''}
                      onChange={(e) =>
                        setLocalCfg({ ...localCfg, impresora_recibos_ip: e.target.value })
                      }
                      placeholder="IP ej. 192.168.1.200"
                      className="boutique-input rounded-xl px-2.5 py-2 text-xs"
                    />
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-boutique-secondary mb-1 flex items-center gap-1 text-[11px] font-bold">
                  <Printer className="h-3.5 w-3.5 text-[#C5A059]" /> Impresora de Stickers
                  (1.25&quot;×1.00&quot;)
                </label>
                <select
                  value={localCfg.impresora_etiquetas}
                  onChange={(e) =>
                    setLocalCfg({ ...localCfg, impresora_etiquetas: e.target.value })
                  }
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                >
                  <option value="">Impresora predeterminada / Diálogo Windows</option>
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
                  <option value="TSPL_RAW">TSPL Directo (Xprinter / 3nStar / Agiler)</option>
                  <option value="WINDOWS_PRINT">Driver Estándar Windows (1.25&quot;×1.00&quot;)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                  Desc. máx. cajera sin PIN (%)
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
              </div>
              <div className="sm:col-span-2">
                <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                  Pie de ticket / Políticas de cambio
                </label>
                <input
                  value={localCfg.pie_ticket}
                  onChange={(e) => setLocalCfg({ ...localCfg, pie_ticket: e.target.value })}
                  className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 pt-1 text-xs font-semibold">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={localCfg.cuadre_caja_obligatorio}
                  onChange={(e) =>
                    setLocalCfg({ ...localCfg, cuadre_caja_obligatorio: e.target.checked })
                  }
                />
                Exigir apertura y cuadre de caja al turno
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={localCfg.abrir_gaveta_automatico}
                  onChange={(e) =>
                    setLocalCfg({ ...localCfg, abrir_gaveta_automatico: e.target.checked })
                  }
                />
                Abrir gaveta RJ11 automáticamente al cobrar efectivo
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
                    .then(() => showToast('ok', 'Pulso enviado a la gaveta RJ11.'))
                    .catch((err) => showToast('err', err.message))
                }
                className="boutique-card rounded-xl px-4 py-2.5 text-xs font-bold hover:border-[#C5A059]"
              >
                Probar Gaveta RJ11
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-xl px-4 py-3 text-xs font-bold text-white shadow-xl ${
            toast.type === 'ok' ? 'bg-emerald-700' : 'bg-rose-700'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
