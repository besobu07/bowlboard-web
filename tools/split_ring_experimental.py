"""Experimental red-outline split detection on manually isolated mark crops."""
import numpy as np

def red_ring(rgb):
    if rgb.ndim!=3 or rgb.shape[2]!=3 or min(rgb.shape[:2])<5:return False
    a=rgb.astype(np.int16)
    red=(a[:,:,0]>a[:,:,1]+35)&(a[:,:,0]>a[:,:,2]+35)&(a[:,:,0]>90)
    y,x=np.nonzero(red)
    if len(x)<max(8,red.size*.015):return False
    w=x.max()-x.min()+1;h=y.max()-y.min()+1
    if min(w,h)<5 or w/h<.45 or w/h>2.2 or red.sum()/(w*h)>.5:return False
    dx=(x-(x.max()+x.min())/2)/(w/2);dy=(y-(y.max()+y.min())/2)/(h/2)
    r=np.hypot(dx,dy);theta=(np.arctan2(dy,dx)+np.pi)/(2*np.pi)
    bins=np.bincount(np.minimum(7,(theta[r>.65]*8).astype(int)),minlength=8)
    return bool((bins>0).sum()>=7 and np.mean(r>.55)>=.78)
