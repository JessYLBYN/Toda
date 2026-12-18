"""Build transparent state samples from the approved Peek SVG. Requires Pillow and Sharp."""
from pathlib import Path
import io
import math
import subprocess
import sys
import xml.etree.ElementTree as ET
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont
from PIL import ImageOps
import numpy as np
from gummy_work_aura import working_aura

ROOT = Path(__file__).resolve().parents[1] / "assets/notch/gummy-captains"
OUT = ROOT / "motion-01/peek"
pulse = "--pulse" in sys.argv
if pulse:
    OUT /= "pulse"
OUT.mkdir(parents=True, exist_ok=True)
source = ROOT / "drafts/cast-07-expressions/09-bean.svg"
ns = "{http://www.w3.org/2000/svg}"
ET.register_namespace("", ns[1:-1])
svg = ET.parse(source).getroot()
K, N = 3, 124
S = K*N
size = (S, S)
clear = lambda: Image.new("RGBA", size)
ink = "#302136"
hue = "#67D853"
mark = "#8BEA94"
ticks = {"thinking":48,"failure":40,"waiting":64,"running":28,"sleeping":72,"waking":34}
def raster():
    js = """const sharp=require('sharp'); const fs=require('fs');sharp(fs.readFileSync(0)).resize(372,372).png().toBuffer().then(b=>process.stdout.write(b))"""
    return Image.open(io.BytesIO(subprocess.check_output(["node","-e",js],input=ET.tostring(svg)))).convert("RGBA")

awake = raster()
face = svg.findall(f"{ns}g")[-1][-1]
assert face.get("transform","").startswith("translate(47 61)")
for child in list(face):
    face.remove(child)
ET.SubElement(face,ns+"path",{"d":"M-17 -1q4 4 10 1 M3 -1q6 5 13 -1 M-2 10q3 1 6 -1","fill":"none","stroke":ink,"stroke-width":"3.5","stroke-linecap":"round"})
asleep = raster()
face[0].set("d","M-17 -5l10 4 -8 3 M4 -4l9 2 -6 4 M-2 12q4 -6 10 -2")
failed = raster()
mask=awake.getchannel("A")
# Widen the silhouette before blurring so the glow stays visible outside at 22 pt.
halo=Image.new("RGBA",size,hue)
halo.putalpha(mask.filter(ImageFilter.MaxFilter(19)).filter(ImageFilter.GaussianBlur(3.1*K)).point(lambda x:round(x*.55)))
if pulse:
    cycles={"thinking":2,"waiting":2,"failure":1,"running":1,"sleeping":2,"waking":1,"awake":1}

def pose(image,x,y,angle,sx,sy):
    cx,cy=62*K,71*K
    a=math.radians(angle)
    c,s=math.cos(a)/sx,math.sin(a)/sx
    f,g=-math.sin(a)/sy,math.cos(a)/sy
    X,Y=cx+x*K,cy+y*K
    return image.transform(size,Image.Transform.AFFINE,(c,s,cx-c*X-s*Y,f,g,cy-f*X-g*Y),Image.Resampling.BICUBIC)

def frame(state,t):
    p=math.tau*t
    rise=(1-math.cos(p))/2
    x=y=rot=0
    sx=sy=.86
    face_mix=0
    signs=clear()
    d=ImageDraw.Draw(signs)
    def line(points,alpha=255,width=3.7):
        coords=[(round(X*K),round(Y*K)) for X,Y in points]
        color=(139,234,148,int(alpha))
        r=width*K/2
        d.line(coords,fill=color,width=round(width*K),joint="curve")
        for X,Y in (coords[0],coords[-1]):
            d.ellipse((X-r,Y-r,X+r,Y+r),fill=color)
    def dot(x,y,r,alpha):
        d.ellipse(((x-r)*K,(y-r)*K,(x+r)*K,(y+r)*K),fill=(139,234,148,int(alpha)))
    if state=="thinking":
        rot=-8*rise; y=-2*rise
        for i in range(3):
            intensity=max(0,min(1,(t-.09-i*.15)*12,(.98-t)*10))
            if intensity: dot(77+i*9,21-i*1.6,2.8,255*intensity)
    elif state=="failure":
        face_mix=max(0,min(1,t*12,(1-t)*7))
        j=math.sin(6*p)*math.exp(-6*t)*min(1,16*t)
        rot=12*j; x=5*j; sy-=.06*math.sin(math.pi*min(t*2,1))**2
        alpha=255*max(0,min(1,t*12,(.91-t)*6))
        line([(87,15),(99,27)],alpha); line([(99,15),(87,27)],alpha)
    elif state=="waiting":
        rot=2*math.sin(p); y=-rise
        d.ellipse((83*K,12*K,101*K,30*K),outline=mark,width=3*K)
        line([(92,21),(92+5*math.sin(p),21-5*math.cos(p))],width=2.5)
    elif state=="running":
        x=2.7*math.sin(p); y=-3*rise; rot=4*math.sin(p)
        sx+=.045*math.sin(p); sy-=.045*math.sin(p)
        for i in range(2):
            line([(18+3*math.sin(p)+6*i,26-8*i),(30+6*i,26-8*i)],150+90*rise,3)
    elif state=="sleeping":
        face_mix=1; sy+=.035*rise; y=-1.6*rise
        alpha=255*math.sin(math.pi*t)**.8
        line([(85,21-7*t),(98,21-7*t),(87,30-7*t),(100,30-7*t)],alpha,3)
    elif state=="waking":
        u=min(1,max(0,(t-.16)/.28))
        face_mix=1-u*u*(3-2*u)
        lift=math.sin(math.pi*min(1,max(0,(t-.14)/.80)))**2
        y=-6*lift; rot=-6*lift; sy+=.055*lift
        for p1,p2 in [((86,23),(84,15)),((93,23),(98,15)),((98,28),(105,25))]:
            line([p1,p2],255*lift,3)
    other=failed if state=="failure" else asleep
    art=awake if not face_mix else other if face_mix==1 else Image.blend(awake,other,face_mix)
    art=pose(art,x,y,rot,sx,sy)
    if pulse:
        strength=(1-math.cos(p*cycles[state]))/2
        art=ImageOps.expand(art,64*K)
        signs=ImageOps.expand(signs,64*K)
        echo=(1-math.cos(p*cycles[state]-math.tau*.13))/2
        glow=working_aura(np.asarray(art.getchannel('A'))/255.,[103,216,83],K*.86,strength,echo)
        edge=np.asarray(glow.getchannel('A'))
        assert max(edge[0].max(),edge[-1].max(),edge[:,0].max(),edge[:,-1].max())<=1,(state,t,'crop')
    else:
        glow=pose(halo,x,y,rot,sx,sy)
    layers=[glow,art]
    body=layers[1].getchannel("A")
    visible=body.point(lambda v:255 if v>55 else 0)
    for w in [S,44]:
        lhs=visible.resize((w,w),Image.Resampling.LANCZOS).point(lambda v:255 if v>24 else 0)
        rhs=signs.getchannel("A").resize((w,w),Image.Resampling.LANCZOS).point(lambda v:255 if v>24 else 0)
        assert not ImageChops.multiply(lhs,rhs).getbbox(), (state,t,w,"overlap")
    outer=ImageChops.subtract(layers[0].getchannel("A"),body)
    assert outer.getextrema()[1]>45,(state,t,"halo")
    if pulse:
        mini=outer.resize((44,44),Image.Resampling.LANCZOS)
        peak=mini.getextrema()[1]
        assert peak>22 and (strength<.98 or peak>68),(state,t,peak)
    result=Image.alpha_composite(Image.alpha_composite(*layers),signs)
    side=512 if pulse else 160
    return result.resize((side,side),Image.Resampling.LANCZOS)

if __name__=="__main__":
    for name,count in (ticks|({"awake":32} if pulse else {})).items():
        frames=[frame(name,i/(count-1 if name=="waking" else count)) for i in range(count)]
        frames[0].save(OUT/(name+".webp"),save_all=True,append_images=frames[1:],duration=50,loop=1 if name=="waking" else 0,lossless=True,method=3)
        frames[count//2].save(OUT/(name+"-still.png"))
        with Image.open(OUT/(name+".webp")) as im:
            assert im.info["loop"]==(1 if name=="waking" else 0)
            duration=0
            for i in range(im.n_frames):
                im.seek(i); im.load()
                assert im.convert("RGBA").getpixel((0,0))[3]==0
                duration+=im.info["duration"]
            assert duration==count*50,(name,duration)
            print(name,im.n_frames,duration)
    # A review GIF on an opaque background, not the transparent production assets.
    titles=["思考","失败","等待","执行","休眠","唤醒"]
    font=ImageFont.truetype("/System/Library/Fonts/STHeiti Medium.ttc",15)
    clips=[]
    for name in list(ticks)+(["awake"] if pulse else []):
        timeline=[]
        with Image.open(OUT/(name+".webp")) as im:
            for i in range(im.n_frames):
                im.seek(i); tile=im.convert("RGBA").resize((106,106),Image.Resampling.LANCZOS)
                timeline.extend([tile]*(im.info["duration"]//50))
        clips.append(timeline)
    boards=[]
    for tick in range(0,144,2):
        board=Image.new("RGB",(420,264),"#212024")
        draw=ImageDraw.Draw(board)
        for j,clip in enumerate(clips[:6]):
            i=min(tick,len(clip)-1) if j==5 else tick%len(clip)
            tile=clip[i]
            if pulse and j==5 and tick>=len(clip):
                tile=clips[6][(tick-len(clip))%len(clips[6])]
            x=140*(j%3); y=130*(j//3)
            board.paste(tile,(x+17,y+1),tile)
            draw.text((x+70,y+109),titles[j],fill="#F1EFF0",font=font,anchor="mt")
        boards.append(board)
    boards[0].save(OUT/"overview.gif",save_all=True,append_images=boards[1:],duration=100,loop=0)
