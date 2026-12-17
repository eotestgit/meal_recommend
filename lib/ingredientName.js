// 장보기 기준 재료 이름 통일: 손질법·표기 차이는 같은 재료로 본다.
//   "다진양파", "양파다진것", "채 썬 양파" → "양파"
//   "다진 쇠고기", "쇠고기다진것" → "소고기"
//   "삶은 달걀", "달걀 삶은것" → "달걀"

const PREFIX = /^(다진|채\s?썬|어슷\s?썬|송송\s?썬|깍둑\s?썬|으깬|불린|삶은|데친|손질된|손질한|간)\s*/;
const SUFFIX = /\s*(다진\s?것|불린\s?것|삶은\s?것|송송\s?썬\s?것|채\s?썬\s?것|썬\s?것|간\s?것|다진)$/;

const SYNONYMS = {
  쇠고기: "소고기",
  계란: "달걀",
  브로컬리: "브로콜리",
  파: "대파",
  실파: "쪽파",
  청고추: "풋고추",
  홍고추: "붉은 고추",
};

export function normalizeIngredient(name) {
  let n = String(name ?? "").trim();
  for (let i = 0; i < 3; i++) {
    const before = n;
    n = n.replace(PREFIX, "").replace(SUFFIX, "").trim();
    if (n === before) break;
  }
  if (SYNONYMS[n]) return SYNONYMS[n];
  // "쇠고기 우둔" → "소고기 우둔"
  for (const [from, to] of Object.entries(SYNONYMS)) {
    if (from.length >= 2 && n.startsWith(from + " ")) return to + n.slice(from.length);
  }
  return n || String(name).trim();
}
