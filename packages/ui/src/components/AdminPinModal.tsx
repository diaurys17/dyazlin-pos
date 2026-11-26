import { useState, type FormEvent } from 'react';
import { Lock, X } from 'lucide-react';
import type { AccionPermiso, PosRepository, Usuario } from '@yazlin/shared';

interface AdminPinModalProps {
  open: boolean;
  title: string;
  description: string;
  requiredAction?: AccionPermiso;
  repo: PosRepository;
  onSuccess: (admin: Usuario) => void;
  onClose: () => void;
}

export function AdminPinModal({
  open,
  title,
  description,
  requiredAction,
  repo,
  onSuccess,
  onClose,
}: AdminPinModalProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const admin = await repo.verifyAdminPin(pin, requiredAction);
      if (!admin) {
        setError('PIN sin autorización o incorrecto.');
        return;
      }
      setPin('');
      onSuccess(admin);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error validando PIN');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
      <div className="boutique-card w-full max-w-sm rounded-2xl p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="bg-gold-soft rounded-xl border border-[#C5A059]/40 p-2 text-[#C5A059]">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-editorial text-lg font-bold">{title}</h3>
              <p className="text-boutique-secondary text-xs">{description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-boutique-secondary rounded-lg p-1"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-boutique-secondary mb-1 block text-xs font-semibold">
              PIN de Dueña / Socio (Admin)
            </label>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••"
              className="boutique-input w-full rounded-xl px-4 py-3 text-center text-xl font-bold tracking-[0.4em]"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="boutique-card flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading || pin.length < 4}
              className="btn-gold flex-1 rounded-xl px-4 py-2.5 text-sm font-black disabled:opacity-50"
            >
              {loading ? 'Validando...' : 'Autorizar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
