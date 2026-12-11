// src/kin.ts — 家族カードと「大事な人」の小道具（画面に依存しない部分）

import { age, schoolGrade } from "./dates";
import { type AppData, type KinCard, MAX_IMPORTANT, type Person } from "./model";
import { alive, savePerson } from "./store";

/** 「8歳・小2」「2018年生まれ（8歳ごろ）」など */
export const kinAgeLabel = (k: KinCard): string => {
  if (k.birthDate) {
    const a = age(k.birthDate);
    const g = schoolGrade(k.birthDate);
    return [a !== null && a >= 0 ? `${a}歳` : "", g ?? ""].filter(Boolean).join("・");
  }
  if (k.birthYear) {
    const a = new Date().getFullYear() - k.birthYear;
    return a >= 0 ? `${a}歳ごろ` : "";
  }
  return "";
};

export const kinGenderLabel = (k: KinCard): string =>
  k.gender === "male" ? (isAdultRel(k.rel) ? "男性" : "男の子") : k.gender === "female" ? (isAdultRel(k.rel) ? "女性" : "女の子") : "";

const isAdultRel = (rel: string): boolean => ["妻", "夫", "父", "母"].includes(rel);

/** 一覧に出す 1 行目（続柄 名前） */
export const kinTitle = (k: KinCard): string => [k.rel || "家族", k.name].filter(Boolean).join(" ");

/** 「田中さんの長女 ことちゃん」 */
export const kinFullName = (p: Person, k: KinCard): string => `${p.nickname || p.name}の${kinTitle(k)}`;

/** 家族カードの並び（配偶者 → 年上から） */
const relOrder = (rel: string): number => (["妻", "夫"].includes(rel) ? 0 : ["父", "母"].includes(rel) ? 2 : 1);
const birthKey = (k: KinCard): string => k.birthDate ?? (k.birthYear ? `${k.birthYear}-12-31` : "9999");
export const sortKin = (list: KinCard[]): KinCard[] =>
  [...list].sort((a, b) => relOrder(a.rel) - relOrder(b.rel) || birthKey(a).localeCompare(birthKey(b)));

// ------------------------------------------------------------------ 大事な人

export const importantCount = (data: AppData): number => alive(data.persons).filter((p) => p.pinned && !p.isSelf).length;

/**
 * 大事な人の星を付け外しする。15 人を超えるときは付けずに false を返す。
 */
export const setImportant = async (data: AppData, p: Person, on: boolean, reason?: string): Promise<boolean> => {
  if (on && !p.pinned && importantCount(data) >= MAX_IMPORTANT) return false;
  await savePerson({ ...p, pinned: on || undefined, pinReason: on ? (reason ?? p.pinReason) : p.pinReason });
  return true;
};
