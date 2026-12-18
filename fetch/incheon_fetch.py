# 인천신항 실데이터 받기: 인천항만공사 API 2종 -> fetch/incheon-out/icn-raw.json (커밋하지 않음)
# 키: REALDATA_KEYS 환경변수가 가리키는 JSON, 없으면 ~/Documents/wiki/private/api-keys.json 의 data_go_kr.key
# 쓰는 API(공공데이터포털 개발계정, 자동승인): 15157724 인천항 컨테이너 정보 조회(선석배정 getSinVescallinfo),
#   15157637 아이컨홈페이지 터미널 정보 조회 V2(본선작업·반출입 예정·혼잡도·양적하·터미널정보)
# 날짜는 맨 아래 DAY에서 바꾼다. 터미널은 인천신항 IT001(SNCT)·IT004(HJIT).
import json,sys,os,urllib.request,urllib.parse,xml.etree.ElementTree as ET
KF=os.environ.get('REALDATA_KEYS') or os.path.expanduser('~/Documents/wiki/private/api-keys.json')
K=json.load(open(KF,encoding='utf-8'))['data_go_kr']; K=K['key'] if isinstance(K,dict) else K
def get(base,op,**p):
    q={'serviceKey':K,'pageNo':1,'numOfRows':p.pop('n',100)}; q.update(p)
    u=f'https://apis.data.go.kr/B551504/{base}/{op}?'+urllib.parse.urlencode(q)
    try: return urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=30).read().decode('utf-8','replace')
    except Exception as e: return 'ERR '+str(e)
def items(base,op,**p):
    out=[];pg=1
    while True:
        t=get(base,op,n=1000,pageNo=pg,**p)
        if t.startswith('ERR'): print(op,t[:200]);break
        r=ET.fromstring(t); its=[{c.tag:(c.text or '').strip() for c in it} for it in r.iter('item')]
        out+=its; tot=int(r.findtext('.//totalCount') or 0)
        if len(out)>=tot or not its: break
        pg+=1
    return out
D='20261218'
res={'fetched':'2026-12-18'}
res['terms']=items('ipaSingleTerminalInfoV2','getSinTermInfoV2')
T=['IT001','IT004']
res['vescall']=sum([items('ipaTrmnlIntegratInfo','getSinVescallinfo',termCd=t,scheEtbDtForm='20261211',scheEtbDtTo='20261225') for t in T],[])
res['shipwork']=sum([items('ipaSingleTerminalInfoV2','getSinShipWorkInfoV2',searchStartDt='202612',searchTermCd=t) for t in T],[])
res['gate']=sum([items('ipaSingleTerminalInfoV2','getSinGateV2',searchDt=D,searchTermCd=t) for t in T],[])
res['traffic']=items('ipaSingleTerminalInfoV2','getSinTermTrafficV2',searchDtFrom=D,searchDtTo=D)
res['loaddisch']=sum([items('ipaSingleTerminalInfoV2','getSinLoadDischV2',searchDtFrom='20261216',searchDtTo=D,searchTermCd=t) for t in T],[])
os.makedirs(os.path.join(os.path.dirname(__file__),'incheon-out'),exist_ok=True)
json.dump(res,open(os.path.join(os.path.dirname(__file__),'incheon-out','icn-raw.json'),'w',encoding='utf-8'),ensure_ascii=False)
for k,v in res.items():
    if isinstance(v,list): print(k,len(v), sorted(v[0].keys()) if v else '')
