import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getForecast } from "./lib/weather.js";
import { generatePlan } from "./lib/planner.js";
import { buildShoppingList } from "./lib/shopping.js";
import { MENUS, MENU_SOURCE } from "./lib/menus.js";

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
const PORT = Number(process.env.PORT) || 3000;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": TYPES[".json"] });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 100_000) throw new Error("요청이 너무 큽니다");
  }
  return raw ? JSON.parse(raw) : {};
}

async function serveStatic(req, res) {
  const url = new URL(req.url, "http://localhost");
  const rel = url.pathname === "/" ? "/index.html" : url.pathname;
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403).end("forbidden");
    return;
  }
  try {
    const data = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404).end("not found");
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, "http://localhost");

    if (req.method === "GET" && pathname === "/api/weather") {
      return sendJson(res, 200, await getForecast());
    }

    if (req.method === "POST" && pathname === "/api/plan") {
      const { profile = {}, recentMenus = [], keep = {}, exclude = [], swap = false } = await readBody(req);
      const forecast = await getForecast();
      const plan = generatePlan({ forecast, profile, recentMenus, keep, exclude, swap: swap === true });
      return sendJson(res, 200, {
        ...plan,
        menuSource: MENU_SOURCE,
        weatherSource: forecast.source,
        shopping: buildShoppingList(plan.days),
      });
    }

    if (req.method === "GET") return serveStatic(req, res);
    res.writeHead(405).end();
  } catch (err) {
    console.error(err);
    sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`meal-recommend: http://localhost:${PORT} (규칙 기반 추천, AI 호출 없음)`);
  console.log(`레시피: ${MENU_SOURCE} · ${MENUS.length}개`);
});
