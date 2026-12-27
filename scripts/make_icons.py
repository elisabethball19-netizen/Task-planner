# Usage: python3 scripts/make_icons.py <out folder> meals|tasks|today
# The Smorgas icons (her pick 2026-12-27): a goose in a scarf of the seven day colors, with a badge that says which app it is.
# Writes every size, plus the test- versions with the gold frame. Meal Rotation's icons are made here too:
#   python3 scripts/make_icons.py <meal-rotation clone>/icons meals
#   python3 scripts/make_icons.py icons tasks ; python3 scripts/make_icons.py today/icons today
# Needs playwright and Pillow (only to make the icons, never in the app). Another Chromium: add its path at the end.
import io,sys
from PIL import Image
from playwright.sync_api import sync_playwright
out,app=sys.argv[1],sys.argv[2]
GREEN,CREAM,ORANGE,GOLD='#02442c','#faf0e6','#f4a04c','#d09a35'
DAYS=['#d3e7b4','#fbd583','#dfb9ec','#fcbb98','#aeeeda','#fbaabb','#b9cbf8']
SYMBOL={
'meals':f'<g fill="none" stroke="{GREEN}" stroke-linecap="round" stroke-width="8"><path d="M-46-52v34M-33-52v34M-20-52v34"/><path d="M-46-22q0 17 13 17t13-17" fill="{GREEN}"/><path d="M-33 0v50M30 0v50" stroke-width="16"/></g><ellipse cx="30" cy="-27" rx="20" ry="30" fill="{GREEN}"/>',
'tasks':f'<path d="M-44 2l28 30L44-32" fill="none" stroke="{GREEN}" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>',
'today':f'<g stroke="{GREEN}" stroke-width="13" stroke-linecap="round" fill="none"><circle r="18"/>'+''.join(f'<path d="M0-40v-13" transform="rotate({i*45})"/>' for i in range(8))+'</g>'}
BODY='M70 238C112 278 180 262 226 262C280 262 294 226 291 170C288 104 300 56 347 56C383 56 400 80 398 106C396 130 372 142 364 162C356 192 374 240 382 284C398 366 332 414 242 414C144 414 74 338 70 238Z'
stripes=''.join(f'<rect x="250" y="{168+i*9}" width="150" height="10" fill="{c}" transform="rotate(-6 330 200)"/>' for i,c in enumerate(DAYS))
ART=f'''<rect width="512" height="512" rx="112" fill="{GREEN}"/>
<g transform="translate(-22 -6) scale(.98)">
<path d="M212 404v44h26M278 404v44h26" stroke="{ORANGE}" stroke-width="13" stroke-linecap="round" fill="none"/>
<path d="M394 84Q434 92 450 112Q426 128 388 128Z" fill="{ORANGE}" stroke="{ORANGE}" stroke-width="6" stroke-linejoin="round"/>
<path d="{BODY}" fill="{CREAM}"/><circle cx="354" cy="94" r="10" fill="{GREEN}"/>
<clipPath id="neck"><path d="{BODY}"/></clipPath><g clip-path="url(#neck)">{stripes}</g>
<path d="M294 212q-36 2-58 28l22 16q14-20 40-24z" fill="{DAYS[5]}"/><path d="M292 218q-18 22-14 52l26-2q-4-22 8-40z" fill="{DAYS[1]}"/>
<path d="M128 300C160 352 232 362 276 312" fill="none" stroke="#dccdbb" stroke-width="11" stroke-linecap="round"/></g>
<circle cx="388" cy="388" r="92" fill="{GREEN}"/><circle cx="388" cy="388" r="79" fill="{CREAM}"/><g transform="translate(388 389) scale(.95)">{SYMBOL[app]}</g>'''
def svg(test,size,square):
    # same outer size as the first icons (a thin clear edge); test: a gold frame around it
    inner=f'<rect width="512" height="512" rx="128" fill="{GOLD}"/><svg x="46" y="46" width="420" height="420" viewBox="0 0 512 512">{ART}</svg>' if test else ART
    back=f'<rect width="512" height="512" fill="{GOLD if test else GREEN}"/>' if square else ''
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
