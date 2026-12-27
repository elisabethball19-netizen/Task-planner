# Usage: python3 scripts/make_icons.py <out folder> meals|tasks|today
# The Smorgas icons (her pick 2026-12-27): a goose whose hat says which app it is: chef's hat, headscarf, sun hat.
# The first ones that day had a neck scarf in the day colors and a badge; the hats replaced both.
# Writes every size, plus the test- versions with the gold frame. Meal Rotation's icons are made here too:
#   python3 scripts/make_icons.py <meal-rotation clone>/icons meals
#   python3 scripts/make_icons.py icons tasks ; python3 scripts/make_icons.py today/icons today
# then copy meal-rotation/icons/icon-192.png to today/icons/meal-icon-192.png.
# Needs playwright and Pillow (only to make the icons, never in the app). Another Chromium: add its path at the end.
import io,sys
from PIL import Image
from playwright.sync_api import sync_playwright
out,app=sys.argv[1],sys.argv[2]
GREEN,CREAM,ORANGE,GOLD='#02442c','#faf0e6','#f4a04c','#d09a35'
PINK,BLUE='#fbaabb','#b9cbf8'
SCARF='M340 46C316 45 300 54 293 74C284 98 280 116 270 136C260 156 244 170 216 182C240 196 264 196 286 189C314 184 340 174 362 160Q340 108 340 46Z'
DOTS='<g fill="#fff">'+''.join(f'<circle cx="{x}" cy="{y}" r="7"/>' for x,y in [[322,64],[304,86],[322,98],[298,116],[322,138],[284,150],[308,166],[262,176]])+'</g>'
HAT={
'meals':f'''<g transform="translate(340 66) rotate(-8) scale(1.05)"><path d="M-46 8V-34C-84 -36 -92 -92 -50 -100C-40 -136 34 -138 46 -102C90 -98 86 -38 48 -34V8Q0 20 -46 8Z" fill="#fff" stroke="{GREEN}" stroke-width="9" stroke-linejoin="round"/><path d="M-46 -20Q0 -8 48 -20V8Q0 20 -46 8Z" fill="{PINK}"/><path d="M-18 -50V-72M18 -50V-72" stroke="#d9d5cd" stroke-width="8" stroke-linecap="round"/></g>''',
'tasks':f'''<g><clipPath id="s"><path d="{SCARF}"/></clipPath><g transform="translate(-9 2)"><path d="M362 156C350 178 346 200 352 226C372 208 382 184 380 158Z" fill="#e8798f" stroke="{GREEN}" stroke-width="7" stroke-linejoin="round"/><path d="M372 160C394 168 412 182 432 206C430 176 408 152 380 146Z" fill="#f08da0" stroke="{GREEN}" stroke-width="7" stroke-linejoin="round"/></g><path d="{SCARF}" fill="#fbaabb"/><g clip-path="url(#s)">{DOTS}</g><path d="{SCARF}" fill="none" stroke="{GREEN}" stroke-width="7" stroke-linejoin="round"/><ellipse cx="363" cy="157" rx="15" ry="13" fill="#e8798f" stroke="{GREEN}" stroke-width="6"/></g>''',
'today':f'''<g transform="translate(342 64) rotate(-8) scale(1.05)"><path d="M-50 -4C-50 -56 -30 -72 2 -72C36 -72 54 -52 52 -4Z" fill="#f3d48a" stroke="{GREEN}" stroke-width="8"/><path d="M-50 -38Q0 -26 52 -38V-12Q0 -2 -50 -12Z" fill="{BLUE}"/><ellipse cx="2" cy="2" rx="102" ry="19" fill="#ecc673" stroke="{GREEN}" stroke-width="7"/><path d="M-80 2Q0 14 84 2" stroke="#d3a851" stroke-width="4" fill="none"/></g>'''}
# where the goose stands, so each hat fits; the headscarf goose looks ahead a little so the scarf clears the eye
PLACE={'meals':'translate(24 88) scale(.86)','tasks':'translate(27 60) scale(.86)','today':'translate(12 58) scale(.92)'}
EYE={'meals':358,'tasks':365,'today':358}
# the headscarf hides most of the neck, so that goose's head sits higher (her ask 2026-12-27)
LIFT={'meals':0,'tasks':55,'today':0}[app]
N=LIFT
BODY=f'M70 238C112 278 180 262 226 262C280 262 {294+(N>0)} {226-N*.4:g} 291 {170-N}C288 {104-N} 300 {56-N} 347 {56-N}C383 {56-N} 400 {80-N} 398 {106-N}C396 {130-N} 372 {142-N} 364 {162-N}C356 {192-N} 374 240 382 284C398 366 332 414 242 414C144 414 74 338 70 238Z'
ART=f'''<rect width="512" height="512" rx="112" fill="{GREEN}"/>
<g transform="{PLACE[app]}">
<path d="M212 404v44h26M278 404v44h26" stroke="{ORANGE}" stroke-width="14" stroke-linecap="round" fill="none"/>
<g transform="translate(0 {-LIFT})"><path d="M394 84Q434 92 450 112Q426 128 388 128Z" fill="{ORANGE}" stroke="{ORANGE}" stroke-width="6" stroke-linejoin="round"/></g>
<path d="{BODY}" fill="{CREAM}"/><g transform="translate(0 {-LIFT})"><circle cx="{EYE[app]}" cy="102" r="10.5" fill="{GREEN}"/></g>
<path d="M128 300C160 352 232 362 276 312" fill="none" stroke="#dccdbb" stroke-width="12" stroke-linecap="round"/>
<g transform="translate(0 {-LIFT})">{HAT[app]}</g></g>'''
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
