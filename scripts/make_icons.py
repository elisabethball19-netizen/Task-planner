# Usage: python3 scripts/make_icons.py <meal-rotation clone>/icons icons   (reads Meal Rotation, never writes there)
#        python3 scripts/make_icons.py <meal-rotation clone>/icons today/icons sun   (Today's icons: a sun instead of the check)
# Task Planner icons made from Meal Rotation's own icons: keep the ring, frame and cream badge,
# remove the fork and spoon, draw a check in the same green.
import sys
from collections import deque
from PIL import Image,ImageDraw
src,out=sys.argv[1],sys.argv[2];glyph=sys.argv[3] if len(sys.argv)>3 else 'check'
GREEN=(2,68,44,255)
def cream(p): return p[3]>200 and p[0]>225 and p[1]>215 and p[2]>200 and p[0]-p[2]<40
def make(name):
    im=Image.open(f'{src}/{name}').convert('RGBA');W,H=im.size;px=im.load()
    # cream component connected to a cream pixel near the centre
    seed=next((x,H//2-40) for x in range(W//2,W) if cream(px[x,H//2-40]))
    seen={seed};q=deque([seed])
    while q:
        x,y=q.popleft()
        for nx,ny in ((x+1,y),(x-1,y),(x,y+1),(x,y-1)):
            if 0<=nx<W and 0<=ny<H and (nx,ny) not in seen and cream(px[nx,ny]):seen.add((nx,ny));q.append((nx,ny))
    rows={}
    for x,y in seen: lo,hi=rows.get(y,(x,x));rows[y]=(min(lo,x),max(hi,x))
    cols={}
    for x,y in seen: lo,hi=cols.get(x,(y,y));cols[x]=(min(lo,y),max(hi,y))
    fill=(250,240,230,255)
    ys=sorted(rows);cy=(ys[0]+ys[-1])/2;xs=sorted(cols);cx=(xs[0]+xs[-1])/2;r=min(ys[-1]-ys[0],xs[-1]-xs[0])/2
    for y,(lo,hi) in rows.items():
        for x in range(lo,hi+1):
            if cols.get(x) and cols[x][0]<=y<=cols[x][1]: px[x,y]=fill
    # check mark, drawn at 4x and scaled down for smooth edges
    k=4;layer=Image.new('RGBA',(W*k,H*k),(0,0,0,0));d=ImageDraw.Draw(layer)
    s=r/120*k;X,Y=cx*k,cy*k
    if glyph=='sun':
        # sun: a ring and eight rounded rays, same green and stroke weight as the check
        import math
        w=int(22*s);R=30*s;d.ellipse([X-R-w/2,Y-R-w/2,X+R+w/2,Y+R+w/2],outline=GREEN,width=w)
        for i in range(8):
            a=math.pi/4*i;p1=(X+math.cos(a)*58*s,Y+math.sin(a)*58*s);p2=(X+math.cos(a)*80*s,Y+math.sin(a)*80*s)
            d.line([p1,p2],fill=GREEN,width=w)
            for p in (p1,p2): d.ellipse([p[0]-w/2,p[1]-w/2,p[0]+w/2,p[1]+w/2],fill=GREEN)
    else:
        pts=[(X-60*s,Y+4*s),(X-17*s,Y+47*s),(X+62*s,Y-42*s)];w=int(36*s)
        d.line(pts,fill=GREEN,width=w,joint='curve')
        for p in (pts[0],pts[2]): d.ellipse([p[0]-w/2,p[1]-w/2,p[0]+w/2,p[1]+w/2],fill=GREEN)
    im.alpha_composite(layer.resize((W,H),Image.LANCZOS));return im
for pre in ('','test-'):
    big=make(pre+'icon-512.png')
    for sz,name in [(512,'icon-512.png'),(192,'icon-192.png'),(48,'icon-48.png'),(32,'icon-32.png'),(16,'icon-16.png')]:
        big.resize((sz,sz),Image.LANCZOS).save(f'{out}/{pre}{name}')
    m=Image.open(f'{src}/{pre}apple-touch-icon.png').convert('RGBA');sz=m.size[0]
    bg=Image.new('RGBA',(sz,sz),m.getpixel((2,2)));bg.alpha_composite(big.resize((sz,sz),Image.LANCZOS));bg.save(f'{out}/{pre}apple-touch-icon.png')
    big.resize((48,48),Image.LANCZOS).save(f'{out}/{pre}favicon.ico',sizes=[(16,16),(32,32),(48,48)])
