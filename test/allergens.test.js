// 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { findConflict, expandTerm } from "../lib/allergens.js";
import { generatePlan } from "../lib/planner.js";
import { MENUS } from "../lib/menus.js";

const menu = (over) => ({ name: "테스트", ingredients: [], seasonings: [], steps: [], ...over });
const ing = (name) => ({ name, amount: "10g", category: "채소" });

test("계란 알레르기는 '달걀'·'마요네즈'도 거른다 (공공 데이터는 대부분 '달걀' 표기)", () => {
  assert.equal(findConflict(menu({ ingredients: [ing("달걀")] }), ["계란"]), "계란");
  assert.equal(findConflict(menu({ ingredients: [ing("마요네즈")] }), ["계란"]), "계란");
  assert.equal(findConflict(menu({ ingredients: [ing("계란")] }), ["달걀"]), "달걀");
});

test("우유 알레르기는 치즈·버터·생크림도 거른다", () => {
  for (const x of ["치즈", "무염버터", "생크림", "플레인 요구르트"]) {
    assert.equal(findConflict(menu({ ingredients: [ing(x)] }), ["우유"]), "우유", x);
  }
});

test("기본 양념·조리 단계에만 나와도 거른다", () => {
  assert.equal(findConflict(menu({ seasonings: ["버터 5g"] }), ["우유"]), "우유");
  assert.equal(findConflict(menu({ steps: ["달걀물을 입혀 굽는다."] }), ["계란"]), "계란");
});

test("한 글자 재료는 문장 속 오탐 없이 재료 이름에서만 찾는다", () => {
  // '게'가 '좋게'에, '무'가 '무친다'에 걸리면 안 됨
  assert.equal(findConflict(menu({ steps: ["먹기 좋게 썰어 무친다."] }), ["게", "무"]), null);
  assert.equal(findConflict(menu({ ingredients: [ing("꽃게")] }), ["게"]), "게");
  assert.equal(findConflict(menu({ ingredients: [ing("무")] }), ["무"]), "무");
});

test("그룹 이름(갑각류·생선·견과류)으로도 입력할 수 있다", () => {
  assert.ok(expandTerm("갑각류").includes("새우"));
  assert.equal(findConflict(menu({ ingredients: [ing("멸치")] }), ["생선"]), "생선");
  assert.equal(findConflict(menu({ ingredients: [ing("잣")] }), ["견과류"]), "견과류");
});

test("싫어하는 재료: '버섯'은 표고·팽이도 포함", () => {
  assert.equal(findConflict(menu({ ingredients: [ing("표고")] }), ["버섯"]), "버섯");
});

// ---------- 식단 반영 (현재 메뉴 데이터 사용) ----------
const days = ["월", "화", "수", "목", "금"].map((w, i) => ({
  date: `2026-12-2${i}`, weekday: w, label: "흐림", kind: "cloudy", tempMax: 3, tempMin: -3, rainChance: 10,
}));

test("계란·우유 알레르기면 식단 어디에도 달걀·치즈·버터가 없다", () => {
  for (let run = 0; run < 20; run++) {
    const p = generatePlan({ forecast: { days }, profile: { allergies: ["계란", "우유"] } });
    for (const d of p.days) assert.equal(findConflict(d, ["계란", "우유"]), null, d.name);
  }
});

test("프로필 저장 시: 걸리는 날만 바꾸고 나머지는 그대로 유지", () => {
  const egg = MENUS.find((m) => findConflict(m, ["계란"]));
  const safe = MENUS.filter((m) => !findConflict(m, ["계란"])).slice(0, 4);
  assert.ok(egg && safe.length === 4, "테스트용 메뉴가 데이터에 있어야 함");

  const keep = { [days[0].date]: egg.name };
  safe.forEach((m, i) => (keep[days[i + 1].date] = m.name));

  const p = generatePlan({ forecast: { days }, profile: { allergies: ["계란"] }, keep });
  assert.equal(p.replaced.length, 1);
  assert.equal(p.replaced[0].from, egg.name);
  assert.equal(p.replaced[0].reason, "계란");
  assert.notEqual(p.days[0].name, egg.name);
  safe.forEach((m, i) => assert.equal(p.days[i + 1].name, m.name));
});
