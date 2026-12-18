# -*- coding: utf-8 -*-
"""실데이터 디오라마 자료 받기 — 공공데이터포털(data.go.kr) Open API.

받은 자료는 ../data/*.json 으로 굽는다. 페이지는 이 JSON만 읽으므로 공개 페이지에 인증키가 들어가지 않는다.

키: 환경변수 REALDATA_KEYS 가 가리키는 JSON, 없으면 ~/Documents/wiki/private/api-keys.json.
    그 파일의 data_go_kr.key (Decoding 형태) 를 쓴다. 키 파일은 이 저장소에 두지 않는다.

사용:
    python -X utf8 fetch/fetch.py            # 공항 + 날씨 모두
    python -X utf8 fetch/fetch.py airport    # 인천공항 운항현황만
    python -X utf8 fetch/fetch.py weather    # 기상청 단기예보 + 에어코리아만
    python -X utf8 fetch/fetch.py --check    # API마다 1건씩 불러 상태만 찍는다

필요한 활용신청(개발계정, 자동승인):
    15095093 인천국제공항공사_여객편 운항현황(다국어)  B551177/StatusOfPassengerFlightsOdp
    15084084 기상청_단기예보 조회서비스                 1360000/VilageFcstInfoService_2.0
    15073861 한국환경공단_에어코리아_대기오염정보       B552584/ArpltnInforInqireSvc
"""
import datetime as dt
import io
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(os.path.dirname(HERE), "data")
KST = dt.timezone(dt.timedelta(hours=9))

# 날씨 디오라마에 올리는 도시: (이름, 기상청 격자 nx, ny, 에어코리아 시도명)
CITIES = [
    ("서울", 60, 127, "서울"),
    ("인천", 55, 124, "인천"),
    ("강릉", 92, 131, "강원"),
    ("대전", 67, 100, "대전"),
    ("대구", 89, 90, "대구"),
    ("광주", 58, 74, "광주"),
    ("부산", 98, 76, "부산"),
    ("제주", 52, 38, "제주"),
]


def load_key():
    path = os.environ.get("REALDATA_KEYS") or os.path.join(
        os.path.expanduser("~"), "Documents", "wiki", "private", "api-keys.json")
    with io.open(path, encoding="utf-8") as f:
        return json.load(f)["data_go_kr"]["key"]


def get_json(url, params, key):
    params = dict(params, serviceKey=key)
    full = url + "?" + urllib.parse.urlencode(params)
    last = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(full, timeout=60) as r:
                body = r.read().decode("utf-8", "replace")
            return json.loads(body)
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")
            if "SERVICE_KEY" in body or e.code == 403:
                raise SystemExit(f"인증 오류 {e.code}: {url}\n활용신청 여부를 확인하세요.\n{body[:300]}")
            last = e
        except (urllib.error.URLError, json.JSONDecodeError, TimeoutError) as e:
            last = e
        time.sleep(2 * (attempt + 1))
    raise SystemExit(f"받기 실패: {url}: {last}")


def items_of(d):
    body = d.get("response", {}).get("body", {})
    it = body.get("items") or []
    if isinstance(it, dict):
        it = it.get("item") or []
    if isinstance(it, dict):
        it = [it]
    return it


def save(name, obj):
    os.makedirs(DATA, exist_ok=True)
    path = os.path.join(DATA, name)
    tmp = path + ".tmp"
    with io.open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)
    print(f"  -> data/{name} ({os.path.getsize(path):,} bytes)")


# ---------------------------------------------------------------- 인천공항
ICN = "https://apis.data.go.kr/B551177/StatusOfPassengerFlightsOdp"
TERMINAL = {"P01": "T1", "P02": "T1 탑승동", "P03": "T2"}


def flights(key, op, kind, rows=2000):
    d = get_json(f"{ICN}/{op}", dict(type="json", numOfRows=rows, pageNo=1), key)
    out = []
    for x in items_of(d):
        if x.get("codeshare") == "Slave":  # 공동운항 편명은 같은 비행기라 뺀다
            continue
        out.append({
            "k": kind,
            "id": x.get("flightId"),
            "al": x.get("airline"),
            "ap": x.get("airport"),
            "apc": x.get("airportCode"),
            "s": x.get("scheduleDateTime"),
            "e": x.get("estimatedDateTime"),
            "g": x.get("gatenumber") or "",
            "t": TERMINAL.get(x.get("terminalId"), x.get("terminalId") or ""),
            "r": x.get("remark") or "",
        })
    return out


def fetch_airport(key):
    print("인천공항 여객편 운항현황")
    arr = flights(key, "getPassengerArrivalsOdp", "A")
    dep = flights(key, "getPassengerDeparturesOdp", "D")
    now = dt.datetime.now(KST)
    save("airport.json", {
        "src": "인천국제공항공사_여객편 운항현황(다국어), 공공데이터포털",
        "at": now.strftime("%Y-%m-%d %H:%M"),
        "flights": arr + dep,
    })
    print(f"  도착 {len(arr)}편, 출발 {len(dep)}편 (공동운항 편명 제외)")


# ---------------------------------------------------------------- 날씨
KMA = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0"
AIR = "https://apis.data.go.kr/B552584/ArpltnInforInqireSvc"


def kma_base(now, kind):
    """발표 시각. 초단기실황은 매시 정시(40분 이후 제공), 단기예보는 02·05·08·11·14·17·20·23시(10분 이후)."""
    if kind == "ncst":
        t = now - dt.timedelta(minutes=45)
        return t.strftime("%Y%m%d"), t.strftime("%H00")
    if kind == "ufcst":
        t = now - dt.timedelta(minutes=50)
        return t.strftime("%Y%m%d"), t.strftime("%H30")
    t = now - dt.timedelta(minutes=15)
    hours = [2, 5, 8, 11, 14, 17, 20, 23]
    h = max([x for x in hours if x <= t.hour], default=None)
    if h is None:
        t = t - dt.timedelta(days=1)
        h = 23
    return t.strftime("%Y%m%d"), f"{h:02d}00"


def kma(key, op, kind, nx, ny, now, rows):
    bd, bt = kma_base(now, kind)
    d = get_json(f"{KMA}/{op}", dict(pageNo=1, numOfRows=rows, dataType="JSON",
                                     base_date=bd, base_time=bt, nx=nx, ny=ny), key)
    return bd + bt, items_of(d)


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def fetch_weather(key):
    print("기상청 단기예보 + 에어코리아")
    now = dt.datetime.now(KST)
    cities = []
    air_cache = {}
    for name, nx, ny, sido in CITIES:
        nb, ncst = kma(key, "getUltraSrtNcst", "ncst", nx, ny, now, 20)
        cur = {x["category"]: x["obsrValue"] for x in ncst}
        ub, ufc = kma(key, "getUltraSrtFcst", "ufcst", nx, ny, now, 60)
        first = {}
        for x in ufc:  # 초단기예보 첫 시각의 하늘상태·낙뢰
            first.setdefault(x["category"], (x["fcstDate"] + x["fcstTime"], x["fcstValue"]))
        fb, fc = kma(key, "getVilageFcst", "vfcst", nx, ny, now, 1000)
        hours = {}
        for x in fc:
            k = x["fcstDate"] + x["fcstTime"]
            hours.setdefault(k, {})[x["category"]] = x["fcstValue"]
        fc_list = []
        for k in sorted(hours)[:48]:
            h = hours[k]
            fc_list.append({
                "t": k, "tmp": num(h.get("TMP")), "sky": h.get("SKY"), "pty": h.get("PTY"),
                "pop": num(h.get("POP")), "pcp": h.get("PCP"), "sno": h.get("SNO"),
                "reh": num(h.get("REH")), "wsd": num(h.get("WSD")), "vec": num(h.get("VEC")),
            })
        if sido not in air_cache:
            d = get_json(f"{AIR}/getCtprvnRltmMesureDnsty",
                         dict(returnType="json", numOfRows=200, pageNo=1, sidoName=sido, ver="1.0"), key)
            air_cache[sido] = items_of(d)
        st = air_cache[sido]
        pm10 = [num(x.get("pm10Value")) for x in st]
        pm25 = [num(x.get("pm25Value")) for x in st]
        pm10 = [v for v in pm10 if v is not None]
        pm25 = [v for v in pm25 if v is not None]
        cities.append({
            "name": name, "nx": nx, "ny": ny,
            "now": {
                "base": nb,
                "t1h": num(cur.get("T1H")), "rn1": num(cur.get("RN1")), "pty": cur.get("PTY"),
                "reh": num(cur.get("REH")), "wsd": num(cur.get("WSD")), "vec": num(cur.get("VEC")),
                "sky": first.get("SKY", (None, None))[1], "lgt": first.get("LGT", (None, None))[1],
            },
            "air": {
                "sido": sido, "stations": len(st),
                "time": (st[0].get("dataTime") if st else None),
                "pm10": round(sum(pm10) / len(pm10)) if pm10 else None,
                "pm25": round(sum(pm25) / len(pm25)) if pm25 else None,
            },
            "fcst_base": fb,
            "fcst": fc_list,
        })
        print(f"  {name}: {cur.get('T1H')}℃ 하늘 {first.get('SKY', (0, '?'))[1]} 강수형태 {cur.get('PTY')} "
              f"PM10 {cities[-1]['air']['pm10']} PM2.5 {cities[-1]['air']['pm25']}")
    save("weather.json", {
        "src": "기상청_단기예보 조회서비스, 한국환경공단_에어코리아_대기오염정보, 공공데이터포털",
        "at": now.strftime("%Y-%m-%d %H:%M"),
        "cities": cities,
    })


def check(key):
    now = dt.datetime.now(KST)
    tests = [
        ("인천공항 도착", lambda: items_of(get_json(f"{ICN}/getPassengerArrivalsOdp", dict(type="json", numOfRows=1, pageNo=1), key))),
        ("기상청 초단기실황", lambda: kma(key, "getUltraSrtNcst", "ncst", 60, 127, now, 1)[1]),
        ("에어코리아 시도별", lambda: items_of(get_json(f"{AIR}/getCtprvnRltmMesureDnsty", dict(returnType="json", numOfRows=1, pageNo=1, sidoName="서울", ver="1.0"), key))),
    ]
    for name, fn in tests:
        try:
            print(f"== {name}: 정상 {len(fn())}건")
        except SystemExit as e:
            print(f"== {name}: 실패 {str(e)[:120]}")


def main(argv):
    key = load_key()
    if "--check" in argv:
        return check(key)
    what = [a for a in argv if not a.startswith("-")] or ["airport", "weather"]
    if "airport" in what:
        fetch_airport(key)
    if "weather" in what:
        fetch_weather(key)


if __name__ == "__main__":
    main(sys.argv[1:])
