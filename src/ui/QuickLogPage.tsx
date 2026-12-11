// src/ui/QuickLogPage.tsx — 「記録する」で開く一言記録の画面（細かく書きたいときは従来のフォームへ）

import { navigate } from "../router";
import { TopBar } from "./common";
import { QuickLog } from "./QuickLog";

export const QuickLogPage = () => (
  <>
    <TopBar title="記録する" back="/logs" />
    <main className="main">
      <section className="card today-compose">
        <QuickLog autoFocus />
      </section>
      <p className="muted small" style={{ margin: "12px 16px" }}>
        種類（もめごと・イベントなど）や感想まで書きたいときは
        <button type="button" className="text-btn" onClick={() => navigate("/log/new?full=1", true)}>詳しく書く</button>
      </p>
    </main>
  </>
);
