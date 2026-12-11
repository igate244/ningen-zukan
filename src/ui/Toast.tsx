// src/ui/Toast.tsx — 画面の下に少しだけ出るお知らせ（「記録した・取り消す」など）

import { useEffect, useSyncExternalStore } from "react";

interface ToastState {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}

let current: ToastState | null = null;
let seq = 0;
let timer: number | undefined;
const listeners = new Set<() => void>();
const emit = (): void => listeners.forEach((l) => l());

export const showToast = (text: string, action?: ToastState["action"], ms = 4500): void => {
  current = { id: ++seq, text, action };
  emit();
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    current = null;
    emit();
  }, ms);
};

export const hideToast = (): void => {
  window.clearTimeout(timer);
  current = null;
  emit();
};

export const ToastHost = () => {
  const t = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  // 画面が変わったら消す
  useEffect(() => {
    const h = (): void => hideToast();
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, []);
  if (!t) return null;
  return (
    <div className="toast" role="status" key={t.id}>
      <span className="toast-text">{t.text}</span>
      {t.action && (
        <button type="button" className="toast-btn" onClick={() => { t.action?.run(); hideToast(); }}>
          {t.action.label}
        </button>
      )}
    </div>
  );
};
