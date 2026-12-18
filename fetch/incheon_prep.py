# 실행: 저장소 루트에서 python fetch/incheon_prep.py src/incheon.json (shapely 필요)
# 인천신항 장면 자료: Overture 지도 + 인천항만공사 API 받은 값 -> incheon.json (키 없음)
import json, math, sys, os, collections as C, datetime as DT
from shapely.geometry import shape, box
from shapely.ops import unary_union
W,S,E,N = 126.598, 37.322, 126.664, 37.364
LON0, LAT0 = (W+E)/2, (S+N)/2
KX = 111320*math.cos(math.radians(LAT0))/100; KZ = 111320/100
def P(lon,lat): return (round((lon-LON0)*KX,3), round(-(lat-LAT0)*KZ,3))
B = box(W,S,E,N)
# 지도: overturemaps download --bbox=126.585,37.318,126.668,37.388 -f geojson --type=<종류> -o <MAP>/<종류>.geojson (land land_use building segment infrastructure water)
MAP=os.environ.get('ICN_MAP','fetch/incheon-out/map')
F=lambda t: json.load(open(f'{MAP}/{t}.geojson',encoding='utf-8'))['features']
def rings(g, tol):
    out=[]; g=g.intersection(B).simplify(tol)
    for h in getattr(g,'geoms',[g]):
        if h.geom_type!='Polygon' or h.area<1e-8: continue
        out.append([[P(*c) for c in h.exterior.coords[:-1]]]+[[P(*c) for c in r.coords[:-1]] for r in h.interiors])
    return out
PG=('Polygon','MultiPolygon')
land = unary_union([shape(x['geometry']) for x in F('land') if x['properties'].get('class') in ('land','island','peninsula') and x['geometry']['type'] in PG])
water = unary_union([shape(x['geometry']) for x in F('water') if x['geometry']['type'] in PG])
land = land.difference(water)
wood = unary_union([shape(x['geometry']) for x in F('land') if x['properties'].get('class') in ('wood','forest','grassland','scrub','tree') and x['geometry']['type'] in PG]+
                   [shape(x['geometry']) for x in F('land_use') if x['properties'].get('class') in ('park','grass','golf_course','garden','pitch') and x['geometry']['type'] in PG])
out = {'scale_m':100, 'bbox':[W,S,E,N], 'origin':[LON0,LAT0]}
out['land'] = rings(land, 0.00003)
out['wood'] = rings(wood.intersection(land), 0.00006)
bl=[]
for x in F('building'):
    g=shape(x['geometry'])
    if g.geom_type!='Polygon' or not g.intersects(B): continue
    g=g.simplify(0.00001); a=g.area*KX*KZ*1e4
    if a<60: continue
    cl=x['properties'].get('class'); h=x['properties'].get('height') or (3*(x['properties'].get('num_floors') or 0))
    if not h: h = 55 if cl=='apartments' else (14 if a>4000 else 10 if a>800 else 6)
    bl.append({'p':[P(*c) for c in g.exterior.coords[:-1]],'h':round(h,1),'c':cl or ''})
out['bld']=bl
RW={'motorway':24,'trunk':20,'primary':18,'secondary':14,'tertiary':11,'residential':7,'unclassified':7,'service':5}
rd=[]
for x in F('segment'):
    p=x['properties']
    if p.get('subtype')!='road': continue
    w=RW.get(p.get('class'))
    if not w: continue
    g=shape(x['geometry']).intersection(B)
    for h in getattr(g,'geoms',[g]):
        if h.geom_type!='LineString' or h.is_empty: continue
        rd.append({'p':[P(*c) for c in h.simplify(0.00002).coords],'w':w})
out['road']=rd
br=[]
for x in F('infrastructure'):
    if x['properties'].get('class')!='bridge' or x['geometry']['type']!='LineString': continue
    g=shape(x['geometry']).intersection(B)
    if g.geom_type=='LineString' and g.length>0.003: br.append({'p':[P(*c) for c in g.coords]})
out['bridge']=br
# ---------- 실데이터 ----------
R=json.load(open('fetch/incheon-out/icn-raw.json',encoding='utf-8'))
D0=DT.datetime.strptime(R.get('day','20261218'),'%Y%m%d')
def H1(s):  # '2026-12-18 09:00'
    s=s.strip();
    if len(s)<16: return None
    return round((DT.datetime.strptime(s,'%Y-%m-%d %H:%M')-D0).total_seconds()/3600,3)
def H2(s):  # '08:38:00.000 AM 11/30/2026'
    s=s.strip()
    if len(s)<16: return None
    q=s.split(); return round((DT.datetime.strptime(q[0].split('.')[0]+' '+q[1]+' '+q[2],'%I:%M:%S %p %m/%d/%Y')-D0).total_seconds()/3600,3)
LO,HI=-8,32
names={}
for x in R['shipwork']: names[(x['shipCd'],x['callNo'])]=x['shipNm']
for x in R['loaddisch']: names.setdefault(tuple(x['shipCd'].split('-')[:2]),x['shipNm'])
vis=[]
for x in R['vescall']:
    a=H1(x['scheAtbDt']) ; e=H1(x['scheEtbDt']); d=H1(x['scheEtdDt'])
    arr=a if a is not None else e
    if d is None or arr is None or d<LO or arr>HI: continue
    sc,cn=x['shipCd'].split('-')[:2]
    vis.append({'term':x['termCd'],'berth':x['berthNo'],'code':sc,'call':cn,'name':names.get((sc,cn),''),'arr':arr,'atb':a is not None,'dep':d,'close':H1(x['scheClosingDt'])})
qcw=[]
for x in R['shipwork']:
    t0=H2(x['stvBeginDt']); t1=H2(x['stvEndDt']) ; tp=H2(x['stvPlanEndDt'])
    end=t1 if t1 is not None else tp
    if t0 is None: continue
    if end is None: end=t0+6
    if end<LO or t0>HI: continue
    qcw.append({'term':x['termCd'],'qc':x['workQcNo'],'berth':x['berthNo'],'code':x['shipCd'],'call':x['callNo'],'name':x['shipNm'],'t0':t0,'t1':end,'open':t1 is None,
                'dis':int(x['disActVan']),'lod':int(x['lodActVan']),'disP':int(x['disPlanVan']),'lodP':int(x['lodPlanVan'])})
# 배마다 실제 컨테이너 번호 표본·수
TN={'선광신컨테이너터미널':'IT001','한진인천컨테이너터미널':'IT004'}
box_={}
for x in R['loaddisch']:
    sc,cn=x['shipCd'].split('-')[:2]; k=f"{TN.get(x['termNm'],'')}:{sc}:{cn}"
    b=box_.setdefault(k,{'n':0,'sz':C.Counter(),'ops':C.Counter()}); b['n']+=1; b['sz'][x['szCd']]+=1; b['ops'][x['operCd']]+=1
keep={f"{v['term']}:{v['code']}:{v['call']}" for v in vis}
out_box={k:{'n':v['n'],'sz':dict(v['sz']),'ops':dict(v['ops'].most_common(3))} for k,v in box_.items() if k in keep}
# 추적: 반출입 예정(gate)과 양적하(loaddisch)에 같이 있는 번호
ld={x['cntrNo']:x for x in R['loaddisch']}
cand=[]
for g in R['gate']:
    l=ld.get(g['cntrNo'])
    if not l or g['termCd'] not in ('IT001','IT004'): continue
    sc,cn=l['shipCd'].split('-')[:2]
    b0,b1=H1(l['stvBeginDt']),H1(l['stvEndDt']); gt=H2(g['estDt'])
    v=next((v for v in vis if v['term']==g['termCd'] and v['code']==sc and v['call']==cn),None)
    if not v or b0 is None or gt is None: continue
    if b1 is None: b1=v['dep']
    if g['ioCd']=='O' and b0>=-2 and b0<14 and gt>b1 and gt<30: cand.append(('imp',g,l,v,b0,b1,gt))
    if g['ioCd']=='I' and gt>=-2 and b0>gt+1 and b1<=v['dep']+.5 and b0<22: cand.append(('exp',g,l,v,b0,b1,gt))
tr=[];seen=C.Counter()
for kind in ('imp','exp'):
    for c in sorted([c for c in cand if c[0]==kind],key=lambda c:(c[3]['name'],c[4])):
        k=(c[3]['code'],c[2]['workQcNo'])
        if seen[k]>=(2 if kind=='exp' else 1): continue
        seen[k]+=1
        _,g,l,v,b0,b1,gt=c
        tr.append({'id':g['cntrNo'],'exp':kind=='exp','term':g['termCd'],'code':v['code'],'call':v['call'],'qc':l['workQcNo'],'w0':b0,'w1':b1,'gate':gt,'sz':l['szCd'],'ty':l['typeCd'],'op':l['operCd'],'pod':g['pod'].strip()})
        if sum(1 for t in tr if t['exp']==(kind=='exp'))>=4: break
# 받은 컨테이너 전부(양적하 행). [번호, 방문 번호(장면 밖 배면 -1-ships 번호), 크레인, w0, w1, 규격, 종류, 선사, 방향(i 수입/e 수출/u 모름), 게이트 시각, 양하항]
vis=sorted(vis,key=lambda v:v['arr'])
vix={(v['term'],v['code'],v['call']):i for i,v in enumerate(vis)}
gd={}
for g in R['gate']:
    if g['termCd'] in('IT001','IT004'): gd[g['cntrNo']]=g
cn=[];seen_id=set();ships=[];shx={}
for l in sorted(R['loaddisch'],key=lambda l:l['stvBeginDt']):
    sc,cl=l['shipCd'].split('-')[:2]; t=TN.get(l['termNm'],'')
    i=vix.get((t,sc,cl)); b0=H1(l['stvBeginDt'])
    if b0 is None: continue
    if i is None:
        k=(t,sc,cl)
        if k not in shx: shx[k]=len(ships); ships.append([t,sc,cl,l['shipNm']])
        i=-1-shx[k]
    b1=H1(l['stvEndDt'])
    g=gd.get(l['cntrNo']); gt=H2(g['estDt']) if g else None
    io_={'O':'i','I':'e'}.get(g['ioCd'],'u') if g and gt is not None else 'u'
    # 같은 번호라도 다른 항차의 반출입일 수 있다: 배 이름이 다르거나 시각 순서가 맞지 않으면 버린다
    if io_!='u' and ((g.get('shipNm','').strip() and g['shipNm'].strip()!=l['shipNm'].strip()) or (io_=='i' and gt<b0) or (io_=='e' and gt>(b1 if b1 is not None else b0+12))): io_='u'
    k=(l['cntrNo'],i)
    if k in seen_id: continue
    seen_id.add(k)
    cn.append([l['cntrNo'],i,l['workQcNo'],b0,b1 if b1 is not None else None,l['szCd'],l['typeCd'],l['operCd'],io_,gt if io_!='u' else None,(g['pod'].strip() if g and io_=='e' else '')])
# 게이트 시간대별 예정, 혼잡도
gate=C.defaultdict(lambda:[0]*24*2)
for g in R['gate']:
    h=H2(g['estDt'])
    if h is None or g['termCd'] not in('IT001','IT004'): continue
    hh=math.floor(h)+6  # -6..17 -> 0..23
    if 0<=hh<24: gate[g['termCd']][hh*2+(0 if g['ioCd']=='I' else 1)]+=1
traf=C.defaultdict(lambda:C.defaultdict(list))
for x in R['traffic']:
    if x['termCd'] not in('IT001','IT004'): continue
    h=math.floor(H2(x['trafficTime']))
    traf[x['termCd']][h].append(x)
tf={}
for t,hs in traf.items():
    tf[t]={}
    for h,xs in hs.items():
        f=lambda k:round(sum(int(y[k] or 0) for y in xs)/len(xs),1)
        tf[t][h]={'in':f('turnInTime'),'out':f('turnOutTime'),'wait':f('waitCnt'),'yi':f('yardInCnt'),'yo':f('yardOutCnt'),'st':C.Counter(y['trafficStatus'] for y in xs).most_common(1)[0][0]}
out['real']={'fetched':R.get('fetched','2026-12-18 17:31'),'day':D0.strftime('%Y-%m-%d'),'cn':cn,'ships':ships,'terms':{x['termCd']:x['termNm'] for x in R['terms']},'visits':vis,'qcw':qcw,'box':out_box,'tracks':tr,
  'gate':{k:v for k,v in gate.items()},'gate0':-6,'traffic':tf,
  'src':{'api1':'인천항만공사_인천항 컨테이너 정보 조회 서비스(선석배정·본선작업)','api2':'인천항만공사_아이컨홈페이지 터미널 정보 조회 서비스(양적하·반출입 예정·혼잡도)'}}
js=json.dumps(out,ensure_ascii=False,separators=(',',':'))
open(sys.argv[1],'w',encoding='utf-8').write(js)
print('land',len(out['land']),'wood',len(out['wood']),'bld',len(bl),'road',len(rd),'bridge',len(br),'size',len(js))
print('cn',len(cn),C.Counter(c[8] for c in cn),'visits',len(vis),'qcw',len(qcw),'box',len(out_box),'tracks',len(tr))
for t in tr: print(t)
print([ (v['term'],v['berth'],v['name'],v['arr'],v['dep']) for v in vis if not v['name']])
