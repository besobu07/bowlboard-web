"""Local-only experimental reader benchmark; no photos are transmitted."""
import argparse, base64, json, subprocess
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

def prep(f,root):
    im=Image.open(root/f['image']).convert('RGB')
    w,h=im.size
    c=f['crop']
    a=np.array(im.crop((round(c['x']*w),round(c['y']*h),round((c['x']+c['w'])*w),round((c['y']+c['h'])*h))))
    g=cv2.cvtColor(a,cv2.COLOR_RGB2GRAY)
    E=cv2.Canny(g,40,110)
    lines=cv2.HoughLinesP(E,1,np.pi/180,max(15,a.shape[1]//8),minLineLength=a.shape[1]//4,maxLineGap=max(5,a.shape[1]//30))
    angles=[]
    if lines is not None:
        for x,y,u,v in lines[:,0,:]:
            ang=(np.degrees(np.arctan2(v-y,u-x))+90)%180-90
            if abs(ang)<=22: angles.append(ang)
    if len(angles)>=2 and np.median(np.abs(angles-np.median(angles)))<3:
        M=cv2.getRotationMatrix2D((a.shape[1]/2,a.shape[0]/2),float(np.median(angles)),1)
        a=cv2.warpAffine(a,M,(a.shape[1],a.shape[0]),borderMode=cv2.BORDER_REPLICATE)
    s=min(1,1000/a.shape[1])
    if s<1: a=cv2.resize(a,None,fx=s,fy=s,interpolation=cv2.INTER_AREA)
    a=cv2.cvtColor(a,cv2.COLOR_RGB2RGBA)
    return {'id':f['id'],'w':a.shape[1],'h':a.shape[0],'rgb':base64.b64encode(a.tobytes()).decode()}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('manifests',nargs='+',type=Path,help='Local labeled manifests, excluding reserved holdout during tuning')
    p.add_argument('--out',required=True,type=Path)
    args=p.parse_args()
    files=[]; records=[]
    for mf in args.manifests:
        for f in json.loads(mf.read_text())['fixtures']:
            if not f.get('marks') or not f.get('crop'): continue
            files.append(f);records.append(prep(f,mf.parent))
    if len({f['id'] for f in files})!=len(files): raise ValueError('Duplicate case IDs')
    proc=subprocess.run(['node',str(Path(__file__).with_name('scan-layout-run.js'))],input=json.dumps(records),text=True,capture_output=True,check=True)
    rows=json.loads(proc.stdout)
    for f,r in zip(files,rows):
        assert f['id']==r['id']
        r['expected']=f['marks'];r['correct']=sum(a==b for a,b in zip(r['marks'],f['marks']))
    summary={'cases':len(rows),'candidateGrids':sum(bool(r['grid']) for r in rows),'correctFrames':sum(r['correct'] for r in rows),'exactGames':sum(r['correct']==10 for r in rows),'shapeCandidates':sum(r['shapes'] for r in rows)}
    args.out.parent.mkdir(parents=True,exist_ok=True)
    args.out.write_text(json.dumps({'summary':summary,'rows':rows},indent=2))
    print(json.dumps(summary))
if __name__=='__main__':main()
