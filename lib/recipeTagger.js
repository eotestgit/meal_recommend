// 식약처 "조리식품의 레시피 DB"(식품안전나라 COOKRCP01) 한 건을 앱 메뉴 형식으로 변환한다.
//
// 필드: RCP_SEQ 일련번호 · RCP_NM 메뉴명 · RCP_WAY2 조리방법(끓이기/굽기/볶기/찌기/튀기기/기타)
//       RCP_PAT2 요리종류(밥/국&찌개/일품/반찬/후식/기타) · RCP_PARTS_DTLS 재료 텍스트(자유 형식)
//       INFO_ENG 열량 · INFO_PRO 단백질(g) · INFO_NA 나트륨(mg) · ATT_FILE_NO_MAIN 대표 이미지
//       MANUAL01~20 조리 단계 · RCP_NA_TIP 저감 조리팁
//
// 데이터에 조리 시간·인기도 필드는 없다 → 조리 시간은 조리법·단계 수·본문에 적힌 시간으로 "추정"한다.
// 원본 품질 문제(재료와 조리 단계가 서로 다른 레시피 등)는 걸러낸다.

export const SOURCE_NAME = "식품의약품안전처 조리식품의 레시피 DB (식품안전나라)";

const MEAL_TYPES = new Set(["국&찌개", "일품", "밥"]); // 저녁 한 끼가 되는 종류만 (반찬·후식 제외)
const MAX_MINUTES = 40;
const MAX_STEPS = 8; // 너무 복잡한 레시피 제외
const GROWTH_MIN_PROTEIN = 10; // 키 쑥쑥 메뉴 최소 단백질(g, 1인분)
const GARNISH_GRAMS = 15; // 이보다 적게 들어가는 재료는 고명으로 보고 영양 판정에서 제외

// 초등학생에게 너무 매운 재료 → 제외
const SPICY = /청양고추|할라피뇨|할라페뇨|페퍼론치노|베트남고추|땡초|캡사이신|불닭|얼큰|매콤|매운|마라/;

// ---------- 재료 분류 ----------
// 먼저 확정하는 목록 (부분 일치 오탐 방지: 김치→김, 콩나물→콩, 굴소스→굴, 스파게티면→게 …)
const OVERRIDES = [
  ["곡류/면", ["밀가루", "부침가루", "튀김가루", "빵가루", "쌀가루", "찹쌀가루", "라이스페이퍼", "누룽지"]],
  ["양념/기타", ["굴소스", "액젓", "고춧가루", "카레가루", "후춧가루", "전분", "가루", "페스토", "잣", "호두", "아몬드", "땅콩", "견과",
    "월계수", "바질", "로즈마리", "오레가노", "타임", "파슬리가루", "와인", "흑임자", "겨자", "머스터드", "토마토페이스트", "곤약", "청포묵", "건포도", "꿀"]],
  ["해산물", ["가다랑어포"]],
  ["채소", ["김치", "콩나물", "숙주", "나물", "깻잎", "단무지", "버섯"]],
];
const CATEGORY_WORDS = [
  ["해산물", ["멸치", "새우", "오징어", "굴", "조개", "바지락", "홍합", "연어", "고등어", "삼치", "갈치", "대구", "명태", "동태", "황태", "북어", "코다리", "참치", "어묵", "미역", "다시마", "김가루", "조미김", "구운김", "김밥김", "전복", "꽃게", "게살", "게맛살", "꽁치", "생선", "낙지", "주꾸미", "관자", "뱅어포",
    "가자미", "광어", "우럭", "도미", "조기", "굴비", "임연수", "민어", "아귀", "쥐포", "건새우", "새우젓", "흰살생선", "가쓰오부시"]],
  ["육류", ["소고기", "쇠고기", "돼지", "닭", "오리", "베이컨", "햄", "소시지", "다짐육", "안심", "등심", "목살", "삼겹", "우둔", "양지"]],
  ["유제품/계란", ["우유", "치즈", "요거트", "요구르트", "버터", "생크림", "달걀", "계란", "메추리알"]],
  ["두부/콩", ["두부", "순두부", "연두부", "콩", "두유", "비지", "유부"]],
  ["곡류/면", ["쌀", "밥", "현미", "보리", "국수", "소면", "면", "떡", "빵", "또띠아", "파스타", "스파게티", "당면", "오트밀", "수제비"]],
  ["양념/기타", ["간장", "된장", "고추장", "소금", "설탕", "식초", "참기름", "들기름", "식용유", "올리브유", "후추", "깨", "마늘", "생강", "물엿", "올리고당", "맛술", "청주", "케첩", "마요네즈", "소스", "육수"]],
];

export function categorize(name) {
  if (name === "김") return "해산물";
  if (/(즙|청)$/.test(name) && name.length >= 3) return "양념/기타"; // 레몬즙, 생강즙, 매실청, 유자청
  for (const [cat, words] of OVERRIDES) if (words.some((w) => name.includes(w))) return cat;
  for (const [cat, words] of CATEGORY_WORDS) if (words.some((w) => name.includes(w))) return cat;
  return "채소";
}

// 집에 있는 기본 양념 → 장보기에서 제외하고 "기본 양념"으로 표시
const PANTRY_EXACT = new Set(["물", "깨", "통깨", "후추", "소금"]);
const PANTRY_AFFIX = ["간장", "된장", "고추장", "소금", "설탕", "식초", "참기름", "들기름", "식용유", "올리브유", "올리브오일", "포도씨유", "카놀라유", "후춧가루", "후추", "물엿", "올리고당", "맛술", "청주", "다진 마늘", "다진마늘", "참깨", "꿀", "매실청"];
export function isPantry(n) {
  return PANTRY_EXACT.has(n) || PANTRY_AFFIX.some((p) => n.startsWith(p) || n.endsWith(p));
}

// ---------- 재료 텍스트 파싱 ----------
const FRACTIONS = { "½": "1/2", "¼": "1/4", "¾": "3/4", "⅓": "1/3", "⅔": "2/3" };

function balanceParens(s) {
  let out = s;
  while ((out.match(/\)/g) ?? []).length > (out.match(/\(/g) ?? []).length) {
    const i = out.lastIndexOf(")");
    out = out.slice(0, i) + out.slice(i + 1);
  }
  return out.trim();
}

/** "80g", "1/2컵(100g)" → 그램 수 (없으면 null) */
export function gramsOf(amount = "") {
  const m = String(amount).match(/(\d+(?:\.\d+)?)\s*g(?![a-z])/i);
  return m ? Number(m[1]) : null;
}

/**
 * 자유 형식 재료 텍스트 → [{name, amount}]
 * 처리하는 형식: "두부 100g(1/3모)", "쌀(80g)", "양파¼개", "[2인분] 양상추(3장)", "•필수 재료 : 참나물 45g",
 *               첫 줄 메뉴명, "양념"/"고명" 같은 소제목 줄
 */
export function parseParts(text = "", menuName = "") {
  const out = [];
  const norm = (s) => s.replace(/\s/g, "");
  const lines = String(text).replace(/[½¼¾⅓⅔]/g, (c) => FRACTIONS[c]).split(/\n/);

  lines.forEach((line, li) => {
    let l = line.replace(/\[+[^\]]*\]+/g, " "); // [2인분] 같은 표시
    if (/[:：]/.test(l)) l = l.split(/[:：]/).slice(1).join(" "); // "•필수 재료 : …" → 콜론 뒤
    if (li === 0 && !/\d/.test(l) && !/[,·]/.test(l)) return; // 첫 줄 제목(메뉴명)

    for (const raw of l.split(/,|·/)) {
      const s = raw.replace(/^[•\-\s]+/, "").trim();
      if (!s || s.length > 40) continue;
      if (/^(재료|양념|소스|고명|양념장|주재료|부재료|필수 재료|선택 재료)$/.test(s)) continue;

      const idx = s.search(/\d/);
      if (idx === 0) continue; // 이름 없이 숫자만
      let name = idx > 0 ? s.slice(0, idx) : s;
      let amount = idx > 0 ? balanceParens(s.slice(idx)) : "적당량";
      name = name
        .replace(/\[.*$/, "") // 짝 없는 '[' 뒤는 설명문
        .replace(/[()]/g, " ")
        .replace(/(중간|작은|큰)\s*(크기|것)?/g, "")
        .replace(/적당량|약간|조금|소량/g, "")
        .replace(/\s+/g, " ")
        .trim();
      // 앞에 붙은 소제목 제거: "재료 느타리버섯", "양념장 겨자가루", "다시마육수 다시마", "고기완자양념 생강즙"
      // (겹쳐 있을 수 있음: "육수 재료 물")
      const tokens = name.split(" ");
      while (tokens.length >= 2 && /(재료|양념장?|소스|고명|육수|드레싱)$/.test(tokens[0])) tokens.shift();
      name = tokens.join(" ");
      if (!name) continue;
      if (menuName && norm(name) === norm(menuName)) continue;
      if (idx < 0 && name.length > 10) continue; // 숫자 없는 긴 항목은 설명문
      out.push({ name, amount });
    }
  });
  return out;
}

// ---------- 성장 영양 ----------
const NUTRIENT_WORDS = {
  칼슘: ["멸치", "우유", "치즈", "요거트", "요구르트", "두부", "뱅어포", "미역", "다시마", "브로콜리", "시금치"],
  단백질: ["소고기", "쇠고기", "불고기", "돼지", "닭", "달걀", "계란", "두부", "연어", "고등어", "새우", "오징어", "콩"],
  비타민D: ["연어", "고등어", "삼치", "꽁치", "참치", "달걀", "계란", "표고"],
  아연: ["소고기", "쇠고기", "불고기", "우둔", "양지", "굴", "조개", "바지락", "꽃게", "게살"],
};
const NOT_NUTRIENT = /콩나물|깻잎|굴소스|김치|콩기름/;

/** 고명 수준(15g 미만)은 제외하고, 충분히 들어간 재료로만 영양소를 판정 */
export function nutrientsOf(parts, proteinG) {
  const main = parts
    .filter((p) => !NOT_NUTRIENT.test(p.name))
    .filter((p) => {
      const g = gramsOf(p.amount);
      return g === null || g >= GARNISH_GRAMS;
    })
    .map((p) => p.name)
    .join(" ");
  const found = Object.entries(NUTRIENT_WORDS)
    .filter(([, words]) => words.some((w) => main.includes(w)))
    .map(([n]) => n);
  if (proteinG >= 15 && !found.includes("단백질")) found.push("단백질");
  return found;
}

// ---------- 날씨 태그 ----------
export function weatherTags(name, pat, way) {
  const tags = new Set();
  if (/냉|샐러드|비빔|무침|김밥|주먹밥|샌드위치|포케|월남쌈|냉채|초밥|롤/.test(name)) tags.add("cool");
  // 시원하게 먹는 메뉴(냉○○, 콩국수)는 조리법이 '끓이기'여도 따뜻한 메뉴가 아니다
  const servedCold = tags.has("cool") || /냉|콩국수/.test(name);
  if (!servedCold && (pat === "국&찌개" || way === "끓이기" || /탕|찌개|전골|국|죽|스튜|스프|수프|수제비|칼국수|우동|찜/.test(name))) {
    tags.add("warm");
  }
  if (/전$|부침|파전|칼국수|수제비|국밥|찌개|전골|어묵/.test(name)) tags.add("rainy");
  if (!tags.has("warm") && !tags.has("cool")) tags.add("any");
  return [...tags];
}

const MAIN_WORDS = [
  ["소고기", ["소고기", "쇠고기", "불고기", "차돌", "우둔", "양지"]], ["돼지고기", ["돼지", "삼겹", "목살", "제육"]],
  ["닭", ["닭", "치킨"]], ["오리", ["오리"]],
  ["생선", ["연어", "고등어", "삼치", "갈치", "대구", "명태", "동태", "북어", "북엇", "황태", "코다리", "꽁치", "생선", "참치", "가자미", "광어", "우럭", "도미", "조기", "굴비", "임연수", "민어", "아귀"]],
  ["해물", ["새우", "오징어", "굴", "조개", "바지락", "홍합", "낙지", "주꾸미", "전복", "꽃게", "게살", "관자"]],
  ["두부", ["두부", "비지"]], ["계란", ["달걀", "계란"]],
  ["면", ["국수", "면", "파스타", "스파게티", "우동", "칼국수"]], ["떡", ["떡"]],
];
function mainOf(name, parts) {
  // 메뉴명에 나온 재료를 우선, 없으면 재료 목록 순서대로
  const texts = [name, parts.map((p) => p.name).join(" ")].map((t) => t.replace(NOT_NUTRIENT, " "));
  for (const t of texts) for (const [main, words] of MAIN_WORDS) if (words.some((w) => t.includes(w))) return main;
  return "채소";
}

// ---------- 조리 단계 ----------
export function cleanStep(s) {
  return String(s)
    .replace(/\s*\n\s*(?=(다|요)[.\s,]|[.,])/g, "") // 단어 중간 줄바꿈 "거른\n다." → "거른다."
    .replace(/\s*\n\s*/g, " ") // 나머지 줄바꿈은 띄어쓰기
    .replace(/^\s*\d+\s*[.)]\s*/, "") // 앞 번호 "1. "
    .replace(/[a-zA-Z]\s*$/, "") // 원본 데이터 끝에 붙는 a/b/c 표식
    .replace(/\s{2,}/g, " ")
    .trim();
}

// ---------- 조리 시간 ----------
const BASE_MINUTES = { 끓이기: 25, 굽기: 20, 볶기: 15, 찌기: 25, 튀기기: 30, 기타: 20 };
const WAIT_WORDS = /불려|불린|불리|재워|재운|숙성|하룻밤|냉장고에|식혀|굳혀/;

export function estimateMinutes(way, steps) {
  const base = (BASE_MINUTES[way] ?? 20) + Math.max(0, steps.length - 4) * 3;
  // 본문에 적힌 시간 합계 (10~20분 → 20분, 1시간 → 60분). 불리기·재우기는 시간이 없으면 20분으로 본다.
  let written = 0;
  for (const s of steps) {
    let stepMin = 0;
    for (const m of s.matchAll(/(\d+)\s*(?:~\s*(\d+))?\s*분/g)) stepMin += Number(m[2] ?? m[1]);
    for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*시간/g)) stepMin += Number(m[1]) * 60;
    if (!stepMin && WAIT_WORDS.test(s)) stepMin = 20;
    written += stepMin;
  }
  // 추정치이므로 5분 단위로 반올림해 "약 30분"처럼 보여준다
  return Math.round(Math.max(base, written + 5) / 5) * 5;
}

// ---------- 품질 검사 ----------
/** 주재료가 조리 단계에 거의 안 나오면 원본 데이터가 섞인 것으로 본다 (예: 재료는 닭고기인데 단계는 오징어) */
export function ingredientsMatchSteps(ingredients, steps) {
  const main = ingredients.filter((i) => i.category !== "양념/기타");
  if (main.length < 3) return true;
  const text = steps.join(" ").replace(/\s/g, "");
  const hit = main.filter((i) => {
    const n = i.name.replace(/\s/g, "");
    return text.includes(n) || text.includes(n.slice(0, 2));
  }).length;
  return hit / main.length >= 0.4;
}

const num = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * API row 하나 → 앱 메뉴.
 * 제외되면 null 대신 { dropped: 사유 } 를 반환해 가져오기 리포트에 쓴다.
 */
export function convert(row) {
  const name = String(row.RCP_NM ?? "").trim();
  const pat = String(row.RCP_PAT2 ?? "").trim();
  const way = String(row.RCP_WAY2 ?? "").trim();
  if (!name || !MEAL_TYPES.has(pat)) return { dropped: "저녁 메뉴 아님(반찬·후식 등)" };

  const steps = [];
  for (let i = 1; i <= 20; i++) {
    const s = row[`MANUAL${String(i).padStart(2, "0")}`];
    if (s && String(s).trim()) {
      const c = cleanStep(s);
      if (c) steps.push(c);
    }
  }
  if (steps.length < 2) return { dropped: "조리 단계 부족" };
  if (steps.length > MAX_STEPS) return { dropped: "단계가 너무 많음" };

  const cookMinutes = estimateMinutes(way, steps);
  if (cookMinutes > MAX_MINUTES) return { dropped: "40분 초과" };

  const parts = parseParts(row.RCP_PARTS_DTLS, name);
  const ingredients = parts.filter((p) => !isPantry(p.name)).map((p) => ({ ...p, category: categorize(p.name) }));
  const seasonings = parts.filter((p) => isPantry(p.name)).map((p) => `${p.name} ${p.amount === "적당량" ? "" : p.amount}`.trim());
  if (!ingredients.length) return { dropped: "재료 정보 없음" };

  if (SPICY.test([name, ...parts.map((p) => p.name), ...steps].join(" "))) return { dropped: "아이에게 매움" };
  if (!ingredientsMatchSteps(ingredients, steps)) return { dropped: "재료와 조리 단계 불일치(원본 오류)" };

  const protein = num(row.INFO_PRO);
  const nutrients = nutrientsOf(parts, protein ?? 0);
  const growth = nutrients.length >= 2 && (protein ?? 0) >= GROWTH_MIN_PROTEIN;

  return {
    name,
    main: mainOf(name, parts),
    tags: weatherTags(name, pat, way),
    growth,
    nutrients: nutrients.length ? nutrients : ["단백질"],
    growthPoint: growth ? `${nutrients.join("·")}이(가) 풍부한 메뉴 (단백질 ${protein}g)` : "균형 잡힌 한 끼",
    cookMinutes,
    cookMinutesEstimated: true,
    ingredients,
    seasonings,
    steps,
    tips: row.RCP_NA_TIP ? [cleanStep(row.RCP_NA_TIP)] : [],
    image: row.ATT_FILE_NO_MAIN || null,
    nutrition: { kcal: num(row.INFO_ENG), protein, sodium: num(row.INFO_NA) },
    source: { name: SOURCE_NAME, id: String(row.RCP_SEQ ?? "") },
  };
}

/** 조건에 맞으면 메뉴, 아니면 null */
export function toMenu(row) {
  const r = convert(row);
  return r.dropped ? null : r;
}
