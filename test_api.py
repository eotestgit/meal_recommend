"""식품안전나라 API 연결 테스트. 키 값은 출력하지 않는다."""
import json
import os
import urllib.request

BASE = "http://openapi.foodsafetykorea.go.kr/api"


def load_env(path=".env"):
    if not os.path.exists(path):
        print(f"[오류] {path} 파일이 없습니다.")
        return
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def test(key_name, service_id):
    key = os.getenv(key_name)
    if not key:
        print(f"[{service_id}] {key_name} 값이 없습니다.")
        return
    url = f"{BASE}/{key}/{service_id}/json/1/3"
    try:
        with urllib.request.urlopen(url, timeout=10) as r:
            body = json.loads(r.read().decode("utf-8"))[service_id]
    except Exception as e:
        print(f"[{service_id}] 호출 실패: {type(e).__name__}")
        return
    result = body.get("RESULT", {})
    print(f"[{service_id}] {result.get('CODE')} {result.get('MSG')} / 전체 {body.get('total_count')}건")
    rows = body.get("row", [])
    if rows:
        print("  필드:", ", ".join(rows[0].keys()))
        print("  첫 항목:", rows[0].get("RCP_NM") or rows[0])


load_env()
test("FOODSAFETY_RECIPE_KEY", "COOKRCP01")
test("FOODSAFETY_HEALTH_KEY", "I0760")
