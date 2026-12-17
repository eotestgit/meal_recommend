// 날씨 조회. 뼈대 단계에서는 키가 필요 없는 Open-Meteo 사용.
// TODO: 기상청 단기예보 API(공공데이터포털)로 교체 가능하도록 getForecast 인터페이스만 유지.

const SEOUL = { lat: 37.5665, lon: 126.978 };

export function describeCode(code) {
  if ([0, 1].includes(code)) return { label: "맑음", icon: "☀️", kind: "clear" };
  if ([2, 3].includes(code)) return { label: "흐림", icon: "☁️", kind: "cloudy" };
  if ([45, 48].includes(code)) return { label: "안개", icon: "🌫️", kind: "cloudy" };
  if (code >= 51 && code <= 67) return { label: "비", icon: "🌧️", kind: "rain" };
  if (code >= 71 && code <= 77) return { label: "눈", icon: "❄️", kind: "snow" };
  if (code >= 80 && code <= 82) return { label: "소나기", icon: "🌦️", kind: "rain" };
  if (code >= 85 && code <= 86) return { label: "눈", icon: "❄️", kind: "snow" };
  if (code >= 95) return { label: "뇌우", icon: "⛈️", kind: "rain" };
  return { label: "흐림", icon: "☁️", kind: "cloudy" };
}

/** 오늘부터 시작하는 평일 5일의 예보를 반환 */
export async function getForecast({ lat = SEOUL.lat, lon = SEOUL.lon } = {}) {
  const url =
    "https://api.open-meteo.com/v1/forecast" +
    `?latitude=${lat}&longitude=${lon}` +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
    "&timezone=Asia%2FSeoul&forecast_days=10";

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`weather ${res.status}`);
    const d = (await res.json()).daily;
    const days = d.time.map((date, i) => ({
      date,
      weekday: weekdayOf(date),
      tempMax: Math.round(d.temperature_2m_max[i]),
      tempMin: Math.round(d.temperature_2m_min[i]),
      rainChance: d.precipitation_probability_max[i] ?? 0,
      ...describeCode(d.weather_code[i]),
    }));
    return { source: "open-meteo", days: pickWeekdays(days, 5) };
  } catch (err) {
    console.warn("[weather] 실패, 샘플 날씨 사용:", err.message);
    return { source: "mock", days: pickWeekdays(mockDays(), 5) };
  }
}

function weekdayOf(date) {
  // 'YYYY-MM-DD'는 UTC 기준으로 해석해도 요일이 어긋나지 않는다.
  return "일월화수목금토"[new Date(date + "T00:00:00Z").getUTCDay()];
}

function pickWeekdays(days, n) {
  const wk = days.filter((x) => {
    const w = new Date(x.date + "T00:00:00Z").getUTCDay();
    return w >= 1 && w <= 5;
  });
  return wk.slice(0, n);
}

function mockDays() {
  const kinds = [
    { code: 0, max: 8, min: -1, rain: 0 },
    { code: 61, max: 6, min: 2, rain: 80 },
    { code: 3, max: 4, min: -3, rain: 10 },
    { code: 71, max: 0, min: -6, rain: 60 },
    { code: 1, max: 10, min: 1, rain: 0 },
  ];
  const out = [];
  const start = new Date();
  for (let i = 0; i < 14; i++) {
    const dt = new Date(start.getTime() + i * 86400000);
    const k = kinds[i % kinds.length];
    const date = dt.toISOString().slice(0, 10);
    out.push({
      date,
      weekday: weekdayOf(date),
      tempMax: k.max,
      tempMin: k.min,
      rainChance: k.rain,
      ...describeCode(k.code),
    });
  }
  return out;
}
