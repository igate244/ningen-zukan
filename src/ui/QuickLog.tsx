// src/ui/QuickLog.tsx — 一言で記録する入口
//
// 「だれと」と「ひとこと」だけで記録できる。種類は「話した」、日付は今日が最初から入っている。
// 名前を選ばなくても、ひとことの頭に名前を書けば（「高橋さん 新ラインの件」）その人の記録になる。
// 記録したあとは「次に話したいこと」を 1 行だけ足せる。

import { useEffect, useMemo, useRef, useState } from "react";
import { toDateStr, today } from "../dates";
import { type LogKind, type Person, emptyPerson, newId, splitName } from "../model";
import { deleteLog, getData, savePerson, saveLog, useData } from "../store";
import { leadingPerson, searchPeople, suggestedPeople } from "../today";
import { Avatar, Icon } from "./common";
import { showToast } from "./Toast";

const QUICK_KINDS: Array<[LogKind, string]> = [
  ["talk", "話した"],
  ["meet", "会った"],
  ["meeting", "打ち合わせ"],
  ["helped", "助けてもらった"],
  ["helping", "助けた"],
];

// ほかの画面から「この人で記録」を頼むための合図
const wanted = new Set<(id: string) => void>();
export const quickLogWith = (personId: string): void => wanted.forEach((f) => f(personId));

const daysAgo = (n: number): string => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return toDateStr(d);
};

const dateChoice = (date: string): string => (date === today() ? "today" : date === daysAgo(1) ? "y1" : date === daysAgo(2) ? "y2" : "pick");

const nameOf = (p?: Person): string => (p ? p.nickname || p.name : "");

export const QuickLog = ({ lockedPersonId, placeholder, autoFocus, onSaved }: {
  lockedPersonId?: string;
  placeholder?: string;
  autoFocus?: boolean;
  onSaved?: () => void;
}) => {
  const data = useData();
  const byId = useMemo(() => new Map(data.persons.filter((p) => !p.deleted).map((p) => [p.id, p])), [data.persons]);
  const [people, setPeople] = useState<string[]>(lockedPersonId ? [lockedPersonId] : []);
  const [q, setQ] = useState("");
  const [text, setText] = useState("");
  const [kind, setKind] = useState<LogKind>("talk");
  const [date, setDate] = useState(today());
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [follow, setFollow] = useState<string | null>(null);
  const [topic, setTopic] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  // 「この人で記録」の合図を受ける
  useEffect(() => {
    if (lockedPersonId) return;
    const f = (id: string): void => {
      setPeople((cur) => (cur.includes(id) ? cur : [...cur, id]));
      setFollow(null);
      setError(null);
      box.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      window.setTimeout(() => textRef.current?.focus({ preventScroll: true }), 250);
    };
    wanted.add(f);
    return () => {
      wanted.delete(f);
    };
  }, [lockedPersonId]);

  useEffect(() => {
    if (autoFocus) (lockedPersonId ? textRef : nameRef).current?.focus();
  }, [autoFocus, lockedPersonId]);

  // ひとことに合わせて高さを伸ばす
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  const matches = useMemo(() => searchPeople(data, q, people), [data, q, people]);
  const suggests = useMemo(() => (lockedPersonId ? [] : suggestedPeople(data, people, 8)), [data, people, lockedPersonId]);
  const detected = useMemo(() => (people.length === 0 && !q.trim() ? leadingPerson(data, text) : null), [data, people, q, text]);

  const addPerson = (id: string): void => {
    setPeople((cur) => (cur.includes(id) ? cur : [...cur, id]));
    setQ("");
    setError(null);
    textRef.current?.focus();
  };

  const createPerson = async (raw: string): Promise<void> => {
    const name = raw.trim().replace(/(さん|くん|君|ちゃん|様|さま|氏)$/, "");
    if (!name) return;
    const { family, given } = splitName(name);
    const p = await savePerson({ ...emptyPerson(name), familyName: family, givenName: given, category: "work" });
    addPerson(p.id);
    showToast(`「${name}」を新しく登録した（区分は仕事。違えばその人のページで直せる）`);
  };

  const canSave = people.length > 0 || !!detected || !!text.trim() || !!q.trim();

  const save = async (): Promise<void> => {
    let ids = [...people];
    let body = text.trim();
    if (!ids.length && q.trim()) {
      const exact = searchPeople(data, q, [], 2);
      if (exact.length === 1) ids = [exact[0].id];
    }
    if (!ids.length) {
      const lp = leadingPerson(data, body);
      if (lp) {
        ids = [lp.person.id];
        body = lp.rest.trim();
      }
    }
    if (!ids.length) {
      setError("だれとの記録か、名前を入れてね");
      nameRef.current?.focus();
      return;
    }
    const now = Date.now();
    const log = { id: newId(), createdAt: now, updatedAt: now, date, personIds: ids, kind, text: body };
    await saveLog(log);
    const who = ids.map((id) => nameOf(byId.get(id))).filter(Boolean).join("・");
    showToast(`${who}との記録を残した`, { label: "取り消す", run: () => void deleteLog(log.id) });
    setText("");
    setQ("");
    setError(null);
    setPeople(lockedPersonId ? [lockedPersonId] : []);
    setFollow(ids.length === 1 ? ids[0] : null);
    setTopic("");
    setDate(today());
    textRef.current?.blur();
    onSaved?.();
  };

  const addTopic = async (): Promise<void> => {
    const p = follow ? getData().persons.find((x) => x.id === follow) : undefined;
    if (!p || !topic.trim()) return;
    await savePerson({ ...p, nextTopics: [...p.nextTopics, { id: newId(), text: topic.trim(), done: false, createdAt: Date.now() }] });
    showToast(`${nameOf(p)}の「次に話すこと」に入れた`);
    setFollow(null);
    setTopic("");
  };

  const followPerson = follow ? byId.get(follow) : undefined;
  const lockedPerson = lockedPersonId ? byId.get(lockedPersonId) : undefined;

  return (
    <div className="ql" ref={box}>
      {!lockedPersonId && (
        <div className="ql-who" onClick={() => nameRef.current?.focus()}>
          {people.map((id) => {
            const p = byId.get(id);
            return (
              <span className="ql-pill" key={id}>
                <Avatar person={p} size={22} />
                {nameOf(p)}
                <button type="button" className="ql-pill-x" aria-label="外す" onClick={(e) => { e.stopPropagation(); setPeople(people.filter((x) => x !== id)); }}>×</button>
              </span>
            );
          })}
          <input
            ref={nameRef}
            className="ql-name"
            value={q}
            placeholder={people.length ? "ほかにも" : "だれと？"}
            onChange={(e) => { setQ(e.target.value); setError(null); }}
            onFocus={() => setPicking(true)}
            onBlur={() => window.setTimeout(() => setPicking(false), 150)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (matches[0]) addPerson(matches[0].id);
                else if (q.trim()) void createPerson(q);
                else textRef.current?.focus();
              } else if (e.key === "Backspace" && !q && people.length) {
                setPeople(people.slice(0, -1));
              }
            }}
          />
        </div>
      )}

      {!lockedPersonId && q.trim() && (
        <div className="ql-suggest">
          {matches.map((p) => (
            <button type="button" key={p.id} className="ql-sug" onMouseDown={(e) => e.preventDefault()} onClick={() => addPerson(p.id)}>
              <Avatar person={p} size={28} />
              <span className="ql-sug-main">
                <span className="ql-sug-name">{p.name}</span>
                <span className="ql-sug-sub">{[p.org, p.dept].filter(Boolean).join(" ・ ") || p.kana || ""}</span>
              </span>
            </button>
          ))}
          <button type="button" className="ql-sug new" onMouseDown={(e) => e.preventDefault()} onClick={() => void createPerson(q)}>
            <span className="ql-sug-plus"><Icon name="plus" size={16} /></span>
            <span className="ql-sug-main"><span className="ql-sug-name">「{q.trim()}」を新しく登録</span></span>
          </button>
        </div>
      )}

      {!lockedPersonId && !q.trim() && people.length === 0 && suggests.length > 0 && (picking || !text) && (
        <div className="ql-recent">
          {suggests.map((p) => (
            <button type="button" key={p.id} className="ql-chip" onMouseDown={(e) => e.preventDefault()} onClick={() => addPerson(p.id)}>
              <Avatar person={p} size={20} />
              {nameOf(p)}
            </button>
          ))}
        </div>
      )}

      <textarea
        ref={textRef}
        className="ql-text"
        rows={1}
        value={text}
        placeholder={placeholder ?? (lockedPerson ? `${nameOf(lockedPerson)}と話したこと・気づいたこと` : "何を話した？ 一言でOK")}
        onChange={(e) => { setText(e.target.value); setError(null); }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void save();
          }
        }}
      />
      {detected && <div className="ql-detect">{detected.person.name}との記録にするよ</div>}

      <div className="ql-foot">
        <div className="ql-kinds">
          {QUICK_KINDS.map(([k, label]) => (
            <button type="button" key={k} className={`ql-kind ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>{label}</button>
          ))}
          <span className="ql-date">
            <select value={dateChoice(date)} aria-label="いつ"
              onChange={(e) => {
                const v = e.target.value;
                if (v === "today") setDate(today());
                else if (v === "y1") setDate(daysAgo(1));
                else if (v === "y2") setDate(daysAgo(2));
                else setDate(daysAgo(3));
              }}>
              <option value="today">今日</option>
              <option value="y1">昨日</option>
              <option value="y2">おととい</option>
              <option value="pick">日付を選ぶ</option>
            </select>
            {dateChoice(date) === "pick" && (
              <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value || today())} />
            )}
          </span>
        </div>
        <button type="button" className="ql-send" disabled={!canSave} onClick={() => void save()}>記録</button>
      </div>
      {error && <div className="error" style={{ marginTop: 6 }}>{error}</div>}

      {followPerson && (
        <form className="ql-follow" onSubmit={(e) => { e.preventDefault(); void addTopic(); }}>
          <span className="ql-follow-label">次に{nameOf(followPerson)}と話したいこと・約束があれば</span>
          <div className="ql-follow-row">
            <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="例: 新ラインの結果を聞く" />
            <button type="submit" className="text-btn" disabled={!topic.trim()}>入れる</button>
            <button type="button" className="icon-btn" aria-label="閉じる" onClick={() => setFollow(null)}><Icon name="close" size={16} /></button>
          </div>
        </form>
      )}
    </div>
  );
};
