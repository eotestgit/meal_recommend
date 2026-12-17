// 알레르기·싫어하는 재료 매칭
//
// 사용자가 입력한 말("계란", "우유", "갑각류" …)을 실제 레시피에 쓰이는 표현으로 넓혀서 찾는다.
// 예) 계란 → 달걀·메추리알·마요네즈,  우유 → 치즈·버터·생크림·요거트
// 알레르기는 놓치는 것보다 과하게 거르는 편이 안전하므로, 기본 양념과 조리 단계 문장까지 검사한다.

const GROUPS = [
  { keys: ["계란", "달걀", "난류", "알류", "메추리알"], terms: ["계란", "달걀", "메추리알", "마요네즈", "지단"] },
  { keys: ["우유", "유제품", "유당"], terms: ["우유", "치즈", "버터", "생크림", "휘핑크림", "요거트", "요구르트", "연유", "분유", "크림"] },
  { keys: ["밀", "밀가루", "글루텐"], terms: ["밀가루", "부침가루", "튀김가루", "빵가루", "빵", "국수", "소면", "칼국수", "우동", "파스타", "스파게티", "수제비", "만두피", "라면", "또띠아"] },
  { keys: ["새우"], terms: ["새우", "대하", "칵테일새우"] },
  { keys: ["게", "꽃게"], terms: ["꽃게", "게살", "게맛살", "대게", "킹크랩"] },
  { keys: ["갑각류"], terms: ["새우", "대하", "꽃게", "게살", "게맛살", "대게", "킹크랩", "랍스터", "가재"] },
  { keys: ["땅콩"], terms: ["땅콩"] },
  { keys: ["견과", "견과류", "호두", "아몬드", "잣"], terms: ["호두", "아몬드", "잣", "캐슈넛", "피스타치오", "피칸", "마카다미아", "헤이즐넛", "견과"] },
  { keys: ["대두", "콩"], terms: ["대두", "두부", "순두부", "연두부", "두유", "비지", "유부", "된장", "간장", "청국장", "콩가루", "백태"] },
  { keys: ["생선", "어류"], terms: ["생선", "고등어", "연어", "삼치", "갈치", "대구", "명태", "동태", "북어", "황태", "코다리", "참치", "꽁치", "멸치", "가다랑어포", "어묵", "뱅어포", "액젓"] },
  { keys: ["조개", "조개류", "패류"], terms: ["조개", "바지락", "홍합", "굴", "전복", "관자", "가리비", "모시조개", "재첩"] },
  { keys: ["굴"], terms: ["굴", "굴소스"] },
  { keys: ["오징어"], terms: ["오징어", "한치"] },
  { keys: ["돼지고기", "돼지"], terms: ["돼지", "삼겹", "목살", "베이컨", "햄", "소시지", "제육"] },
  { keys: ["소고기", "쇠고기"], terms: ["소고기", "쇠고기", "불고기", "차돌", "우둔", "양지", "사태"] },
  { keys: ["닭", "닭고기"], terms: ["닭", "치킨"] },
  { keys: ["버섯"], terms: ["버섯", "표고", "느타리", "팽이", "새송이", "양송이", "목이"] },
];

/** 입력어 하나 → 검사할 표현 목록 */
export function expandTerm(input) {
  const t = String(input).trim();
  if (!t) return [];
  const terms = new Set();
  for (const g of GROUPS) if (g.keys.includes(t)) g.terms.forEach((x) => terms.add(x));
  // 그룹에 없는 말은 그대로 쓴다. 한 글자(무, 파, 김 …)는 문장 속 오탐이 많아 재료 이름에서만 찾는다.
  if (!terms.size) terms.add(t);
  return [...terms];
}

/**
 * 메뉴에 피해야 할 재료가 들어 있으면 그 입력어를 반환, 없으면 null
 * @param {object} menu
 * @param {string[]} avoidList 사용자가 입력한 알레르기·싫어하는 재료
 */
export function findConflict(menu, avoidList = []) {
  const ingNames = [...(menu.ingredients ?? []).map((i) => i.name), ...(menu.seasonings ?? []).map((s) => s.split(" ")[0])];
  const fullText = [menu.name, ...ingNames, ...(menu.seasonings ?? []), ...(menu.steps ?? [])].join(" ");

  for (const input of avoidList) {
    for (const term of expandTerm(input)) {
      const hit = term.length >= 2
        ? fullText.includes(term)
        : ingNames.some((n) => n === term || n.startsWith(term)) || menu.name.includes(term);
      if (hit) return String(input).trim();
    }
  }
  return null;
}
