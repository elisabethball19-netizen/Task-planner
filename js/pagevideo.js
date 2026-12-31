/* "See what this page does" (S362): a short moving picture of each page's features, with captions and no sound. It is drawn here instead of being a video file, so it
   works offline, and the words can be changed by hand. THE WORDS AND SCENES ARE IN js/pagevideos.js, with instructions at its top; this file only plays them.
   Copied from Smorgas Board's pagevideo.js (2026-12-31): everything down to "which video belongs" is the same code, except the goose's hat.
   Also loaded by Smorgas Today. pageVideoStage(page).render(seconds) draws any moment, which is also how the video files for friends are made. */
const PAGE_VIDEO_HATS = {
  chored: `<g transform="translate(344 76) rotate(-6) scale(1.1)"><path d="M-60 0C-62 -64 -34 -86 2 -86C40 -86 64 -58 62 0Z" fill="#ffc933" stroke="#02442c" stroke-width="9" stroke-linejoin="round"/><path d="M-14 -84Q2 -98 18 -84L20 -8H-16Z" fill="#ffe08a"/><path d="M-66 -4H88Q94 12 78 14H-62Q-76 8 -66 -4Z" fill="#f0b31e"/></g>`,
  today: `<g transform="translate(342 64) rotate(-8) scale(1.05)"><path d="M-50 -4C-50 -56 -30 -72 2 -72C36 -72 54 -52 52 -4Z" fill="#f3d48a" stroke="#02442c" stroke-width="8"/><path d="M-50 -38Q0 -26 52 -38V-12Q0 -2 -50 -12Z" fill="#b9cbf8"/><ellipse cx="2" cy="2" rx="102" ry="19" fill="#ecc673" stroke="#02442c" stroke-width="7"/><path d="M-80 2Q0 14 84 2" stroke="#d3a851" stroke-width="4" fill="none"/></g>`
};
const pageVideoGoose = key => `<svg class="pv-goose" viewBox="40 -90 430 545" aria-hidden="true"><path d="M212 404v44h26M278 404v44h26" stroke="#f4a04c" stroke-width="14" stroke-linecap="round" fill="none"/><path d="M394 84Q434 92 450 112Q426 128 388 128Z" fill="#f4a04c" stroke="#f4a04c" stroke-width="6" stroke-linejoin="round"/><path d="M70 238C112 278 180 262 226 262C280 262 294 226 291 170C288 104 300 56 347 56C383 56 400 80 398 106C396 130 372 142 364 162C356 192 374 240 382 284C398 366 332 414 242 414C144 414 74 338 70 238Z" fill="#faf0e6"/><ellipse class="pv-eye" cx="358" cy="102" rx="10.5" ry="10.5" fill="#02442c"/><path class="pv-wing" d="M128 300C160 352 232 362 276 312" fill="none" stroke="#dccdbb" stroke-width="12" stroke-linecap="round"/><g class="pv-hat">${PAGE_VIDEO_HATS[key === 'smorgastoday' ? 'today' : 'chored']}</g></svg>`;
const PAGE_VIDEO_BACKS=['#f59db0','#86cdb4','#f4c95d','#9dbcf0','#cfb3e2','#f4b08a'],PAGE_VIDEO_DARK='#02442c';
/* how long each action takes, in seconds */
const PAGE_VIDEO_TIMES={open:.4,close:.4,show:.4,hide:.4,up:.4,down:.35,go:.45,back:.45,on:.25,off:.25,dim:.3,scroll:.6};
function pageVideoStage(key){
 const video=PAGE_VIDEOS[key],el=(cls,html='',parent=null)=>{const d=document.createElement('div');d.className=cls;d.innerHTML=html;parent?.append(d);return d};
 const cl=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),seg=(t,a,d)=>cl((t-a)/d),mix=(a,b,p)=>a+(b-a)*p,out=p=>1-(1-p)**4,io=p=>p<.5?8*p**4:1-(-2*p+2)**4/2,over=p=>1+2.4*(p-1)**3+1.4*(p-1)**2,see=(e,o)=>{e.style.opacity=o;e.style.visibility=o>0?'inherit':'hidden'};
 const S=[0];for(const scene of video.scenes)S.push(+(S[S.length-1]+scene.secs).toFixed(3));
 const END=S[S.length-1],LENGTH=END+1.7,all=[...video.scenes.map(scene=>scene.say),['Your turn!']];
 const root=el('pv'),backs=all.map((say,i)=>{const b=el('pv-back','',root);b.style.background=i===all.length-1?PAGE_VIDEO_DARK:PAGE_VIDEO_BACKS[i%PAGE_VIDEO_BACKS.length];return b}),stage=el('pv-stage','',root);
 const heads=all.map((say,i)=>el('pv-head'+(i===all.length-1?' pv-last':''),say.map(line=>'<span><i>'+line+'</i></span>').join(''),stage));
 const phone=el('pv-phone','',stage),view=el('pv-view pv-page-'+key,'<div class="pv-page">'+video.page()+'</div>'+(video.more?video.more():'')+'<div class="pv-shade"></div>',phone),tap=el('pv-tap','',view),goose=el('pv-goose-box',pageVideoGoose(key),stage),part=q=>goose.querySelector(q);
 /* the actions of all scenes: what each drawn thing does, and when. A thing starts as the opposite of its first action (what is opened first, starts closed) */
 const find=name=>{const list=[...view.querySelectorAll('.k-'+name)];if(!list.length)console.warn('Page video '+key+': nothing is called '+name);return list};
 const moves=new Map(),taps=[],track=(e,prop,first,step)=>{if(!moves.has(e))moves.set(e,{});const m=moves.get(e);(m[prop]??={first,steps:[]}).steps.push(step)};
 const KIND={open:['fold',1],close:['fold',0],show:['see',1],hide:['see',0],up:['window',1],down:['window',0],go:['screen',1],back:['screen',0],dim:['dim',1],on:['on',1],off:['on',0]};
 video.scenes.forEach((scene,i)=>{for(const [at,action,name,extra,more]of scene.do||[]){const t=S[i]+at;for(const e of find(name)){
  if(KIND[action]){const [prop,v]=KIND[action];track(e,prop,1-v,{t,v,d:PAGE_VIDEO_TIMES[action]})}
  else if(action==='tap'){taps.push({t,e,x:extra??.5,y:more??.5});track(e,'lit',0,{t:t-.55,v:1,d:.3});track(e,'lit',0,{t:t+.3,v:0,d:.3})}
  else if(action==='drag'){taps.push({t,e,x:.5,y:.5,by:extra,d:more||.8});track(e,'dx',0,{t,v:extra[0],d:more||.8});track(e,'dy',0,{t,v:extra[1],d:more||.8});track(e,'lift',0,{t:t-.1,v:1,d:.15});track(e,'lift',0,{t:t+(more||.8),v:0,d:.15})}
  else if(action==='scroll')track(e,'up',0,{t,v:extra,d:PAGE_VIDEO_TIMES.scroll});
  else if(action==='text')track(e,'text',e.innerHTML,{t,v:typeof extra==='function'?extra():extra});
  else if(action==='type')track(e,'type',e.textContent,{t,v:extra,d:more||extra.length*.045});
  else if(action==='count')track(e,'count',extra,{t});
  else if(action==='clock')track(e,'clock',0,{t});
  else console.warn('Page video '+key+': no action called '+action)}}});
 /* the finger is there well before it taps, so it is seen even when a window then covers the spot; shorter when the tap before it is close */
 taps.sort((a,b)=>a.t-b.t);taps.forEach((p,i)=>{const before=i?taps[i-1].t+(taps[i-1].d||0)+.35:-9;p.lead=Math.max(.3,Math.min(.65,p.t-before))});const at=(m,t,ease=io)=>m.steps.reduce((v,s)=>t<=s.t?v:mix(v,s.v,ease(seg(t,s.t,s.d))),m.first);
 const place=[...view.querySelectorAll('.pv-in')],pages=[...view.querySelectorAll('.pv-page')],shade=view.querySelector('.pv-shade'),late=e=>[...e.querySelectorAll('.pv-late')];
 const act=t=>{let dark=0,away=0;for(const [e,m]of moves){let x=0,y=0,moved=false;
  if(m.fold){const v=at(m.fold,t);e.style.gridTemplateRows=v+'fr';see(e,v);e.parentElement.style.setProperty('--open',v)}
  if(m.see){const v=at(m.see,t),last=m.see.steps.filter(s=>t>s.t).pop();see(e,cl(2*v-1));y+=(last?!last.v:m.see.first)?-9*(1-v):9*(1-v);moved=true}
  if(m.dim)e.style.opacity=1-.6*at(m.dim,t);
  if(m.on){const v=at(m.on,t);e.style.setProperty('--on',v);e.classList.toggle('pv-on',v>.5)}
  if(m.lit)e.style.setProperty('--lit',at(m.lit,t));
  if(m.lift){e.classList.toggle('pv-lift',at(m.lift,t)>.5)}
  if(m.dx){x+=at(m.dx,t);y+=at(m.dy,t);moved=true}
  if(m.up){y-=at(m.up,t);moved=true}
  if(moved)e.style.transform='translate('+x+'px,'+y+'px)';
  if(m.window){const v=at(m.window,t,m.window.steps.filter(s=>t>s.t).pop()?.v?out:io);see(e,cl(v*3));e.style.transform='translateY('+(1-v)*340+'px)';dark=Math.max(dark,v)}
  if(m.screen){const v=at(m.screen,t),from=m.screen.steps.find(s=>s.v)?.t??0;e.style.visibility=v>0?'visible':'hidden';e.style.transform='translateX('+(1-v)*316+'px)';away=Math.max(away,v);late(e).forEach((line,i)=>{const p=out(seg(t,from+.2+i*.05,.4));line.style.opacity=p;line.style.transform='translateY('+(1-p)*14+'px)'})}
  const say=(m.text?m.text.steps.filter(s=>t>=s.t).pop()?.v??m.text.first:null);if(say!==null&&e.innerHTML!==say&&e.dataset.say!==say){e.innerHTML=say;e.dataset.say=say}
  if(m.type){const s=m.type.steps.filter(s=>t>=s.t).pop();e.textContent=s?s.v.slice(0,Math.ceil(s.v.length*seg(t,s.t,s.d)))+(t<s.t+s.d+.25?'|':''):m.type.first;e.classList.toggle('pv-typed',!!s)}
  if(m.clock){const s=Math.floor(Math.max(0,t-m.clock.steps[0].t));e.textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
  if(m.count){const left=Math.max(0,m.count.first-Math.floor(Math.max(0,t-m.count.steps[0].t)));e.textContent=String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0')}}
  see(shade,.5*dark);pages.forEach(p=>{p.style.transform='translateX('+-away*90+'px)'})};
 /* where the finger goes: the middle of the thing it taps, measured once the picture is on the page */
 let measured=false;const measure=()=>{place.forEach(e=>{e.style.transform=''});/* rows still sliding in at the start would put the finger off the picture */const zero=view.getBoundingClientRect(),scale=zero.width/view.offsetWidth||1;for(const p of taps){act(p.t);const r=p.e.getBoundingClientRect();p.px=(r.left-zero.left+r.width*p.x)/scale;p.py=(r.top-zero.top+r.height*p.y)/scale}measured=true};
 const hops=[.7];for(const p of taps)if(p.t+.1-hops[hops.length-1]>1.1)hops.push(p.t+.1);hops.push(END+.7);
 const render=t=>{
  t=cl(t,0,LENGTH);
  backs.forEach((b,i)=>{const p=i?out(seg(t,S[i]-.1,.55)):1;b.style.clipPath='inset('+(1-p)*100+'% 0 0 0)';b.style.visibility=p>0?'visible':'hidden'});
  heads.forEach((h,i)=>{const from=S[i]+(i?.12:.05),to=S[i+1]||99,on=t>=from&&t<to;h.style.visibility=on?'visible':'hidden';if(on)h.querySelectorAll('i').forEach((l,j)=>{const p=out(seg(t,from+j*.08,.45)),q=seg(t,to-.2,.2)**3;l.style.transform='translateY('+((1-p)*112-q*112)+'%)'})});
  const drop=seg(t,END-.15,.45)**3;phone.style.transform='translateY('+((1-out(seg(t,0,.5)))*520+drop*800)+'px)';
  if(!measured&&root.isConnected&&view.offsetWidth)measure();
  place.forEach((e,i)=>{e.style.transform='translateX('+(1-out(seg(t,.15+i*.05,.5)))*330+'px)'});
  act(t);
  let seen=0;if(measured)for(const p of taps){const d=p.by?p.d:0;if(t>=p.t-p.lead&&t<p.t+d+.35){const i=out(seg(t,p.t-p.lead,.3)),o=seg(t,p.t+d+.08,.25),press=p.by?seg(t,p.t-.08,.1)*(1-o):Math.sin(Math.PI*seg(t,p.t-.08,.2)),far=p.by?io(seg(t,p.t,d)):0;seen=i*(1-o);tap.style.transform='translate('+(p.px+far*(p.by?.[0]||0))+'px,'+(p.py+far*(p.by?.[1]||0))+'px) scale('+(1.5-.5*i)*(1-.25*press)*(1+o*.7)+')'}}see(tap,seen);
  /* the goose stands on the phone, hops when something happens, and ends in the middle */
  const end=io(seg(t,END-.2,.7));let hop=0,squash=0;for(const a of hops){const p=seg(t,a,.42),l=seg(t,a+.42,.22);if(p>0&&p<1)hop=Math.sin(Math.PI*p);if(l>0&&l<1)squash=Math.sin(Math.PI*l)}
  const come=over(seg(t,.35,.45)),bob=Math.sin(t*Math.PI*2)*.012,size=mix(.2,.44,end);
  goose.style.visibility=t>.35?'visible':'hidden';goose.style.transform='translate('+mix(303,176,end)+'px,'+(mix(168,420,end)-hop*22)+'px) scale('+size*(1+.07*squash-.03*hop)+','+size*come*(1-.1*squash+.05*hop+bob)+')';
  part('.pv-hat').setAttribute('transform','translate(0 '+(-hop*26+squash*5)+') rotate('+hop*-6+' 340 60)');part('.pv-wing').setAttribute('transform','rotate('+-hop*26+' 270 312)');part('.pv-eye').setAttribute('ry',t%2.1>1.3&&t%2.1<1.43?1.5:10.5);
 };
 render(0);return {root,stage,render,length:LENGTH,scenes:S};
}
/* which video belongs to the page she is on */
const pageVideoSeen = key => !!readHiddenTips()[`${key}-video`];
function markPageVideoSeen(key) {
  const hidden = readHiddenTips(); if (!hidden[`${key}-video`]) { hidden[`${key}-video`] = true; appStorage.write(HIDDEN_TIPS_KEY, hidden); }
  document.querySelector('.page-video-card')?.remove();
}
const pageVideoIcon = kind => `<svg viewBox="0 0 24 24" aria-hidden="true">${kind === 'play' ? '<path d="M8 5.5v13l10.5-6.5z"/>' : '<path d="M8 5h3v14H8zM13.5 5h3v14h-3z"/>'}</svg>`;
/* the card at the top of a page, once, only where js/pagevideos.js has card: true; the page's text tips wait for it (styles.css) */
function placePageVideoCard(key, view) {
  if (!PAGE_VIDEOS[key]?.card || pageVideoSeen(key) || needsWelcome()) return;
  const card = document.createElement('aside'), length = Math.round(PAGE_VIDEOS[key].scenes.reduce((sum, scene) => sum + scene.secs, 0)); card.className = 'page-video-card';
  card.innerHTML = `<button type="button" class="page-video-open"><span class="page-video-play">${pageVideoIcon('play')}</span><span><b>See what this page does</b><small>${length} seconds, no sound</small></span></button><button type="button" class="iconbtn page-video-hide" aria-label="Hide this">${icon('close')}</button>`;
  card.querySelector('.page-video-open').onclick = () => openPageVideo(key, true); card.querySelector('.page-video-hide').onclick = () => { markPageVideoSeen(key); pointAtHelp(); };
  const under = view.querySelector('.week-top') || view.querySelector('.library-tabs') || view.querySelector('.page-title-row') || view.querySelector('.view-page-title');   // under the tabs, or under the title
  if (under) under.after(card); else view.prepend(card);
}
/* S366: once for each person, after a card that showed by itself was closed or its video watched: where to find it again (Smorgas Today has no ?) */
function pointAtHelp() {
  const help = document.getElementById('help'), hidden = readHiddenTips(); if (hidden['help-again'] || !help?.getClientRects().length) return;
  hidden['help-again'] = true; appStorage.write(HIDDEN_TIPS_KEY, hidden); if (help.getBoundingClientRect().top < 0) window.scrollTo({ top: 0, behavior: 'instant' });
  const box = help.getBoundingClientRect(), note = document.createElement('div'); note.className = 'help-again'; note.setAttribute('role', 'status'); note.textContent = 'Find it again here'; note.style.top = `${box.bottom + scrollY + 9}px`; note.style.setProperty('--at', `${box.left + box.width / 2}px`); document.body.append(note); help.classList.add('help-again-lit');
  setTimeout(() => { note.remove(); help.classList.remove('help-again-lit'); }, 4500);
}
/* the row under the ?, second, on every page that has a video; This Week also has the one of Plan ahead */
const pageVideoHelpHtml = page => (page === 'week' ? ['week', 'plan'] : [page]).filter(key => PAGE_VIDEOS[key]).map(key => `<button type="button" class="help-tips-row help-video-row" data-help-video="${key}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l5.5-3.5z"/></svg><span>${key === 'plan' ? 'See what Plan ahead does' : 'See what this page does'}</span></button>`).join('');
/* the one after it in PAGE_VIDEO_ORDER (js/pagevideos.js), or nothing after the last; Smorgas Today has only its own */
function nextPageVideo(key) { const list = PAGE_VIDEO_ORDER.filter(([k]) => PAGE_VIDEOS[k]), at = list.findIndex(([k]) => k === key); return at < 0 ? null : list[at + 1] || null; }
function openPageVideo(key, fromCard = false) {
  if (document.querySelector('.page-video-dialog')) return;
  let box; const dialog = openFormDialog({ title: 'See what this page does', noSave: true, cancelLabel: 'Close video', build: body => { body.classList.add('page-video-body'); box = body; } });
  dialog.panel.closest('.form-dialog').classList.add('page-video-dialog'); playPageVideo(dialog, box, key);
  // however it is closed (X, Look around, Back), and after any video that followed it
  if (fromCard) { const watch = new MutationObserver(() => { if (box.isConnected) return; watch.disconnect(); setTimeout(pointAtHelp, 350); }); watch.observe(document.body, { childList: true, subtree: true }); }
}
/* also called by the link at the end: the next one plays in the same window, so Back still closes it in one go */
function playPageVideo(dialog, box, key) {
  const video = pageVideoStage(key), el = (tag, cls, html = '') => { const e = document.createElement(tag); if (tag === 'button') e.type = 'button'; e.className = cls; e.innerHTML = html; return e; };
  markPageVideoSeen(key);
  const parts = video.scenes.slice(0, -1).map(() => el('span', '', '<i></i>')), line = el('div', 'page-video-line'), bar = el('div', 'page-video-bar'), foot = el('div', 'page-video-foot'); line.append(...parts);
  const toggle = el('button', 'page-video-icon', pageVideoIcon('pause')), shut = el('button', 'page-video-icon page-video-close', '×'), done = el('button', 'welcome-primary', 'Look around'), again = el('button', 'page-video-again', 'Watch again'), next = nextPageVideo(key);
  shut.setAttribute('aria-label', 'Close'); bar.append(line, toggle, shut); foot.append(done);
  if (next) { const link = el('button', 'page-video-again page-video-next'); link.textContent = `Next: ${next[1]}`; link.onclick = () => playPageVideo(dialog, box, next[0]); foot.append(link); } foot.append(again);
  const words = el('p', 'page-video-words'); words.textContent = PAGE_VIDEOS[key].scenes.map(scene => scene.say.join(' ')).join(' '); video.root.setAttribute('aria-hidden', 'true');
  box.replaceChildren(words, video.root, bar, foot); shut.onclick = done.onclick = () => dialog.close();
  let time = 0, playing = true, last = 0;
  const fit = () => { const box = video.root.getBoundingClientRect(), scale = Math.min(box.width / 360, (box.height - 52) / 640); video.stage.style.transform = `translateX(${(box.width - 360 * scale) / 2}px) scale(${scale})`; };
  const draw = () => {
    video.render(time); parts.forEach((s, i) => { const from = video.scenes[i], to = video.scenes[i + 1]; s.firstChild.style.transform = `scaleX(${Math.max(0, Math.min(1, (time - from) / (to - from)))})`; });
    const end = time >= video.length - 1; foot.classList.toggle('page-video-done', end); foot.inert = !end; toggle.disabled = time >= video.length;
  };
  const frame = now => { if (!playing || !video.root.isConnected) return; time = Math.min(video.length, time + Math.min(100, now - (last || now)) / 1000); last = now; draw(); if (time < video.length) requestAnimationFrame(frame); else playing = false; };   // a pause of the phone never skips ahead
  const play = on => { playing = on; toggle.setAttribute('aria-label', on ? 'Pause' : 'Play'); toggle.innerHTML = pageVideoIcon(on ? 'pause' : 'play'); if (on) { last = 0; requestAnimationFrame(frame); } };
  toggle.onclick = () => play(!playing); again.onclick = () => { time = 0; play(true); }; video.root.onclick = () => { if (time < video.length) play(!playing); };
  new ResizeObserver(fit).observe(video.root); fit(); draw(); play(true); toggle.focus({ preventScroll: true });
}
