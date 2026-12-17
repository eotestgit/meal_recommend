// 추천에 쓸 메뉴 목록을 고른다.
//  1순위: data/recipes.json — 식약처 공공 레시피 DB에서 가져온 레시피 (npm run import)
//  2순위: menus-builtin.js — 가져오기 전 임시로 쓰는 내장 메뉴 (출처 없음, 직접 작성)

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MENUS as BUILTIN } from "./menus-builtin.js";

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "recipes.json");

function load() {
  try {
    const data = JSON.parse(readFileSync(FILE, "utf8"));
    if (Array.isArray(data.menus) && data.menus.length) {
      return { menus: data.menus, source: data.source, fetchedAt: data.fetchedAt };
    }
  } catch (err) {
    if (err.code !== "ENOENT") console.warn("[menus] data/recipes.json 읽기 실패, 내장 메뉴 사용:", err.message);
  }
  const source = { name: "내장 메뉴 (직접 작성, 공식 출처 없음)" };
  return { menus: BUILTIN.map((m) => ({ ...m, source })), source: source.name, fetchedAt: null };
}

const loaded = load();
export const MENUS = loaded.menus;
export const MENU_SOURCE = loaded.source;
export const MENU_FETCHED_AT = loaded.fetchedAt;
