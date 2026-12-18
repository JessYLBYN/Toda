"""Validate both animated formats, then assemble a time-sampled six-state contact sheet."""
import json
import sys
from bisect import bisect_right
from itertools import accumulate
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageSequence

festive = '--christmas' in sys.argv
ROOT = Path(__file__).resolve().parents[1] / 'assets/notch' / ('captain-motion-christmas' if festive else 'captain-motion-01')
data = json.loads((ROOT/'manifest.json').read_text())
members = data['characters']
assert len(members) == 30 and len({m['id'] for m in members}) == 30
side = data['side']
samples = []
frames_checked = 0
for index, member in enumerate(members):
    states = member['files']
    assert len(states) == len({s['state'] for s in states}) == 6
    for i, state in enumerate(states):
        for suffix in ('gif','webp'):
            asset = ROOT / member['id'] / (state['state']+'.'+suffix)
            with Image.open(asset) as im:
                assert im.size == (side,side) and im.n_frames > 1 and im.info['loop'] == 0, asset
                times, thumbs = [], []
                for frame in ImageSequence.Iterator(im):
                    rgba = frame.convert('RGBA')
                    assert rgba.getpixel((0,0))[3] == 0 and rgba.getbbox(), asset
                    times.append(frame.info['duration'])
                    if i == index//5 and suffix == 'webp':
                        thumbs.append(rgba.resize((69,69), Image.Resampling.LANCZOS))
                assert min(times) > 0 and sum(times) == state['durationMs'], (asset,sum(times),state)
                frames_checked += len(times)
                if thumbs:
                    samples.append((list(accumulate(times)), thumbs))
assert len(samples) == 30
print(f'Validated 360 animated exports, {frames_checked} decoded frames')
font_path = '/System/Library/Fonts/STHeiti Medium.ttc'
regular = ImageFont.truetype(font_path, 13)
bold = ImageFont.truetype(font_path, 20)
base = Image.new('RGB',(545,626),'#f7f8f6')
d = ImageDraw.Draw(base)
d.text((16,14),'小队长 · 圣诞六态选集' if festive else '小队长 · 六态动态选集',font=bold,fill='#282d2a')
for i,m in enumerate(members):
    row,col = divmod(i,5)
    if col == 0:
        d.line((13,48+row*95,531,48+row*95),fill='#d9deda')
        d.text((16,90+row*95),m['files'][row]['label'],font=regular,fill='#5d6962',anchor='lm')
    d.text((94+col*96,128+row*95),m['name'],font=regular,fill='#29312d',anchor='mm')
frames=[]
for t in range(0,3200,80):
    frame=base.copy()
    for i,(ends,thumbs) in enumerate(samples):
        img=thumbs[bisect_right(ends,t%ends[-1])]
        row,col=divmod(i,5)
        frame.paste(img,(59+col*96,49+row*95),img)
    frames.append(frame)
frames[0].save(ROOT/'contact.gif',save_all=True,append_images=frames[1:],loop=0,duration=80)
if festive:
    paper = Image.new('RGB',(780,852),'#f6f7f4')
    pen = ImageDraw.Draw(paper)
    pen.text((25,17),'小队长 · 圣诞图鉴',font=bold,fill='#72313a')
    for i, member in enumerate(members):
        y,x = divmod(i,6)
        with Image.open(ROOT/member['id']/'portrait.png') as portrait:
            with Image.open(ROOT.parent/'captains-round-01'/(member['id']+'.png')) as orig:
                for pt in [(214,368),(256,320)]:
                    assert max(abs(a-b) for a,b in zip(orig.getpixel(pt),portrait.getpixel(pt))) <= 3, member['id']
            colors=portrait.convert('RGBA').getcolors(512*512)
            assert sum(n for n,(r,g,b,a) in colors if r==206 and g==56 and b==71 and a>250)>1000,member['id']
            thumb=portrait.resize((121,121),Image.Resampling.LANCZOS)
        paper.paste(thumb,(x*128+9,y*157+51),thumb)
        pen.text((x*128+69,y*157+180),member['name'],font=regular,fill='#262b28',anchor='mm')
    paper.save(ROOT/'cast-overview.png')
