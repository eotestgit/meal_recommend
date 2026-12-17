const $ = (s) => document.querySelector(s);
const PROFILE_KEY = "meal.profile";
const PLAN_KEY = "meal.plan";
const CHECK_KEY = "meal.checked";
const OPEN_KEY = "meal.shop.open"; // 장보기에서 펼쳐 둔 카테고리

// ---------- 탭 ----------
document.querySelectorAll(".tabs button").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${btn.dataset.view}`));
  });
});

// ---------- 아이 프로필 ----------
const splitList = (s) => s.split(",").map((x) => x.trim()).filter(Boolean);

function loadProfile() {
  return JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}");
}

function initProfileForm() {
  const form = $("#profile-form");
  for (let age = 1; age <= 19; age++) form.age.add(new Option(`만 ${age}세`, String(age)));

  const p = loadProfile();
  form.age.value = p.age ? String(p.age) : "";
  form.allergies.value = (p.allergies ?? []).join(", ");
  form.dislikes.value = (p.dislikes ?? []).join(", ");
  form.maxCookMinutes.value = p.maxCookMinutes ?? 40;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const profile = {
      age: form.age.value ? Number(form.age.value) : null,
      allergies: splitList(form.allergies.value),
      dislikes: splitList(form.dislikes.value),
      maxCookMinutes: Number(form.maxCookMinutes.value) || 40,
    };
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));

    // 이미 만든 식단이 있으면 바로 반영: 문제없는 날은 그대로 두고, 걸리는 날만 바꾼다.
    const plan = JSON.parse(localStorage.getItem(PLAN_KEY) || "null");
    if (!plan?.days?.length) {
      $("#saved").textContent = "저장했어요 ✅ 식단을 만들 때 반영돼요.";
      return;
    }
    $("#saved").textContent = "저장했어요. 이번 주 식단에 반영하는 중…";
    try {
      const keep = Object.fromEntries(plan.days.map((d) => [d.date, d.name]));
      const data = await requestPlan({ keep });
      const changed = data.replaced ?? [];
      $("#saved").innerHTML = changed.length
        ? `저장했어요 ✅ 이번 주 식단에서 ${changed.length}일 메뉴를 바꿨어요.<br>` +
          changed.map((r) => `· ${esc(r.from)} → ${esc(r.to ?? "없음")} (${esc(r.reason)})`).join("<br>")
        : "저장했어요 ✅ 이번 주 식단은 그대로 먹어도 괜찮아요.";
    } catch (err) {
      $("#saved").textContent = `저장은 했지만 식단 반영에 실패했어요: ${err.message}`;
    }
  });
}

// ---------- 식단 ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const todayStr = () => new Date().toLocaleDateString("sv-SE"); // 기기 기준 오늘 'YYYY-MM-DD'
/** '2026-12-17' → '12/17' */
const shortDate = (date) => {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(date ?? "");
  return m ? `${Number(m[1])}/${Number(m[2])}` : "";
};

function renderPlan(data) {
  $("#mode").textContent = `날씨 + 성장 영양 규칙으로 추천 · 레시피: ${data.menuSource ?? "내장 메뉴"}`;
  const warn = (data.warnings ?? []).map((w) => `<p class="status">⚠️ ${esc(w)}</p>`).join("");
  const today = todayStr();
  $("#plan").innerHTML = warn + data.days
    .map((d, i) => {
      const w = d.weather ?? {};
      const isToday = d.date === today;
      return `<article class="card${isToday ? " today" : ""}" data-i="${i}"${isToday ? ' aria-current="date"' : ""}>
        <div class="row">
          <span>${isToday ? '<span class="today-badge">오늘</span>' : ""}${esc(w.weekday)}요일 ${esc(shortDate(d.date))} · ${esc(w.icon)} ${esc(w.label)} ${esc(w.tempMin)}~${esc(w.tempMax)}°C</span>
          <span>⏱ ${d.cookMinutesEstimated ? "약 " : ""}${esc(d.cookMinutes)}분</span>
        </div>
        <h3>${esc(d.name)}${d.growth ? '<span class="badge">키 쑥쑥</span>' : ""}</h3>
        <p class="why">${esc(d.why)}</p>
        ${d.growth ? `<p class="growth-point">🌱 ${esc(d.growthPoint)}</p>` : ""}
        <button class="swap" data-i="${i}">🔄 다른 메뉴로</button>
      </article>`;
    })
    .join("");

  $("#plan").querySelectorAll(".card").forEach((el) =>
    el.addEventListener("click", () => openRecipe(data.days[Number(el.dataset.i)]))
  );
  $("#plan").querySelectorAll(".swap").forEach((btn) =>
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      swapDay(data, Number(btn.dataset.i));
    })
  );
  renderShopping(data.shopping, data.days);
}

function openRecipe(d) {
  const dlg = $("#recipe");
  const n = d.nutrition ?? {};
  const nutri = [
    n.kcal != null && `${n.kcal}kcal`,
    n.protein != null && `단백질 ${n.protein}g`,
    n.sodium != null && `나트륨 ${n.sodium}mg`,
  ].filter(Boolean).join(" · ");
  const safeImg = typeof d.image === "string" && /^https?:\/\//.test(d.image) ? d.image : null;

  dlg.innerHTML = `
    ${safeImg ? `<img class="recipe-img" src="${esc(safeImg)}" alt="" loading="lazy" onerror="this.remove()" />` : ""}
    <h2>${esc(d.name)}</h2>
    <p class="meta">⏱ ${d.cookMinutesEstimated ? "약 " : ""}${esc(d.cookMinutes)}분${d.cookMinutesEstimated ? " (조리법·단계 수로 추정)" : ""}${nutri ? ` · ${esc(nutri)}` : ""}</p>
    ${d.growth ? `<p class="growth-point">🌱 ${esc(d.growthPoint)}</p>` : ""}
    <h4>재료</h4>
    <ul>${d.ingredients.map((i) => `<li>${esc(i.name)} ${esc(i.amount)}</li>`).join("")}</ul>
    ${d.seasonings?.length ? `<h4>기본 양념</h4><p class="seasonings">${d.seasonings.map(esc).join(", ")}</p>` : ""}
    <h4>만드는 법</h4>
    <ol>${d.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
    ${d.tips?.length ? `<h4>팁</h4><ul>${d.tips.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
    <p class="source">출처: ${esc(d.source?.name ?? "미상")}${d.source?.id ? ` (#${esc(d.source.id)})` : ""}</p>
    <button class="primary close">닫기</button>`;
  dlg.querySelector(".close").addEventListener("click", () => dlg.close());
  dlg.showModal();
}

// ---------- 장보기 ----------
function renderShopping(groups, days = []) {
  const checked = new Set(JSON.parse(localStorage.getItem(CHECK_KEY) || "[]"));
  if (!groups?.length) return;
  // 메뉴 항목 → {name, date, weekday}. 예전에 저장된 식단은 문자열("해물김치찌개", "목 해물김치찌개")이라 식단에서 찾아 채운다.
  const dayByName = Object.fromEntries(days.map((d) => [d.name, d]));
  const toRef = (m) => {
    if (typeof m === "object" && m) return m;
    const name = String(m).replace(/^[월화수목금토일] /, "");
    const d = dayByName[name];
    return { name, date: d?.date ?? null, weekday: d?.weather?.weekday ?? null };
  };
  const today = todayStr();
  const menuRef = (m) => {
    const r = toRef(m);
    const isToday = r.date === today;
    const date = shortDate(r.date);
    const day = r.weekday ? ` (${r.weekday}요일${date ? " " + date : ""}${isToday ? " · 오늘" : ""})` : "";
    return `<span class="menu-ref${isToday ? " today" : ""}">${esc(r.name)}${esc(day)}</span>`;
  };
  // 카테고리 접기/펼치기 (shadcn Accordion 방식, 여러 개 동시에 열 수 있음). 열린 카테고리는 기억한다.
  const openCats = new Set(JSON.parse(localStorage.getItem(OPEN_KEY) || "[]"));
  const keyOf = (g, it) => `${g.category}:${it.name}`;
  const summaryText = (g) => {
    const done = g.items.filter((it) => checked.has(keyOf(g, it))).length;
    return done === g.items.length ? `✓ 다 담았어요` : `${done}/${g.items.length} 담음`;
  };

  $("#shopping").innerHTML =
    `<div class="shop-toolbar"><button type="button" class="link-btn" id="toggle-all"></button></div>` +
    groups
      .map(
        (g) => `<details class="shop-group" data-cat="${esc(g.category)}" ${openCats.has(g.category) ? "open" : ""}>
        <summary>
          <span class="cat">${esc(g.category)}</span>
          <span class="count${g.items.every((it) => checked.has(keyOf(g, it))) ? " complete" : ""}">${esc(summaryText(g))}</span>
          <span class="chevron" aria-hidden="true"></span>
        </summary>
        <div class="shop-items">
        ${g.items
          .map((it) => {
            const key = keyOf(g, it);
            return `<label class="shop-item ${checked.has(key) ? "done" : ""}">
              <input type="checkbox" data-key="${esc(key)}" ${checked.has(key) ? "checked" : ""} />
              <span><span class="name">${esc(it.name)}</span> ${esc(it.amount)}<small class="menu-refs">${it.menus.map(menuRef).join("")}</small></span>
            </label>`;
          })
          .join("")}
        </div>
      </details>`
      )
      .join("");

  const details = [...$("#shopping").querySelectorAll("details.shop-group")];
  const toggleAll = $("#toggle-all");
  const syncToggleAll = () => (toggleAll.textContent = details.every((d) => d.open) ? "모두 접기" : "모두 펼치기");
  const saveOpen = () => {
    localStorage.setItem(OPEN_KEY, JSON.stringify(details.filter((d) => d.open).map((d) => d.dataset.cat)));
    syncToggleAll();
  };
  details.forEach((d) => d.addEventListener("toggle", saveOpen));
  toggleAll.addEventListener("click", () => {
    const open = !details.every((d) => d.open);
    details.forEach((d) => (d.open = open));
    saveOpen();
  });
  syncToggleAll();

  $("#shopping").querySelectorAll("input[type=checkbox]").forEach((cb) =>
    cb.addEventListener("change", () => {
      cb.closest(".shop-item").classList.toggle("done", cb.checked);
      cb.checked ? checked.add(cb.dataset.key) : checked.delete(cb.dataset.key);
      localStorage.setItem(CHECK_KEY, JSON.stringify([...checked]));
      // 접힌 상태에서도 진행 상황이 보이도록 머리글 개수 갱신
      const det = cb.closest("details");
      const g = groups.find((x) => x.category === det.dataset.cat);
      const count = det.querySelector(".count");
      count.textContent = summaryText(g);
      count.classList.toggle("complete", g.items.every((it) => checked.has(keyOf(g, it))));
    })
  );
}

// ---------- 생성 / 교체 ----------
async function requestPlan(extra) {
  const res = await fetch("/api/plan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ profile: loadProfile(), ...extra }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "요청 실패");
  localStorage.setItem(PLAN_KEY, JSON.stringify(data));
  renderPlan(data);
  $("#status").textContent = data.weatherSource === "mock" ? "※ 날씨 서버에 연결하지 못해 샘플 날씨를 사용했어요." : "";
  return data;
}

function previousMenus() {
  const prev = JSON.parse(localStorage.getItem(PLAN_KEY) || "null");
  return prev?.days?.map((d) => d.name) ?? [];
}

async function generate() {
  const btn = $("#btn-generate");
  btn.disabled = true;
  $("#status").textContent = "날씨를 확인하고 식단을 짜는 중…";
  try {
    // 지난번 추천 메뉴는 감점해서 매번 비슷한 식단이 나오지 않게 한다.
    await requestPlan({ recentMenus: previousMenus() });
    localStorage.removeItem(CHECK_KEY);
  } catch (err) {
    $("#status").textContent = `문제가 생겼어요: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
}

async function swapDay(data, i) {
  const target = data.days[i];
  const keep = Object.fromEntries(data.days.filter((_, j) => j !== i).map((d) => [d.date, d.name]));
  $("#status").textContent = `${target.weather?.weekday ?? ""}요일 메뉴를 바꾸는 중…`;
  try {
    // 사용자가 직접 바꾸는 경우라 장보기 7개 제한은 적용하지 않는다
    await requestPlan({ keep, exclude: [target.name], swap: true });
  } catch (err) {
    $("#status").textContent = `문제가 생겼어요: ${err.message}`;
  }
}

$("#btn-generate").addEventListener("click", generate);
initProfileForm();
const saved = localStorage.getItem(PLAN_KEY);
if (saved) renderPlan(JSON.parse(saved));
