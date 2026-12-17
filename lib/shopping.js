// 주간 식단의 재료를 카테고리별로 합친다.
// 같은 재료의 다른 표기("양파", "양파다진것")는 하나로 묶는다. (양 합산은 단위가 제각각이라 이어 붙여 표시)

import { normalizeIngredient } from "./ingredientName.js";

export function buildShoppingList(days) {
  const map = new Map(); // category -> Map(name -> {name, amounts[], menus[]})
  for (const day of days) {
    for (const ing of day.ingredients ?? []) {
      const cat = ing.category || "기타";
      const name = normalizeIngredient(ing.name);
      if (!map.has(cat)) map.set(cat, new Map());
      const items = map.get(cat);
      const item = items.get(name) ?? { name, amounts: [], menus: [] };
      item.amounts.push(ing.amount);
      // 언제 쓸 재료인지 화면에서 "해물김치찌개(목요일 12/17)"로 보여주고 오늘을 강조할 수 있게 날짜·요일을 함께 담는다
      if (!item.menus.some((m) => m.date === day.date)) {
        item.menus.push({ name: day.name, date: day.date, weekday: day.weather?.weekday ?? null });
      }
      items.set(name, item);
    }
  }
  return [...map.entries()].map(([category, items]) => ({
    category,
    items: [...items.values()].map((i) => ({
      name: i.name,
      amount: i.amounts.join(" + "),
      menus: i.menus,
    })),
  }));
}

/** 카테고리별 장볼 재료 수 (식단 생성 시 제한 확인용) */
export function countByCategory(menus) {
  const sets = new Map();
  for (const m of menus) addToCounts(sets, m);
  return sets;
}

// 메뉴별 [카테고리, 통일된 재료 이름] 목록 캐시 (식단 생성 때 수천 번 호출되므로)
const normCache = new WeakMap();
function normalizedIngredients(menu) {
  let list = normCache.get(menu);
  if (!list) {
    list = (menu.ingredients ?? []).map((ing) => [ing.category || "기타", normalizeIngredient(ing.name)]);
    normCache.set(menu, list);
  }
  return list;
}

/** sets(Map<category, Set<name>>)에 메뉴의 재료를 더한다 */
export function addToCounts(sets, menu) {
  for (const [cat, n] of normalizedIngredients(menu)) {
    if (!sets.has(cat)) sets.set(cat, new Set());
    sets.get(cat).add(n);
  }
}

/** 메뉴를 더했을 때 새로 사야 하는 재료 수와, 제한(limit)을 넘는 카테고리 */
export function previewAdd(sets, menu, limit) {
  const added = new Map();
  for (const [cat, n] of normalizedIngredients(menu)) {
    if (sets.get(cat)?.has(n)) continue;
    if (!added.has(cat)) added.set(cat, new Set());
    added.get(cat).add(n);
  }
  let newCount = 0;
  const over = [];
  for (const [cat, s] of added) {
    newCount += s.size;
    const total = (sets.get(cat)?.size ?? 0) + s.size;
    if (total > limit) over.push({ category: cat, total });
  }
  return { newCount, over };
}
