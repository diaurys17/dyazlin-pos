import { useEffect, useState, type FormEvent } from 'react';
import { Lock, UserCheck } from 'lucide-react';
import type { PosRepository, TiendaConfig, Usuario } from '@yazlin/shared';
import { BrandLogo } from '../components/BrandLogo';

interface LoginScreenProps {
  repo: PosRepository;
  config: TiendaConfig | null;
  onLoggedIn: (user: Usuario) => void;
}

export function LoginScreen({ repo, config, onLoggedIn }: LoginScreenProps) {
  const [users, setUsers] = useState<Usuario[]>([]);
  const [selectedUsername, setSelectedUsername] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    repo
      .listUsuarios()
      .then((list) => {
        const active = list.filter((u) => u.activo);
        setUsers(active);
        if (active.length > 0 && !selectedUsername) {
          setSelectedUsername(active[0].username);
        }
      })
      .catch(() => {});
  }, [repo]);

  const handleLogin = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!selectedUsername.trim() || !pin.trim()) {
      setError('Selecciona tu perfil e ingresa tu PIN.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const user = await repo.loginWithPin(selectedUsername, pin);
      onLoggedIn(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Credenciales inválidas');
      setPin('');
    } finally {
      setLoading(false);
    }
  };

  const appendDigit = (digit: string) => {
    if (pin.length < 6) setPin((prev) => prev + digit);
  };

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
              <label className="text-boutique-secondary mb-2 block text-[11px] font-bold uppercase tracking-wider">
                Selecciona tu perfil
              </label>
              <div className="grid grid-cols-2 gap-2">
                {users.map((u) => {
                  const active = selectedUsername === u.username;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        setSelectedUsername(u.username);
                        setError(null);
                      }}
                      className={`flex items-center gap-2 rounded-xl border p-2.5 text-left transition ${
                        active
                          ? 'bg-gold-soft border-[#C5A059] ring-2 ring-[#C5A059]/25'
                          : 'boutique-card hover:border-[#C5A059]/50'
                      }`}
                    >
                      <UserCheck
                        className={`h-4 w-4 shrink-0 ${
                          active ? 'text-[#C5A059]' : 'text-boutique-secondary'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold">{u.nombre}</div>
                        <div className="text-boutique-secondary text-[10px] font-semibold uppercase">
                          {u.rol}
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
                placeholder="ej. duena, caja1, tiktok1"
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
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••"
              autoFocus
              className="boutique-input w-full rounded-xl px-4 py-3 text-center text-2xl font-black tracking-[0.5em]"
            />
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

          {error && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-center text-xs font-semibold text-rose-800">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="btn-gold w-full rounded-xl py-3.5 text-sm font-black tracking-wide transition disabled:opacity-50"
          >
            {loading ? 'Ingresando...' : 'Entrar a la Boutique'}
          </button>
        </form>
      </div>
    </div>
  );
}
