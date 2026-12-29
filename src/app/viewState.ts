import { useSyncExternalStore } from 'react';

/** View choices that survive leaving and re-entering a screen. */
const values = new Map<string, unknown>();
const listeners = new Set<() => void>();

export function setViewState(key: string, value: unknown) {
  values.set(key, value);
  listeners.forEach((listener) => listener());
}

export function useViewState<T>(key: string, initial: T): [T, (value: T) => void] {
  const value = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (values.has(key) ? (values.get(key) as T) : initial),
  );
  return [value, (next) => setViewState(key, next)];
}
