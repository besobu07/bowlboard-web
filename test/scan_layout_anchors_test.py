import sys,unittest,copy
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from scan_layout_anchors import read,legal,select

def fixture(missing=False):
    records=[]
    def put(ch,x,y,w=16,h=40):
        records.append({'processedSize':[1050,180],'processedBox':[x,y,x+w,y+h],'prediction':ch,'probability':.99})
    for i,t in enumerate(range(30,301,30)):
        center=50+i*100+(20 if i==9 else 0)
        for j,ch in enumerate(str(t)):put(ch,center-len(str(t))*10+j*20,110)
        if missing and i==3:continue
        for j in range(3 if i==9 else 1):put('X',center-10+(j-1)*21 if i==9 else center-8,45)
    return records

def base(marks=None,complete=False):
    marks=marks or ['']*10
    d={'marks':marks,'flags':['low']*10,'complete':complete,'totals':[],'competing':False}
    return {'original':copy.deepcopy(d),'candidate':copy.deepcopy(d),'ensemble':{**d,'corroborated':False,'source':'original','reason':'partial-review'},'ocr':[]}

class Tests(unittest.TestCase):
    def test_layout(self):
        r=read(fixture());self.assertTrue(r['found']);self.assertEqual(r['totals'],list(range(30,301,30)));self.assertEqual(r['marks'],['X']*9+['XXX'])
    def test_missing_mark_anchored(self):
        r=read(fixture(True));self.assertEqual(r['marks'][3],'');self.assertEqual(r['marks'][4:9],['X']*5);self.assertEqual(r['marks'][9],'XXX')
    def test_empty_and_short(self):
        self.assertFalse(read([])['found']);self.assertFalse(read(fixture()[:3])['found'])
    def test_legal(self):
        for m,i in [('X',0),('9/',0),('--',0),('F/',0),('X9/',9),('XX9',9),('9/9',9)]:self.assertTrue(legal(m,i),(m,i))
        for m,i in [('9',0),('9X',0),('X/',9),('9//',9),('X',9),('81X',9),('0',0),('XXXX',9)]:self.assertFalse(legal(m,i),(m,i))
    def test_preview_not_corroborated(self):
        r=read(fixture());c=base(['X']*3+['']*7);c['original']['totals']=r['totals'];s=select(c,r);self.assertEqual(s['source'],'spatial');self.assertFalse(s['corroborated']);self.assertEqual(s['flags'],['low']*10)
    def test_competing_rows(self):
        r=read(fixture());c=base(['X']*9+['XXX']);c['ocr']=[{'competing':True,'totals':r['totals']}];self.assertEqual(select(c,r)['marks'],['']*10);self.assertFalse(select(c,r)['corroborated'])
    def test_keep_corroborated(self):
        c=base(['X']*9+['XXX']);c['ensemble']['corroborated']=True;self.assertTrue(select(c,read(fixture(True)))['corroborated']);self.assertEqual(select(c,read(fixture(True)))['marks'],c['ensemble']['marks'])
    def test_no_reference_leakage(self):
        c=base(['X']*3+['']*7);r=read(fixture());a=select(c,r);c['expected']=['81']*10;self.assertEqual(select(c,r),a)
    def test_unanchored_preview(self):
        c=base();r=read(fixture());self.assertEqual(select(c,r)['source'],'original')
if __name__=='__main__':unittest.main()
