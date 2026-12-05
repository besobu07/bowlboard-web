"""Experimental isolated-glyph training. No production model replacement."""
import argparse,json,subprocess
from pathlib import Path
import numpy as np
import cv2
from PIL import Image,ImageDraw,ImageFont,ImageFilter
from sklearn.neural_network import MLPClassifier
from sklearn.metrics import confusion_matrix
CLASSES='0123456789X/-F?'
GW,GH=12,18

def features(mask,relh):
    yy,xx=np.nonzero(mask)
    if not len(xx):return None
    m=mask[yy.min():yy.max()+1,xx.min():xx.max()+1].astype(np.float64);h,w=m.shape
    def weights(n,k):
        e=np.arange(k+1)*n/k
        return np.maximum(0,np.minimum(e[1:,None],np.arange(n)+1)-np.maximum(e[:-1,None],np.arange(n)))/(n/k)
    f=weights(h,GH)@m@weights(w,GW).T
    return np.r_[f.ravel(),min(relh,2.5)/2.5,min(w/h,3)/3]

def synth(ch,font,rng):
    im=Image.new('L',(96,96));d=ImageDraw.Draw(im)
    kind=rng.random();circ=ch in '23456789' and kind<.22
    if ch=='X' and kind<.35:
        d.polygon([(23,23),(48,48),(23,73)],fill=255);d.polygon([(73,23),(48,48),(73,73)],fill=255)
    elif ch=='/' and kind<.35:d.polygon([(24,72),(72,24),(72,72)],fill=255)
    elif ch=='?':
        for _ in range(rng.integers(1,5)):
            a,b,c,e=rng.integers(15,81,4);d.line((int(a),int(b),int(c),int(e)),fill=255,width=int(rng.integers(1,6)))
        if kind<.3:d.ellipse((20,20,75,75),outline=255,width=3)
    else:
        d.text((48,48),ch,font=font,anchor='mm',fill=255,stroke_width=int(rng.integers(0,2)))
        if circ:d.ellipse((15,15,81,81),outline=255,width=int(rng.integers(2,5)))
    box=im.getbbox()
    if not box:return synth(ch,font,rng)
    im=im.crop(box);w,h=im.size
    im=im.resize((max(2,round(w*rng.uniform(.58,1.2))),max(2,round(h*rng.uniform(.85,1.12)))),Image.Resampling.BILINEAR)
    im=im.rotate(float(rng.uniform(-8,8)),resample=Image.Resampling.BILINEAR,expand=True)
    if rng.random()<.5:im=im.resize((max(3,int(im.width*rng.uniform(.25,.8))),max(3,int(im.height*rng.uniform(.3,.8)))),Image.Resampling.BILINEAR)
    if rng.random()<.35:im=im.filter(ImageFilter.GaussianBlur(float(rng.uniform(.2,.8))))
    mask=np.array(im)>rng.integers(70,180)
    if not mask.any():return synth(ch,font,rng)
    relh=float(rng.uniform(.12,.38) if ch=='-' else rng.uniform(.65,1.2))
    return features(mask,relh)

def dataset(fonts,n,seed):
    rng=np.random.default_rng(seed);fs=[ImageFont.truetype(str(p),size=48) for p in fonts];X=[];y=[]
    for k,ch in enumerate(CLASSES):
        for _ in range(n):X.append(synth(ch,fs[int(rng.integers(len(fs)))],rng));y.append(k)
    return np.array(X,dtype=np.float32),np.array(y)

def original(model,X):
    p=subprocess.run(['node','-e','console.log(JSON.stringify(require(process.argv[1])))',str(model.resolve())],check=True,capture_output=True,text=True);m=json.loads(p.stdout)
    assert m['classes']==CLASSES and m['gw']==GW and m['gh']==GH
    z=np.maximum(0,X@np.array(m['w1']).reshape(m['nin'],m['nh'])+m['b1'])@np.array(m['w2']).reshape(m['nh'],len(CLASSES))+m['b2']
    z=np.exp(z-z.max(axis=1,keepdims=True));return z/z.sum(axis=1,keepdims=True)

def real(ann,root):
    X=[];ys=[];records=[]
    for a in ann:
        f=(root/a['photo']).resolve()
        if not f.is_relative_to(root.resolve()):raise ValueError('Photo path escapes local directory')
        source=Image.open(f).convert('RGB')
        x0,y0,x1,y1=a['box']
        if not (0<=x0<x1<=source.width and 0<=y0<y1<=source.height and a['label'] in CLASSES and len(a['label'])==1 and a['polarity'] in ('dark','light')):raise ValueError('Invalid annotation')
        im=np.array(source.crop(a['box']))
        if min(im.shape[:2])<4:raise ValueError('Crop too small')
        grey=cv2.cvtColor(im,cv2.COLOR_RGB2GRAY)
        red=(im[:,:,0].astype(int)>im[:,:,1].astype(int)+35)&(im[:,:,0].astype(int)>im[:,:,2].astype(int)+35)
        t,_=cv2.threshold(grey,0,255,cv2.THRESH_BINARY+cv2.THRESH_OTSU)
        mask=(grey<=t if a['polarity']=='dark' else grey>t)&~red
        for y in [0,1,-2,-1]:
            if mask[y].mean()>.85:mask[y]=False
        for x in [0,1,-2,-1]:
            if mask[:,x].mean()>.85:mask[:,x]=False
        ys0,xs0=np.nonzero(mask)
        if len(ys0)==0:raise ValueError('Empty annotated mask: '+str(a['id']))
        rh=(ys0.max()-ys0.min()+1)/(mask.shape[0]*.75)
        X.append(features(mask,rh));ys.append(CLASSES.index(a['label']));records.append(a)
    return np.array(X,dtype=np.float32),np.array(ys),records

def metrics(p,y):
    pred=p.argmax(1);high=p.max(1)>=.9
    return {'count':len(y),'correct':int((pred==y).sum()),'highCount':int(high.sum()),'highCorrect':int(((pred==y)&high).sum())}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--annotations',type=Path,required=True);p.add_argument('--photos',type=Path,required=True);p.add_argument('--original-model',type=Path,required=True);p.add_argument('--out',type=Path,required=True)
    p.add_argument('--train-font',action='append',type=Path);p.add_argument('--test-font',action='append',type=Path)
    args=p.parse_args();args.out.mkdir(parents=True,exist_ok=True)
    train=args.train_font or [Path(x) for x in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf','/usr/share/fonts/truetype/lato/Lato-Heavy.ttf','/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf']]
    test=args.test_font or [Path(x) for x in ['/usr/share/fonts/truetype/noto/NotoSans-CondensedBold.ttf','/usr/share/fonts/truetype/noto/NotoSans-ExtraCondensedBlack.ttf']]
    assert len(train)>=3 and len(test)>=2 and not {x.resolve() for x in train}&{x.resolve() for x in test}
    X,y=dataset(train,600,42);V,v=dataset(test,100,73)
    clf=MLPClassifier(hidden_layer_sizes=(96,),activation='relu',solver='adam',batch_size=128,max_iter=30,random_state=42,early_stopping=False);clf.fit(X,y)
    ann=json.loads(args.annotations.read_text());assert ann['version']==1
    A,b,records=real(ann['annotations'],args.photos)
    op=original(args.original_model,A);npred=clf.predict_proba(A);ov=original(args.original_model,V);nv=clf.predict_proba(V)
    report={'syntheticTrain':len(y),'syntheticTest':len(v),'trainFonts':[x.name for x in train],'testFonts':[x.name for x in test],'synthetic':{'original':metrics(ov,v),'candidate':metrics(nv,v)},'real':{'original':metrics(op,b),'candidate':metrics(npred,b)},'groups':{},'rows':[],'classes':CLASSES}
    for photo in sorted(set(a['photo'] for a in records)):
        mask=np.array([a['photo']==photo for a in records]);report['groups'][photo]={'original':metrics(op[mask],b[mask]),'candidate':metrics(npred[mask],b[mask])}
    for i,a in enumerate(records):report['rows'].append({**a,'original':CLASSES[op[i].argmax()],'candidate':CLASSES[npred[i].argmax()],'originalP':round(float(op[i].max()),4),'candidateP':round(float(npred[i].max()),4)})
    report['split']={name:{'original':metrics(op[mask],b[mask]),'candidate':metrics(npred[mask],b[mask])} for name,mask in [('circled',np.array([a['split'] for a in records])),('plain',np.array([not a['split'] for a in records]))]}
    report['realConfusionOriginal']=confusion_matrix(b,op.argmax(1),labels=list(range(15))).tolist();report['realConfusionCandidate']=confusion_matrix(b,npred.argmax(1),labels=list(range(15))).tolist()
    model={'gw':GW,'gh':GH,'nin':GW*GH+2,'nh':96,'classes':CLASSES,'w1':clf.coefs_[0].ravel().round(7).tolist(),'b1':clf.intercepts_[0].round(7).tolist(),'w2':clf.coefs_[1].ravel().round(7).tolist(),'b2':clf.intercepts_[1].round(7).tolist()}
    (args.out/'candidate-model.json').write_text(json.dumps(model,separators=(',',':')));(args.out/'results.json').write_text(json.dumps(report,indent=2));print(json.dumps({k:v for k,v in report.items() if k not in ('rows','realConfusionOriginal','realConfusionCandidate')},indent=2))
if __name__=='__main__':main()
