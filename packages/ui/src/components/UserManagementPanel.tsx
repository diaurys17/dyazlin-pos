import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Phone,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { HelpTooltip } from './HelpTooltip';
import { InlineErrorBox, toUiErrorInfo } from './ErrorNotice';
import {
  AppError,
  buildPermissionMapForRole,
  canPerformAction,
  compactCustomPermissions,
  formatDateDO,
  generateRandomPin,
  HELP_TEXTS,
  isSupportUser,
  normalizeUsername,
  PERMISSION_DEFINITIONS,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  type AccionPermiso,
  type PermisosPersonalizados,
  type PosRepository,
  type PublicAppError,
  type RolUsuario,
  type Usuario,
} from '@yazlin/shared';

interface UserManagementPanelProps {
  repo: PosRepository;
  currentUser: Usuario;
  onCurrentUserUpdated: (updated: Usuario) => void;
  onToast: (type: 'ok' | 'err', msgOrErr: unknown) => void;
}

const ROLE_ORDER: RolUsuario[] = ['ADMIN', 'SUPERVISOR', 'CAJERA', 'TIKTOK'];

export function UserManagementPanel({
  repo,
  currentUser,
  onCurrentUserUpdated,
  onToast,
}: UserManagementPanelProps) {
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'TODOS' | 'ACTIVOS' | 'INACTIVOS'>('TODOS');
  const [showRoleGuide, setShowRoleGuide] = useState(false);

  // Modal Crear / Editar Usuario
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<Usuario | null>(null);
  const [nombre, setNombre] = useState('');
  const [username, setUsername] = useState('');
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [telefono, setTelefono] = useState('');
  const [notas, setNotas] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [rol, setRol] = useState<RolUsuario>('CAJERA');
  const [activo, setActivo] = useState(true);
  const [permMap, setPermMap] = useState<Record<AccionPermiso, boolean>>(() =>
    buildPermissionMapForRole('CAJERA')
  );
  const [formError, setFormError] = useState<PublicAppError | null>(null);
  const [saving, setSaving] = useState(false);

  // Modal Confirmación Eliminar / Dar de baja
  const [deleteTarget, setDeleteTarget] = useState<Usuario | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const list = await repo.listUsuarios();
      setUsuarios(list);
    } catch (err) {
      onToast('err', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers().catch(() => {});
  }, [repo]);

  const activeAdminsCount = useMemo(
    () => usuarios.filter((u) => u.rol === 'ADMIN' && u.activo && !isSupportUser(u)).length,
    [usuarios]
  );

  const stats = useMemo(() => {
    const activos = usuarios.filter((u) => u.activo).length;
    return {
      total: usuarios.length,
      activos,
      inactivos: usuarios.length - activos,
      admins: activeAdminsCount,
    };
  }, [usuarios, activeAdminsCount]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return usuarios.filter((u) => {
      if (statusFilter === 'ACTIVOS' && !u.activo) return false;
      if (statusFilter === 'INACTIVOS' && u.activo) return false;
      if (!q) return true;
      return (
        u.nombre.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.telefono.toLowerCase().includes(q) ||
        u.notas.toLowerCase().includes(q) ||
        ROLE_LABELS[u.rol].toLowerCase().includes(q)
      );
    });
  }, [usuarios, search, statusFilter]);

  const openCreateModal = () => {
    setEditingUser(null);
    setNombre('');
    setUsername('');
    setUsernameTouched(false);
    setTelefono('');
    setNotas('');
    setPin('');
    setShowPin(true);
    setRol('CAJERA');
    setActivo(true);
    setPermMap(buildPermissionMapForRole('CAJERA'));
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (u: Usuario) => {
    if (isSupportUser(u)) {
      onToast(
        'err',
        new AppError('ERR_USER_006', {
          message: 'La cuenta técnica "Soporte Técnico" (@soporte) es inmutable y no se puede editar.',
        })
      );
      return;
    }
    if (u.rol === 'ADMIN' && currentUser.rol !== 'ADMIN') {
      onToast('err', 'Solo un Administrador puede editar cuentas de tipo Administrador.');
      return;
    }
    setEditingUser(u);
    setNombre(u.nombre);
    setUsername(u.username);
    setUsernameTouched(true);
    setTelefono(u.telefono ?? '');
    setNotas(u.notas ?? '');
    setPin('');
    setShowPin(false);
    setRol(u.rol);
    setActivo(u.activo);
    setPermMap(buildPermissionMapForRole(u.rol, u.permisos));
    setFormError(null);
    setModalOpen(true);
  };

  const handleRoleChange = (nextRol: RolUsuario) => {
    if (editingUser?.es_protegido && nextRol !== 'ADMIN') return;
    setRol(nextRol);
    setPermMap(buildPermissionMapForRole(nextRol));
  };

  const handleSaveUser = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const customPerms: PermisosPersonalizados | null =
        rol === 'ADMIN' ? null : compactCustomPermissions(rol, permMap);

      const saved = await repo.saveUsuario({
        id: editingUser?.id,
        nombre,
        username,
        pin_caja: pin.trim() || undefined,
        rol,
        activo,
        telefono,
        notas,
        permisos: customPerms,
      });

      await loadUsers();
      if (saved.id === currentUser.id) {
        onCurrentUserUpdated(saved);
      }
      setModalOpen(false);
      onToast(
        'ok',
        editingUser
          ? `Usuario "${saved.nombre}" actualizado correctamente.`
          : `Usuario "${saved.nombre}" creado y listo para iniciar sesión.`
      );
    } catch (err) {
      setFormError(toUiErrorInfo(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActivo = async (u: Usuario) => {
    if (isSupportUser(u)) {
      onToast(
        'err',
        new AppError('ERR_USER_006', {
          message: 'La cuenta técnica @soporte es inmutable y no se puede suspender.',
        })
      );
      return;
    }
    if (u.es_protegido) {
      onToast('err', new AppError('ERR_USER_006'));
      return;
    }
    if (u.id === currentUser.id) {
      onToast(
        'err',
        new AppError('ERR_USER_007', { message: 'No puedes suspender tu propia sesión activa.' })
      );
      return;
    }
    try {
      const saved = await repo.saveUsuario({
        id: u.id,
        nombre: u.nombre,
        username: u.username,
        rol: u.rol,
        activo: !u.activo,
        telefono: u.telefono,
        notas: u.notas,
        permisos: u.permisos,
      });
      await loadUsers();
      onToast(
        'ok',
        saved.activo
          ? `${saved.nombre} reactivado: ya aparece nuevamente en el login.`
          : `${saved.nombre} suspendido: ya no puede iniciar sesión.`
      );
    } catch (err) {
      onToast('err', err);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await repo.deleteUsuario(deleteTarget.id, currentUser.id);
      await loadUsers();
      setDeleteTarget(null);
      onToast('ok', res.message);
    } catch (err) {
      onToast('err', err);
    } finally {
      setDeleting(false);
    }
  };

  const customOverrideCount = (u: Usuario) => {
    if (u.rol === 'ADMIN' || !u.permisos) return 0;
    return Object.keys(u.permisos).length;
  };

  return (
    <div className="space-y-4">
      {/* Cabecera y Botón Principal */}
      <div className="boutique-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5 shadow-xs">
        <div>
          <h2 className="font-editorial flex items-center gap-2 text-xl font-bold">
            <ShieldCheck className="h-5 w-5 text-[#C5A059]" />
            Gestión de Usuarios, Roles y Accesos
          </h2>
          <p className="text-boutique-secondary mt-0.5 text-xs">
            Administra quién puede entrar en caja o móvil, cambia PINs, asigna permisos a gusto o
            suspende cuentas sin perder el historial.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRoleGuide((v) => !v)}
            className="boutique-card flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold hover:border-[#C5A059]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#C5A059]" />
            {showRoleGuide ? 'Ocultar Roles' : 'Guía de Roles'}
          </button>
          <button
            type="button"
            onClick={() => loadUsers()}
            title="Actualizar lista"
            className="boutique-card rounded-xl p-2 hover:border-[#C5A059]"
          >
            <RefreshCw className={`h-4 w-4 text-[#C5A059] ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="btn-gold flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black"
          >
            <UserPlus className="h-4 w-4" />
            Nuevo Usuario
          </button>
        </div>
      </div>

      {/* Tarjetas Resumen */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="boutique-card rounded-2xl p-3.5 shadow-xs">
          <div className="text-boutique-secondary text-[10px] font-bold uppercase">Total Cuentas</div>
          <div className="mt-1 text-xl font-black">{stats.total}</div>
        </div>
        <div className="boutique-card rounded-2xl border-emerald-500/35 p-3.5 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-emerald-700">
            Activos (en Login)
          </div>
          <div className="mt-1 text-xl font-black text-emerald-700">{stats.activos}</div>
        </div>
        <div className="boutique-card rounded-2xl border-[#C5A059]/45 p-3.5 shadow-xs">
          <div className="text-boutique-secondary text-[10px] font-bold uppercase">
            Administradores
          </div>
          <div className="mt-1 text-xl font-black text-[#A68139]">{stats.admins}</div>
        </div>
        <div className="boutique-card rounded-2xl p-3.5 shadow-xs">
          <div className="text-boutique-secondary text-[10px] font-bold uppercase">Suspendidos</div>
          <div className="mt-1 text-xl font-black opacity-75">{stats.inactivos}</div>
        </div>
      </div>

      {/* Guía Opcional de Roles */}
      {showRoleGuide && (
        <div className="boutique-card grid grid-cols-1 gap-2.5 rounded-2xl border-[#C5A059]/45 p-4 sm:grid-cols-2 lg:grid-cols-4">
          {ROLE_ORDER.map((r) => (
            <div key={r} className="boutique-muted rounded-xl p-3 text-xs">
              <div className="font-bold text-[#A68139]">{ROLE_LABELS[r]}</div>
              <p className="text-boutique-secondary mt-1 text-[11px] leading-relaxed">
                {ROLE_DESCRIPTIONS[r]}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Buscador y Filtros */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="text-gold absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar empleado por nombre, @usuario, rol o teléfono..."
            className="boutique-input w-full rounded-xl py-2 pl-9 pr-3 text-xs"
          />
        </div>
        <div className="flex gap-1.5">
          {(['TODOS', 'ACTIVOS', 'INACTIVOS'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                statusFilter === tab
                  ? 'bg-gold-soft border border-[#C5A059] text-[#A68139]'
                  : 'boutique-card text-boutique-secondary hover:border-[#C5A059]/50'
              }`}
            >
              {tab === 'TODOS' ? 'Todos' : tab === 'ACTIVOS' ? 'Activos' : 'Suspendidos'}
            </button>
          ))}
        </div>
      </div>

      {/* Lista de Usuarios */}
      <div className="space-y-2.5">
        {filteredUsers.map((u) => {
          const supportUser = isSupportUser(u);
          const isSelf = u.id === currentUser.id;
          const isLastActiveAdmin =
            u.rol === 'ADMIN' && u.activo && !supportUser && activeAdminsCount <= 1;
          const lockStatus =
            supportUser ||
            u.es_protegido ||
            isSelf ||
            isLastActiveAdmin ||
            (u.rol === 'ADMIN' && currentUser.rol !== 'ADMIN');
          const lockEditAdmin = supportUser || (u.rol === 'ADMIN' && currentUser.rol !== 'ADMIN');
          const customCount = customOverrideCount(u);
          const initials = u.nombre
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0]?.toUpperCase() ?? '')
            .join('');

          return (
            <div
              key={u.id}
              className={`boutique-card flex flex-col justify-between gap-3 rounded-2xl p-4 transition sm:flex-row sm:items-center ${
                u.es_protegido ? 'border-[#C5A059]/60' : ''
              } ${!u.activo ? 'opacity-70' : ''}`}
            >
              <div className="flex min-w-0 items-start gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xs font-black ${
                    u.rol === 'ADMIN'
                      ? 'bg-[#1F1E1C] text-[#FAF8F5] ring-1 ring-[#C5A059]'
                      : 'bg-gold-soft border border-[#C5A059]/40 text-[#A68139]'
                  }`}
                >
                  {initials || 'US'}
                </div>

                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold">{u.nombre}</span>
                    <span className="text-boutique-secondary font-mono text-[11px]">
                      @{u.username}
                    </span>
                    <span className="bg-gold-soft rounded-full border border-[#C5A059]/45 px-2 py-0.5 text-[10px] font-bold text-[#A68139]">
                      {ROLE_LABELS[u.rol]}
                    </span>
                    {supportUser ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#1F1E1C] px-2 py-0.5 text-[10px] font-bold text-[#D4B16A]">
                        <Lock className="h-3 w-3" /> Cuenta Técnica Inmutable (Local)
                      </span>
                    ) : (
                      u.es_protegido && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#1F1E1C] px-2 py-0.5 text-[10px] font-bold text-[#D4B16A]">
                          <Shield className="h-3 w-3" /> Principal Protegido
                          <HelpTooltip
                            title={HELP_TEXTS.users.protectedRoot.title}
                            text={HELP_TEXTS.users.protectedRoot.text}
                          />
                        </span>
                      )
                    )}
                    {isSelf && (
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        Sesión actual
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        u.activo
                          ? 'bg-emerald-500/15 text-emerald-700'
                          : 'bg-rose-500/15 text-rose-700'
                      }`}
                    >
                      {u.activo ? 'Activo' : 'Suspendido'}
                    </span>
                    {customCount > 0 && (
                      <span className="rounded-full border border-[#C5A059]/50 px-2 py-0.5 text-[10px] font-semibold">
                        +{customCount} ajuste{customCount > 1 ? 's' : ''} de permiso
                      </span>
                    )}
                  </div>

                  <div className="text-boutique-secondary flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                    {u.telefono && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3 w-3 text-[#C5A059]" /> {u.telefono}
                      </span>
                    )}
                    <span>
                      Último acceso:{' '}
                      <b>{u.ultimo_acceso ? formatDateDO(u.ultimo_acceso) : 'Sin ingresos aún'}</b>
                    </span>
                    {u.notas && <span className="italic">“{u.notas}”</span>}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={lockEditAdmin}
                  onClick={() => openEditModal(u)}
                  title={
                    supportUser
                      ? 'La cuenta técnica @soporte es inmutable y no se puede modificar'
                      : lockEditAdmin
                        ? 'Solo un Administrador puede modificar cuentas Administrador'
                        : 'Editar datos, PIN y permisos'
                  }
                  className="boutique-card flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold hover:border-[#C5A059] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Edit3 className="h-3.5 w-3.5 text-[#C5A059]" />
                  Editar / Permisos
                </button>

                <button
                  type="button"
                  disabled={lockStatus}
                  onClick={() => handleToggleActivo(u)}
                  title={
                    supportUser
                      ? 'La cuenta técnica @soporte no se puede suspender'
                      : u.es_protegido
                        ? 'El Administrador principal no se puede suspender'
                      : isSelf
                        ? 'No puedes suspender tu propia cuenta mientras estás conectado'
                        : isLastActiveAdmin
                          ? 'Debe haber al menos un Administrador activo'
                          : u.activo
                            ? 'Ocultar del login y bloquear acceso temporalmente'
                            : 'Permitir acceso nuevamente'
                  }
                  className={`boutique-card flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                    u.activo
                      ? 'hover:border-amber-500/60 hover:text-amber-700'
                      : 'border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10'
                  }`}
                >
                  {u.activo ? (
                    <>
                      <UserX className="h-3.5 w-3.5" /> Suspender
                    </>
                  ) : (
                    <>
                      <UserCheck className="h-3.5 w-3.5" /> Reactivar
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={lockStatus}
                  onClick={() => setDeleteTarget(u)}
                  title={
                    supportUser
                      ? 'La cuenta técnica @soporte no se puede eliminar'
                      : u.es_protegido
                        ? 'El Administrador principal no se puede eliminar (solo modificar)'
                      : isSelf
                        ? 'No puedes eliminar tu propio usuario'
                        : isLastActiveAdmin
                          ? 'No puedes eliminar al único Administrador activo'
                          : 'Eliminar usuario'
                  }
                  className="boutique-card flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold text-rose-700 hover:border-rose-400 hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {supportUser || u.es_protegido ? (
                    <>
                      <Lock className="h-3.5 w-3.5" /> Protegido
                    </>
                  ) : (
                    <>
                      <Trash2 className="h-3.5 w-3.5" /> Quitar
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}

        {!loading && filteredUsers.length === 0 && (
          <div className="boutique-card rounded-2xl p-8 text-center text-xs">
            No se encontraron usuarios con ese filtro.
          </div>
        )}
      </div>

      {/* Modal Crear / Editar Usuario */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-4">
          <div className="boutique-card flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E7DFD0] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="bg-gold-soft rounded-xl border border-[#C5A059]/40 p-2 text-[#C5A059]">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-editorial text-xl font-bold">
                    {editingUser ? `Editar: ${editingUser.nombre}` : 'Nuevo Usuario del Equipo'}
                  </h3>
                  <p className="text-boutique-secondary text-[11px]">
                    {editingUser?.es_protegido
                      ? 'Administrador principal protegido: puedes cambiar nombre, usuario, PIN y contacto.'
                      : 'Define sus datos, rol inicial y ajusta sus permisos individualmente.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-boutique-secondary rounded-xl p-1.5 hover:bg-black/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="space-y-4 overflow-y-auto p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                    Nombre completo *
                  </label>
                  <input
                    required
                    value={nombre}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNombre(val);
                      if (!editingUser && !usernameTouched) {
                        setUsername(normalizeUsername(val).slice(0, 18));
                      }
                    }}
                    placeholder="ej. María Pérez"
                    className="boutique-input w-full rounded-xl px-3 py-2 text-xs font-semibold"
                  />
                </div>

                <div>
                  <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                    Usuario de acceso * (sin espacios)
                  </label>
                  <input
                    required
                    value={username}
                    onChange={(e) => {
                      setUsernameTouched(true);
                      setUsername(normalizeUsername(e.target.value));
                    }}
                    placeholder="ej. mariap, caja2, admin"
                    className="boutique-input w-full rounded-xl px-3 py-2 font-mono text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                    {editingUser
                      ? 'Nuevo PIN (dejar vacío para conservar actual)'
                      : 'PIN de acceso * (4 a 6 dígitos)'}
                  </label>
                  <div className="flex gap-1.5">
                    <div className="relative flex-1">
                      <input
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={6}
                        value={pin}
                        onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder={editingUser ? '•••• (sin cambios)' : '4 a 6 números'}
                        className="boutique-input w-full rounded-xl py-2 pl-3 pr-9 font-mono text-xs font-bold tracking-widest"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        className="text-boutique-secondary absolute right-2.5 top-1/2 -translate-y-1/2"
                      >
                        {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const takenPins = new Set(
                          usuarios
                            .filter((u) => u.id !== editingUser?.id)
                            .map((u) => u.pin_caja.trim())
                        );
                        let candidate = generateRandomPin();
                        for (let attempt = 0; attempt < 30 && takenPins.has(candidate); attempt += 1) {
                          candidate = generateRandomPin();
                        }
                        setPin(candidate);
                        setShowPin(true);
                      }}
                      className="boutique-card rounded-xl px-3 py-2 text-[11px] font-bold hover:border-[#C5A059]"
                    >
                      Generar
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                    Teléfono / WhatsApp (opcional)
                  </label>
                  <input
                    value={telefono}
                    onChange={(e) => setTelefono(e.target.value)}
                    placeholder="ej. 809-555-1234"
                    className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {/* Selector de Rol Base */}
              <div>
                <label className="text-boutique-secondary mb-2 block text-[11px] font-bold uppercase tracking-wider">
                  Rol Base
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {ROLE_ORDER.map((r) => {
                    const selected = rol === r;
                    const lockedByRoot = Boolean(editingUser?.es_protegido && r !== 'ADMIN');
                    const lockedAdminRole = r === 'ADMIN' && currentUser.rol !== 'ADMIN';
                    return (
                      <button
                        key={r}
                        type="button"
                        disabled={lockedByRoot || lockedAdminRole}
                        onClick={() => handleRoleChange(r)}
                        className={`rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                          selected
                            ? 'bg-gold-soft border-[#C5A059] ring-2 ring-[#C5A059]/20'
                            : 'boutique-card hover:border-[#C5A059]/50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold">{ROLE_LABELS[r]}</span>
                          {selected && <CheckCircle2 className="h-4 w-4 text-[#C5A059]" />}
                        </div>
                        <p className="text-boutique-secondary mt-1 text-[11px]">
                          {ROLE_DESCRIPTIONS[r]}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Permisos Granulares */}
              <div className="boutique-muted space-y-2.5 rounded-2xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      Permisos Detallados (a gusto)
                      <HelpTooltip
                        title={HELP_TEXTS.users.customPermissions.title}
                        text={HELP_TEXTS.users.customPermissions.text}
                      />
                    </div>
                    <p className="text-boutique-secondary text-[11px]">
                      {rol === 'ADMIN'
                        ? 'El rol Administrador siempre tiene todos los permisos activados.'
                        : 'Personaliza exactamente qué acciones especiales puede hacer este usuario.'}
                    </p>
                  </div>
                  {rol !== 'ADMIN' && (
                    <button
                      type="button"
                      onClick={() => setPermMap(buildPermissionMapForRole(rol))}
                      className="boutique-card rounded-lg px-2.5 py-1 text-[11px] font-bold hover:border-[#C5A059]"
                    >
                      Restaurar estándar
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {PERMISSION_DEFINITIONS.map((def) => {
                    const checked = rol === 'ADMIN' ? true : Boolean(permMap[def.key]);
                    const lockedPerm =
                      rol === 'ADMIN' ||
                      (currentUser.rol !== 'ADMIN' && !canPerformAction(currentUser, def.key));
                    return (
                      <label
                        key={def.key}
                        className={`boutique-card flex items-start gap-2.5 rounded-xl p-2.5 text-xs ${
                          lockedPerm ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:border-[#C5A059]/60'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={lockedPerm}
                          checked={checked}
                          onChange={(e) =>
                            setPermMap((prev) => ({ ...prev, [def.key]: e.target.checked }))
                          }
                          className="mt-0.5 accent-[#C5A059]"
                        />
                        <div className="min-w-0">
                          <div className="font-bold leading-tight">{def.label}</div>
                          <div className="text-boutique-secondary mt-0.5 text-[10px]">
                            {def.description}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-boutique-secondary mb-1 block text-[11px] font-bold">
                    Notas / Horario (opcional)
                  </label>
                  <input
                    value={notas}
                    onChange={(e) => setNotas(e.target.value)}
                    placeholder="ej. Turno tarde / Fines de semana"
                    className="boutique-input w-full rounded-xl px-3 py-2 text-xs"
                  />
                </div>

                {editingUser && !editingUser.es_protegido && editingUser.id !== currentUser.id && (
                  <label className="boutique-muted flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold">
                    <input
                      type="checkbox"
                      checked={activo}
                      onChange={(e) => setActivo(e.target.checked)}
                      className="accent-[#C5A059]"
                    />
                    Cuenta activa (visible en la pantalla de Login)
                  </label>
                )}
              </div>

              <InlineErrorBox error={formError} />

              <div className="flex justify-end gap-2 border-t border-[#E7DFD0] pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="boutique-card rounded-xl px-4 py-2.5 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-gold rounded-xl px-5 py-2.5 text-xs font-black disabled:opacity-50"
                >
                  {saving
                    ? 'Guardando...'
                    : editingUser
                      ? 'Guardar Cambios'
                      : 'Crear Usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmar Eliminación */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="boutique-card w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-rose-500/15 p-2.5 text-rose-700">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-editorial text-lg font-bold">
                  ¿Quitar a {deleteTarget.nombre}?
                </h3>
                <p className="text-boutique-secondary mt-1 text-xs leading-relaxed">
                  Si <b>@{deleteTarget.username}</b> no tiene ventas, turnos o pedidos en el
                  historial, se eliminará permanentemente. Si ya realizó operaciones, se
                  suspenderá automáticamente para no dañar los recibos ni el cuadre de caja.
                </p>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="boutique-card rounded-xl px-4 py-2 text-xs font-bold"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-black text-white hover:bg-rose-800 disabled:opacity-50"
              >
                {deleting ? 'Procesando...' : 'Sí, Quitar Usuario'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
