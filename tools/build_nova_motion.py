"""Nova motion study: warp the approved pigment, animate three lobes, then light their perimeter."""
from pathlib import Path
from io import BytesIO
import subprocess
import xml.etree.ElementTree as ET
import numpy as np
from scipy import ndimage as nd
from PIL import Image, ImageDraw, ImageFont
from gummy_work_aura import working_aura

root=Path(__file__).resolve().parents[1]/'assets/notch/gummy-captains'
out=root/'motion-03/nova'
out.mkdir(parents=True,exist_ok=True)
ET.register_namespace('', 'http://www.w3.org/2000/svg')
svg=ET.parse(root/'drafts/cast-07-expressions/12-bubbles.svg').getroot()
paint=svg[-1]
assert paint[-1].get('transform','').startswith('translate(62 69)')
paint.remove(paint[-1])
del svg[1]  # Omit the baked-in glow; rebuild it from the animated silhouette.
render="const s=require('sharp'),f=require('fs');s(f.readFileSync(0)).resize(372,372).png().toBuffer().then(b=>process.stdout.write(b))"
src=np.asarray(Image.open(BytesIO(subprocess.check_output(['node','-e',render],input=ET.tostring(svg)))).convert('RGBA'))
inside=src[:,:,3]>115
nearest=nd.distance_transform_edt(~inside,return_distances=False,return_indices=True)
rgb=src[nearest[0],nearest[1],:3]
base=np.array([[59.,44.],[40.,73.],[84.,72.]])
radii=np.array([[25.,25.],[26.,25.],[27.,25.]])
# Overscan is retained until after blur; check everything outside the delivered square.
K=2.5; pad=12; W=276; off=(W-124)/2+pad
Y,X=np.indices((int((W+2*pad)*K),)*2,dtype=np.float32)/K-off
pi=np.pi
def smooth(v):
    v=np.clip(v,0,1);return v*v*(3-2*v)
def ramp(t,a,b):return smooth((t-a)/(b-a))
def bump(t,a,b,c,d):return ramp(t,a,b)*(1-ramp(t,c,d))
def pose(state,t):
    front=np.zeros((3,2)); scale=np.ones((3,2))
    wink=1.; look=np.zeros(2); split=0.; light=.35; smile=1.
    beat=(1-np.cos(2*pi*t))/2
    if state=='running':
        prep=bump(t,.00,.13,.14,.27)
        split=bump(t,.15,.46,.50,.74)
        rebound=bump(t,.70,.78,.80,.96)
        front += np.array([[0,-14],[-8,4],[10,0]])*split
        front[0,1]+=6*(prep+rebound);front[1:,0]+=[-2*prep,2*prep]
        scale-=split*np.array([[.16,.10],[.13,.12],[.12,.12]])
        scale[:,0]+=.07*(prep+rebound);scale[:,1]-=.10*(prep+rebound)
        look=[-4*bump(t,.07,.22,.50,.80),-3*split]
        wink-=.72*rebound;light+=.60*bump(t,.29,.54,.60,.88)
    elif state=='thinking':
        side=bump(t,.05,.23,.31,.49)-bump(t,.49,.68,.78,.97)
        glance=bump(t,.00,.11,.31,.44)-bump(t,.44,.55,.78,.90)
        front[:,0]+=side*np.array([-12,-8,-8]);look=[-5*glance,-1]
        wink-=.9*bump(t,.37,.40,.41,.45);light+=.32*abs(side)
    elif state=='failure':
        drop=bump(t,.18,.32,.49,.69)
        lift=bump(t,.03,.13,.16,.27)+.65*bump(t,.54,.69,.71,.85)
        front[:,1]+=[26*drop-9*lift,10*drop-6*lift,10*drop-6*lift]
        front[1:,0]+=[-3*drop,3*drop]
        scale[:,0]+=.21*drop;scale[:,1]+=.11*lift-.34*drop
        look=[0,4*drop-2*lift];wink-=.89*drop;smile-=2.65*drop
        light+=.60*bump(t,.26,.34,.38,.60)
    elif state=='waiting':
        shift=bump(t,.12,.34,.62,.83)
        front[:,0]+=[3*shift,0,1*shift];front[0,1]+=2*beat
        look=[5*bump(t,.04,.12,.60,.68),0];wink-=.95*bump(t,.84,.88,.89,.94)
        light+=.16*shift
    elif state in ('sleeping','waking','active'):
        sleep=1. if state=='sleeping' else (1-ramp(t,.08,.48) if state=='waking' else 0.)
        lift=bump(t,.19,.48,.49,.85) if state=='waking' else 0.
        breath=beat if state!='waking' else 0.
        front[0,1]+=5*sleep-9*lift-(2+8*sleep)*breath
        front[1:,1]+=3*sleep-2*sleep*breath
        front[1:,0]+=[-3*sleep,3*sleep]
        scale[:,0]+=(.16-.08*breath)*sleep-.05*lift
        scale[:,1]+=(.05+.19*breath)*sleep+.12*lift
        wink=1-.96*(1-ramp(t,.04,.34) if state=='waking' else sleep)
        look=[0,-2*lift];light+=.17*breath+.55*lift;smile-=.75*sleep
    return front,scale,wink,np.array(look),split,light,smile

def jelly(state,t):
    overall=t
    variation=int(t*3)%3 if state=='running' else 0
    if state=='running':t=(t*3)%1
    shift,scale,eyes,gaze,split,light,smile=pose(state,t)
    if state=='running':
        shift+=split*np.array([[[0,-2],[-1,0],[1,0]],[[-7,1],[0,4],[1,-4]],[[6,0],[-2,-3],[0,4]]])[variation]
    centers=base+shift
    dx=(X[None]-centers[:,0,None,None])/scale[:,0,None,None]
    dy=(Y[None]-centers[:,1,None,None])/scale[:,1,None,None]
    dist=(np.hypot(dx/radii[:,0,None,None],dy/radii[:,1,None,None])-1)*25
    weights=np.exp(-(dist-dist.min(axis=0))/4);weights/=weights.sum(axis=0)
    u=np.sum(weights*(dx+base[:,0,None,None]),axis=0)
    v=np.sum(weights*(dy+base[:,1,None,None]),axis=0)
    coords=[3*v,3*u]
    # Only pigment is inverse-warped. Build a fresh smooth implicit contour per pose.
    join=4.4-2.6*split
    rounded=dist.min(axis=0)-join*np.log(np.sum(np.exp(-(dist-dist.min(axis=0))/join),axis=0))
    alpha=np.clip(.5-rounded*K,0,1)
    color=np.stack([nd.map_coordinates(rgb[:,:,i],coords,order=1,mode='nearest') for i in range(3)],axis=-1)
    body=Image.fromarray(np.dstack((color,(alpha*252).astype('uint8'))))
    anchor=np.array([62.,69.])+shift.mean(axis=0)
    scatter=bump(t,.015,.24,.72,.96) if state=='running' else 0.
    order=[(1,0,2),(0,2,1),(2,1,0)][variation]
    def feature(j,home):
        return anchor+scatter*(centers[order[j]]-np.array(home)-anchor)
    fx,fy=anchor
    draw=ImageDraw.Draw(body); ink='#302136'
    def points(ps):return [((x+fx+off)*K,(y+fy+off)*K) for x,y in ps]
    for j,(x,y,r) in enumerate([(-9,-3,1.03),(10,-5,1.16)]):
        fx,fy=feature(j,(x,y))
        x=x*(1-.15*split)+gaze[0];y+=gaze[1];r*=1-.13*split
        if eyes<.23:
            draw.line(points([(x-5*r,y),(x,y+1.4),(x+5*r,y)]),fill=ink,width=round(4*K/1.5),joint='curve')
        else:
            star=[(0,-8),(1.8,-3.5),(6.8,0),(2.1,2.5),(0,8),(-2,3),(-6.8,0),(-2,-3)]
            draw.polygon(points([(x+a*r,y+b*r*eyes) for a,b in star]),fill=ink)
    fx,fy=feature(2,(0,8))
    draw.line(points([(a,8+smile*2.9*(1-(a/5)**2)) for a in range(-5,6)]),fill=ink,width=round(4*K/1.5),joint='curve')
    # Use an explicit continuous pulse as well as the smaller action-linked accent.
    cycles={'thinking':2,'failure':2,'waiting':3,'running':6,'sleeping':2,'waking':1,'active':2}
    phase=2*pi*overall*cycles[state]
    pulse=(1-np.cos(phase))/2
    echo=(1-np.cos(phase-2*pi*.13))/2
    glow=working_aura(alpha,color,K,.91*pulse+.09*light,echo)
    image=Image.alpha_composite(glow,body)
    edge=round(pad*K); hi=image.width-edge
    a=np.asarray(image)[:,:,3]
    assert max(a[:edge+2].max(),a[hi-2:].max(),a[:,:edge+2].max(),a[:,hi-2:].max())<=1,(state,t,'clipped glow')
    rim44=np.array(glow.getchannel('A').crop((edge,edge,hi,hi)).resize((44,44),Image.Resampling.LANCZOS))
    assert rim44.max()>32 and (pulse<.96 or rim44.max()>68),(state,t,'weak pulse')
    if state=='running' and .46<=t<=.50: assert nd.label(alpha>.5)[1]==3
    return image.crop((edge,edge,hi,hi)).resize((512,512),Image.Resampling.LANCZOS)

states={'thinking':56,'failure':42,'waiting':74,'running':138,'sleeping':76,'waking':36,'active':48}
if __name__=='__main__':
    clips={}
    for name,n in states.items():
        frames=[jelly(name,i/(n-1 if name=='waking' else n)) for i in range(n)]
        clips[name]=[f.resize((137,137),Image.Resampling.LANCZOS) for f in frames]
        frames[n//2].save(out/(name+'-still.png'))
        frames[0].save(out/(name+'.webp'),save_all=True,append_images=frames[1:],duration=50,
                       loop=int(name=='waking'),lossless=True,method=3)
        print(name,n,flush=True)
    titles=['思考','失败','等待','执行','休眠','唤醒']
    font=ImageFont.truetype('/System/Library/Fonts/STHeiti Medium.ttc',15)
    boards=[]
    for i in range(0,152,2):
        board=Image.new('RGB',(510,308),'#201e24');d=ImageDraw.Draw(board)
        for j,name in enumerate(list(states)[:6]):
            clip=clips[name]
            tile=(clips['active'][(i-len(clip))%48] if name=='waking' and i>=len(clip) else clip[i%len(clip)]).resize((137,137),Image.Resampling.LANCZOS)
            x=170*(j%3);y=154*(j//3)
            board.paste(tile,(x+16,y),tile);d.text((x+85,y+130),titles[j],fill='#F1EFF0',font=font,anchor='mt')
        boards.append(board)
    boards[0].save(out/'overview.gif',save_all=True,append_images=boards[1:],duration=100,loop=0)
    (out/'index.html').write_bytes((root/'motion-02/nova/index.html').read_bytes())
