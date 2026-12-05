import sys
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from split_ring_experimental import red_ring
n=0
for sz in [24,48,80]:
    im=Image.new('RGB',(sz,sz),'#adcbe0');d=ImageDraw.Draw(im)
    d.ellipse((3,3,sz-4,sz-4),outline='red',width=2);assert red_ring(np.array(im));n+=1
    d.rectangle((0,0,sz-1,sz-1),fill='#adcbe0');d.rectangle((4,4,sz-5,sz-5),fill='red');assert not red_ring(np.array(im));n+=1
    d.rectangle((0,0,sz-1,sz-1),fill='#adcbe0');d.line((2,sz//2,sz-2,sz//2),fill='red',width=3);assert not red_ring(np.array(im));n+=1
print(n,'ring test assertions passed')
