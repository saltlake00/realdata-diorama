# -*- coding: utf-8 -*-
"""부산항 항만 자료 받기 — 해양수산부 Port-MIS Open API(공공데이터포털).

키는 위키 private/api-keys.json 의 data_go_kr.key 에서 읽는다(Decoding 형태).
결과는 tools/port-twin/out/ 에 JSON 으로 쓴다(커밋 제외).

사용:
    python -X utf8 tools/port-twin/fetch.py               # 어제~오늘 입출항 + 컨테이너 표본 + 지난달 실적
    python -X utf8 tools/port-twin/fetch.py --days 3 --ships 8 --pages 2
    python -X utf8 tools/port-twin/fetch.py --check       # API마다 1건씩만 불러 상태표만 찍는다

응답은 dataType 을 줘도 XML 로 온다. 아래 xml_to_obj 로 dict 로 바꾼다.
"""
import argparse
import datetime as dt
import io
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
# 키 파일은 저장소 밖에 둔다. REALDATA_KEYS 환경변수, 없으면 ~/Documents/wiki/private/api-keys.json
KEYS = os.environ.get("REALDATA_KEYS") or os.path.join(os.path.expanduser("~"), "Documents", "wiki", "private", "api-keys.json")
OUT = os.path.join(HERE, "port-out")  # 원본 응답. 커밋하지 않는다(.gitignore)

BASE = "https://apis.data.go.kr/1192000"
API = {
    # 이름: (경로, 데이터ID)
    "선박운항정보(입출항)": ("VsslEtrynd5/Info5", "15006353"),
    "항만별 선박입출항실적": ("SsopVsslEtryndHarbor2/YM", "15059059"),
    "외항화물컨테이너정보": ("CargFrghtContnOut/ContnInfo", "15131742"),
    # 선석 관련 후보. 둘 다 활용신청이 따로 필요하다.
    "항만시설사용정보": ("CargHarborUse2/Info", "3056955"),
    "항만시설 및 하역능력정보": ("FaclManpFclty2/Info", "3082243"),
}
BUSAN = "020"  # 청코드(prtAgCd) — 부산. 응답의 prtAgNm 으로 확인했다.
# 신항 선석은 계선장소코드(laidupFcltyCd)가 MS 로 시작한다: MSN(1·2부두) MS3~MS7 MSL(다목적).
# 이름(laidupFcltyNm)은 「신항 2부두 2선석」 꼴. 북항은 MBR(감만) MBS(신선대) MB7 등.
NEWPORT_PREFIX = "MS"

AUTH_ERRORS = ("SERVICE_KEY_IS_NOT_REGISTERED", "SERVICE_ACCESS_DENIED", "PERMISSION_DENIED")


def load_key():
    with io.open(KEYS, encoding="utf-8") as f:
        return json.load(f)["data_go_kr"]["key"]


def xml_to_obj(el):
    kids = list(el)
    if not kids:
        return (el.text or "").strip()
    out = {}
    for c in kids:
        v = xml_to_obj(c)
        if c.tag in ("item", "detail") or c.tag in out:
            out.setdefault(c.tag, [])
            if not isinstance(out[c.tag], list):
                out[c.tag] = [out[c.tag]]
            out[c.tag].append(v)
        else:
            out[c.tag] = v
    return out


def call(key, path, **params):
    """(http상태, resultCode, resultMsg, items 목록, totalCount) 를 돌려준다."""
    params["serviceKey"] = key
    url = f"{BASE}/{path}?" + urllib.parse.urlencode(params)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=40) as r:
                status, body = r.status, r.read().decode("utf-8", "replace")
            break
        except urllib.error.HTTPError as e:
            status, body = e.code, e.read().decode("utf-8", "replace")
            break
        except Exception as e:  # 연결 오류는 두 번 더 본다
            status, body = "ERR", str(e)
            time.sleep(2 * (attempt + 1))
    body = body.replace(key, "KEY")
    try:
        root = ET.fromstring(body)
    except ET.ParseError:
        msg = body[:200]
        return status, "?", msg, [], 0
    obj = xml_to_obj(root)
    if not isinstance(obj, dict):
        return status, "?", str(obj)[:200], [], 0
    hdr = obj.get("header") or obj.get("cmmMsgHeader") or {}
    code = hdr.get("resultCode") or hdr.get("returnReasonCode") or "?"
    msg = hdr.get("resultMsg") or hdr.get("errMsg") or hdr.get("returnAuthMsg") or ""
    bodyo = obj.get("body") or {}
    items = (bodyo.get("items") or {}) if isinstance(bodyo, dict) else {}
    items = items.get("item", []) if isinstance(items, dict) else []
    total = int((bodyo.get("totalCount") or 0) if isinstance(bodyo, dict) else 0)
    return status, code, msg, items, total


def call_all(key, path, rows=100, max_pages=50, **params):
    got, last = [], None
    for page in range(1, max_pages + 1):
        last = call(key, path, numOfRows=rows, pageNo=page, **params)
        st, code, msg, items, total = last
        if code != "00":
            break
        got += items
        if len(got) >= total or not items:
            break
        time.sleep(0.2)
    return last, got


def verdict(code, msg):
    if code == "00":
        return "성공"
    if code in ("20", "30") or any(a in msg for a in AUTH_ERRORS):
        return "활용신청 필요(또는 승인 대기)"
    return "실패"


def save(name, data):
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, name)
    with io.open(p, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    return p


def details(item):
    d = item.get("details", {})
    return [x for x in (d.get("detail", []) if isinstance(d, dict) else []) if isinstance(x, dict)]


def berths(item):
    return sorted({d.get("laidupFcltyNm", "") for d in details(item)} - {""})


def is_newport(item):
    return any(d.get("laidupFcltyCd", "").startswith(NEWPORT_PREFIX) for d in details(item))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=2, help="오늘부터 거슬러 몇 날의 입출항을 받나")
    ap.add_argument("--ships", type=int, default=5, help="컨테이너 표본을 받을 신항 컨테이너선 수")
    ap.add_argument("--pages", type=int, default=2, help="선박마다 컨테이너 목록 몇 쪽(쪽당 50건)")
    ap.add_argument("--ym", default=None, help="월별 실적 연월 YYYYMM (기본: 지난달)")
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    key = load_key()
    today = dt.date.today()
    sde = (today - dt.timedelta(days=a.days - 1)).strftime("%Y%m%d")
    ede = today.strftime("%Y%m%d")
    ym = a.ym or (today.replace(day=1) - dt.timedelta(days=1)).strftime("%Y%m")
    table = []

    # a. 입출항 목록
    path = API["선박운항정보(입출항)"][0]
    if a.check:
        (st, code, msg, items, total) = call(key, path, prtAgCd=BUSAN, sde=sde, ede=ede, numOfRows=1, pageNo=1)
        vessels = items
    else:
        (st, code, msg, _, total), vessels = call_all(key, path, prtAgCd=BUSAN, sde=sde, ede=ede)
        if vessels:
            print("저장:", save(f"busan_vessels_{sde}_{ede}.json", vessels), len(vessels), "척(입항건)")
    table.append(("선박운항정보(입출항)", st, code, msg, total))

    # b. 월별 실적
    path = API["항만별 선박입출항실적"][0]
    (st, code, msg, _, total), rows = call_all(key, path, sym=ym, eym=ym)
    table.append(("항만별 선박입출항실적", st, code, msg, total))
    busan = [r for r in rows if "부산" in str(r.get("prtAgNm", ""))]
    if busan and not a.check:
        print("저장:", save(f"busan_monthly_{ym}.json", busan), len(busan), "행 (전체", len(rows), "행 중 부산)")

    # c. 컨테이너 — 신항 컨테이너선 표본
    path = API["외항화물컨테이너정보"][0]
    boxes = [v for v in vessels if "컨테이너" in str(v.get("vsslKndNm", ""))]
    newport = [v for v in boxes if is_newport(v)]
    pick = (newport or boxes)[: (1 if a.check else a.ships)]
    if not pick:
        pick = [{"etryptYear": "2026", "etryptCo": "001", "clsgn": "D7AA", "vsslNm": "(시험용 고정값)"}]
    sample, last = [], None
    for v in pick:
        q = dict(prtAgCd=BUSAN, etryptYear=v["etryptYear"], etryptCo=v["etryptCo"], clsgn=v["clsgn"])
        last, got = call_all(key, path, rows=50, max_pages=1 if a.check else a.pages, **q)
        sample.append({"vessel": {k: v.get(k) for k in ("clsgn", "vsslNm", "etryptYear", "etryptCo", "vsslNltyNm")},
                       "berths": berths(v), "totalCount": last[4], "containers": got})
        time.sleep(0.2)
    st, code, msg, _, total = last
    table.append(("외항화물컨테이너정보", st, code, msg, sum(s["totalCount"] for s in sample)))
    if not a.check and any(s["containers"] for s in sample):
        print("저장:", save(f"busan_containers_{ede}.json", sample), len(sample), "척,",
              sum(len(s["containers"]) for s in sample), "개 컨테이너 행")

    # d. 선석 관련 후보 — 위 컨테이너선 첫 척으로 1건씩 시험
    v = pick[0]
    q = dict(prtAgCd=BUSAN, etryptYear=v["etryptYear"], etryptCo=v["etryptCo"], clsgn=v["clsgn"], numOfRows=10, pageNo=1)
    st, code, msg, items, total = call(key, API["항만시설사용정보"][0], **q)
    table.append(("항만시설사용정보", st, code, msg, total))
    st, code, msg, items2, total = call(key, API["항만시설 및 하역능력정보"][0], prtAgCd=BUSAN, fcltyCd="MSN", numOfRows=50, pageNo=1)
    table.append(("항만시설 및 하역능력정보", st, code, msg, total))
    if not a.check and (items or items2):
        print("저장:", save(f"busan_berth_probe_{ede}.json", {"facility_use": items, "facility_MSN": items2}))

    print()
    print("| API | HTTP | resultCode | resultMsg | 판정 | totalCount |")
    print("|---|---|---|---|---|---|")
    for name, st, code, msg, total in table:
        print(f"| {name} ({API[name][1]}) | {st} | {code} | {msg} | {verdict(code, msg)} | {total} |")
    if not a.check:
        print(f"\n신항 컨테이너선 {len(newport)}척 / 컨테이너선 {len(boxes)}척 / 전체 {len(vessels)}건")


if __name__ == "__main__":
    main()
