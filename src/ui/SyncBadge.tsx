// src/ui/SyncBadge.tsx — 同期の状態を小さな点で出す

import { navigate } from "../router";
import { reconnect, useSyncState } from "../sync";

export const SyncBadge = () => {
  const s = useSyncState();
  if (s.status === "off") return null;
  const color = s.status === "error" || s.status === "needAuth" ? "var(--danger)" : s.status === "syncing" ? "var(--warn)" : "var(--accent)";
  const title = { idle: "同期済み", syncing: "同期中", error: "同期エラー", needAuth: "再接続が必要", off: "" }[s.status];
  return (
    <button type="button" className="icon-btn" title={title} aria-label={title}
      onClick={() => (s.status === "needAuth" ? void reconnect().catch(() => undefined) : navigate("/settings"))}>
      <span className="sync-dot" style={{ background: color }} />
    </button>
  );
};
