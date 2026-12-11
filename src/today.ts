// src/today.ts — 「今日」の画面と一言記録のための計算（画面に依存しない部分）

import { age, daysToBirthday, kaikiLabel, parseDate, today } from "./dates";
import type { AppData, LogEntry, Person } from "./model";
import { kinFullName } from "./kin";
import { alive, lastMetMap } from "./store";

const WEEK = ["日", "月", "火", "水", "木", "金", "土"];

// ------------------------------------------------------------------ これから

export interface Upcoming {
  key: string;
  /** 何日後か（0 = 今日） */
  d: number;
  kind: "birthday" | "death" | "event" | "kin";
  text: string;
  to: string;
  personIds: string[];
}

export const whenLabel = (d: number): string => {
  if (d === 0) return "今日";
  if (d === 1) return "明日";
  const x = new Date();
  x.setDate(x.getDate() + d);
  return `${x.getMonth() + 1}/${x.getDate()}（${WEEK[x.getDay()]}）`;
};

export const todayLabel = (): string => {
  const x = new Date();
  return `${x.getMonth() + 1}月${x.getDate()}日（${WEEK[x.getDay()]}）`;
};

const diffDays = (a: string, b: string): number => Math.round((parseDate(b)!.getTime() - parseDate(a)!.getTime()) / 86_400_000);

/** これから days 日の誕生日・命日・イベント */
export const upcomingOf = (data: AppData, days = 7): Upcoming[] => {
  const out: Upcoming[] = [];
  const now = new Date();
  for (const p of alive(data.persons)) {
    if (p.isSelf) continue;
    if (p.birthDate && !p.deathDate) {
      const d = daysToBirthday(p.birthDate);
      if (d !== null && d <= days) {
        const a = age(p.birthDate, p.birthYearUnknown);
        const turn = a === null ? "" : `（${d === 0 ? a : a + 1}歳）`;
        out.push({ key: `b-${p.id}`, d, kind: "birthday", text: `${p.name}の誕生日${turn}`, to: `/p/${p.id}`, personIds: [p.id] });
      }
    }
    // その人の家族（家族カード）の誕生日
    if (!p.deathDate) {
      for (const k of p.kin) {
        if (!k.birthDate) continue;
        const d = daysToBirthday(k.birthDate);
        if (d === null || d > days) continue;
        const a = age(k.birthDate);
        const turn = a === null || a < 0 ? "" : `（${d === 0 ? a : a + 1}歳）`;
        out.push({ key: `k-${p.id}-${k.id}`, d, kind: "kin", text: `${kinFullName(p, k)}の誕生日${turn}`, to: `/p/${p.id}`, personIds: [p.id] });
      }
    }
    if (p.deathDate) {
      const d = daysToBirthday(p.deathDate);
      if (d !== null && d <= days) {
        const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
        const years = target.getFullYear() - Number(p.deathDate.slice(0, 4));
        const kaiki = years > 0 ? kaikiLabel(years) : null;
        out.push({
          key: `d-${p.id}`, d, kind: "death",
          text: `${p.name}の命日${years > 0 ? `（${years}年${kaiki ? `・${kaiki}` : ""}）` : ""}`,
          to: `/p/${p.id}`, personIds: [p.id],
        });
      }
    }
  }
  const t = today();
  for (const l of alive(data.logs)) {
    if (l.kind !== "event") continue;
    const title = l.text.split("\n")[0] || "イベント";
    const d = l.yearly ? daysToBirthday(l.date) : diffDays(t, l.date);
    if (d === null || d < 0 || d > days) continue;
    out.push({ key: `e-${l.id}`, d, kind: "event", text: title, to: `/log/${l.id}`, personIds: l.personIds });
  }
  return out.sort((a, b) => a.d - b.d || a.text.localeCompare(b.text, "ja"));
};

// ------------------------------------------------------------- 会ったら話すこと

export interface Todo {
  person: Person;
  topics: Person["nextTopics"];
  favors: Person["favors"];
}

export const todosOf = (data: AppData): Todo[] =>
  alive(data.persons)
    .filter((p) => !p.isSelf)
    .map((p) => ({ person: p, topics: p.nextTopics.filter((x) => !x.done), favors: p.favors.filter((x) => !x.settled) }))
    .filter((x) => x.topics.length + x.favors.length > 0)
    .sort((a, b) => Number(!!b.person.pinned) - Number(!!a.person.pinned) || b.person.updatedAt - a.person.updatedAt);

// ------------------------------------------------------- しばらく記録がない人

/** 日付から決まる乱数（同じ日なら同じ並びになり、日が変わると入れ替わる） */
const seeded = (seed: string): (() => number) => {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return () => {
    h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
};

export interface Quiet {
  person: Person;
  /** 最後の記録の日付（無ければ undefined） */
  last?: string;
}

/**
 * 今日の「しばらく記録がない人」。点数ではなく「最後の記録からの日数」だけで選ぶ。
 * 仕事の人を先に、足りなければ友人・知人から。並びは毎日入れ替わる。
 */
export const quietPeople = (data: AppData, count = 3, staleDays = 30): Quiet[] => {
  const last = lastMetMap(data);
  const t = today();
  const cut = parseDate(t)!.getTime() - staleDays * 86_400_000;
  // 大事な人は少し早めに（3 週間）出す
  const cutImportant = parseDate(t)!.getTime() - Math.min(staleDays, 21) * 86_400_000;
  const rnd = seeded(t);
  const pool = alive(data.persons)
    .filter((p) => !p.isSelf && !p.deathDate && (p.category === "work" || p.category === "friend" || p.pinned))
    .filter((p) => {
      const l = last.get(p.id);
      return !l || parseDate(l)!.getTime() <= (p.pinned ? cutImportant : cut);
    })
    .map((p) => ({ p, r: rnd() }));
  const rank = (x: { p: Person; r: number }): number => (x.p.pinned ? 0 : x.p.category === "work" ? 1 : 2) + x.r;
  return pool
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, count)
    .map(({ p }) => ({ person: p, last: last.get(p.id) }));
};

// ------------------------------------------------------------------ 今日の記録

export const logsOn = (data: AppData, date: string): LogEntry[] =>
  alive(data.logs)
    .filter((l) => l.date === date && l.kind !== "event")
    .sort((a, b) => b.createdAt - a.createdAt);

// ------------------------------------------------------------------ 人の名前さがし

const norm = (s: string): string =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s　]+/g, "")
    // カタカナ → ひらがな
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

const namesOf = (p: Person): string[] =>
  [p.name, p.nickname, p.familyName, p.givenName, p.kana, p.familyKana, p.givenKana, p.familyName && p.givenName ? `${p.familyName}${p.givenName}` : ""]
    .filter((x): x is string => !!x && !!x.trim())
    .map(norm);

/** 最近よく記録している人ほど大きい数（人選びの並び用） */
export const recentWeights = (data: AppData, days = 90): Map<string, number> => {
  const m = new Map<string, number>();
  const since = parseDate(today())!.getTime() - days * 86_400_000;
  for (const l of alive(data.logs)) {
    const at = parseDate(l.date)?.getTime() ?? 0;
    const w = at >= since ? 3 : 1;
    for (const id of l.personIds) m.set(id, (m.get(id) ?? 0) + w);
  }
  return m;
};

/** 入力の途中の文字に合う人（完全一致 → 前方一致 → 部分一致、同じなら最近の人を上） */
export const searchPeople = (data: AppData, query: string, exclude: string[] = [], limit = 6): Person[] => {
  const q = norm(query.replace(/(さん|くん|君|ちゃん|様|さま|氏)$/, ""));
  if (!q) return [];
  const w = recentWeights(data);
  const scored: Array<{ p: Person; s: number }> = [];
  for (const p of alive(data.persons)) {
    if (p.isSelf || exclude.includes(p.id)) continue;
    const ns = namesOf(p);
    let s = 0;
    if (ns.some((n) => n === q)) s = 300;
    else if (ns.some((n) => n.startsWith(q))) s = 200;
    else if (ns.some((n) => n.includes(q))) s = 100;
    else if ([p.org, p.dept, ...p.tags].some((x) => x && norm(x).includes(q))) s = 30;
    if (s) scored.push({ p, s: s + Math.min(50, w.get(p.id) ?? 0) + (p.pinned ? 10 : 0) });
  }
  return scored
    .sort((a, b) => b.s - a.s || (a.p.kana || a.p.name).localeCompare(b.p.kana || b.p.name, "ja"))
    .slice(0, limit)
    .map((x) => x.p);
};

/**
 * 文の頭に人の名前があれば、その人と残りの文に分ける。
 * 「高橋さん 新ラインの件で相談」→ 高橋さん / 「新ラインの件で相談」。候補が 1 人に決まるときだけ。
 */
export const leadingPerson = (data: AppData, text: string): { person: Person; rest: string } | null => {
  const t = text.trim();
  if (!t) return null;
  const head = norm(t.slice(0, 24));
  let best: { person: Person; len: number } | null = null;
  let tie = false;
  for (const p of alive(data.persons)) {
    if (p.isSelf) continue;
    for (const n of namesOf(p)) {
      if (n.length < 2 || !head.startsWith(n)) continue;
      if (!best || n.length > best.len) {
        best = { person: p, len: n.length };
        tie = false;
      } else if (n.length === best.len && best.person.id !== p.id) {
        tie = true;
      }
    }
  }
  if (!best || tie) return null;
  // 元の文字列で、名前の長さ分（空白は数えない）を飛ばす
  let i = 0;
  let seen = 0;
  const chars = [...t];
  while (i < chars.length && seen < best.len) {
    if (!/[\s　]/.test(chars[i])) seen++;
    i++;
  }
  let rest = chars.slice(i).join("");
  rest = rest.replace(/^(さん|くん|君|ちゃん|様|さま|氏)/, "").replace(/^[\s　、,:：と]+/, "");
  return { person: best.person, rest };
};

/** 何もしていないときに出す「最近の人」（今日の予定の人 → 最近よく記録した人 → 印を付けた人） */
export const suggestedPeople = (data: AppData, exclude: string[] = [], limit = 8): Person[] => {
  const ids: string[] = [];
  const push = (id: string): void => {
    if (!ids.includes(id) && !exclude.includes(id)) ids.push(id);
  };
  for (const u of upcomingOf(data, 0)) if (u.kind === "event") u.personIds.forEach(push);
  const w = recentWeights(data, 30);
  [...w.entries()].sort((a, b) => b[1] - a[1]).forEach(([id]) => push(id));
  alive(data.persons).filter((p) => p.pinned).forEach((p) => push(p.id));
  const byId = new Map(alive(data.persons).map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter((p): p is Person => !!p && !p.isSelf && !p.deathDate).slice(0, limit);
};
