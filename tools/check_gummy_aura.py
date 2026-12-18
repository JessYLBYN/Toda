"""Check decoded work loops and make a dark-background review of the bright and dark phases."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

root=Path(__file__).resolve().parents[1]/"assets/notch/gummy-captains"
out=root/"motion-03/nova"
font=ImageFont.truetype("/System/Library/Fonts/STHeiti Medium.ttc",34)
bg="#1c1c1e"
samples=[]
for folder,name in [(out,"active"),(root/"motion-01/peek/pulse","awake")]:
    for path in folder.glob("*.webp"):
        with Image.open(path) as im:
            assert im.size==(512,512),path
            for i in range(im.n_frames):
                im.seek(i)
                a=np.array(im.getchannel("A"))
                assert max(a[0].max(),a[-1].max(),a[:,0].max(),a[:,-1].max())<=2,(path,i)
    with Image.open(folder/(name+".webp")) as im:
        frames=[];intensity=[]
        for i in range(im.n_frames):
            im.seek(i);tile=im.convert("RGBA")
            a=np.array(tile.getchannel("A"));yy,xx=np.where(a>228)
            line=a[round(yy.mean())]
            edge=int(np.flatnonzero(line>228)[0])
            intensity.append(int(line[edge-round(.54*(xx.max()-xx.min()+1))]))
            frames.extend([tile]*(im.info["duration"]//50))
        assert min(intensity)==0 and max(intensity)>40,(name,min(intensity),max(intensity))
        print(name,"alpha at reference rim:",min(intensity),max(intensity))
        samples.append((frames,int(np.argmin(intensity)),int(np.argmax(intensity))))

def draw_tile(board,tile,x,y):
    tile=tile.resize((452,452),Image.Resampling.LANCZOS)
    board.paste(tile,(x,y),tile)

boards=[]
for tick in range(96):
    board=Image.new("RGB",(920,516),bg);d=ImageDraw.Draw(board)
    for j,(frames,_,_) in enumerate(samples):
        draw_tile(board,frames[tick%len(frames)],460*j,0)
        d.text((460*j+226,460),["Nova","Peek"][j],font=font,fill="#d9d9dd",anchor="mt")
    boards.append(board)
boards[0].save(out/"work-aura-hd.webp",save_all=True,append_images=boards[1:],duration=50,loop=0,lossless=True,method=3)
small=[b.resize((460,258),Image.Resampling.LANCZOS) for b in boards]
small[0].save(out/"work-aura.gif",save_all=True,append_images=small[1:],duration=50,loop=0)
proof=Image.new("RGB",(920,956),bg);d=ImageDraw.Draw(proof)
for j,(frames,dim,bright) in enumerate(samples):
    for i,k in enumerate([dim,bright]):
        draw_tile(proof,frames[k],460*i,56+448*j)
for i,label in enumerate(["外圈消失","外圈显现"]):
    d.text((460*i+226,18),label,font=font,fill="#d9d9dd",anchor="mt")
proof.save(out/"aura-phases.png")
