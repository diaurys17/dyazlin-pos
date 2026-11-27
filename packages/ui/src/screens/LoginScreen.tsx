import { useEffect, useState, type FormEvent } from 'react';
import { Lock, RefreshCw, Search, Shield, UserCheck } from 'lucide-react';
import {
  AppError,
  HELP_TEXTS,
  ROLE_LABELS,
  type PosRepository,
  type PublicAppError,
  type TiendaConfig,
  type Usuario,
} from '@yazlin/shared';
import { BrandLogo } from '../components/BrandLogo';
import { DevDemoToolsSection } from '../components/DevDemoToolsSection';
import { InlineErrorBox, toUiErrorInfo } from '../components/ErrorNotice';

interface LoginScreenProps {
  repo: PosRepository;
  config: TiendaConfig | null;
  onLoggedIn: (user: Usuario) => void;
}

export function LoginScreen({ repo, config, onLoggedIn }: LoginScreenProps) {
  const [users, setUsers] = useState<Usuario[]>([]);
  const [selectedUsername, setSelectedUsername] = useState('');
  const [filter, setFilter] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<PublicAppError | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadActiveUsers = async () => {
    setRefreshing(true);
    try {
      const list = await repo.listUsuarios();
      const active = list.filter((u) => u.activo);
      setUsers(active);
      setSelectedUsername((prev) => {
        if (prev && active.some((u) => u.username === prev)) return prev;
        const preferred = active.find((u) => u.rol === 'CAJERA') ?? active[0];
        return preferred?.username ?? '';
      });
    } catch {
      // Silencioso para permitir ingreso manual si aún sincroniza
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadActiveUsers().catch(() => {});
  }, [repo]);

  const handleLogin = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!selectedUsername.trim() || !pin.trim()) {
      setError(
        new AppError('ERR_USER_001', {
          message: 'Selecciona tu perfil e ingresa tu PIN.',
        }).toPublicError()
      );
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const user = await repo.loginWithPin(selectedUsername, pin);
      onLoggedIn(user);
    } catch (err) {
      setError(toUiErrorInfo(err));
      setPin('');
    } finally {
      setLoading(false);
    }
  };

  const appendDigit = (digit: string) => {
    if (pin.length < 6) setPin((prev) => prev + digit);
  };

  const visibleUsers = filter.trim()
    ? users.filter(
        (u) =>
          u.nombre.toLowerCase().includes(filter.trim().toLowerCase()) ||
          u.username.toLowerCase().includes(filter.trim().toLowerCase()) ||
          ROLE_LABELS[u.rol].toLowerCase().includes(filter.trim().toLowerCase())
      )
    : users;

  return (
    <div className="boutique-canvas flex min-h-screen items-center justify-center p-4">
      <div className="boutique-card w-full max-w-md rounded-3xl p-6 shadow-xl sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <BrandLogo variant="full" className="h-28 w-28" />
          <h1 className="font-editorial mt-3 text-2xl font-bold tracking-wider">
            {config?.nombre_tienda ?? "D'YAZLIN VARIEDADES"}
          </h1>
          <p className="text-boutique-secondary mt-0.5 text-[11px] font-semibold uppercase tracking-[0.2em]">
            Punto de Venta • Boutique &amp; TikTok
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          {users.length > 0 ? (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-boutique-secondary text-[11px] font-bold uppercase tracking-wider">
                  Selecciona tu perfil ({users.length})
                </label>
                <button
                  type="button"
                  onClick={() => loadActiveUsers()}
                  title="Actualizar perfiles"
                  className="text-boutique-secondary flex items-center gap-1 text-[10px] font-bold hover:text-[#C5A059]"
                >
                  <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
                  Actualizar
                </button>
              </div>

              {users.length > 4 && (
                <div className="relative mb-2">
                  <Search className="text-gold absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2" />
                  <input
                    type="text"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Buscar perfil..."
                    className="boutique-input w-full rounded-xl py-1.5 pl-8 pr-3 text-xs"
                  />
                </div>
              )}

              <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto pr-0.5">
                {visibleUsers.map((u) => {
                  const active = selectedUsername === u.username;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        setSelectedUsername(u.username);
                        setError(null);
                      }}
                      className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                        active
                          ? 'bg-gold-soft border-[#C5A059] ring-2 ring-[#C5A059]/25'
                          : 'boutique-card hover:border-[#C5A059]/50'
                      }`}
                    >
                      {u.rol === 'ADMIN' ? (
                        <Shield
                          className={`h-4 w-4 shrink-0 ${
                            active ? 'text-[#C5A059]' : 'text-boutique-secondary'
                          }`}
                        />
                      ) : (
                        <UserCheck
                          className={`h-4 w-4 shrink-0 ${
                            active ? 'text-[#C5A059]' : 'text-boutique-secondary'
                          }`}
                        />
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold">{u.nombre}</div>
                        <div className="text-boutique-secondary truncate text-[10px] font-semibold">
                          {ROLE_LABELS[u.rol]} • @{u.username}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-bold">Usuario</label>
              <input
                type="text"
                value={selectedUsername}
                onChange={(e) => setSelectedUsername(e.target.value)}
                placeholder="ej. duena o caja1"
                className="boutique-input w-full rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>
          )}

          <div>
            <label className="text-boutique-secondary mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
              <Lock className="h-3.5 w-3.5 text-[#C5A059]" /> PIN de acceso
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••"
              autoFocus
              className="boutique-input w-full rounded-xl px-4 py-3 text-center text-2xl font-black tracking-[0.5em]"
            />
            <p className="text-boutique-secondary mt-1 text-center text-[10px]">
              {HELP_TEXTS.login.pinHelper}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Limpiar', '0', '←'].map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  if (key === 'Limpiar') setPin('');
                  else if (key === '←') setPin((p) => p.slice(0, -1));
                  else appendDigit(key);
                }}
                className="boutique-muted rounded-xl border border-transparent py-2.5 text-sm font-bold transition hover:border-[#C5A059]/60 active:scale-95"
              >
                {key}
              </button>
            ))}
          </div>

          <InlineErrorBox error={error} centered />

          <button
            type="submit"
            disabled={loading}
            className="btn-gold w-full rounded-xl py-3.5 text-sm font-black tracking-wide transition disabled:opacity-50"
          >
            {loading ? 'Ingresando...' : 'Entrar a la Boutique'}
          </button>
        </form>

        {import.meta.env.DEV && (
          <div className="mt-5 border-t border-[#C5A059]/25 pt-4">
            <DevDemoToolsSection repo={repo} compact />
          </div>
        )}
      </div>
    </div>
  );
}
