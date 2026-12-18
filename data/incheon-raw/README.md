# 인천신항 원본 (2026-12-18)

`fetch/incheon_fetch.py`가 받은 인천항만공사 API 응답을 JSON으로 묶은 것이다. 인증키는 들어 있지 않다(응답에 키가 없음을 확인함).

- `icn-raw-1731.json`: 17:31 받은 것. vescall 116, shipwork 347, loaddisch 25,582, gate 7,723, traffic 3,513행.
- `icn-raw-1747.json`: 17:47에 다시 받은 것. loaddisch 25,684, gate 7,796, traffic 3,555행.
- `icn-raw-2151.json.gz`: 집 PC에서 21:51에 받은 것(gzip, 풀면 35 MB). 지금 페이지는 이 파일로 구웠다. 반출입 예정은 12-15~12-19 닷새치라 34,623행이다.
- `map/`: Overture Maps에서 받은 geojson(bbox 126.585,37.318,126.668,37.388). © OpenStreetMap 기여자(ODbL), Overture Maps.

다시 굽기: `fetch/incheon-out/icn-raw.json`에 원본을 복사(.gz는 풀어서)하고 `ICN_MAP=data/incheon-raw/map python fetch/incheon_prep.py src/incheon.json`(shapely 필요). 키 이름과 필드는 `fetch/README.md`.
