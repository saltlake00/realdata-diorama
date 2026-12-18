# fetch — 자료 받기

키는 저장소에 두지 않는다. `REALDATA_KEYS` 환경변수가 가리키는 JSON, 없으면 `~/Documents/wiki/private/api-keys.json`의 `data_go_kr.key`(Decoding 형태)를 읽는다. 모두 공공데이터포털 개발계정(자동승인, 하루 10,000건)이다.

| 스크립트 | 결과 | 커밋 |
|---|---|---|
| `fetch.py` | `data/airport.json`, `data/weather.json` | 한다 |
| `port_fetch.py` | `fetch/port-out/` (부산 신항 원본) | 안 한다 |
| `incheon_fetch.py` | `fetch/incheon-out/icn-raw.json` (인천신항 원본) | 안 한다 |
| `incheon_prep.py` | `src/incheon.json` (지도 + 실데이터, 키 없음) | 한다 |

## 인천신항 (인천항만공사)

베이스 `https://apis.data.go.kr/B551504`. 공통 파라미터 `serviceKey`, `pageNo`, `numOfRows`(1000으로 받는다). 응답은 XML(`response/body/items/item`, `totalCount`). 터미널 코드: IT001 선광신컨테이너터미널(SNCT), IT004 한진인천컨테이너터미널(HJIT), IT002 E1, IT003 ICT, IT006 국제여객부두.

15157724 인천항 컨테이너 정보 조회 — `ipaTrmnlIntegratInfo`

| 오퍼레이션 | 파라미터 | 쓰는 값 |
|---|---|---|
| `getSinVescallinfo` 선석배정 | `termCd`, `scheEtbDtForm`, `scheEtbDtTo` (YYYYMMDD, 접안예정 기간) | `berthNo`, `shipCd`(코드-항차-연도), `scheEtbDt`·`scheAtbDt`·`scheEtdDt`·`scheClosingDt`(`YYYY-MM-DD HH:MM`) |
| `getSinShipWorkInfo` 본선작업 | `termCd`, `berthNo`, `endRow`, `skipRow` | 안 씀 (V2 쪽 사용) |
| `getSinGateInfo` 반출입예정 | `estDtFrom`, `estDtTo`, `cntrNo`, `termCd` | 안 씀 |
| `getSinShipWorkInfoYear` 연간 본선작업 | `termCd`, `berthNo`, `searchYear`, `endRow`, `skipRow` | 안 씀 |

15157637 아이컨홈페이지 터미널 정보 조회 — `ipaSingleTerminalInfoV2`

| 오퍼레이션 | 파라미터 | 쓰는 값 |
|---|---|---|
| `getSinTermInfoV2` 터미널 목록 | 없음 | `termCd`, `termNm` |
| `getSinShipWorkInfoV2` 본선작업 현황 | `searchStartDt`(YYYYMM), `searchTermCd` | 크레인별 행: `workQcNo`, `berthNo`, `shipCd`, `callNo`, `shipNm`, `stvBeginDt`·`stvEndDt`·`stvPlanEndDt`(`hh:mm:ss.000 AM MM/DD/YYYY`), `disActVan`·`lodActVan`·`disPlanVan`·`lodPlanVan` |
| `getSinLoadDischV2` 양적하 작업 | `searchDtFrom`, `searchDtTo`(YYYYMMDD, 최대 7일), `searchTermCd`, `searchCntnrNo`(선택) | 컨테이너별: `cntrNo`, `shipCd`, `shipNm`, `workQcNo`, `szCd`, `typeCd`, `operCd`, `stvBeginDt`·`stvEndDt` |
| `getSinGateV2` 반출입 예정 | `searchDt`(YYYYMMDD), `searchTermCd` | `cntrNo`, `ioCd`(I 반입·O 반출), `estDt`, `shipNm`, `szCd`, `pod` |
| `getSinTermTrafficV2` 혼잡도 | `searchDtFrom`, `searchDtTo`(최대 7일) | 터미널별 1분 간격: `turnInTime`·`turnOutTime`(분), `waitCnt`, `yardInCnt`·`yardOutCnt`, `trafficStatus` |
| `getSinVescallV2` 선석배정 | `searchDt`, `searchTermCd` | 빈 값만 온다. 위 `getSinVescallinfo`를 쓴다 |
| `getSinOperCodeV2`, `getArvlSchdInfoV2`, `getCodecoInfoV2`, `getTrmnlNtcInfoV2` | 선사코드·도착예정·반출입 결과·공지 | 안 씀 |

- 양적하(`getSinLoadDischV2`)에는 양하·적하 구분이 없다. 같은 번호가 반출입 예정(`getSinGateV2`)에 `O`로 있으면 수입(양하), `I`로 있으면 수출(적하)로 본다. 배 이름이 다르거나 시각 순서가 맞지 않으면(수입인데 게이트가 작업 전, 수출인데 작업 뒤) 다른 항차의 반출입으로 보고 「구분 없음」으로 둔다. 짝을 많이 맞추려고 반출입 예정은 사흘 전~다음날 닷새치를 받는다.
- `src/incheon.json`의 `real.cn`은 양적하 자료의 컨테이너 전부(번호·배 방문당 한 행)다. 장면 시간대(전날 16시~다음날 8시)에 선석에 있는 배면 방문 번호, 아니면 `real.ships`의 음수 번호를 단다. 페이지의 번호 검색·목록이 이것을 쓴다.
- 날짜: `python fetch/incheon_fetch.py [YYYYMMDD]`(없으면 오늘, 한국 시각). 원본에 `day`·`fetched`가 들어가고 `incheon_prep.py`가 그 날 00:00 기준 시간(소수)으로 바꾼다. 페이지는 열 때의 한국 시각으로 시작하고, 자료 날짜가 오늘이 아니면 같은 시각을 보여 준다.
- 한 번 받는 데 30초쯤, 호출 70번쯤 걸린다(개발계정 하루 10,000건).
- 지도: `overturemaps download --bbox=126.585,37.318,126.668,37.388 -f geojson --type=<종류> -o fetch/incheon-out/map/<종류>.geojson` (land, land_use, building, segment, infrastructure, water). `incheon_prep.py`는 shapely가 필요하다(`ICN_MAP` 환경변수로 지도 폴더를 바꿀 수 있다).
