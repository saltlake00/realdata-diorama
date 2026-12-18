# 실데이터 디오라마

공공데이터포털(data.go.kr) Open API로 받은 실제 자료를 three.js 미니어처에 올린 모형 모음입니다. GitHub Pages로 바로 봅니다: https://saltlake00.github.io/realdata-diorama/

| 폴더 | 모형 | 자료 |
|---|---|---|
| `airport/` | 인천공항 운항 디오라마. 오늘 도착·출발 편이 변경(예상) 시각에 활주로에 내려앉고 떠오른다 | 인천국제공항공사_여객편 운항현황(다국어) |
| `weather/` | 오늘 날씨 디오라마. 8개 도시의 지금 날씨와 이틀 예보로 구름·비·눈·바람·미세먼지 안개를 바꾼다 | 기상청_단기예보 조회서비스, 한국환경공단_에어코리아_대기오염정보 |
| `sinhang/` | 부산항 신항 디지털 트윈. 입출항 신고대로 배가 선석에 붙고 실제 컨테이너 번호를 따라간다 | 해양수산부_선박운항정보·외항화물컨테이너정보·항만시설 및 하역능력정보, Overture Maps, AWS Terrain Tiles |
| `incheon/` | 인천신항 실데이터 트윈. 선석 배정·안벽크레인별 본선 작업 실적·양적하 컨테이너 번호·반출입 예정 시각대로 움직인다 | 인천항만공사_인천항 컨테이너 정보 조회 서비스, 인천항만공사_아이컨홈페이지 터미널 정보 조회 서비스, Overture Maps |
| `busanjin/` | 부산진역 컨테이너 야드. 공개된 컨테이너 2,907개를 블록·베이·열·단대로 쌓고 철도 직반출입 실적을 보여 준다. 빌드본은 blog-assets `play/diorama/busanjin/`에서 가져온다 | 한국철도공사_부산진CY운영 파일데이터 4종, Overture Maps, OpenStreetMap |

## 구조

- 페이지는 `data/*.json`만 읽는다. 인증키는 저장소와 페이지 어디에도 없다.
- `lib/kit.js`: 디오라마 키트(시간대 조명, 정적 메시 합치기, 틸트시프트). `airport`·`weather`가 같이 쓴다.
- `src/incheon.json`·`incheon.js`: 인천신항 트윈 원본. `node src/build.js incheon`으로 굽는다. 자료는 `fetch/incheon_fetch.py`로 받고, `fetch/incheon_prep.py`가 Overture 지도(`overturemaps` CLI로 받은 geojson)와 합쳐 `src/incheon.json`을 만든다.
- `src/`: 신항 트윈 원본. `node src/build.js sinhang`이 `sinhang/index.html` 한 파일로 굽는다(지도·실데이터는 `src/sinhang.json`).
- `fetch/`: 자료 받기 스크립트. 노트북(공공데이터포털 접속이 되는 곳)에서 돌린다.

## 자료 새로 받기

키는 저장소 밖 JSON에서 읽는다. `REALDATA_KEYS` 환경변수가 가리키는 파일, 없으면 `~/Documents/wiki/private/api-keys.json`의 `data_go_kr.key`(Decoding 형태).

```powershell
python -X utf8 fetch/fetch.py --check   # API마다 1건씩, 활용신청 확인
python -X utf8 fetch/fetch.py           # data/airport.json, data/weather.json 갱신
python -X utf8 fetch/port_fetch.py      # 부산항 입출항·컨테이너 원본(fetch/port-out/, 커밋 안 함)
```

- `fetch/update.ps1`은 받기 → `data/` 변경분만 커밋 → 푸시를 한 번에 한다. 작업 스케줄러에 걸면 Pages 자료가 주기적으로 바뀐다.
- 신항 트윈의 실데이터를 바꾸려면 `port_fetch.py` 결과를 줄여 `src/sinhang-real.json`에 넣고 `src/sinhang.json`의 `real` 키에 합친 뒤 다시 빌드한다(줄이는 규칙은 `src/` 위 주석과 위키 `tools/port-twin/README.md`).
- 인천신항 트윈: `python -X utf8 fetch/incheon_fetch.py`(원본은 `fetch/incheon-out/`, 커밋 안 함) → `overturemaps` CLI로 지도 geojson 6종을 `fetch/incheon-out/map/`에 받고 → `python fetch/incheon_prep.py src/incheon.json`(shapely가 있는 가상환경) → `node src/build.js incheon`. 선석배정은 V2의 `getSinVescallV2`가 빈 값을 주므로 `ipaTrmnlIntegratInfo/getSinVescallinfo`(접안예정 기간 조회)를 쓴다.
- 썸네일: 헤드리스 Edge로 1280x800 `img/<이름>-full.png`를 찍고 `powershell -ExecutionPolicy Bypass -File fetch/thumb.ps1 -Names <이름>`. 실행 정책 때문에 `-ExecutionPolicy Bypass`가 필요하다. 헤드리스 캡처가 파일 없이 끝나면 `--no-first-run`과 새 `--user-data-dir`로 다시 찍는다.
- 활용신청(개발계정, 모두 자동승인): 15095093 인천공항 운항현황, 15084084 기상청 단기예보, 15073861 에어코리아 대기오염정보, 15006353·15131742·3082243 해양수산부 항만 자료, 15157724·15157637 인천항만공사 터미널 자료.

## 자료 읽는 법과 줄인 것

- 공항: 공동운항(`codeshare=Slave`) 편명은 같은 비행기라 뺀다. 변경 시각이 예정보다 10시간 넘게 이르면 다음 날로 본다. 주기장은 10칸으로 줄였고 칸이 모자라면 그 편은 활주로와 유도로만 지난다. 활주로·주기장 배치는 실제 인천공항 배치가 아니다.
- 날씨: 지금 값은 초단기실황(기온·강수·습도·바람)과 초단기예보 첫 시각의 하늘상태, 예보는 단기예보 48시간. 미세먼지는 시도 측정소 평균이고 예보 시각에도 받은 시각 값을 쓴다.

© 지도 자료 OpenStreetMap 기여자(ODbL), Overture Maps. 2026년 12월 18일 Claude(Opus 5.5)와 함께 만들었다.
