import { toAppError, type AppErrorCode, type PublicAppError } from '@yazlin/shared';

export interface UiToastData {
  type: 'ok' | 'err';
  msg: string;
  hint?: string;
  code?: AppErrorCode;
}

export type UiToastState = UiToastData | null;

export function toUiErrorInfo(err: unknown): PublicAppError {
  return toAppError(err).toPublicError();
}

export function buildErrorToast(err: unknown): UiToastData {
  const pub = toUiErrorInfo(err);
  return {
    type: 'err',
    msg: pub.message,
    hint: pub.hint,
    code: pub.code,
  };
}

export function buildToastPayload(type: 'ok' | 'err', errOrMessage: unknown): UiToastData {
  if (type === 'ok') {
    return { type: 'ok', msg: String(errOrMessage ?? '') };
  }
  return buildErrorToast(errOrMessage);
}

export function UiToastBanner({ toast }: { toast: UiToastState }) {
  if (!toast) return null;
  return (
    <div
      role="status"
      aria-live={toast.type === 'err' ? 'assertive' : 'polite'}
      className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl px-4 py-3 text-xs text-white shadow-xl ${
        toast.type === 'ok' ? 'bg-emerald-700 font-bold' : 'bg-rose-700'
      }`}
    >
      <div className="font-bold">{toast.msg}</div>
      {toast.type === 'err' && toast.hint && (
        <div className="mt-0.5 text-[11px] font-medium opacity-95">{toast.hint}</div>
      )}
      {toast.type === 'err' && toast.code && (
        <div className="mt-1 font-mono text-[10px] opacity-80">Código: {toast.code}</div>
      )}
    </div>
  );
}

export function InlineErrorBox({
  error,
  centered = false,
}: {
  error: PublicAppError | null;
  centered?: boolean;
}) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className={`rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 ${
        centered ? 'text-center' : ''
      }`}
    >
      <div className="font-bold">{error.message}</div>
      {error.hint && <div className="mt-0.5 text-[11px] font-medium opacity-90">{error.hint}</div>}
      <div className="mt-1 font-mono text-[10px] opacity-75">Código: {error.code}</div>
    </div>
  );
}
