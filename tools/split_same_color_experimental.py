"""Experimental same-color ring detector, isolated mark crops only."""
import cv2
import numpy as np

def same_ring(rgb,polarity):
    if rgb.ndim!=3 or rgb.shape[2]!=3 or min(rgb.shape[:2])<8 or polarity not in ('light','dark'):return False
    gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY)
    _,mask=cv2.threshold(gray,0,255,(cv2.THRESH_BINARY if polarity=='light' else cv2.THRESH_BINARY_INV)+cv2.THRESH_OTSU)
    contours,_=cv2.findContours(mask,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
    H,W=mask.shape
    for c in contours:
        if len(c)<12:continue
        x,y,w,h=cv2.boundingRect(c)
        if w<W*.55 or h<H*.55 or not .5<=w/h<=1.65:continue
        if cv2.contourArea(c)<.5*w*h:continue
        (cx,cy),(a,b),angle=cv2.fitEllipse(c)
        if min(a,b)<5 or max(a,b)/min(a,b)>1.8:continue
        theta=np.deg2rad(angle);u=c[:,0,:]-[cx,cy];X=(u[:,0]*np.cos(theta)+u[:,1]*np.sin(theta))/(a/2);Y=(-u[:,0]*np.sin(theta)+u[:,1]*np.cos(theta))/(b/2)
        if np.mean(np.abs(np.hypot(X,Y)-1))>.17:continue
        yy,xx=np.indices(mask.shape);dx=xx-cx;dy=yy-cy;X=(dx*np.cos(theta)+dy*np.sin(theta))/(a/2);Y=(-dx*np.sin(theta)+dy*np.cos(theta))/(b/2);r=np.hypot(X,Y);ang=(np.arctan2(Y,X)+np.pi)/(2*np.pi)
        edge=(r>.77)&(r<1.02);gap=(r>.49)&(r<.73);core=r<.42
        bins=np.bincount(np.minimum(11,(ang[edge&(mask>0)]*12).astype(int)),minlength=12)
        if (bins>0).sum()<11 or not gap.any() or not core.any():continue
        if np.mean(mask[gap]==0)<.30 or np.mean(mask[core]>0)<.13:continue
        return True
    return False
