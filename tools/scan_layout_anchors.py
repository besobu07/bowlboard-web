"""Experimental frame assignment from saved glyph boxes; no image or score truth required."""
import statistics as st,itertools

def med(a):return st.median(a)
def glyphs(records):
    out=[]
    for r in records:
        x,y,X,Y=r['processedBox'];w=X-x;h=Y-y
        if w>0 and h>0:out.append(dict(x=x,y=y,X=X,Y=Y,w=w,h=h,cx=(x+X)/2,cy=(y+Y)/2,ch=r['prediction'],p=r['probability']))
    return out

def find_layout(records):
    if not records:return None
    W,H=records[0]['processedSize'];gs=glyphs(records)
    digits=[g for g in gs if g['ch'] in '0123456789' and g['p']>=.55 and g['h']>=H*.12 and g['w']<W*.08]
    if len(digits)<10:return None
    best=None;seen=set()
    # Derive the slope from widely spaced pairs, not from a reference score.
    for a,b in itertools.combinations(digits,2):
        dx=b['cx']-a['cx']
        if abs(dx)<W*.40 or not .7<a['h']/b['h']<1.4:continue
        slope=(b['cy']-a['cy'])/dx
        if abs(slope)>.20:continue
        z=a['cy']-slope*a['cx'];hh=(a['h']+b['h'])/2
        band=[g for g in digits if abs(g['cy']-slope*g['cx']-z)<hh*.27 and .65<g['h']/hh<1.45]
        key=tuple(id(g) for g in band)
        if key in seen:continue
        seen.add(key)
        if len(band)<10:continue
        band.sort(key=lambda g:g['x']);mw=med([g['w'] for g in band]);groups=[]
        for g in band:
            if not groups or g['x']-groups[-1][-1]['X']>mw*.65:groups.append([g])
            else:groups[-1].append(g)
        if len(groups)!=10 or any(len(g)>3 for g in groups):continue
        vals=[int(''.join(g['ch'] for g in a)) for a in groups]
        if any(v>300 for v in vals):continue
        centers=[(g[0]['x']+g[-1]['X'])/2 for g in groups]
        # Fit the first nine; final frame width can differ.
        step=med([(centers[j]-centers[i])/(j-i) for i in range(9) for j in range(i+1,9)])
        if not W*.065<step<W*.125:continue
        origin=med([centers[i]-i*step for i in range(9)])
        errors=[abs(centers[i]-(origin+i*step))/step for i in range(9)]
        if max(errors)>.25 or not .55<(centers[9]-centers[8])/step<1.7:continue
        first=origin-step/2;last=centers[9]+(centers[9]-centers[8])/2
        if first<-W*.12 or last>W*1.14 or last-first<W*.78:continue
        # A header row has small consecutive digits, so avoid it using geometry and mark-band support.
        if med([g['cy'] for g in band])<H*.40:continue
        hh=med([g['h'] for g in band]);slope=med([(g['cy']-band[0]['cy'])/(g['cx']-band[0]['cx']) for g in band if abs(g['cx']-band[0]['cx'])>W*.35]);z=med([g['cy']-slope*g['cx'] for g in band])
        marks=[g for g in gs if g['p']>=.65 and g['ch']!='?' and .44*hh<z+slope*g['cx']-g['cy']<2.1*hh and g['h']>=hh*.12 and g['h']<=hh*1.5 and g['w']<step*.95]
        if len(marks)<6:continue
        legal_deltas=sum(0<=v-(vals[i-1] if i else 0)<=30 for i,v in enumerate(vals))
        rank=legal_deltas*2 - sum(errors)*2+sum(g['p'] for g in band)/len(band)+len(marks)*.025
        if best is None or rank>best['rank']:
            edges=[origin+(i-.5)*step for i in range(10)]+[last]
            best=dict(rank=rank,edges=edges,totals=vals,totalsConsistent=legal_deltas==10,marks=marks,step=step,slope=slope,z=z,hh=hh)
    return best

def legal(m,i):
    if not isinstance(m,str) or not 1<=len(m)<=(3 if i==9 else 2) or any(c not in '123456789XF/-' for c in m):return False
    rack=10;rolls=[]
    for j,c in enumerate(m):
        if c=='/' and (j==0 or m[j-1] in 'X/'):return False
        n=10 if c=='X' else rack if c=='/' else 0 if c in '-F' else int(c)
        if n>rack or (c=='X' and rack!=10) or (c!='/' and c!='X' and n==rack and j>0):return False
        rolls.append(n);rack-=n
        if i==9 and (j==0 and n==10 or j==1 and (rolls[0]+n==10 or rolls[0]==10 and n==10)):rack=10
    return m=='X' or len(m)==2 and rolls[0]!=10 if i<9 else len(m)==(3 if rolls[0]==10 or sum(rolls[:2])==10 else 2)

def read(records):
    L=find_layout(records)
    if not L:return {'found':False,'marks':['']*10,'totals':[]}
    cells=[[] for _ in range(10)]
    for g in L['marks']:
        for i in range(10):
            if L['edges'][i]<=g['cx']<L['edges'][i+1]:cells[i].append(g);break
    marks=[]
    for i,cell in enumerate(cells):
        # Short edge fragments overlapping a tall recognized mark are not new balls.
        tall=[g for g in cell if g['h']>L['hh']*.48]
        keep=[g for g in cell if g['h']>L['hh']*.48 or g['ch']=='-' and not any(abs(g['cx']-b['cx'])<b['w']*.8 for b in tall)]
        m=''.join(g['ch'] for g in sorted(keep,key=lambda g:g['cx']))
        marks.append(m if legal(m,i) else '')
    return {k:v for k,v in L.items() if k!='marks'}|{'found':True,'marks':marks}


import json,collections,sys

def select(case,spatial):
    base=case['ensemble']
    result={k:base[k] for k in ['marks','flags','corroborated','source','reason']}
    if any(r.get('competing') for r in [case['original'],case['candidate'],*case['ocr']]):
        return dict(marks=['']*10,flags=['low']*10,corroborated=False,source='none',reason='competing-rows')
    if base['corroborated']:return result
    if not spatial.get('found'):return result
    marks=spatial['marks'];n=sum(bool(m) for m in marks)
    # Corroborating evidence only; never fill missing marks from a shifted sequence.
    anchors=max(sum(bool(m) and m==v for m,v in zip(marks,case[k]['marks'])) for k in ['original','candidate','ensemble'])
    match=max([sum(a==b for a,b in zip(spatial['totals'],r['totals'])) for r in [case['original'],case['candidate'],*case['ocr']] if len(r['totals'])==10] or [0])
    if n>=5 and (anchors>=3 or match>=5) and n>=sum(legal(m,i) for i,m in enumerate(base['marks'])):
        return dict(marks=marks,flags=['low']*10,corroborated=False,source='spatial',reason='positioned-review-only',anchors=anchors,matchingTotals=match)
    return result

def evaluate(queue,prior):
    grouped=collections.defaultdict(list)
    for g in queue['records']:grouped[g['case']].append(g)
    rows=[]
    for case in prior:
        spatial=read(grouped[case['id']]) if grouped[case['id']] else {'found':False,'marks':['']*10,'totals':[]}
        final=select(case,spatial)
        correct=lambda r:sum(a==b for a,b in zip(r['marks'],case['expected']))
        rows.append(dict(id=case['id'],expected=case['expected'],original=correct(case['original']),candidate=correct(case['candidate']),ensemble=correct(case['ensemble']),spatialCorrect=correct(spatial),spatial=spatial,selected=final,selectedCorrect=correct(final)))
    return rows
if __name__=='__main__':
    q=json.load(open(sys.argv[1]));p=json.load(open(sys.argv[2]));rows=evaluate(q,p)
    json.dump(rows,open(sys.argv[3],'w'),indent=2)
    print('cases',len(rows),'found',sum(r['spatial']['found'] for r in rows),'original',sum(r['original'] for r in rows),'candidate',sum(r['candidate'] for r in rows),'ensemble',sum(r['ensemble'] for r in rows),'spatial',sum(r['spatialCorrect'] for r in rows),'selected',sum(r['selectedCorrect'] for r in rows),'corroborated',sum(r['selected']['corroborated'] for r in rows),'wrong',sum(r['selected']['corroborated'] and r['selectedCorrect']!=10 for r in rows))
    for r in rows:
        if r['selected']['source']=='spatial': print(r['id'],r['ensemble'],'->',r['selectedCorrect'],r['selected']['anchors'],r['selected']['matchingTotals'])
