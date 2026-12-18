"""Task light: a translucent pigment wash enclosed by a separate soft contour."""
import numpy as np
from scipy import ndimage as nd
from PIL import Image


def working_aura(alpha, pigment, scale, pulse, echo):
    # Work in candy-width units. The source is a flattened screenshot:
    # these are fitted visible intensities, not recoverable source alpha values.
    h,w=alpha.shape
    grid=(round(w/scale),round(h/scale))
    small=Image.fromarray(np.uint8(alpha*255)).resize(grid,Image.Resampling.BILINEAR)
    inside=np.asarray(small)>127
    width=min(np.ptp(np.flatnonzero(inside.any(axis=0)))+1,108)
    d=nd.distance_transform_edt(~inside)/width
    near=(.60+.19*pulse)*np.exp(-d/(.145+.037*pulse))
    tail=np.clip((.48+.06*pulse-d)/.22,0,1)
    veil=near*tail**2*(3-2*tail)
    # Below the visibility gate the contour is absent, not just faint.
    gate=np.clip((echo-.36)/.64,0,1)
    strength=gate*gate*(3-2*gate)
    field=nd.gaussian_filter(d,.032*width)
    rim=.225*strength*np.exp(-.5*((field-(.46+.085*echo))/.056)**2)
    pigment=np.asarray(pigment,dtype=np.uint8)
    if pigment.ndim==3:
        pigment=np.asarray(Image.fromarray(pigment).resize(grid,Image.Resampling.BILINEAR))
    pigment=pigment.astype(float)
    veil*=1-rim
    inner=np.minimum(255,pigment*1.13)
    outer=.64*pigment+.36*223
    colour=(veil[...,None]*inner+rim[...,None]*outer)/np.maximum(1e-8,(veil+rim)[...,None])
    light=Image.fromarray(np.uint8(np.dstack((colour,np.minimum(1,veil+rim)*255)).clip(0,255))).resize((w,h),Image.Resampling.BILINEAR)
    light.putalpha(Image.fromarray(np.uint8(np.asarray(light.getchannel('A'))*(1-alpha))))
    return light
