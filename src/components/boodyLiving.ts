import {useEffect,type RefObject} from 'react';
import gsap from 'gsap';
import type {BoodyMood} from '../utils/boodyAnimations';

// Boody as a living character (Abdo 2026-12-20: "عايز أحس إنه كاركتر
// عايش معايا"). GSAP layer: he follows your finger/cursor with his
// whole body (eyelids/blush/glow parallax via --boody-gaze-* vars),
// shifts his weight, tilts his head at random, breathes irregularly,
// and every mood plays as a little acted sequence (anticipation ->
// action -> settle) instead of a loop. Double blink + antenna glow
// stay CSS (boodyBlink/boodyGlow) — GSAP tweening those same
// elements was invisible: a CSS animation overrides inline styles,
// and in sleep/night (CSS blink off) it wrongly opened his eyes.
// Mood acting is GSAP-only for the same reason: the old CSS mood
// keyframes on the wrapper + GSAP on the inner span double-hopped
// the body while the hands only hopped once, tearing them off the
// dock edge. Now body AND peek hands (.boody-live-hands, same
// 52x76 box/inset) get the identical GSAP transforms, so both hands
// stay glued to him and to the dock's straight top edge.
// Transform/opacity only, pauses when hidden, fully off under
// prefers-reduced-motion (gsap.matchMedia reverts live if the
// setting toggles mid-session, not just at mount).
export function useBoodyLiving(root:RefObject<HTMLElement|null>,mood:BoodyMood,peek?:boolean,nonce=0){
 useEffect(()=>{
  const el=root.current;if(!el)return;
  // Living-character animation is decoration: any GSAP/WebView
  // failure degrades to the static character, never an app crash.
  let mm:ReturnType<typeof gsap.matchMedia>;
  try{mm=gsap.matchMedia();}catch{return;}
  try{
  mm.add('(prefers-reduced-motion: no-preference)',()=>{
   const body=el.querySelector('.boody-live');if(!body)return;
   const wanderEl=el.querySelector('.boody-wander');
   const hands=peek?document.querySelector('.boody-live-hands'):null;
   const handsWander=peek?document.querySelector('.boody-wander-hands'):null;
   const targets=[body,...(hands?[hands]:[])];
   const wanderTargets=[wanderEl,...(handsWander?[handsWander]:[])].filter(Boolean) as Element[];
   const registry:any[]=[];const reg=(t:any)=>{registry.push(t);return t;};
   // Hang hunt 2026-12-24 (resume): registry only ever grew — every
   // breath (~4 s), wander and mood tween stayed forever, and the
   // visibilitychange handler iterated ALL of them on foreground.
   // After hours that is thousands of dead tweens in the resume
   // burst. Prune finished tweens whenever we schedule / resume.
   const prune=()=>{for(let i=registry.length-1;i>=0;i--){const t=registry[i];
    try{if(!t.isActive()&&t.progress()>=1)registry.splice(i,1);}catch{registry.splice(i,1);}}};
   let alive=true;let moodActive=false;
   // Irregular breathing: never the same two breaths. Scheduler is a
   // delayedCall (survives the mood timeline's overwrite:'auto'
   // killing the breath tween) and skips while a mood is acting, so
   // breathing always resumes instead of dying after the first mood
   // or after the tab was hidden (old onComplete chain did both).
   const breathe=()=>{if(!alive)return;prune();
    if(moodActive||document.hidden){reg(gsap.delayedCall(.4,breathe));return;}
    const d=1.5+Math.random()*.9;
    reg(gsap.to(targets,{scaleY:1.018,scaleX:.994,duration:d,ease:'sine.inOut',
     yoyo:true,repeat:1,transformOrigin:'50% 92%'}));
    reg(gsap.delayedCall(d*2+Math.random()*.4,breathe));};
   breathe();
   // Weight shift + curious head tilts on their own wrapper, so they
   // never fight the pointer lean / mood acting on .boody-live.
   const wander=()=>{if(!alive||!wanderTargets.length)return;
    reg(gsap.delayedCall(3.5+Math.random()*5,()=>{
     if(!alive)return;
     if(document.hidden){reg(gsap.delayedCall(1,wander));return;}
     const hold=gsap.utils.random(.6,1.6);
     reg(gsap.timeline()
      .to(wanderTargets,{rotation:gsap.utils.random(-3.2,3.2),x:gsap.utils.random(-1.6,1.6),
        duration:.7,ease:'power2.out',transformOrigin:'50% 92%'})
      .to(wanderTargets,{rotation:0,x:0,duration:1.1,ease:'elastic.out(1,.55)'},'+='+hold));
     reg(gsap.delayedCall(.7+hold+1.1,wander));
    }));};
   wander();
   // Gaze: lean toward the finger/cursor wherever it is on screen.
   // quickTo tweens are killed by a mood's overwrite:'auto' and a
   // killed quickTo never revives, so they are recreated when the
   // mood sequence completes (makeLean below).
   let leanFns:{lean:any;shift:any;dip:any}|null=null;
   const makeLean=()=>{
    const lean=gsap.quickTo(targets,'rotation',{duration:.55,ease:'power3.out'});
    const shift=gsap.quickTo(targets,'x',{duration:.55,ease:'power3.out'});
    const dip=gsap.quickTo(targets,'y',{duration:.55,ease:'power3.out'});
    reg(lean.tween);reg(shift.tween);reg(dip.tween);
    leanFns={lean,shift,dip};};
   makeLean();
   let last=0;
   // Hang hunt 2026-12-24: getBoundingClientRect on every throttled
   // pointermove forced synchronous layout whenever the dock morph /
   // tab switch had dirtied styles. Boody is fixed to the dock edge;
   // his centre moves only with the morph, so a 1 s-old rect is
   // plenty for a lean direction.
   let cachedRect:{left:number;top:number;width:number;height:number;at:number}|null=null;
   const onPointer=(e:PointerEvent)=>{
    const now=performance.now();if(now-last<50||document.hidden)return;last=now;
    if(!cachedRect||now-cachedRect.at>1000){
     const b=el.getBoundingClientRect();
     cachedRect={left:b.left,top:b.top,width:b.width,height:b.height,at:now};}
    const r=cachedRect;if(!r.width)return;
    const dx=(e.clientX-(r.left+r.width/2))/Math.max(innerWidth,1);
    const dy=(e.clientY-(r.top+r.height/2))/Math.max(innerHeight,1);
    // Eyes follow even while a mood acts (parallax vars, composed
    // with the CSS blink via the independent `translate` property).
    el.style.setProperty('--boody-gaze-x',`${gsap.utils.clamp(-2,2,dx*4).toFixed(2)}px`);
    el.style.setProperty('--boody-gaze-y',`${gsap.utils.clamp(-1.2,1.6,dy*3).toFixed(2)}px`);
    if(moodActive||!leanFns)return;
    leanFns.lean(gsap.utils.clamp(-4.5,4.5,dx*9));
    leanFns.shift(gsap.utils.clamp(-2.4,2.4,dx*5));
    leanFns.dip(gsap.utils.clamp(-1.6,2.2,dy*4));
   };
   const rest=()=>{if(!moodActive&&leanFns){leanFns.lean(0);leanFns.shift(0);leanFns.dip(0);}
    el.style.removeProperty('--boody-gaze-x');el.style.removeProperty('--boody-gaze-y');};
   // Touch/pen: no hover, so lifting the finger must un-lean him —
   // otherwise he stayed tilted toward the last tap forever.
   const onUp=(e:PointerEvent)=>{if(e.pointerType!=='mouse')rest();};
   addEventListener('pointermove',onPointer,{passive:true});
   addEventListener('pointerdown',onPointer,{passive:true});
   addEventListener('pointerup',onUp,{passive:true});
   addEventListener('pointercancel',onUp,{passive:true});
   document.addEventListener('mouseleave',rest);
   // Pause everything while hidden (timers, breath, wander, mood),
   // resume on return — rAF alone does not stop delayedCalls in
   // every WebView, and a mood must not finish unseen.
   const pausedByVis=new Set<any>();
   const vis=()=>{prune();registry.forEach(t=>{try{
     if(document.hidden){if(t.isActive()){pausedByVis.add(t);t.pause();}}
     else if(pausedByVis.has(t)){pausedByVis.delete(t);t.resume();}
    }catch{}});};
   document.addEventListener('visibilitychange',vis);
   if(document.hidden)vis();
   // Mood acting: a sequenced performance per mood change, sized to
   // finish inside BOODY_MOOD_MS so the mood timer never kills it
   // mid-hop and snaps him back (tap/gaze/cry/scratch used to).
   if(mood!=='idle'){
    moodActive=true;
    const tl=reg(gsap.timeline({defaults:{transformOrigin:'50% 92%',overwrite:'auto'},
     onComplete:()=>{moodActive=false;makeLean();}}));
    const squash=(sy:number,sx:number,d=.12)=>tl.to(targets,{scaleY:sy,scaleX:sx,duration:d,ease:'power2.in'});
    const spring=(y:number,rot=0,d=.3)=>tl.to(targets,{y,rotation:rot,scaleY:1.05,scaleX:.96,duration:d,ease:'back.out(2.2)'});
    const settle=(d=.55)=>tl.to(targets,{y:0,rotation:0,scaleY:1,scaleX:1,duration:d,ease:'elastic.out(1,.45)'});
    switch(mood){
     case 'tap':
      squash(.9,1.07,.07);spring(-6,0,.16);settle(.19);break;
     case 'surprise':case 'online-back':
      squash(.9,1.07);spring(-7);settle();break;
     case 'clap':case 'celebrate':{
      const hops=mood==='celebrate'?3:2;
      for(let i=0;i<hops;i++){squash(.88,1.09,.1);spring(mood==='celebrate'?-11:-7,i%2?2.6:-2.6,.26);
       tl.to(targets,{y:0,scaleY:.94,scaleX:1.05,duration:.16,ease:'power2.in'});}
      settle(.5);break;}
     case 'cry':
      tl.to(targets,{y:2.5,rotation:-2,scaleY:.97,duration:.35,ease:'sine.out'})
        .to(targets,{rotation:2,duration:.4,ease:'sine.inOut',yoyo:true,repeat:2});
      settle(.45);break;
     case 'money':case 'check':case 'wink':case 'headphones':case 'eid':
      squash(.92,1.06);spring(-4.5,-1.6);settle();break;
     case 'scratch':case 'dizzy':case 'clock':
      tl.to(targets,{rotation:-3.4,duration:.28,ease:'power2.out'})
        .to(targets,{rotation:3,duration:.38,ease:'sine.inOut',yoyo:true,repeat:2});
      settle(.45);break;
     case 'theme-spin':
      tl.to(targets,{rotationY:360,duration:.8,ease:'power2.inOut'})
        .set(targets,{rotationY:0});break;
     case 'gaze-left':case 'gaze-right':{
      const dir=mood==='gaze-left'?-1:1;
      tl.to(targets,{x:dir*2.2,rotation:dir*2.4,duration:.35,ease:'power3.out'})
        .to(targets,{x:0,rotation:0,duration:.5,ease:'elastic.out(1,.5)'},'+=0.3');break;}
     case 'alert':
      tl.to(targets,{y:-3.5,scaleY:1.04,duration:.3,ease:'back.out(2.5)'})
        .to(targets,{y:0,scaleY:1,duration:.5,ease:'bounce.out'});break;
     case 'update':
      // Finite bob burst, then idle life resumes (CSS static pose
      // stays); an infinite repeat would suppress lean/breathe for
      // as long as the update banner stands.
      tl.to(targets,{y:3,duration:.45,ease:'sine.inOut',yoyo:true,repeat:5});break;
     case 'sleep':case 'night':
      tl.to(targets,{y:2,rotation:1.8,scaleY:.985,duration:1.1,ease:'sine.inOut',
        yoyo:true,repeat:3});break;
     case 'thinking':
      tl.to(targets,{rotation:-2.2,duration:.45,ease:'sine.inOut',yoyo:true,repeat:5});break;
     default:
      moodActive=false;break;
    }
    if(!tl.getChildren().length)moodActive=false;
   }
   return ()=>{alive=false;
    removeEventListener('pointermove',onPointer);
    removeEventListener('pointerdown',onPointer);
    removeEventListener('pointerup',onUp);
    removeEventListener('pointercancel',onUp);
    document.removeEventListener('mouseleave',rest);
    document.removeEventListener('visibilitychange',vis);
    el.style.removeProperty('--boody-gaze-x');
    el.style.removeProperty('--boody-gaze-y');};
  });
  }catch{/* static character stays */}
  return ()=>{try{mm.revert();}catch{/* noop */}};
 },[root,peek,mood,nonce]);
}
