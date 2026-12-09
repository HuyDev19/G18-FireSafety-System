import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

function subscribe(listener: () => void) {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}

const readOnline = () => navigator.onLine;

export function useOnlineStatus() {
  return useSyncExternalStore(subscribe, readOnline);
}

export function useReadRetry(retryOnReconnect = true) {
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(n => n + 1), []);
  useEffect(() => {
    if (!retryOnReconnect) return;
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [retryOnReconnect, retry]);
  return { attempt, retry };
}
