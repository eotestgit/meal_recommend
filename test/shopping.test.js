// 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeIngredient } from "../lib/ingredientName.js";
import { buildShoppingList } from "../lib/shopping.js";
import { generatePlan, SHOP_LIMIT } from "../lib/planner.js";

test("같은 재료의 다른 표기는 하나로", () => {
  for (const [raw, want] of [
    ["다진양파", "양파"], ["양파다진것", "양파"], ["채 썬 양파", "양파"],
    ["다진 쇠고기", "소고기"], ["쇠고기다진것", "소고기"], ["다진소고기", "소고기"],
    ["삶은 달걀", "달걀"], ["달걀 삶은것", "달걀"], ["계란", "달걀"],
    ["다진파", "대파"], ["다진대파", "대파"], ["브로컬리다진것", "브로콜리"],
    ["으깬 두부", "두부"], ["불린 당면", "당면"],
  ]) assert.equal(normalizeIngredient(raw), want, raw);
  // 다른 재료는 합치지 않는다
  assert.equal(normalizeIngredient("마른 표고버섯"), "마른 표고버섯");
  assert.equal(normalizeIngredient("돼지고기 등심"), "돼지고기 등심");
});

test("장보기 목록에서 다른 표기가 한 줄로 합쳐진다", () => {
  const day = (date, name, ingredients) => ({ date, name, weather: { weekday: "월" }, ingredients });
  const list = buildShoppingList([
    day("2026-12-21", "A", [{ name: "양파", amount: "50g", category: "채소" }]),
    day("2026-12-22", "B", [{ name: "양파다진것", amount: "20g", category: "채소" }]),
  ]);
  const veg = list.find((g) => g.category === "채소").items;
  assert.equal(veg.length, 1);
  assert.equal(veg[0].name, "양파");
  assert.equal(veg[0].amount, "50g + 20g");
  assert.equal(veg[0].menus.length, 2);
});

const mk = (spec) => ({
  days: spec.map(([kind, max, min, rain], i) => ({
    date: `2026-12-2${i}`, weekday: "월화수목금"[i], label: kind, kind, tempMax: max, tempMin: min, rainChance: rain,
  })),
});
const WEATHERS = [
  mk([["rain", 6, 3, 80], ["cloudy", 4, -2, 10], ["cloudy", 3, -4, 10], ["cloudy", 6, -1, 10], ["cloudy", 7, -2, 10]]),
  mk([["clear", 31, 24, 0], ["rain", 27, 22, 90], ["clear", 33, 25, 0], ["cloudy", 29, 23, 20], ["clear", 30, 24, 0]]),
];
const PROFILES = [{}, { allergies: ["계란", "우유"] }, { allergies: ["새우"], dislikes: ["버섯"], maxCookMinutes: 25 }];

test(`주간 식단 생성: 카테고리별 장볼 재료 ${SHOP_LIMIT}개 이하`, () => {
  for (const forecast of WEATHERS) for (const profile of PROFILES) for (let i = 0; i < 15; i++) {
    const p = generatePlan({ forecast, profile });
    for (const g of buildShoppingList(p.days)) {
      assert.ok(g.items.length <= SHOP_LIMIT, `${g.category} ${g.items.length}개: ${p.days.map((d) => d.name).join(", ")}`);
    }
  }
});

test("'다른 메뉴로' 교체(swap)는 장보기 제한 예외, 나머지 날은 유지", () => {
  const forecast = WEATHERS[0];
  const base = generatePlan({ forecast, profile: {} });
  const keep = Object.fromEntries(base.days.filter((_, j) => j !== 2).map((d) => [d.date, d.name]));
  const s = generatePlan({ forecast, profile: {}, keep, exclude: [base.days[2].name], swap: true });
  assert.ok(!s.warnings.some((w) => w.includes("장보기")));
  s.days.forEach((d, j) => j === 2 ? assert.notEqual(d.name, base.days[2].name) : assert.equal(d.name, base.days[j].name));
});
