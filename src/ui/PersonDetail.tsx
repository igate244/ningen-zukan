// src/ui/PersonDetail.tsx — 1 人のページ（ノート / 記録 / プロフィール / つながり）

import { type ReactNode, useEffect, useMemo, useState } from "react";
import { age, ageAtDeath, daysToBirthday, formatDate, formatMonthDay, sinceLabel, today } from "../dates";
import {
  CATEGORY_LABEL, type CheckItem, type Favor, GENDER_LABEL, KIN_RELS, type KinCard, LOG_KIND_LABEL, MAX_IMPORTANT, type Person,
  RELATION_CHOICES, type RelType, newId, type Relation, relationLabelFrom, selfLabel,
} from "../model";
import { importantCount, kinAgeLabel, kinGenderLabel, kinTitle, setImportant, sortKin } from "../kin";
import { showToast } from "./Toast";
import { navigate } from "../router";
import { alive, deleteRelation, getData, lastMetMap, saveRelation, savePerson, useData } from "../store";
import { Avatar, Field, Icon, PersonPicker, TopBar } from "./common";
import { QuickLog, pendingKin } from "./QuickLog";
import { GraphView } from "./GraphView";
import { buildCombined } from "../graph";
import {
  childLabel, childrenOf, exSpousesOf, familyIndex, kinLabel, parentLabel, parentsOf, siblingLabel, siblingsOf,
  spouseLabel, spousesOf,
} from "../family";

type Tab = "note" | "logs" | "info" | "links";
const TAB_LABEL: Record<Tab, string> = { note: "ノート", logs: "記録", info: "プロフィール", links: "つながり" };
/** 前の名前でリンクされていても開けるように */
const tabFrom = (t?: string): Tab | undefined => (t === "manual" ? "note" : t && t in TAB_LABEL ? (t as Tab) : undefined);
const lastTab = new Map<string, Tab>();

const KV = ({ items }: { items: Array<[string, ReactNode | undefined, boolean?]> }) => {
  const shown = items.filter(([, v]) => v !== undefined && v !== null && v !== "");
  if (shown.length === 0) return null;
  return (
    <div className="kv card">
      {shown.map(([k, v, warn]) => (
        <div className="kv-item" key={k}>
          <div className="kv-label">{k}</div>
          <div className={`kv-value ${warn ? "warn" : ""}`}>{v}</div>
        </div>
      ))}
    </div>
  );
};

export const PersonDetail = ({ id, initialTab }: { id: string; initialTab?: string }) => {
  const data = useData();
  const person = data.persons.find((p) => p.id === id && !p.deleted);
  const [tab, setTabState] = useState<Tab>(tabFrom(initialTab) ?? lastTab.get(id) ?? "note");
  // 一言記録の「＋ 家族」から来たら、ノートのタブに切り替える（家族カードはノートにある）
  useEffect(() => {
    const toNote = (): void => { if (pendingKin.personId === id) setTabState("note"); };
    window.addEventListener("pending-kin", toNote);
    return () => window.removeEventListener("pending-kin", toNote);
  }, [id]);
  const setTab = (t: Tab): void => {
    lastTab.set(id, t);
    setTabState(t);
  };

  const lastMet = useMemo(() => lastMetMap(data).get(id), [data, id]);
  const [reasonOpen, setReasonOpen] = useState(false);
  if (!person) {
    return (
      <>
        <TopBar title="" back="/people" />
        <div className="empty">この人は見つかりません（削除された可能性があります）</div>
      </>
    );
  }

  const sub = [person.org, person.dept].filter(Boolean).join(" ・ ");

  return (
    <>
      <TopBar
        title={person.name}
        back="/people"
        right={
          <>
            {!person.isSelf && (
              <button type="button" className={`icon-btn star-btn ${person.pinned ? "on" : ""}`}
                aria-label={person.pinned ? "大事な人から外す" : "大事な人にする"}
                onClick={() => {
                  if (person.pinned) {
                    void setImportant(data, person, false).then(() =>
                      showToast("大事な人から外した", { label: "戻す", run: () => void setImportant(getData(), person, true) }));
                  } else if (importantCount(data) >= MAX_IMPORTANT) {
                    showToast(`大事な人は${MAX_IMPORTANT}人まで。だれかの星を外してからにしてね`);
                  } else {
                    setReasonOpen(true);
                  }
                }}>
                <Icon name="star" fill={!!person.pinned} />
              </button>
            )}
            <button type="button" className="icon-btn" aria-label="編集" onClick={() => navigate(`/p/${id}/edit`)}>
              <Icon name="edit" />
            </button>
          </>
        }
      />
      <main className="main">
        <div className="phero">
          <Avatar person={person} size={64} />
          <div className="phero-main">
            <div className="phero-name">{person.name}</div>
            {(person.kana || sub) && <div className="phero-sub">{[person.kana, sub].filter(Boolean).join(" ・ ")}</div>}
            <div className="badges">
              {!person.isSelf && <span className="badge accent">{CATEGORY_LABEL[person.category]}</span>}
              {person.deathDate && <span className="badge">故人</span>}
              {person.groups.map((gid) => {
                const g = (data.groups ?? []).find((x) => x.id === gid && !x.deleted);
                const role = person.groupRoles[gid];
                return g ? (
                  <button type="button" className="badge accent link" key={gid} onClick={() => navigate(`/g/${gid}`)}
                    style={g.color ? { borderColor: g.color, color: g.color, background: `color-mix(in srgb, ${g.color} 14%, var(--surface))` } : undefined}>
                    {g.emoji ? `${g.emoji} ` : ""}{g.name}{role ? `・${role}` : ""}
                  </button>
                ) : null;
              })}
              {person.tags.map((t) => (
                <span className="badge" key={t}>#{t}</span>
              ))}
            </div>
            {person.pinned && (
              <button type="button" className="phero-star" onClick={() => setReasonOpen(true)}>
                <Icon name="star" size={13} fill />
                <span>大事な人{person.pinReason ? ` ・ ${person.pinReason}` : " ・ 理由を一言"}</span>
              </button>
            )}
            <div className="phero-last">{lastMet ? `最後の記録 ${sinceLabel(lastMet)}` : "まだ記録なし"}</div>
          </div>
        </div>
        {reasonOpen && <ReasonSheet person={person} onClose={() => setReasonOpen(false)} />}

        {!person.isSelf && (
          <section className="card today-compose phero-compose">
            <QuickLog lockedPersonId={id} />
          </section>
        )}

        <div className="segment">
          {(Object.keys(TAB_LABEL) as Tab[]).map((t) => (
            <button type="button" key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
              {TAB_LABEL[t]}
            </button>
          ))}
        </div>

        {tab === "info" && <InfoTab person={person} />}
        {tab === "note" && <NoteTab person={person} onAllLogs={() => setTab("logs")} />}
        {tab === "logs" && <LogsTab person={person} />}
        {tab === "links" && <LinksTab person={person} />}
      </main>
    </>
  );
};

// ---------------------------------------------------------------------- 概要

const InfoTab = ({ person: p }: { person: Person }) => {
  const a = p.deathDate ? null : age(p.birthDate, p.birthYearUnknown);
  const kyonen = ageAtDeath(p.birthDate, p.deathDate, p.birthYearUnknown);
  const death = p.deathDate ? `${formatDate(p.deathDate)}${kyonen !== null ? `（享年${kyonen}）` : ""}` : undefined;
  const until = daysToBirthday(p.birthDate);
  const birth = p.birthDate
    ? `${p.birthYearUnknown ? formatMonthDay(p.birthDate) : formatDate(p.birthDate)}${a !== null ? `（${a}歳）` : ""}${
        until !== null ? ` ・ ${until === 0 ? "今日！" : `あと${until}日`}` : ""
      }`
    : undefined;
  const empty = !birth && !p.phone && !p.email && !p.sns && !p.address && p.custom.length === 0;

  return (
    <>
      <FamilySection person={p} />
      <div className="section">
        <KV
          items={[
            ["誕生日", birth],
            ["性別", p.gender ? GENDER_LABEL[p.gender] : undefined],
            ["命日", death],
            ["電話", p.phone ? <a href={`tel:${p.phone}`}>{p.phone}</a> : undefined],
            ["メール", p.email ? <a href={`mailto:${p.email}`}>{p.email}</a> : undefined],
            ["SNS など", p.sns],
            ["住所", p.address],
            ...p.custom.map((c): [string, ReactNode] => [c.label || "（項目名なし）", c.value]),
          ]}
        />
      </div>
      {empty && <div className="empty">誕生日や連絡先は、右上の編集ボタンから足せます</div>}
      <div className="actions">
        <button type="button" className="btn" onClick={() => navigate(`/map?c=${p.id}`)}>
          <Icon name="map" size={16} /> 相関図で見る
        </button>
      </div>
    </>
  );
};

// ------------------------------------------------------------------ 家族

type AddKind = "parent" | "child" | "spouse" | "exspouse" | "sibling";
const ADD_LABEL: Record<AddKind, string> = { parent: "親", spouse: "配偶者", child: "子", sibling: "兄弟姉妹", exspouse: "元配偶者" };

const FamilySection = ({ person: p }: { person: Person }) => {
  const data = useData();
  const [adding, setAdding] = useState<AddKind | null>(null);
  const fx = useMemo(() => familyIndex(data), [data]);
  const name = (id: string): string => {
    const x = fx.persons.get(id);
    return x ? (x.isSelf ? selfLabel(x) : x.name) : "?";
  };

  const parents = parentsOf(fx, p.id).sort((a, b) => (fx.persons.get(a)?.gender === "male" ? -1 : 0) - (fx.persons.get(b)?.gender === "male" ? -1 : 0));
  const spouses = spousesOf(fx, p.id);
  const exes = exSpousesOf(fx, p.id);
  const kids = childrenOf(fx, p.id);
  const sibs = siblingsOf(fx, p.id);
  const has = parents.length + spouses.length + exes.length + kids.length + sibs.length > 0;

  // 配偶者がひとりいて、片親しか登録されていない子がいれば、まとめて親にできるようにする
  const partner = spouses.length === 1 ? spouses[0] : null;
  const orphanKids = partner ? kids.filter((k) => parentsOf(fx, k).length === 1) : [];
  const linkPartner = async (): Promise<void> => {
    if (!partner) return;
    for (const k of orphanKids) await saveRelation({ a: partner, b: k, type: "parent" });
  };

  // 「◯◯と◯◯の長男」
  const origin =
    parents.length > 0
      ? `${parents.map(name).join("と")}の${childLabel(fx, parents[0], p.id)}`
      : null;

  const add = async (otherId: string): Promise<void> => {
    if (!adding) return;
    const type: RelType = adding === "child" ? "parent" : adding;
    const [a, b] = adding === "parent" ? [otherId, p.id] : [p.id, otherId];
    await saveRelation({ a, b, type });
    // 子を足したとき、配偶者がひとりなら「その人も親？」と聞く（誰と誰の子かを残すため）
    if (adding === "child") {
      const partners = [...spousesOf(fx, p.id), ...exSpousesOf(fx, p.id)];
      const already = parentsOf(fx, otherId);
      const candidates = partners.filter((s) => !already.includes(s));
      for (const s of candidates) {
        if (window.confirm(`${name(s)} もこの子の親として登録しますか？`)) {
          await saveRelation({ a: s, b: otherId, type: "parent" });
          break;
        }
      }
    }
    setAdding(null);
  };

  const Row = ({ id, label, extra }: { id: string; label: string; extra?: string }) => {
    const x = fx.persons.get(id);
    return (
      <button type="button" className="row" onClick={() => navigate(`/p/${id}`)}>
        <Avatar person={x} size={32} />
        <div className="row-main">
          <div className="row-name">{name(id)}</div>
          {extra && <div className="row-sub">{extra}</div>}
        </div>
        <span className="badge">{label}</span>
      </button>
    );
  };

  return (
    <div className="section">
      <div className="section-title">家族</div>
      {has && (
        <div className="list card">
          {origin && <div className="kv-item small" style={{ color: "var(--text-2)" }}>{origin}</div>}
          {parents.map((id) => <Row key={id} id={id} label={parentLabel(fx.persons.get(id))} />)}
          {spouses.map((id) => <Row key={id} id={id} label={spouseLabel(fx.persons.get(id))} />)}
          {exes.map((id) => <Row key={id} id={id} label={spouseLabel(fx.persons.get(id), true)} />)}
          {sibs.map((s) => <Row key={s.id} id={s.id} label={siblingLabel(fx, p.id, s)} />)}
          {kids.map((id) => {
            const other = parentsOf(fx, id).filter((x) => x !== p.id);
            return <Row key={id} id={id} label={childLabel(fx, p.id, id)} extra={other.length ? `${other.map(name).join("・")}との子` : undefined} />;
          })}
        </div>
      )}
      {partner && orphanKids.length > 0 && (
        <div className="card banner" style={{ marginTop: 8 }}>
          <span className="grow small">
            {orphanKids.map(name).join("、")} の親に {name(partner)} が入っていません
          </span>
          <button type="button" className="text-btn small" onClick={() => void linkPartner()}>
            {name(partner)}も親にする
          </button>
        </div>
      )}
      <div className="chips" style={{ flexWrap: "wrap" }}>
        {(Object.keys(ADD_LABEL) as AddKind[]).map((k) => (
          <button type="button" key={k} className="chip" onClick={() => setAdding(k)}>＋ {ADD_LABEL[k]}</button>
        ))}
      </div>
      {adding && (
        <PersonPicker
          title={`${p.isSelf ? "自分" : p.name}の${ADD_LABEL[adding]}`}
          multiple={false}
          includeSelf
          selected={[]}
          excludeIds={[p.id]}
          onDone={(ids) => void (ids[0] ? add(ids[0]) : setAdding(null))}
          onClose={() => setAdding(null)}
        />
      )}
    </div>
  );
};

// ------------------------------------------------------------ 大事な人の理由

const ReasonSheet = ({ person: p, onClose }: { person: Person; onClose: () => void }) => {
  const data = useData();
  const [reason, setReason] = useState(p.pinReason ?? "");
  const count = importantCount(data);
  const save = async (): Promise<void> => {
    const ok = await setImportant(data, p, true, reason.trim() || undefined);
    if (!ok) showToast(`大事な人は${MAX_IMPORTANT}人まで。だれかの星を外してからにしてね`);
    else if (!p.pinned) showToast(`${p.name}を大事な人にした（${count + 1}/${MAX_IMPORTANT}人）`);
    onClose();
  };
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{p.pinned ? "大事にしたい理由" : "大事な人にする"}</h2>
          <button type="button" className="text-btn" onClick={() => void save()}>{p.pinned ? "保存" : "星をつける"}</button>
        </div>
        <div className="sheet-body">
          <div className="form">
            <Field label="どうして大事にしたい？（一言・空でもいい）" hint={`いま ${count}/${MAX_IMPORTANT} 人。しばらく記録がないと今日の画面で知らせるよ`}>
              <input className="input" autoFocus value={reason} placeholder="例: 入社からずっと面倒を見てくれた"
                onChange={(e) => setReason(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) void save(); }} />
            </Field>
            <button type="button" className="btn primary" onClick={() => void save()}>{p.pinned ? "保存" : "星をつける"}</button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ------------------------------------------------------------ 家族カード

const KinSection = ({ person: p }: { person: Person }) => {
  const [editing, setEditing] = useState<KinCard | "new" | null>(null);
  const [draftNote, setDraftNote] = useState<string | undefined>();
  // 一言記録の「＋ 家族」から来たら、そのまま追加画面を開く
  useEffect(() => {
    const take = (): void => {
      if (pendingKin.personId !== p.id) return;
      setDraftNote(pendingKin.note);
      setEditing("new");
      pendingKin.personId = undefined;
      pendingKin.note = undefined;
    };
    take();
    window.addEventListener("pending-kin", take);
    return () => window.removeEventListener("pending-kin", take);
  }, [p.id]);
  const list = sortKin(p.kin);
  return (
    <div className="section">
      <div className="section-title">家族</div>
      {list.length > 0 ? (
        <div className="card">
          {list.map((k) => {
            const sub = [kinAgeLabel(k), kinGenderLabel(k)].filter(Boolean).join("・");
            return (
              <button type="button" key={k.id} className="kin-row" onClick={() => { setDraftNote(undefined); setEditing(k); }}>
                <span className="kin-head">
                  <span className="kin-title">{kinTitle(k)}</span>
                  {sub && <span className="kin-sub">{sub}</span>}
                </span>
                {k.note && <span className="kin-note">{k.note}</span>}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="small muted memo-empty">奥さんや子どものこと。名前と生まれた年だけでも、年齢と学年は毎年かってに進むよ。</div>
      )}
      <div className="chips memo-add">
        <button type="button" className="chip ghost" onClick={() => { setDraftNote(undefined); setEditing("new"); }}>＋ 家族</button>
      </div>
      {editing && (
        <KinSheet person={p} card={editing === "new" ? undefined : editing} note={draftNote} onClose={() => setEditing(null)} />
      )}
    </div>
  );
};

const KinSheet = ({ person: p, card, note, onClose }: { person: Person; card?: KinCard; note?: string; onClose: () => void }) => {
  const [rel, setRel] = useState(card?.rel ?? "");
  const [name, setName] = useState(card?.name ?? "");
  const [birthDate, setBirthDate] = useState(card?.birthDate ?? "");
  const [birthYear, setBirthYear] = useState(card?.birthYear ? String(card.birthYear) : "");
  const [gender, setGender] = useState<KinCard["gender"]>(card?.gender);
  const [memo, setMemo] = useState(card?.note ?? note ?? "");
  const thisYear = new Date().getFullYear();

  const save = async (): Promise<void> => {
    const y = Number(birthYear);
    const item: KinCard = {
      id: card?.id ?? newId(),
      rel: rel.trim() || "家族",
      name: name.trim() || undefined,
      birthDate: birthDate || undefined,
      birthYear: birthDate ? undefined : y >= 1900 && y <= thisYear ? y : undefined,
      gender,
      note: memo.trim() || undefined,
      updatedAt: Date.now(),
    };
    const cur = getData().persons.find((x) => x.id === p.id) ?? p;
    const kin = card ? cur.kin.map((k) => (k.id === card.id ? item : k)) : [...cur.kin, item];
    await savePerson({ ...cur, kin });
    onClose();
  };
  const remove = async (): Promise<void> => {
    if (!card || !window.confirm(`${kinTitle(card)} を消しますか？`)) return;
    const cur = getData().persons.find((x) => x.id === p.id) ?? p;
    await savePerson({ ...cur, kin: cur.kin.filter((k) => k.id !== card.id) });
    onClose();
  };

  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{p.nickname || p.name}の家族</h2>
          <button type="button" className="text-btn" onClick={() => void save()}>保存</button>
        </div>
        <div className="sheet-body">
          <div className="form">
            <Field label="続柄">
              <div className="chips" style={{ paddingTop: 0, flexWrap: "wrap" }}>
                {KIN_RELS.map((r) => (
                  <button type="button" key={r} className={`chip ${rel === r ? "on" : ""}`} onClick={() => setRel(r)}>{r}</button>
                ))}
              </div>
              <input className="input" style={{ marginTop: 6 }} value={rel} placeholder="ほか（孫・犬 など）" onChange={(e) => setRel(e.target.value)} />
            </Field>
            <Field label="名前（わかれば）">
              <input className="input" value={name} placeholder="例: ことちゃん" onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="生年月日" hint="わかれば。誕生日が今日の画面に出て、学年も出る">
              <input className="input" type="date" value={birthDate} max={`${thisYear}-12-31`} onChange={(e) => setBirthDate(e.target.value)} />
            </Field>
            {!birthDate && (
              <Field label="生まれた年だけ" hint="「〜歳ごろ」で出る">
                <input className="input" inputMode="numeric" value={birthYear} placeholder={`例: ${thisYear - 8}`}
                  onChange={(e) => setBirthYear(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))} />
              </Field>
            )}
            <Field label="性別">
              <div className="chips" style={{ paddingTop: 0 }}>
                {(["male", "female"] as const).map((g) => (
                  <button type="button" key={g} className={`chip ${gender === g ? "on" : ""}`} onClick={() => setGender(gender === g ? undefined : g)}>
                    {["妻", "夫", "父", "母"].includes(rel) ? (g === "male" ? "男性" : "女性") : g === "male" ? "男の子" : "女の子"}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="最近していること">
              <textarea className="textarea" rows={3} value={memo} placeholder="例: ピアノを習ってる。来年中学受験" onChange={(e) => setMemo(e.target.value)} />
            </Field>
            <button type="button" className="btn primary" onClick={() => void save()}>保存</button>
            {card && (
              <button type="button" className="btn danger" onClick={() => void remove()}>
                <Icon name="trash" size={16} /> この家族を消す
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------- 覚え書き

type MemoKey = "personality" | "cares" | "likes" | "dislikes" | "familyNote" | "recent" | "gifts" | "metHow" | "note";
const MEMO_FIELDS: Array<{ key: MemoKey; label: string; hint: string; warn?: boolean }> = [
  { key: "personality", label: "人柄", hint: "例: 几帳面。冗談好き。朝が弱い" },
  { key: "cares", label: "大事にしていること", hint: "例: 資格の勉強中。親の介護。マラソンに出たい" },
  { key: "recent", label: "近況", hint: "例: 春に異動。子どもが小学生に" },
  { key: "likes", label: "好きなもの", hint: "例: コーヒーは深煎り、サウナ、阪神" },
  { key: "dislikes", label: "苦手・NG", hint: "例: 辛いものはだめ。朝の電話は避ける", warn: true },
  { key: "familyNote", label: "家族のメモ", hint: "例: 奥さんと娘 2 人（くわしくは下の家族カードへ）" },
  { key: "gifts", label: "贈り物", hint: "あげた・もらったもの" },
  { key: "metHow", label: "出会い", hint: "例: 2019 年の新ライン立ち上げで" },
  { key: "note", label: "メモ", hint: "そのほか覚えておきたいこと" },
];

/** 覚え書き 1 項目。書いてあるものだけ出して、その場で直せる */
const MemoCard = ({ person: p, field, startOpen, onClose }: { person: Person; field: (typeof MEMO_FIELDS)[number]; startOpen?: boolean; onClose?: () => void }) => {
  const value = p[field.key] ?? "";
  const [editing, setEditing] = useState(!!startOpen);
  const [draft, setDraft] = useState(value);
  const save = (): void => {
    const v = draft.trim();
    if (v !== value) void savePerson({ ...p, [field.key]: v || undefined });
    setEditing(false);
    onClose?.();
  };
  if (editing) {
    return (
      <div className="memo editing">
        <div className="memo-label">{field.label}</div>
        <textarea autoFocus rows={3} value={draft} placeholder={field.hint} onChange={(e) => setDraft(e.target.value)} />
        <div className="memo-actions">
          <button type="button" className="text-btn" onClick={() => { setDraft(value); setEditing(false); onClose?.(); }}>やめる</button>
          <button type="button" className="btn primary small-btn" onClick={save}>保存</button>
        </div>
      </div>
    );
  }
  return (
    <button type="button" className="memo" onClick={() => { setDraft(value); setEditing(true); }}>
      <div className="memo-label">{field.label}</div>
      <div className={`memo-value ${field.warn ? "warn" : ""}`}>{value}</div>
    </button>
  );
};

const NoteTab = ({ person: p, onAllLogs }: { person: Person; onAllLogs: () => void }) => {
  const data = useData();
  const [topic, setTopic] = useState("");
  const [favorText, setFavorText] = useState("");
  const [favorDir, setFavorDir] = useState<Favor["dir"]>("got");
  const [adding, setAdding] = useState<MemoKey | null>(null);
  const [favorOpen, setFavorOpen] = useState(false);
  const [showDone, setShowDone] = useState(false);

  const update = (patch: Partial<Person>): void => void savePerson({ ...p, ...patch });

  const addTopic = (): void => {
    if (!topic.trim()) return;
    const item: CheckItem = { id: newId(), text: topic.trim(), done: false, createdAt: Date.now() };
    update({ nextTopics: [...p.nextTopics, item] });
    setTopic("");
  };

  const addFavor = (): void => {
    if (!favorText.trim()) return;
    update({ favors: [...p.favors, { id: newId(), dir: favorDir, text: favorText.trim(), date: today(), settled: false }] });
    setFavorText("");
  };

  const openTopics = p.nextTopics.filter((t) => !t.done);
  const doneTopics = p.nextTopics.filter((t) => t.done);
  const filled = MEMO_FIELDS.filter((f) => (p[f.key] ?? "").trim());
  const empty = MEMO_FIELDS.filter((f) => !(p[f.key] ?? "").trim() && f.key !== adding);
  const showFavors = p.favors.length > 0 || favorOpen;
  const logs = useMemo(
    () => alive(data.logs).filter((l) => l.personIds.includes(p.id)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [data.logs, p.id],
  );

  return (
    <>
      <div className="section">
        <div className="section-title">次に話すこと・約束</div>
        <div className="card">
          {[...openTopics, ...(showDone ? doneTopics : [])].map((t) => (
            <div className="check-row" key={t.id}>
              <input type="checkbox" checked={t.done}
                onChange={() => update({ nextTopics: p.nextTopics.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)) })} />
              <span className={`grow ${t.done ? "done" : ""}`}>{t.text}</span>
              <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} aria-label="消す"
                onClick={() => update({ nextTopics: p.nextTopics.filter((x) => x.id !== t.id) })}>
                <Icon name="close" size={14} />
              </button>
            </div>
          ))}
          <form className="inline-add" onSubmit={(e) => { e.preventDefault(); addTopic(); }}>
            <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="今度会ったら聞きたいこと・約束" />
            <button type="submit" className="text-btn" disabled={!topic.trim()}>追加</button>
          </form>
        </div>
        {doneTopics.length > 0 && (
          <button type="button" className="text-btn small" onClick={() => setShowDone(!showDone)}>
            {showDone ? "済んだものを隠す" : `済んだもの ${doneTopics.length} 件を見る`}
          </button>
        )}
      </div>

      {logs.length > 0 && (
        <div className="section">
          <div className="section-title">最近の記録</div>
          <div className="card">
            {logs.slice(0, 3).map((l) => (
              <button type="button" key={l.id} className="log" onClick={() => navigate(`/log/${l.id}`)}>
                <div className="log-head">
                  <span>{formatDate(l.date)}</span>
                  <span className="log-kind">{LOG_KIND_LABEL[l.kind]}</span>
                </div>
                {l.text && <div className="log-text">{l.text}</div>}
              </button>
            ))}
          </div>
          {logs.length > 3 && <button type="button" className="text-btn small" onClick={onAllLogs}>記録をすべて見る（{logs.length}件）</button>}
        </div>
      )}

      <div className="section">
        <div className="section-title">覚え書き</div>
        {(filled.length > 0 || adding) && (
          <div className="memos">
            {filled.map((f) => <MemoCard key={f.key} person={p} field={f} />)}
            {adding && !filled.some((f) => f.key === adding) && (
              <MemoCard key={`new-${adding}`} person={p} field={MEMO_FIELDS.find((f) => f.key === adding)!} startOpen onClose={() => setAdding(null)} />
            )}
          </div>
        )}
        {filled.length === 0 && !adding && (
          <div className="small muted memo-empty">話していて「覚えておこう」と思ったことだけ、ひとつずつ足せばいい。</div>
        )}
        <div className="chips memo-add">
          {empty.map((f) => (
            <button type="button" key={f.key} className="chip ghost" onClick={() => setAdding(f.key)}>＋ {f.label}</button>
          ))}
          {!showFavors && (
            <button type="button" className="chip ghost" onClick={() => setFavorOpen(true)}>＋ 貸し借り</button>
          )}
        </div>
      </div>

      <KinSection person={p} />

      {showFavors && (
        <div className="section">
          <div className="section-title">貸し借り・頼まれごと</div>
          <div className="card">
            {p.favors.map((f) => (
              <div className="check-row" key={f.id}>
                <input type="checkbox" checked={f.settled} title="済んだらチェック"
                  onChange={() => update({ favors: p.favors.map((x) => (x.id === f.id ? { ...x, settled: !x.settled } : x)) })} />
                <span className={`grow ${f.settled ? "done" : ""}`}>
                  <span className="badge" style={{ marginRight: 6 }}>{f.dir === "got" ? "してもらった" : "してあげた"}</span>
                  {f.text}
                  {f.date && <span className="muted small">（{formatMonthDay(f.date)}）</span>}
                </span>
                <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} aria-label="消す"
                  onClick={() => update({ favors: p.favors.filter((x) => x.id !== f.id) })}>
                  <Icon name="close" size={14} />
                </button>
              </div>
            ))}
            <form className="inline-add" onSubmit={(e) => { e.preventDefault(); addFavor(); }}>
              <select className="select-plain" value={favorDir} onChange={(e) => setFavorDir(e.target.value as Favor["dir"])}>
                <option value="got">してもらった</option>
                <option value="gave">してあげた</option>
              </select>
              <input autoFocus={favorOpen && p.favors.length === 0} value={favorText} onChange={(e) => setFavorText(e.target.value)} placeholder="内容" />
              <button type="submit" className="text-btn" disabled={!favorText.trim()}>追加</button>
            </form>
          </div>
        </div>
      )}

    </>
  );
};

// ---------------------------------------------------------------------- 記録

const LogsTab = ({ person }: { person: Person }) => {
  const data = useData();
  const logs = useMemo(
    () => alive(data.logs).filter((l) => l.personIds.includes(person.id)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [data.logs, person.id],
  );
  const nameOf = (pid: string): string => data.persons.find((p) => p.id === pid)?.name ?? "?";

  if (logs.length === 0) return <div className="empty">まだ記録がありません。上の欄に一言書けば残せます。</div>;
  return (
    <div className="section card">
      {logs.map((l) => (
        <button type="button" key={l.id} className="log" onClick={() => navigate(`/log/${l.id}`)}>
          <div className="log-head">
            <span>{formatDate(l.date)}</span>
            <span className="log-kind">{LOG_KIND_LABEL[l.kind]}</span>
          </div>
          {l.personIds.length > 1 && (
            <div className="muted small">
              一緒に: {l.personIds.filter((x) => x !== person.id).map(nameOf).join("、")}
            </div>
          )}
          {l.text && <div className="log-text">{l.text}</div>}
        </button>
      ))}
    </div>
  );
};

// ------------------------------------------------------------------ つながり

const LinksTab = ({ person }: { person: Person }) => {
  const data = useData();
  const [picking, setPicking] = useState(false);
  const [choice, setChoice] = useState(RELATION_CHOICES[0].key);
  const [editing, setEditing] = useState<Relation | null>(null);

  const rels = useMemo(
    () => alive(data.relations).filter((r) => r.a === person.id || r.b === person.id),
    [data.relations, person.id],
  );
  const byId = useMemo(() => new Map(data.persons.filter((p) => !p.deleted).map((p) => [p.id, p])), [data.persons]);
  const mini = useMemo(() => buildCombined(data, person.id, 1), [data, person.id]);
  const fx = useMemo(() => familyIndex(data), [data]);

  const add = (otherId: string): void => {
    const c = RELATION_CHOICES.find((x) => x.key === choice) ?? RELATION_CHOICES[0];
    // 「相手は（この人の）◯◯」を a→b の向きに直して保存
    const [a, b] = c.otherIsA ? [otherId, person.id] : [person.id, otherId];
    void saveRelation({ a, b, type: c.type });
    setPicking(false);
  };

  return (
    <>
      <div className="section card" style={{ padding: 12, display: "flex", gap: 8, alignItems: "center" }}>
        <span className="small" style={{ whiteSpace: "nowrap" }}>この人の</span>
        <select className="select" value={choice} onChange={(e) => setChoice(e.target.value)} style={{ flex: 1 }}>
          {RELATION_CHOICES.map((c) => (
            <option key={c.key} value={c.key}>{c.label}</option>
          ))}
        </select>
        <button type="button" className="btn primary" style={{ flex: "none" }} onClick={() => setPicking(true)}>
          を選ぶ
        </button>
      </div>

      {rels.length > 0 && (
        <div className="section">
          <div className="graph-box framed">
            <GraphView graph={mini} centerId={person.id} height={300}
              onTap={(oid) => navigate(oid === person.id ? `/map?c=${oid}` : `/p/${oid}`)} />
          </div>
          <button type="button" className="text-btn small" style={{ marginTop: 4 }} onClick={() => navigate(`/map?c=${person.id}`)}>
            相関図で広く見る →
          </button>
        </div>
      )}

      {rels.length === 0 ? (
        <div className="empty">まだつながりがありません。上で関係を選んで、相手を選ぶと登録されます。</div>
      ) : (
        <div className="section list card">
          {rels.map((r) => {
            const otherId = r.a === person.id ? r.b : r.a;
            const other = byId.get(otherId);
            if (!other) return null;
            return (
              <div className="row" key={r.id} style={{ paddingRight: 6 }}>
                <button type="button" className="row" style={{ padding: 0, border: "none", flex: 1, minWidth: 0 }} onClick={() => navigate(`/p/${other.id}`)}>
                  <Avatar person={other} size={36} />
                  <div className="row-main">
                    <div className="row-name">{other.isSelf ? "自分" : other.name}</div>
                    <div className="row-sub">{(r.labelBy === person.id ? r.label : undefined) ?? kinLabel(fx, person.id, other.id) ?? relationLabelFrom(r, person.id)}{r.note ? ` ・ ${r.note}` : ""}</div>
                  </div>
                </button>
                <button type="button" className="icon-btn" aria-label="つながりを編集" onClick={() => setEditing(r)}>
                  <Icon name="edit" size={16} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {editing && <RelationEditSheet rel={editing} viewerId={person.id} onClose={() => setEditing(null)} />}

      {picking && (
        <PersonPicker
          title={`この人の「${RELATION_CHOICES.find((c) => c.key === choice)?.label}」`}
          selected={[]}
          multiple={false}
          includeSelf
          excludeIds={[person.id]}
          onDone={(ids) => ids[0] && add(ids[0])}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
};

// ------------------------------------------------------------ つながりの編集

/** 今のつながりが「相手は（この人の）◯◯」のどれに当たるか */
const choiceOf = (r: Relation, viewerId: string): string => {
  const otherId = r.a === viewerId ? r.b : r.a;
  const hit = RELATION_CHOICES.find((c) => c.type === r.type && (c.otherIsA ? r.a === otherId : r.b === otherId));
  return hit?.key ?? RELATION_CHOICES.find((c) => c.type === r.type)?.key ?? "other";
};

const RelationEditSheet = ({ rel, viewerId, onClose }: { rel: Relation; viewerId: string; onClose: () => void }) => {
  const data = useData();
  const viewer = data.persons.find((p) => p.id === viewerId);
  const [otherId, setOtherId] = useState(rel.a === viewerId ? rel.b : rel.a);
  const [choice, setChoice] = useState(choiceOf(rel, viewerId));
  const [label, setLabel] = useState(rel.labelBy === viewerId ? (rel.label ?? "") : "");
  const [note, setNote] = useState(rel.note ?? "");
  const [picking, setPicking] = useState(false);
  const other = data.persons.find((p) => p.id === otherId);

  const save = async (): Promise<void> => {
    const c = RELATION_CHOICES.find((x) => x.key === choice) ?? RELATION_CHOICES[0];
    const [a, b] = c.otherIsA ? [otherId, viewerId] : [viewerId, otherId];
    await saveRelation({ ...rel, a, b, type: c.type, label: label.trim() || undefined, labelBy: label.trim() ? viewerId : undefined, note: note.trim() || undefined, mood: undefined });
    onClose();
  };
  const remove = async (): Promise<void> => {
    if (!window.confirm("このつながりを外しますか？")) return;
    await deleteRelation(rel.id);
    onClose();
  };

  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>つながりを編集</h2>
          <button type="button" className="text-btn" onClick={() => void save()}>保存</button>
        </div>
        <div className="sheet-body">
          <div className="form">
            <div className="small muted">
              {viewer ? selfLabel(viewer) : ""} から見て、相手は…
            </div>
            <Field label="相手">
              <button type="button" className="map-center" onClick={() => setPicking(true)}>
                <Avatar person={other} size={28} />
                <span className="map-center-name">{other ? selfLabel(other) : "選ぶ"}</span>
                <Icon name="down" size={16} />
              </button>
            </Field>
            <Field label="関係">
              <div className="chips" style={{ paddingTop: 0, flexWrap: "wrap" }}>
                {RELATION_CHOICES.map((c) => (
                  <button type="button" key={c.key} className={`chip ${choice === c.key ? "on" : ""}`} onClick={() => setChoice(c.key)}>
                    {c.label}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="呼び方（任意）" hint="「叔父」「義兄」「師匠」など、自動の呼び名の代わりに出したいとき">
              <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} />
            </Field>
            <Field label="メモ（任意）">
              <textarea className="textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <button type="button" className="btn primary" onClick={() => void save()}>保存</button>
            <button type="button" className="btn danger" onClick={() => void remove()}>
              <Icon name="trash" size={16} /> このつながりを外す
            </button>
          </div>
        </div>
      </div>
      {picking && (
        <PersonPicker
          title="相手を選ぶ"
          multiple={false}
          includeSelf
          selected={[]}
          excludeIds={[viewerId]}
          onDone={(ids) => {
            if (ids[0]) setOtherId(ids[0]);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
};
