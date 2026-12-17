// 메뉴 DB 검증 + 커버리지 리포트.  실행: npm run check
// 메뉴를 추가/수정한 뒤 돌려서 오류가 0개인지 확인하세요.

import { MENUS } from "../lib/menus.js";

const TAGS = new Set(["warm", "cool", "rainy", "any"]);
const CATEGORIES = new Set(["채소", "육류", "해산물", "유제품/계란", "곡류/면", "두부/콩", "양념/기타"]);
const NUTRIENTS = new Set(["칼슘", "단백질", "비타민D", "아연"]);

const errors = [];
const names = new Set();

for (const m of MENUS) {
  const where = `「${m.name ?? "(이름 없음)"}」`;
  if (!m.name) errors.push(`${where} name 없음`);
  if (names.has(m.name)) errors.push(`${where} 이름 중복`);
  names.add(m.name);
  if (!m.main) errors.push(`${where} main 없음`);
  if (typeof m.growth !== "boolean") errors.push(`${where} growth는 true/false`);
  if (!Number.isFinite(m.cookMinutes) || m.cookMinutes <= 0) errors.push(`${where} cookMinutes 오류`);
  if (m.cookMinutes > 40) errors.push(`${where} 조리 시간 ${m.cookMinutes}분 — 40분 이하여야 함`);
  if (!m.tags?.length) errors.push(`${where} tags 없음`);
  for (const t of m.tags ?? []) if (!TAGS.has(t)) errors.push(`${where} 알 수 없는 태그 ${t}`);
  for (const n of m.nutrients ?? []) if (!NUTRIENTS.has(n)) errors.push(`${where} 알 수 없는 영양소 ${n}`);
  if (m.growth && (m.nutrients ?? []).length < 2) errors.push(`${where} 키 쑥쑥 메뉴는 영양소 2가지 이상 필요`);
  if (!m.growthPoint) errors.push(`${where} growthPoint 없음`);
  if (!m.ingredients?.length) errors.push(`${where} ingredients 없음`);
  for (const i of m.ingredients ?? []) {
    if (!i.name || !i.amount) errors.push(`${where} 재료 name/amount 누락`);
    if (!CATEGORIES.has(i.category)) errors.push(`${where} 재료 「${i.name}」 카테고리 오류: ${i.category}`);
  }
  if ((m.steps ?? []).length < 2) errors.push(`${where} steps 2단계 이상 필요`);
}

// ---------- 커버리지 ----------
const count = (f) => MENUS.filter(f).length;
const has = (m, w) => [m.name, ...m.ingredients.map((i) => i.name)].join(" ").includes(w);
const quick = (m) => m.cookMinutes <= 25;

console.log(`메뉴 ${MENUS.length}개 (키 쑥쑥 ${count((m) => m.growth)}개)\n`);
console.log("태그     전체  키쑥쑥  25분이내");
for (const t of TAGS) {
  const f = (m) => m.tags.includes(t);
  console.log(`${t.padEnd(7)} ${String(count(f)).padStart(4)} ${String(count((m) => f(m) && m.growth)).padStart(7)} ${String(count((m) => f(m) && quick(m))).padStart(9)}`);
}

const mains = {};
for (const m of MENUS) mains[m.main] = (mains[m.main] ?? 0) + 1;
console.log("\n주재료:", Object.entries(mains).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", "));

// 흔한 알레르기 하나를 빼도 날씨별 메뉴가 충분한지
console.log("\n알레르기 재료 제외 시 남는 메뉴 (따뜻한 / 시원한):");
for (const a of ["계란", "우유", "새우", "땅콩", "밀가루", "생선"]) {
  const rest = MENUS.filter((m) => !has(m, a) && !(a === "우유" && has(m, "치즈")) && !(a === "생선" && m.main === "생선"));
  console.log(`  ${a.padEnd(4)} → ${count((m) => rest.includes(m) && m.tags.includes("warm"))} / ${count((m) => rest.includes(m) && m.tags.includes("cool"))}`);
}

if (errors.length) {
  console.error(`\n❌ 오류 ${errors.length}개`);
  errors.forEach((e) => console.error("  - " + e));
  process.exit(1);
}
console.log("\n✅ 오류 없음");
