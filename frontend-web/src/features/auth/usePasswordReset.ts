import { useEffect, useRef, useState } from 'react';
import { apiClient } from '../../services/apiClient';
import { useAuthStore } from '../../stores/useAuthStore';
import type { AuthState } from '../../stores/useAuthStore';
import type { ManagedUser } from './userManagement.types';
import { isManagementSessionCurrent } from './userManagementSession';

export interface PasswordResetResult {
  fullName: string;
  password: string | null;
  session: AuthState;
  returnFocus: HTMLElement | null;
}

/** apiClient already unwraps AxiosResponse; require the actual Backend envelope. */
export function parseTemporaryPassword(response: unknown): string | null {
  if (!response || typeof response !== 'object' || Array.isArray(response)) return null;
  const envelope = response as Record<string, unknown>;
  if (envelope.success !== true || typeof envelope.message !== 'string' ||
      !envelope.data || typeof envelope.data !== 'object' || Array.isArray(envelope.data)) return null;
  const data = envelope.data as Record<string, unknown>;
  return typeof data.message === 'string' && typeof data.temporaryPassword === 'string' &&
    data.temporaryPassword.trim().length > 0 && data.temporaryPassword.length <= 1024
    ? data.temporaryPassword : null;
}

export function usePasswordReset(onError: (message: string) => void) {
  const session = useAuthStore();
  const [result, setResult] = useState<PasswordResetResult | null>(null);
  const requests = useRef(new Map<string, AbortController>());
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const unsubscribe = useAuthStore.subscribe((_current, previous) => {
      if (isManagementSessionCurrent(previous)) return;
      requests.current.forEach((controller) => controller.abort());
      setResult(null);
    });
    const activeRequests = requests.current;
    return () => {
      mounted.current = false;
      unsubscribe();
      activeRequests.forEach((controller) => controller.abort());
      activeRequests.clear();
    };
  }, []);

  const reset = async (user: ManagedUser) => {
    const initiatingSession = useAuthStore.getState();
    if (initiatingSession.user?.role !== 'ADMIN' ||
        !isManagementSessionCurrent(initiatingSession) || requests.current.has(user.id)) return;
    const controller = new AbortController();
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    requests.current.set(user.id, controller);
    setResult(null);
    const isCurrent = () => mounted.current && !controller.signal.aborted &&
      isManagementSessionCurrent(initiatingSession);
    try {
      const response: unknown = await apiClient.post(
        `/users/${encodeURIComponent(user.id)}/reset-password`, undefined,
        { signal: controller.signal },
      );
      if (!isCurrent()) return;
      setResult({ fullName: user.fullName, password: parseTemporaryPassword(response), session: initiatingSession, returnFocus });
    } catch {
      if (isCurrent()) onError(
        'Chưa thể xác nhận kết quả đặt lại mật khẩu. Vui lòng kiểm tra trạng thái tài khoản trước khi thực hiện lại.',
      );
    } finally {
      if (requests.current.get(user.id) === controller) requests.current.delete(user.id);
    }
  };

  return {
    reset,
    result: result && result.session.user === session.user && isManagementSessionCurrent(result.session) ? result : null,
    close: () => setResult(null),
  };
}
