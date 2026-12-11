// src/ui/App.tsx — 画面の切り替えと下タブ

import { type ReactNode, useEffect } from "react";
import { navigate, useRoute } from "../router";
import { HOME_URL } from "../config";
import { Icon, TopBar } from "./common";
import { RecordsPage } from "./CalendarPage";
import { LogEdit } from "./Logs";
import { MapPage } from "./MapPage";
import { GroupDetail, GroupsPage } from "./Groups";
import { PeopleList } from "./PeopleList";
import { PersonDetail } from "./PersonDetail";
import { PersonEdit } from "./PersonEdit";
import { SettingsPage } from "./Settings";
import { SyncBadge } from "./SyncBadge";
import { ToastHost } from "./Toast";
import { TodayPage } from "./Today";
import { QuickLogPage } from "./QuickLogPage";

const TABS = [
  { path: "", label: "今日", icon: "home" },
  { path: "people", label: "人", icon: "people" },
  { path: "logs", label: "記録", icon: "log" },
  { path: "map", label: "相関図", icon: "map" },
] as const;

const TabBar = ({ active }: { active: string }) => (
  <nav className="tabbar">
    <div className="tabbar-inner">
      {TABS.map((t) => (
        <button type="button" key={t.path} className={`tab ${active === t.path ? "active" : ""}`} onClick={() => navigate(`/${t.path}`)}>
          <Icon name={t.icon} size={22} />
          {t.label}
        </button>
      ))}
    </div>
  </nav>
);

const TabShell = ({ title, children, back, sub }: { title: string; children: ReactNode; back?: string | true; sub?: ReactNode }) => (
  <>
    <TopBar title={title} back={back} right={<SyncBadge />} />
    {sub}
    <main className="main">{children}</main>
  </>
);

/** 「人」タブの上の切り替え（人の一覧 / グループ） */
const PeopleSeg = ({ on }: { on: "people" | "groups" }) => (
  <div className="subseg">
    <button type="button" className={on === "people" ? "on" : ""} onClick={() => navigate("/people", true)}>人の一覧</button>
    <button type="button" className={on === "groups" ? "on" : ""} onClick={() => navigate("/groups", true)}>グループ</button>
  </div>
);

/** 旧アドレス（GitHub Pages）で開いたときの引っ越し案内 */
const MovedBanner = () => (
  <div className="card banner" style={{ margin: "8px 16px 0", flexDirection: "column", alignItems: "stretch", gap: 8, borderColor: "var(--warn)" }}>
    <div className="small">
      <strong>人間図鑑は新しいアドレスに引っ越しました。</strong>
      <br />
      ① 設定 →「書き出し（写真も含む）」でデータを保存 → ② 下のボタンで新しいアドレスを開く → ③ 新しい方の 設定 →「読み込み」でそのファイルを選ぶ
    </div>
    <div className="actions" style={{ marginTop: 0 }}>
      <button type="button" className="btn" onClick={() => navigate("/settings")}>① 書き出しへ</button>
      <a className="btn primary" href={HOME_URL} target="_blank" rel="noopener" style={{ textDecoration: "none" }}>② 新しいアドレス</a>
    </div>
  </div>
);

const tabOf = (a?: string): string => {
  if (!a || a === "settings") return "";
  if (a === "p" || a === "new" || a === "people" || a === "groups" || a === "org" || a === "g") return "people";
  if (a === "log" || a === "logs") return "logs";
  return a;
};

export const App = () => {
  const { path, query } = useRoute();
  const key = path.join("/");

  // 画面が変わったら一番上から表示する
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [key]);

  const [a, b, c] = path;
  let page: ReactNode;

  if (a === "new") page = <PersonEdit presetGroupId={query.get("g") ?? undefined} />;
  else if (a === "p" && b && c === "edit") page = <PersonEdit key={b} id={b} />;
  else if (a === "p" && b) page = <PersonDetail key={b} id={b} initialTab={query.get("tab") ?? undefined} />;
  else if (a === "log" && b === "new" && [...query.keys()].length === 0) page = <QuickLogPage />;
  else if (a === "log" && b === "new") page = <LogEdit presetPersonId={query.get("p") ?? undefined} presetDate={query.get("d") ?? undefined} presetKind={query.get("k") === "event" ? "event" : undefined} presetGroupId={query.get("g") ?? undefined} />;
  else if (a === "log" && b) page = <LogEdit key={b} id={b} />;
  else if (a === "logs") page = <TabShell title="記録"><RecordsPage /></TabShell>;
  else if (a === "map") page = <TabShell title="相関図"><MapPage /></TabShell>;
  else if (a === "people") page = <TabShell title="人" sub={<PeopleSeg on="people" />}><PeopleList /></TabShell>;
  else if (a === "groups" || a === "org") page = <TabShell title="人" sub={<PeopleSeg on="groups" />}><GroupsPage /></TabShell>;
  else if (a === "g" && b) page = <GroupDetail key={b} id={b} />;
  else if (a === "settings") page = <TabShell title="設定" back="/"><SettingsPage /></TabShell>;
  else page = <TodayPage />;

  return (
    <div className="app">
      {location.hostname.endsWith("github.io") && <MovedBanner />}
      {page}
      {/* 下のタブはどの画面でも出す（人や記録の画面では、来た元のタブを光らせる） */}
      <TabBar active={tabOf(a)} />
      <ToastHost />
    </div>
  );
};
