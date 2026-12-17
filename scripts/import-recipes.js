// 식약처 공공 레시피 DB를 내려받아 data/recipes.json 으로 저장한다.
//
// 준비: 식품안전나라(foodsafetykorea.go.kr) → 공공데이터활용서비스 → "조리식품의 레시피 DB" 인증키 신청
//       .env 에 FOODSAFETY_RECIPE_KEY=발급받은키 추가
// 실행: npm run import          — API에서 새로 받아 원본(data/raw)과 변환본(data/recipes.json) 저장
//       npm run retag           — 네트워크 없이 저장된 원본으로 다시 변환 (태깅 기준을 바꾼 뒤)
//
// 앱은 실행 중에 이 API를 호출하지 않고, 저장된 data/recipes.json 만 읽는다.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { convert, SOURCE_NAME } from "../lib/recipeTagger.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data", "recipes.json");
const RAW = path.join(ROOT, "data", "raw", "cookrcp01.json");
const OFFLINE = process.argv.includes("--offline");
const PAGE = 1000; // API 1회 최대 건수

async function fetchAll(key) {
  async function fetchPage(start, end) {
    // 키는 URL 경로에 들어가므로 URL을 로그에 찍지 않는다.
    const url = `http://openapi.foodsafetykorea.go.kr/api/${encodeURIComponent(key)}/COOKRCP01/json/${start}/${end}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    const data = body.COOKRCP01;
    if (!data) throw new Error(`예상과 다른 응답: ${JSON.stringify(body).slice(0, 300)}`);
    const code = data.RESULT?.CODE;
    if (code && code !== "INFO-000") throw new Error(`API 오류 ${code}: ${data.RESULT?.MSG}`);
    return { total: Number(data.total_count) || 0, rows: data.row ?? [] };
  }

  const rows = [];
  let total = Infinity;
  for (let start = 1; start <= total; start += PAGE) {
    const { total: t, rows: page } = await fetchPage(start, start + PAGE - 1);
    total = t;
    rows.push(...page);
    console.log(`받는 중… ${rows.length} / ${total}`);
    if (!page.length) break;
  }
  await mkdir(path.dirname(RAW), { recursive: true });
  await writeFile(RAW, JSON.stringify({ fetchedAt: new Date().toISOString(), rows }));
  return { rows, fetchedAt: new Date().toISOString() };
}

let rows, fetchedAt;
if (OFFLINE) {
  try {
    ({ rows, fetchedAt } = JSON.parse(await readFile(RAW, "utf8")));
  } catch {
    console.error("저장된 원본이 없습니다. 먼저 npm run import 를 실행하세요.");
    process.exit(1);
  }
  console.log(`저장된 원본 ${rows.length}건으로 다시 변환합니다.`);
} else {
  const key = process.env.FOODSAFETY_RECIPE_KEY || process.env.FOODSAFETY_API_KEY;
  if (!key) {
    console.error("FOODSAFETY_RECIPE_KEY가 없습니다. 프로젝트 폴더의 .env 파일에 발급받은 키를 넣어 주세요.");
    process.exit(1);
  }
  ({ rows, fetchedAt } = await fetchAll(key));
}

const dropped = {};
const seen = new Set();
const menus = [];
for (const row of rows) {
  const r = convert(row);
  const reason = r.dropped ?? (seen.has(r.name) ? "중복 메뉴명" : null);
  if (reason) { dropped[reason] = (dropped[reason] ?? 0) + 1; continue; }
  seen.add(r.name);
  menus.push(r);
}

await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify({ source: SOURCE_NAME, fetchedAt, menus }, null, 2));

const count = (f) => menus.filter(f).length;
console.log(`\n전체 ${rows.length}건 → ${menus.length}건 저장`);
console.log("제외 사유:");
for (const [k, v] of Object.entries(dropped).sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${v}`);
console.log(`\n따뜻한 ${count((m) => m.tags.includes("warm"))} · 시원한 ${count((m) => m.tags.includes("cool"))} · 키 쑥쑥 ${count((m) => m.growth)}`);
console.log(`저장 위치: ${path.relative(ROOT, OUT)}`);
console.log("다음: npm run check 로 검증하고 서버를 다시 시작하세요.");
