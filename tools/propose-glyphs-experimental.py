"""Local-only glyph proposal queue; never labels proposals as truth."""
import argparse,base64,json,mimetypes,hashlib
from pathlib import Path
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--repo',type=Path,required=True);p.add_argument('--manifests',type=Path,nargs='+',required=True);p.add_argument('--model',type=Path);p.add_argument('--out',type=Path,required=True);p.add_argument('--chromium',default=None);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True);(a.out/'glyphs').mkdir(exist_ok=True)
 files=[];seen=set()
 for mf in a.manifests:
  for f in json.loads(mf.read_text())['fixtures']:
   if f['id'] in seen:raise ValueError('Duplicate case id')
   seen.add(f['id']);files.append((mf.parent,f))
 rows=[];code=a.repo/'js';s=(code/'ui/photo.js').read_text()
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=a.chromium,args=['--no-sandbox']);page=b.new_page();page.goto('about:blank');page.route('**/*',lambda r:r.abort())
  for f in ['score.js','scan.js','glyph-model.js','glyphs.js']:
   if f=='glyph-model.js' and a.model:page.add_script_tag(content='window.BBGlyphModel='+a.model.read_text()+';')
   else:page.add_script_tag(path=str(code/f))
  page.add_script_tag(content='const Scan=BBScan;\n'+s[s.index('function loadImage'):s.index('function maskToPNG')]+'\nwindow.bbPrep=prepareMask;window.bbDown=downscale;')
  for root,f in files:
   if not f.get('crop'):continue
   path=(root/f['image']).resolve()
   if not path.is_relative_to(root.resolve()):raise ValueError('Image path escapes manifest directory')
   url='data:'+mimetypes.guess_type(path)[0]+';base64,'+base64.b64encode(path.read_bytes()).decode()
   r=page.evaluate('''async ({url,crop})=>{const raw=await bbDown(url,3000,.9),pm=await bbPrep(raw,crop),g=BBGlyphs.find(pm.mask,pm.W,pm.H,{debug:true});return {w:pm.W,h:pm.H,glyphs:g.all.map(x=>({box:[x.x0,x.y0,x.x1,x.y1],prediction:x.ch,p:x.p,w:x.bm.w,h:x.bm.h,mask:Array.from(x.bm.bits)}))};}''',{'url':url,'crop':f['crop']})
   sha=hashlib.sha256(path.read_bytes()).hexdigest()
   for i,g in enumerate(r['glyphs']):
    ident=f['id']+'-'+str(i+1).zfill(3);im=Image.frombytes('L',(g['w'],g['h']),bytes(255*(1-v) for v in g['mask']));file='glyphs/'+ident+'.png';im.save(a.out/file)
    rows.append({'id':ident,'case':f['id'],'photoSha256':sha,'processedBox':g['box'],'processedSize':[r['w'],r['h']],'image':file,'prediction':g['prediction'],'probability':round(g['p'],5),'label':None,'split':None,'reviewed':False})
  b.close()
 (a.out/'review-queue.json').write_text(json.dumps({'version':1,'coordinateSpace':'deskewed preprocessed crop, not original photo','records':rows},indent=2))
 for i in range(0,len(rows),100):
  sub=rows[i:i+100];canvas=Image.new('RGB',(1000,100*((len(sub)+9)//10)),'white');d=ImageDraw.Draw(canvas)
  for j,r in enumerate(sub):
   x=j%10*100;y=j//10*100;im=Image.open(a.out/r['image']).convert('RGB');im.thumbnail((74,65));canvas.paste(im,(x+(100-im.width)//2,y+20));d.text((x+3,y+2),r['id'].replace('REAL-',''),fill='black');d.text((x+3,y+85),f"{r['prediction']} {r['probability']:.2f}",fill='black')
  canvas.save(a.out/f'contact-{i//100+1:03}.jpg',quality=90)
 print(json.dumps({'proposals':len(rows),'sourceCases':len(set(r['case'] for r in rows)),'sourcePhotos':len(set(r['photoSha256'] for r in rows)),'reviewed':0}))
if __name__=='__main__':main()
