// 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { toMenu, convert, categorize, parseParts, cleanStep, estimateMinutes, weatherTags, isPantry } from "../lib/recipeTagger.js";

const rows = JSON.parse(readFileSync(new URL("./fixtures/cookrcp01-sample.json", import.meta.url))).COOKRCP01.row;
const byId = Object.fromEntries(rows.map((r) => [r.RCP_SEQ, r]));

test("국&찌개: 따뜻·비 오는 날 태그, 성장 메뉴, 단계 정리, 양념 분리", () => {
  const m = toMenu(byId["9001"]);
  assert.ok(m.tags.includes("warm") && m.tags.includes("rainy"));
  assert.equal(m.growth, true); // 두부·멸치 → 칼슘·단백질
  assert.equal(m.steps[0], "멸치는 내장을 떼고 물에 넣어 10분 끓여 육수를 낸다."); // 번호·끝 'a' 제거
  assert.ok(m.seasonings.some((s) => s.startsWith("된장")));
  assert.ok(!m.ingredients.some((i) => i.name === "된장" || i.name === "물"));
  assert.ok(!m.ingredients.some((i) => i.name === m.name)); // 메뉴명이 재료로 들어가지 않음
  assert.ok(m.cookMinutes <= 40 && m.cookMinutesEstimated);
  assert.equal(m.source.id, "9001");
  assert.equal(m.nutrition.sodium, 620);
});

test("재료 카테고리 오탐 방지", () => {
  assert.equal(categorize("김치"), "채소");
  assert.equal(categorize("콩나물"), "채소");
  assert.equal(categorize("굴소스"), "양념/기타");
  assert.equal(categorize("깻잎"), "채소");
  assert.equal(categorize("두부"), "두부/콩");
  assert.equal(categorize("국물용 멸치"), "해산물");
});

test("비빔밥은 시원한 메뉴, 연어는 생선", () => {
  const m = toMenu(byId["9002"]);
  assert.ok(m.tags.includes("cool"));
  assert.equal(m.main, "생선");
});

test("후식·9단계 이상 레시피는 제외", () => {
  assert.equal(toMenu(byId["9003"]), null);
  assert.equal(toMenu(byId["9004"]), null);
});

test("굴소스만 있으면 굴(아연)로 보지 않는다", () => {
  const m = toMenu(byId["9005"]);
  assert.equal(m.main, "소고기");
  assert.ok(!m.ingredients.some((i) => i.name === "굴소스" && i.category === "해산물"));
});

// ---------- 실제 데이터에서 발견한 문제 (회귀 테스트) ----------
test("원본 오류: 재료와 조리 단계가 다른 레시피는 제외", () => {
  assert.equal(convert(byId["9101"]).dropped, "재료와 조리 단계 불일치(원본 오류)");
});

test("불리기 30분 + 끓이기 20분은 40분 초과로 제외", () => {
  assert.equal(convert(byId["9102"]).dropped, "40분 초과");
});

test("청양고추 들어간 레시피는 제외", () => {
  assert.equal(convert(byId["9103"]).dropped, "아이에게 매움");
});

test("[2인분]·붙여 쓴 분수·'중간 크기' 파싱", () => {
  const p = parseParts(byId["9103"].RCP_PARTS_DTLS, "닭가슴살 채소쌈");
  assert.deepEqual(p.map((x) => x.name), ["양상추", "양파", "토마토", "청양고추", "닭가슴살"]);
  assert.equal(p.find((x) => x.name === "양파").amount, "1/4개");
  assert.equal(p.find((x) => x.name === "닭가슴살").amount, "270g");
});

test("'•필수 재료 :' 소제목 제거, 스파게티면은 곡류, 잣은 기타, 올리브유는 기본 양념", () => {
  const m = toMenu(byId["9104"]);
  const cat = Object.fromEntries(m.ingredients.map((i) => [i.name, i.category]));
  assert.equal(cat["스파게티면"], "곡류/면");
  assert.equal(cat["잣"], "양념/기타");
  assert.ok(!m.ingredients.some((i) => i.name.includes("필수")));
  assert.ok(m.seasonings.some((s) => s.startsWith("올리브유")));
  assert.equal(m.main, "면");
});

test("고명 수준(15g 미만) 재료만으로는 키 쑥쑥 아님, 북어는 생선, 첫 줄 제목 무시", () => {
  const m = toMenu(byId["9105"]);
  assert.equal(m.growth, false);
  assert.equal(m.main, "생선");
  assert.equal(categorize("북어채"), "해산물");
  assert.ok(!m.ingredients.some((i) => i.name === "북엇국"));
  assert.equal(m.ingredients.find((i) => i.name === "양파").amount, "40g(1/4개)");
});

test("냉○○ 메뉴는 끓이기 조리법이어도 시원한 메뉴", () => {
  const t = weatherTags("냉토마토파스타", "일품", "끓이기");
  assert.ok(t.includes("cool") && !t.includes("warm"));
});

test("시원한 메뉴(초밥 등)는 따뜻한 태그와 동시에 붙지 않음", () => {
  const t = weatherTags("소금없는 초밥", "밥", "끓이기");
  assert.ok(t.includes("cool") && !t.includes("warm"));
});

test("얼큰·매콤 메뉴는 아이에게 매움으로 제외", () => {
  const row = { ...byId["9001"], RCP_NM: "얼큰 콩나물 수제비" };
  assert.equal(convert(row).dropped, "아이에게 매움");
});

test("앞에 붙은 소제목·'적당량'·짝 없는 괄호 제거 (실제 데이터 사례)", () => {
  const p = parseParts("재료 느타리버섯 50g, 양념장 겨자가루 2g\n다시마육수 다시마 5g, 육수 마른 다시마 3g\n후추적당량[양송이 속양파다진것\n육수 재료 물(200g)", "x");
  assert.deepEqual(p.map((x) => x.name), ["느타리버섯", "겨자가루", "다시마", "마른 다시마", "후추", "물"]);
});

test("허브·즙·청·오일은 장보기 채소가 아님", () => {
  assert.equal(categorize("월계수잎"), "양념/기타");
  assert.equal(categorize("바질"), "양념/기타");
  assert.equal(categorize("레몬즙"), "양념/기타");
  assert.equal(categorize("유자청"), "양념/기타");
  assert.equal(categorize("가다랑어포"), "해산물");
  assert.equal(categorize("청경채"), "채소");
  assert.ok(isPantry("올리브오일") && isPantry("꿀"));
});

test("조리 시간은 5분 단위", () => {
  for (const n of [2, 3, 5, 6, 7, 8]) assert.equal(estimateMinutes("끓이기", Array(n).fill("끓인다.")) % 5, 0);
});

test("단계 속 줄바꿈 정리", () => {
  assert.equal(cleanStep("1. 체에 거른\n다.a"), "체에 거른다.");
  assert.equal(cleanStep("2. 쌀과 동량의\n물을 붓는다."), "쌀과 동량의 물을 붓는다.");
});

test("조리 시간: 본문에 적힌 시간 반영", () => {
  assert.equal(estimateMinutes("끓이기", ["재료를 썬다.", "20분 정도 끓인다."]), 25);
  assert.equal(estimateMinutes("기타", ["10~20분 찐다.", "으깬다."]), 25);
  assert.ok(estimateMinutes("볶기", ["고기를 1시간 재운다.", "볶는다."]) > 40);
});

test("재료 텍스트 파싱: 메뉴명 줄·소제목 무시", () => {
  const p = parseParts("두부 멸치 된장찌개\n두부 100g(1/3모), 애호박 30g\n양념\n된장 10g", "두부 멸치 된장찌개");
  const names = p.map((x) => x.name);
  assert.deepEqual(names, ["두부", "애호박", "된장"]);
});
