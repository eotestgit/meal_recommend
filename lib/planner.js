// 규칙 기반 주간 식단 생성 (AI 호출 없음, 토큰 비용 0)
//
// 1) 하드 필터 : 알레르기·싫어하는 음식, 최대 조리 시간
// 2) 키 쑥쑥 슬롯 : 주 2회(화·목 위치)는 growth 메뉴만, 나머지는 일반 메뉴 우선
// 3) 날씨 점수 : 추운 날→warm, 더운 날→cool, 비·눈→rainy 태그에 가점
// 4) 다양성 : 같은 주에 메뉴/주재료 반복 금지, 최근 추천 메뉴 감점
// 5) 장보기 : 주간 식단 생성 시 카테고리별 장볼 재료를 7개 이하로 (사용자가 "다른 메뉴로" 교체할 때는 예외)
//             이미 사는 재료를 다시 쓰는 메뉴에 가점 → 장보기 목록이 짧아진다
// 6) 동점은 무작위로 골라 매주 조금씩 달라지게 함

import { MENUS } from "./menus.js";
import { findConflict } from "./allergens.js";
import { addToCounts, previewAdd } from "./shopping.js";

const GROWTH_SLOTS = [1, 3]; // 5일 중 두 번째·네 번째 날
export const SHOP_LIMIT = 7; // 카테고리별 장볼 재료 최대 개수
const NEW_INGREDIENT_PENALTY = 0.35; // 새로 사야 하는 재료 1개당 감점

/** 날씨 하루치를 추천용 조건으로 변환 */
export function weatherNeeds(w) {
  return {
    cold: w.tempMax <= 10 || w.tempMin <= 0,
    hot: w.tempMax >= 26,
    wet: w.kind === "rain" || w.kind === "snow" || w.rainChance >= 60,
  };
}

function scoreMenu(menu, needs, recent) {
  const t = menu.tags;
  let s = 0;
  if (needs.cold) s += t.includes("warm") ? 3 : t.includes("cool") ? -3 : 0;
  if (needs.hot) s += t.includes("cool") ? 3 : t.includes("warm") ? -3 : 0;
  if (needs.wet && t.includes("rainy")) s += 3;
  if (!needs.cold && !needs.hot && !needs.wet && t.includes("any")) s += 1;
  if (recent.has(menu.name)) s -= 4;
  return s + Math.random() * 1.5; // 동점 분산 + 매주 변화
}

function explain(menu, w, needs) {
  const t = `${w.label}, ${w.tempMin}~${w.tempMax}°C`;
  if (needs.wet && menu.tags.includes("rainy")) return `${t}. ${w.kind === "snow" ? "눈" : "비"} 오는 날 어울리는 메뉴예요.`;
  if (needs.cold && menu.tags.includes("warm")) return `${t}로 쌀쌀해서 따뜻한 메뉴로 골랐어요.`;
  if (needs.hot && menu.tags.includes("cool")) return `${t}로 더워서 시원하고 가벼운 메뉴로 골랐어요.`;
  return `${t}. 날씨와 상관없이 무난하게 먹기 좋은 메뉴예요.`;
}

/** 프로필 조건 위반 사유 (없으면 null) */
function violation(menu, profile) {
  const avoid = [...(profile.allergies ?? []), ...(profile.dislikes ?? [])].map((x) => String(x).trim()).filter(Boolean);
  const hit = findConflict(menu, avoid);
  if (hit) return hit;
  if (profile.maxCookMinutes && menu.cookMinutes > profile.maxCookMinutes) return `조리 ${profile.maxCookMinutes}분 초과`;
  return null;
}

/**
 * 하루치 메뉴 선택. 하드 필터를 통과한 메뉴 전체에 점수를 매겨 최고점을 고른다.
 * 감점 크기 = 우선순위: 키 쑥쑥 슬롯 누락(-6) > 날씨 반대(-3) > 주재료 반복(-2.5) > 슬롯 외 growth(-1)
 */
function pickFor(w, { wantGrowth, allowed, usedNames, usedMains, recent, shopSets, limit, extraNoise = 0 }) {
  const needs = weatherNeeds(w);
  let pool = allowed.filter((m) => !usedNames.has(m.name));
  if (!pool.length) pool = allowed; // 메뉴가 5개 미만으로 남은 극단적 경우에만 중복 허용
  if (!pool.length) return null;

  // 장보기 제한: 넘지 않는 메뉴만. 하나도 없으면 가장 적게 넘는 메뉴를 고르고 overLimit 표시
  const previews = new Map(pool.map((m) => [m, previewAdd(shopSets, m, limit)]));
  const fits = pool.filter((m) => previews.get(m).over.length === 0);
  const overLimit = !fits.length;
  if (fits.length) pool = fits;

  const score = (m) => {
    const p = previews.get(m);
    let s = scoreMenu(m, needs, recent);
    if (wantGrowth && !m.growth) s -= 6;
    if (!wantGrowth && m.growth) s -= 1;
    if (usedMains.has(m.main)) s -= 2.5;
    if (usedNames.has(m.name)) s -= 10;
    s -= p.newCount * NEW_INGREDIENT_PENALTY;
    if (overLimit) s -= p.over.reduce((a, o) => a + (o.total - limit), 0) * 3;
    return s;
  };
  const best = pool
    .map((m) => ({ m, s: score(m), r: Math.random() * extraNoise }))
    .sort((a, b) => b.s + b.r - (a.s + a.r))[0];
  return { menu: best.m, needs, score: best.s };
}

/**
 * @param {{forecast:{days:any[]}, profile:object, recentMenus?:string[], keep?:Record<string,string>}} ctx
 *   keep: { 날짜: 메뉴명 } — 교체 시 유지할 날
 *   exclude: 이번 생성에서 절대 고르지 않을 메뉴명 (교체 전 메뉴 등)
 *   swap: 사용자가 "다른 메뉴로"를 누른 경우 true → 장보기 7개 제한을 적용하지 않음
 */
export function generatePlan({ forecast, profile = {}, recentMenus = [], keep = {}, exclude = [], swap = false }) {
  const excluded = new Set(exclude);
  const limit = swap ? Infinity : SHOP_LIMIT;
  const allowed = MENUS.filter((m) => !violation(m, profile) && !excluded.has(m.name));
  const recent = new Set(recentMenus);
  const replaced = []; // 유지 요청이 있었지만 프로필 조건에 걸려 바꾼 날

  // 유지할 메뉴 (프로필 조건에 걸리는 메뉴는 유지하지 않고 새로 고른다)
  const keepOk = {};
  for (const [date, name] of Object.entries(keep)) {
    const m = MENUS.find((x) => x.name === name);
    if (!m) continue;
    const why = violation(m, profile);
    if (why) { replaced.push({ date, from: m.name, reason: why }); continue; }
    keepOk[date] = m;
  }

  /** 식단 한 번 짜기 (날짜 순서대로 하루씩 고르는 탐욕 방식) */
  const attempt = (extraNoise) => {
    const shopSets = new Map(); // 카테고리 → 장볼 재료 이름 Set
    const usedNames = new Set();
    const usedMains = new Set();
    const warnings = [];
    let total = 0;
    for (const m of Object.values(keepOk)) {
      usedNames.add(m.name);
      usedMains.add(m.main);
      addToCounts(shopSets, m);
    }

    const days = forecast.days.map((w, idx) => {
      const kept = keepOk[w.date];
      if (kept) return { date: w.date, ...kept, why: explain(kept, w, weatherNeeds(w)), weather: w };

      const picked = pickFor(w, {
        wantGrowth: GROWTH_SLOTS.includes(idx),
        allowed, usedNames, usedMains, recent, shopSets, limit, extraNoise,
      });
      if (!picked) return null;
      const { menu, needs, score } = picked;
      total += score;
      const t = menu.tags;
      if (needs.cold && t.includes("cool") && !t.includes("warm"))
        warnings.push(`${w.weekday}요일은 추운데 조건에 맞는 따뜻한 메뉴가 부족해 「${menu.name}」이 들어갔어요.`);
      if (needs.hot && t.includes("warm") && !t.includes("cool"))
        warnings.push(`${w.weekday}요일은 더운데 조건에 맞는 시원한 메뉴가 부족해 「${menu.name}」이 들어갔어요.`);
      usedNames.add(menu.name);
      usedMains.add(menu.main);
      addToCounts(shopSets, menu);
      return { date: w.date, ...menu, why: explain(menu, w, needs), weather: w };
    }).filter(Boolean);

    let overflow = 0;
    for (const [, set] of shopSets) overflow += Math.max(0, set.size - limit);
    return { days, warnings, shopSets, total, overflow };
  };

  // 앞쪽 날이 장보기 한도를 다 써 버리면 뒤쪽 날이 막히므로, 여러 번 짜 보고 가장 좋은 식단을 고른다.
  // 우선순위: 장보기 한도 초과 적은 것 → 점수(날씨·성장·다양성) 높은 것
  // 한도 안에 드는 식단을 찾았으면 12번째 시도 이후엔 멈춘다(응답 속도). 못 찾으면 40번까지.
  const ATTEMPTS = swap ? 1 : 40;
  let best = null;
  for (let i = 0; i < ATTEMPTS; i++) {
    const r = attempt(i === 0 ? 0 : Math.min(3, i * 0.15));
    if (!best || r.overflow < best.overflow || (r.overflow === best.overflow && r.total > best.total)) best = r;
    if (i >= 11 && best.overflow === 0) break;
  }
  const { days, warnings, shopSets } = best;

  if (!swap) {
    for (const [cat, set] of shopSets) {
      if (set.size > SHOP_LIMIT) warnings.push(`조건에 맞는 메뉴가 부족해 장보기 「${cat}」 재료가 ${set.size}개예요.`);
    }
  }

  if (!allowed.length) {
    warnings.push("조건에 맞는 메뉴가 없어요. 아이 프로필의 알레르기·싫어하는 음식·조리 시간을 확인해 주세요.");
  } else if (!days.some((d) => d.growth)) warnings.push("이번 주에는 키 쑥쑥 메뉴를 넣지 못했어요. 설정을 확인해 주세요.");
  for (const r of replaced) r.to = days.find((d) => d.date === r.date)?.name ?? null;
  return { mode: "rules", days, warnings, replaced };
}
