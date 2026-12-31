# Usage: python3 scripts/make_icons.py <out folder> meals|tasks|today
# The Smorgas icons (her pick 2026-12-27): a goose whose hat says which app it is: chef's hat, hard hat, sun hat.
# The first ones that day had a neck scarf in the day colors and a badge; the hats replaced both.
# Smorgas Chored had a pink headscarf until 2026-12-28 (v286 and older in git).
# A border in the day colors follows the edge (her pick 2026-12-30); the test- versions have the gold frame instead.
# Phones that cut icons into circles cut that border off at the corners: a thin ring (r 222 to 240) is the version for those.
# Writes every size, plus the test- versions with the gold frame. Meal Rotation's icons are made here too:
#   python3 scripts/make_icons.py <meal-rotation clone>/icons meals
#   python3 scripts/make_icons.py icons tasks ; python3 scripts/make_icons.py today/icons today
# then copy meal-rotation/icons/icon-192.png to today/icons/meal-icon-192.png.
# Needs playwright and Pillow (only to make the icons, never in the app). Another Chromium: add its path at the end.
import io,math,sys
from PIL import Image
from playwright.sync_api import sync_playwright
out,app=sys.argv[1],sys.argv[2]
GREEN,CREAM,ORANGE,GOLD='#02442c','#faf0e6','#f4a04c','#d09a35'
PINK,BLUE='#fbaabb','#b9cbf8'
HAT={
'meals':f'''<g transform="translate(340 66) rotate(-8) scale(1.05)"><path d="M-46 8V-34C-84 -36 -92 -92 -50 -100C-40 -136 34 -138 46 -102C90 -98 86 -38 48 -34V8Q0 20 -46 8Z" fill="#fff" stroke="{GREEN}" stroke-width="9" stroke-linejoin="round"/><path d="M-46 -20Q0 -8 48 -20V8Q0 20 -46 8Z" fill="{PINK}"/><path d="M-18 -50V-72M18 -50V-72" stroke="#d9d5cd" stroke-width="8" stroke-linecap="round"/></g>''',
'tasks':f'''<g transform="translate(344 76) rotate(-6) scale(1.1)"><path d="M-60 0C-62 -64 -34 -86 2 -86C40 -86 64 -58 62 0Z" fill="#ffc933" stroke="{GREEN}" stroke-width="9" stroke-linejoin="round"/><path d="M-14 -84Q2 -98 18 -84L20 -8H-16Z" fill="#ffe08a"/><path d="M-66 -4H88Q94 12 78 14H-62Q-76 8 -66 -4Z" fill="#f0b31e"/></g>''',
'today':f'''<g transform="translate(342 64) rotate(-8) scale(1.05)"><path d="M-50 -4C-50 -56 -30 -72 2 -72C36 -72 54 -52 52 -4Z" fill="#f3d48a" stroke="{GREEN}" stroke-width="8"/><path d="M-50 -38Q0 -26 52 -38V-12Q0 -2 -50 -12Z" fill="{BLUE}"/><ellipse cx="2" cy="2" rx="102" ry="19" fill="#ecc673" stroke="{GREEN}" stroke-width="7"/><path d="M-80 2Q0 14 84 2" stroke="#d3a851" stroke-width="4" fill="none"/></g>'''}
# where the goose stands, so each hat fits
PLACE={'meals':'translate(24 88) scale(.86)','tasks':'translate(20 82) scale(.88)','today':'translate(12 58) scale(.92)'}
BODY='M70 238C112 278 180 262 226 262C280 262 294 226 291 170C288 104 300 56 347 56C383 56 400 80 398 106C396 130 372 142 364 162C356 192 374 240 382 284C398 366 332 414 242 414C144 414 74 338 70 238Z'
GOOSE=f'''<g transform="{PLACE[app]}">
<path d="M212 404v44h26M278 404v44h26" stroke="{ORANGE}" stroke-width="14" stroke-linecap="round" fill="none"/>
<path d="M394 84Q434 92 450 112Q426 128 388 128Z" fill="{ORANGE}" stroke="{ORANGE}" stroke-width="6" stroke-linejoin="round"/>
<path d="{BODY}" fill="{CREAM}"/><circle cx="358" cy="102" r="10.5" fill="{GREEN}"/>
<path d="M128 300C160 352 232 362 276 312" fill="none" stroke="#dccdbb" stroke-width="12" stroke-linecap="round"/>
{HAT[app]}</g>'''
ART=f'<rect width="512" height="512" rx="112" fill="{GREEN}"/>{GOOSE}'
# the border: colors and where each ends, clockwise in degrees from the top, as on the arrow ring of the first icon
SEG=[('#fbd785',12,60),('#e3bbea',60,124),('#fcbd99',124,176),('#afedda',176,232),('#fbacbb',232,268),('#bad0f8',268,309),('#d9ebbd',309,372)]
def at(t,r=400):return f'{256+r*math.sin(math.radians(t)):.1f} {256-r*math.cos(math.radians(t)):.1f}'
WEDGES=''.join(f'<path d="M256 256L{at(a)}A400 400 0 0 1 {at(b+.4)}Z" fill="{c}"/>' for c,a,b in SEG)
def squircle(h,n=4.2):
    f=lambda v:256+h*math.copysign(abs(v)**(2/n),v)
    return 'M'+'L'.join(f'{f(math.cos(k*math.pi/120)):.1f} {f(math.sin(k*math.pi/120)):.1f}' for k in range(240))+'Z'
BORDERED=f'<clipPath id="edge"><rect width="512" height="512" rx="112"/></clipPath><g clip-path="url(#edge)">{WEDGES}</g><path d="{squircle(226)}" fill="{GREEN}"/><g transform="translate(25.6 25.6) scale(.9)">{GOOSE}</g>'
def svg(test,size,square):
    # same outer size as the first icons (a thin clear edge); test: a gold frame around it
    inner=f'<rect width="512" height="512" rx="128" fill="{GOLD}"/><svg x="46" y="46" width="420" height="420" viewBox="0 0 512 512">{ART}</svg>' if test else BORDERED
    back=(f'<rect width="512" height="512" fill="{GOLD}"/>' if test else WEDGES) if square else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 512 512">{back}<svg x="18" y="18" width="476" height="476" viewBox="0 0 512 512">{inner}</svg></svg>'
with sync_playwright() as p:
    browser=p.chromium.launch(**({"executable_path":sys.argv[3]} if len(sys.argv)>3 else {}));page=browser.new_page()
    def draw(test,size,square=False):
        k=max(1,-(-512//size));page.set_viewport_size({'width':size*k,'height':size*k})
        page.set_content('<style>body{margin:0}svg{display:block}</style>'+svg(test,size*k,square))
        im=Image.open(io.BytesIO(page.screenshot(omit_background=True))).convert('RGBA')
        return im.resize((size,size),Image.LANCZOS)
    for test in (False,True):
        pre='test-' if test else ''
        for size in (512,192,48,32,16):draw(test,size).save(f'{out}/{pre}icon-{size}.png')
        draw(test,180,True).save(f'{out}/{pre}apple-touch-icon.png')
        draw(test,48).save(f'{out}/{pre}favicon.ico',sizes=[(16,16),(32,32),(48,48)])
    browser.close()
