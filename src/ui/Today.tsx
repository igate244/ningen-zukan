// src/ui/Today.tsx — ホーム「今日」
//
// 開いたらまず「今日のこと」だけが見える画面。
//   1. 一言で記録する入口
//   2. 今日残した記録
//   3. これから 1 週間の誕生日・命日・予定
//   4. 会ったら話すこと（次に話すこと・貸し借り）
//   5. しばらく記録がない人（毎日 3 人だけ、入れ替わる）
// 点数や「関係の温度」は出さない。

import { useMemo } from "react";
import { importantCount } from "../kin";
import { sinceLabel, today } from "../dates";
import { LOG_KIND_LABEL, MAX_IMPORTANT, type Person } from "../model";
import { navigate } from "../router";
import { alive, savePerson, useData } from "../store";
import { logsOn, quietPeople, todayLabel, todosOf, upcomingOf, whenLabel } from "../today";
import { Avatar, Icon } from "./common";
import { QuickLog, quickLogWith } from "./QuickLog";
import { SyncBadge } from "./SyncBadge";
import { showToast } from "./Toast";

const nameOf = (p?: Person): string => (p ? p.nickname || p.name : "");

const KIND_MARK = { birthday: "🎂", death: "🕯", event: "📅", kin: "🎈" } as const;

export const TodayPage = () => {
  const data = useData();
  const t = today();
  const byId = useMemo(() => new Map(data.persons.map((p) => [p.id, p])), [data.persons]);
  const people = useMemo(() => alive(data.persons).filter((p) => !p.isSelf), [data.persons]);
  const mine = useMemo(() => logsOn(data, t), [data, t]);
  const upcoming = useMemo(() => upcomingOf(data, 7), [data]);
  const todos = useMemo(() => todosOf(data).slice(0, 6), [data]);
  const quiet = useMemo(() => quietPeople(data, 3, 30), [data]);
  const stars = useMemo(() => importantCount(data), [data]);

  const doneTopic = async (p: Person, topicId: string): Promise<void> => {
    const before = p.nextTopics;
    await savePerson({ ...p, nextTopics: p.nextTopics.map((x) => (x.id === topicId ? { ...x, done: true } : x)) });
    showToast("話せたことにした", { label: "戻す", run: () => void savePerson({ ...p, nextTopics: before }) });
  };

  return (
    <>
      <header className="today-head">
        <div>
          <div className="today-date">{todayLabel()}</div>
          <div className="today-title">今日</div>
        </div>
        <div className="today-head-right">
          <SyncBadge />
          <button type="button" className="icon-btn" aria-label="設定" onClick={() => navigate("/settings")}>
            <Icon name="settings" size={22} />
          </button>
        </div>
      </header>

      <main className="main today">
        {people.length === 0 ? (
          <div className="card today-hello">
            <div className="today-hello-title">まずは、よく話す人を 1 人</div>
            <p className="muted small">職場の人でも友だちでも。名前だけでいい。あとは話したときに一言ずつ足していけば、勝手に図鑑になっていく。</p>
            <button type="button" className="btn primary" onClick={() => navigate("/new")}>人を追加</button>
          </div>
        ) : (
          <section className="card today-compose">
            <div className="today-compose-title">会った人のこと、忘れないうちに</div>
            <QuickLog placeholder="話したこと・聞いたことを一言で（例: 娘さんが春から小学生）" />
          </section>
        )}

        {mine.length > 0 && (
          <section className="today-sec">
            <h2 className="today-sec-title">今日の記録 <span className="muted">{mine.length}</span></h2>
            <div className="card">
              {mine.map((l) => (
                <button type="button" key={l.id} className="today-log" onClick={() => navigate(`/log/${l.id}`)}>
                  <span className="today-log-who">
                    {l.personIds.map((id) => byId.get(id)).filter((p) => p && !p.deleted).map((p) => nameOf(p)).join("・")}
                    <span className="today-log-kind">{LOG_KIND_LABEL[l.kind]}</span>
                  </span>
                  {l.text && <span className="today-log-text">{l.text}</span>}
                </button>
              ))}
            </div>
          </section>
        )}

        {upcoming.length > 0 && (
          <section className="today-sec">
            <h2 className="today-sec-title">これから 1 週間</h2>
            <div className="card">
              {upcoming.map((u) => (
                <button type="button" key={u.key} className={`today-up ${u.d <= 1 ? "near" : ""}`} onClick={() => navigate(u.to)}>
                  <span className="today-up-when">{whenLabel(u.d)}</span>
                  <span className="today-up-mark" aria-hidden>{KIND_MARK[u.kind]}</span>
                  <span className="today-up-text">{u.text}</span>
                  <Icon name="chevron" size={16} />
                </button>
              ))}
            </div>
          </section>
        )}

        {todos.length > 0 && (
          <section className="today-sec">
            <h2 className="today-sec-title">会ったら話すこと</h2>
            <div className="card">
              {todos.map(({ person, topics, favors }) => (
                <div key={person.id} className="today-todo">
                  <button type="button" className="today-todo-who" onClick={() => navigate(`/p/${person.id}`)}>
                    <Avatar person={person} size={26} />
                    {person.name}
                  </button>
                  {topics.map((x) => (
                    <label key={x.id} className="today-check">
                      <input type="checkbox" checked={false} onChange={() => void doneTopic(person, x.id)} />
                      <span>{x.text}</span>
                    </label>
                  ))}
                  {favors.map((f) => (
                    <div key={f.id} className="today-favor">
                      <span className="badge">{f.dir === "got" ? "借り" : "貸し"}</span>
                      {f.text}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>
        )}

        {people.length >= 3 && stars === 0 && (
          <div className="card banner today-star-hint">
            <span className="grow small">
              大事にしたい人に <Icon name="star" size={13} fill /> をつけると、しばらく話していないときにここで知らせるよ（{MAX_IMPORTANT}人まで）。
            </span>
            <button type="button" className="text-btn small" onClick={() => navigate("/people")}>人を見る</button>
          </div>
        )}

        {quiet.length > 0 && (
          <section className="today-sec">
            <h2 className="today-sec-title">しばらく記録がない人</h2>
            <p className="today-sec-note">最近話していたら、一言だけ残しておこう。毎日入れ替わります。</p>
            <div className="card">
              {quiet.map(({ person, last }) => (
                <div key={person.id} className="today-quiet">
                  <button type="button" className="today-quiet-main" onClick={() => navigate(`/p/${person.id}`)}>
                    <Avatar person={person} size={36} />
                    <span className="today-quiet-text">
                      <span className="today-quiet-name">
                        {person.pinned && <span className="star-mark"><Icon name="star" size={12} fill /></span>}
                        {person.name}
                      </span>
                      <span className="today-quiet-sub">
                        {[person.pinned ? person.pinReason : person.org, last ? `最後の記録 ${sinceLabel(last)}` : "まだ記録なし"].filter(Boolean).join(" ・ ")}
                      </span>
                    </span>
                  </button>
                  <button type="button" className="chip" onClick={() => quickLogWith(person.id)}>話した</button>
                </div>
              ))}
            </div>
          </section>
        )}

        {people.length > 0 && mine.length === 0 && upcoming.length === 0 && todos.length === 0 && quiet.length === 0 && (
          <div className="empty">今日はとくに予定なし。話した人がいたら、上に一言だけ。</div>
        )}
      </main>
    </>
  );
};
