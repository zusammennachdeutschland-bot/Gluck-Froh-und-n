import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Send,Check,X,Lightbulb,Copy,Undo2,Plus,Camera,Image,Trash2,ChevronDown} from 'lucide-react';
import {useApp} from '../context/AppContext';
import {generateAiText,extractLernstudioSetFromImages} from '../services/aiLogicService';
import {preparePageImagesForExtraction} from '../shared/components/LernstudioAiModal';
import {buildGroupTimeChangeSlots} from '../services/teacherCommandExecutors';
import {resolveActiveWeeklySessionForLesson} from '../services/zoomSessionStandardizer';
import {patchZoomMeetingForLessonReschedule} from '../services/zoomService';
import {isEffectivelyOnlineLesson} from '../utils/lessonUtils';
import {isMeetGroup} from '../utils/groupPlatformUtils';
import {buildAssistantSnapshot,buildAssistantPrompt,parseAssistantReply,proactiveBriefing,boodyBadgeCount,normalizeMemory,applyMemory,learnFromUserText,localInstantAnswer,localReportDraft,cachedReplyStale,correctWeekdays,assistantCacheKey,isPaymentMessagesQuestion,looksLikePastedTransfer,summarizeDetectedTransfers,DEFAULT_BOODY_SOUL,localDate,type AssistantAction,type MemoryEntry,type ActionLogEntry} from '../utils/aiAssistant';
import {capacitorSmsReader,localDetectionStore,scanTransferMessages,parsePastedSmsTextWithAi,ingestParsedTransfers,learnSenderMapping,markDetectedConfirmed,markDetectedDismissed,recordTransferAllocation,remainingTransferAllocations,confirmRemainderBlock,splitAmountAcrossCycles,suggestTransferAccountId,familyStudentsFor,transferChannelLabel,type DetectedTransfer} from '../services/autoPaymentDetectionService';
import {calculateDuePaymentCycles,freshShareBundleSize} from '../utils/paymentUtils';
import {BOODY_ROBOT_IMG,BOODY_PEEK_IMG,BOODY_PEEK_HANDS_IMG} from '../assets/boodyRobot';
import {boodyCounts,boodyEventMood,boodyAmbientMood,isHardQuestion,BOODY_MOOD_MS,type BoodyMood,type BoodyCounts} from '../utils/boodyAnimations';
import {getNextPrayer,getHijriDate,cairoMinutesOfDay} from '../services/worship/prayerTimes';
import {getWorshipSettings} from '../services/worship/worshipSettings';
const MEM='gluck_assistant_memory';const SOUL='gluck_assistant_soul';const HIST='gluck_assistant_history';const LOG='gluck_assistant_log';const CACHE='gluck_assistant_cache';
const load=(k:string,f:any)=>{try{return JSON.parse(localStorage.getItem(k)||'')??f}catch{return f}};
// Character: professional robot illustration, compact tucked pose in
// the chat header; on mobile he peeks from behind the dock, upper body
// only, both hands leaning on its top edge (Abdo 2026-12-19). No raised
// arm, no flying objects, no background/button.
// Outfit follows the theme accent (.boody-robot-img hue per accent).
// Avatar life only: blinking eyelids, antenna glow, gentle breathing —
// in place, no dancing/flying/bobbing; moves with the dock morph.
// Busy shows as a small amber dot.
// Mood overlays v2 (Abdo 2026-12-19: "شكلهم بدائي"): rich gradient /
// glass / glossy SVG artwork instead of flat line icons — gold coins
// with shine, glass tears, ribbon confetti, frosted badges, soft
// glows and sparkles. No emoji; theme colour leads, gold/sky accents.
const MoodOverlay:React.FC<{mood:BoodyMood;peek?:boolean}>=({mood,peek})=>{
 const top=peek?'2%':'-2%';
 const defs=(id:string)=>(
  <defs>
   <linearGradient id={`bg-${id}`} x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stopColor="#fff" stopOpacity=".95"/>
    <stop offset="55%" stopColor="var(--primary)" stopOpacity=".35"/>
    <stop offset="100%" stopColor="var(--primary)" stopOpacity=".65"/>
   </linearGradient>
   <radialGradient id={`coin-${id}`} cx=".35" cy=".3" r=".9">
    <stop offset="0%" stopColor="#fff7d6"/><stop offset="45%" stopColor="#ffd95e"/>
    <stop offset="80%" stopColor="#f5a623"/><stop offset="100%" stopColor="#d9820b"/>
   </radialGradient>
   <radialGradient id={`tear-${id}`} cx=".35" cy=".3" r=".95">
    <stop offset="0%" stopColor="#eaf7ff"/><stop offset="55%" stopColor="#7dd3fc"/>
    <stop offset="100%" stopColor="#0284c7"/>
   </radialGradient>
   <linearGradient id={`heart-${id}`} x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stopColor="#fda4af"/><stop offset="100%" stopColor="#e11d48"/>
   </linearGradient>
   <linearGradient id={`moon-${id}`} x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stopColor="#fef9c3"/><stop offset="100%" stopColor="#f59e0b"/>
   </linearGradient>
  </defs>);
 const svg=(id:string,paths:React.ReactNode,style:React.CSSProperties,cls='boody-overlay-float',size='36%')=>(
  <svg aria-hidden="true" viewBox="0 0 48 48" className={`boody-overlay ${cls}`}
   style={{width:size,height:size,filter:'drop-shadow(0 3px 5px rgba(0,0,0,.28))',...style}}>{defs(id)}{paths}</svg>);
 const badge=(id:string,inner:React.ReactNode,style:React.CSSProperties,cls='boody-overlay-float')=>svg(id,<>
   <circle cx="24" cy="24" r="20" fill={`url(#bg-${id})`} stroke="rgba(255,255,255,.85)" strokeWidth="1.6"/>
   <ellipse cx="17" cy="13" rx="9" ry="5" fill="#fff" opacity=".55" transform="rotate(-24 17 13)"/>
   {inner}</>,style,cls);
 const spark=(x:number,y:number,s:number,d:string,c='#ffd95e')=>(
  <path key={`${x}-${y}`} d={`M${x} ${y-s} Q${x+s*.18} ${y-s*.18} ${x+s} ${y} Q${x+s*.18} ${y+s*.18} ${x} ${y+s} Q${x-s*.18} ${y+s*.18} ${x-s} ${y} Q${x-s*.18} ${y-s*.18} ${x} ${y-s}Z`}
   fill={c} className="boody-sparkle" style={{animationDelay:d}}/>);
 const coin=(id:string,style:React.CSSProperties)=>svg(id,<>
   <circle cx="24" cy="24" r="19" fill={`url(#coin-${id})`} stroke="#b45309" strokeWidth="1.6"/>
   <circle cx="24" cy="24" r="14.5" fill="none" stroke="#fff3c4" strokeWidth="1.6" opacity=".8"/>
   <text x="24" y="31" textAnchor="middle" fontSize="19" fontWeight="800" fill="#92400e" fontFamily="inherit">$</text>
   <ellipse cx="16" cy="13" rx="8" ry="4.5" fill="#fff" opacity=".65" transform="rotate(-28 16 13)"/>
  </>,style,'boody-overlay-coin');
 switch(mood){
  case 'cry':return <>{['16%','56%'].map((l,i)=>svg(`cry${i}`,<>
    <path d="M24 4c6 9 11 15 11 22a11 11 0 1 1-22 0c0-7 5-13 11-22z" fill={`url(#tear-cry${i})`} opacity=".95"/>
    <ellipse cx="18.5" cy="27" rx="3.4" ry="6" fill="#fff" opacity=".75" transform="rotate(-14 18.5 27)"/>
   </>,{left:l,top:'40%',animationDelay:`${i*.45}s`},'boody-overlay-tear','30%'))}</>;
  case 'money':return <>{coin('m1',{left:'-4%',top})}{coin('m2',{right:'-4%',top,animationDelay:'.35s'})}
   {svg('ms',<>{spark(12,14,7,'0s')}{spark(36,10,5,'.4s')}{spark(38,34,6,'.8s')}</>,{left:'27%',top:'-6%'},'boody-overlay-none','46%')}</>;
  case 'check':return badge('ck',<path d="m15 25 6.5 6.5L34 18" fill="none" stroke="#fff" strokeWidth="5"
    strokeLinecap="round" strokeLinejoin="round" className="boody-check-draw"/>,{right:'-2%',top});
  case 'headphones':return svg('hp',<>
    <path d="M8 30v-6a16 16 0 0 1 32 0v6" fill="none" stroke="var(--primary)" strokeWidth="5" strokeLinecap="round"/>
    <rect x="3" y="27" width="10" height="16" rx="5" fill={`url(#bg-hp)`} stroke="rgba(255,255,255,.8)"/>
    <rect x="35" y="27" width="10" height="16" rx="5" fill={`url(#bg-hp)`} stroke="rgba(255,255,255,.8)"/>
   </>,{left:'31%',top:'-8%'},'boody-overlay-float','38%');
  case 'clock':return badge('cl',<>
    <circle cx="24" cy="24" r="13" fill="#fff" opacity=".92"/>
    <path d="M24 16v8l6 4" fill="none" stroke="var(--primary)" strokeWidth="3.4" strokeLinecap="round"/>
    <circle cx="24" cy="24" r="2.2" fill="var(--primary)"/></>,{right:'-2%',top});
  case 'prayer':case 'ramadan':return svg('mn',<>
    <path d="M36 30A17 17 0 1 1 18 6a13.5 13.5 0 0 0 18 24z" fill={`url(#moon-mn)`}/>
    {spark(38,10,5,'0s','#fde68a')}{spark(43,22,3.6,'.5s','#fde68a')}{spark(31,4,3,'.9s','#fff7d6')}
   </>,{right:'-2%',top},'boody-overlay-glow');
  case 'eid':return svg('eid',<>
    <path d="M7 34a17 13 0 0 1 34 0z" fill={`url(#bg-eid)`} stroke="rgba(255,255,255,.85)" strokeWidth="1.6"/>
    <rect x="4" y="33" width="40" height="5" rx="2.5" fill="#f59e0b"/>
    <circle cx="24" cy="17" r="4" fill={`url(#coin-eid)`}/></>,{left:'31%',top:'-9%'},'boody-overlay-float','38%');
  case 'sleep':return svg('sl',<>
    <circle cx="15" cy="35" r="7" fill="#fff" opacity=".35"/>
    <circle cx="27" cy="24" r="10" fill="#fff" opacity=".45"/>
    <text x="27" y="30" textAnchor="middle" fontSize="15" fontWeight="800" fill="var(--primary)">Z</text>
    <text x="39" y="14" textAnchor="middle" fontSize="12" fontWeight="800" fill="var(--primary)" opacity=".75">z</text>
   </>,{right:'-2%',top},'boody-overlay-float');
  case 'offline':return badge('off',<>
    <path d="M13 21a16 16 0 0 1 22 0M17.5 27a10 10 0 0 1 13 0" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" opacity=".9"/>
    <circle cx="24" cy="34" r="2.6" fill="#fff"/>
    <path d="m13 37 22-26" stroke="#f43f5e" strokeWidth="4.4" strokeLinecap="round"/></>,{right:'-2%',top});
  case 'update':return badge('up',<path d="M24 13v17m0 0 7.5-7.5M24 30l-7.5-7.5" fill="none" stroke="#fff"
    strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>,{right:'-2%',top},'boody-overlay-bob');
  case 'wink':return svg('wk',<>
    <path d="M24 41S8 31 5.6 20.4A9.6 9.6 0 0 1 24 11a9.6 9.6 0 0 1 18.4 9.4C40 31 24 41 24 41z" fill={`url(#heart-wk)`}/>
    <ellipse cx="16" cy="17" rx="5" ry="3.4" fill="#fff" opacity=".7" transform="rotate(-24 16 17)"/>
   </>,{right:'-2%',top},'boody-overlay-heart');
  case 'scratch':return badge('sc',<>
    <text x="24" y="33" textAnchor="middle" fontSize="26" fontWeight="800" fill="#fff">?</text></>,{right:'-2%',top});
  case 'dizzy':return svg('dz',<>
    <path d="M24 24a3.5 3.5 0 1 1 3.5 3.5 7 7 0 1 1-7-7 11 11 0 1 1 11 11" fill="none"
     stroke="var(--primary)" strokeWidth="3.6" strokeLinecap="round"/>
    {spark(40,8,4,'0s')}{spark(7,38,4,'.5s')}</>,{right:'-2%',top},'boody-overlay-spin-slow');
  case 'clap':return svg('cp',<>{spark(8,16,6,'0s')}{spark(40,14,7,'.25s')}{spark(24,5,5,'.5s')}
    {spark(5,34,4,'.4s','#fff')}{spark(43,34,4,'.15s','#fff')}</>,
    {left:'24%',top:'-10%'},'boody-overlay-none','52%');
  case 'celebrate':return <>{[
    [4,'#f59e0b',0],[16,'var(--primary)',.15],[28,'#38bdf8',.3],[42,'#f43f5e',.1],
    [56,'#a78bfa',.4],[68,'#34d399',.22],[80,'#ffd95e',.35],[90,'var(--primary)',.05],
   ].map(([l,c,d],i)=><span key={i} aria-hidden="true"
     className={`boody-overlay boody-confetti-piece ${i%3===0?'boody-confetti-ribbon':i%3===1?'boody-confetti-dot':'boody-confetti-star'}`}
     style={{left:`${l}%`,top:'-4%',background:c as string,animationDelay:`${d}s`}}/>)}
   {svg('cb',<>{spark(10,12,6,'0s')}{spark(38,8,7,'.3s')}{spark(24,20,5,'.6s','#fff')}</>,
     {left:'26%',top:'-12%'},'boody-overlay-none','48%')}</>;
  case 'thinking':return <>{[0,1,2].map(i=><span key={i} aria-hidden="true"
    className="boody-overlay boody-think-dot" style={{right:`${i*15}%`,top:'-2%',animationDelay:`${i*.22}s`}}/>)}</>;
  default:return null;
 }};
const Character:React.FC<{busy?:boolean;peek?:boolean;float?:boolean;mood?:BoodyMood}>=({busy,peek,float,mood='idle'})=>(
 <span className={`relative w-full h-full ${float?(peek?'inline-flex sm:hidden':'hidden sm:inline-flex'):'inline-flex'}`}>
  <span className={peek?'boody-peek-lean relative block w-full h-full':'relative block w-full h-full'}>
  <span className={`boody-mood boody-mood-${mood} relative block w-full h-full`}>
  <span className="boody-breathe relative block w-full h-full">
   <img src={peek?BOODY_PEEK_IMG:BOODY_ROBOT_IMG} alt="" aria-hidden="true" draggable={false} className="boody-robot-img w-full h-full object-contain select-none"/>
   <span aria-hidden="true" className="boody-antenna-glow" style={peek?{left:'27%',top:'1%'}:{left:'35%',top:'0%'}}/>
   <span aria-hidden="true" className="boody-eyelid" style={peek?{left:'34%',top:'38%'}:{left:'38%',top:'31.5%'}}/>
   <span aria-hidden="true" className="boody-eyelid" style={peek?{left:'63%',top:'36.5%'}:{left:'57%',top:'31.5%'}}/>
   <MoodOverlay mood={mood} peek={peek}/>
  </span>
  </span>
  </span>
  {busy&&<span className={`absolute ${peek?'top-8 end-0':'bottom-0 end-0'} w-3 h-3 rounded-full bg-amber-400 border-2 border-surface`}/>}
 </span>);
export const AiAssistantView:React.FC=()=>{
 const app:any=useApp();const [open,setOpen]=useState(false);
 const [msgs,setMsgs]=useState<any[]>(()=>load(HIST,[]));const [input,setInput]=useState('');const [busy,setBusy]=useState(false);const [pending,setPending]=useState<AssistantAction[]|null>(null);const [log,setLog]=useState<ActionLogEntry[]>(()=>load(LOG,[]));const [memory,setMemory]=useState<MemoryEntry[]>(()=>normalizeMemory(load(MEM,[])));
 const busyRef=useRef(false);const setBusyBoth=(v:boolean)=>{busyRef.current=v;setBusy(v);};
 const scrollRef=useRef<HTMLDivElement>(null);const fileRef=useRef<HTMLInputElement>(null);const cameraRef=useRef<HTMLInputElement>(null);const [attachOpen,setAttachOpen]=useState(false);
 const videoRef=useRef<HTMLVideoElement>(null);const streamRef=useRef<MediaStream|null>(null);const [camOpen,setCamOpen]=useState(false);const [camError,setCamError]=useState('');
 const [images,setImages]=useState<any[]>([]);const [pendingSet,setPendingSet]=useState<any>(null);const [transfers,setTransfers]=useState<DetectedTransfer[]>([]);const [soul,setSoul]=useState<string>(()=>{try{return localStorage.getItem(SOUL)||DEFAULT_BOODY_SOUL}catch{return DEFAULT_BOODY_SOUL}});const [briefOpen,setBriefOpen]=useState(()=>load(HIST,[]).length===0);const [briefDay,setBriefDay]=useState<string>(()=>{try{return localStorage.getItem('gluck_assistant_brief_day')||''}catch{return ''}});const [clearAsk,setClearAsk]=useState(false);const [dayTick,setDayTick]=useState(0);const [soulOpen,setSoulOpen]=useState(false);const [soulDraft,setSoulDraft]=useState('');const [memDraft,setMemDraft]=useState('');
 const dueCycles=useMemo(()=>{try{return calculateDuePaymentCycles(app.students||[],app.groups||[],app.lessons||[],app.payments||[])}catch{return[]}},[app.students,app.groups,app.lessons,app.payments]);
 const reloadTransfers=async()=>{try{const list=await localDetectionStore.loadDetected();const pend=list.filter((d:any)=>d.status==='pending');setTransfers(pend);return pend;}catch{return[];}};
 useEffect(()=>{reloadTransfers();if(open)setDayTick(t=>t+1);},[open]);
 const snapshot=useMemo(()=>buildAssistantSnapshot({...app,dueCycles}),[dueCycles,app.students,app.groups,app.lessons,app.payments,app.todos,app.homeworkAssignments,app.financeAccounts,app.financeTransactions,app.lernstudioSets,app.certificates,app.notifications,app.recentlyDeleted,app.financeRecurring,app.financeInstallments,app.schoolNotes,app.theme,app.language,app.accentColor,app.profile,app.hodStudents,app.hodComplaints,app.hodActionPlans,app.hodVisits,app.autoSyncEnabled,app.isSyncReady,app.lastBackupTime,dayTick]);
 const brief=useMemo(()=>{const b=proactiveBriefing(snapshot);return transfers.length?[`عندك ${transfers.length} تحويل دفع مستني تأكيدك — اسألني «مين دفع؟».`,...b].slice(0,6):b;},[snapshot,transfers.length]);
 useEffect(()=>{const el=scrollRef.current;if(!el)return;const go=()=>{el.scrollTop=el.scrollHeight;};requestAnimationFrame(go);const id=setTimeout(go,80);return ()=>clearTimeout(id);},[msgs,busy,open,pending,briefOpen]);
 // --- Boody mood system (28 animations) ---
 const [eventMood,setEventMood]=useState<BoodyMood|null>(null);
 const [ambientTick,setAmbientTick]=useState(0);
 const moodTimer=useRef<any>(null);
 const playMood=(m:BoodyMood)=>{setEventMood(m);clearTimeout(moodTimer.current);
  moodTimer.current=setTimeout(()=>setEventMood(null),BOODY_MOOD_MS[m]??1800);};
 const playMoodRef=useRef(playMood);playMoodRef.current=playMood;
 const eventMoodRef=useRef<BoodyMood|null>(null);eventMoodRef.current=eventMood;
 // Event moods from real data changes; first sight is baseline only.
 const countsRef=useRef<BoodyCounts|null>(null);
 useEffect(()=>{const next=boodyCounts(app,snapshot.today);
  const m=boodyEventMood(countsRef.current,next);countsRef.current=next;
  if(m&&!open)playMoodRef.current(m);
 },[app.lessons,app.payments,app.homeworkAssignments,snapshot.today]);
 // Online/offline + theme spin + OTA-ready + idle/sleep/wake.
 const [online,setOnline]=useState(()=>typeof navigator==='undefined'||navigator.onLine!==false);
 const [updateReady,setUpdateReady]=useState(()=>{try{return !!localStorage.getItem('dl_ota_ready_bundle')}catch{return false}});
 const lastActRef=useRef(Date.now());const wasSleepRef=useRef(false);
 useEffect(()=>{
  const on=()=>{setOnline(true);playMoodRef.current('online-back');};
  const off=()=>setOnline(false);
  const ota=()=>setUpdateReady(true);
  const act=()=>{const idle=Date.now()-lastActRef.current;lastActRef.current=Date.now();
   if(wasSleepRef.current&&idle>=5*60*1000){wasSleepRef.current=false;playMoodRef.current('surprise');}
   if(idle>=60000)setAmbientTick(t=>t+1);};
  window.addEventListener('online',on);window.addEventListener('offline',off);
  window.addEventListener('gluck-ota-ready',ota);
  window.addEventListener('pointerdown',act,{passive:true});
  window.addEventListener('keydown',act);
  const minute=setInterval(()=>setAmbientTick(t=>t+1),60000);
  return ()=>{window.removeEventListener('online',on);window.removeEventListener('offline',off);
   window.removeEventListener('gluck-ota-ready',ota);
   window.removeEventListener('pointerdown',act);window.removeEventListener('keydown',act);
   clearInterval(minute);};
 },[]);
 const accentRef=useRef<any>(undefined);
 useEffect(()=>{if(accentRef.current===undefined){accentRef.current=app.accentColor;return;}
  if(accentRef.current!==app.accentColor){accentRef.current=app.accentColor;if(!open)playMoodRef.current('theme-spin');}
 },[app.accentColor]);
 // Idle gaze: alternate sides every ~9-15s, never while open/busy/hidden.
 useEffect(()=>{if(open||busy)return;let alive=true;let wait:any;let hold:any;let side=0;
  const reduced=typeof matchMedia!=='undefined'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduced)return;
  const schedule=()=>{wait=setTimeout(()=>{if(!alive||document.hidden){schedule();return;}
    if(Date.now()-lastActRef.current<5000||eventMoodRef.current){schedule();return;}
    playMoodRef.current(side++%2?'gaze-left':'gaze-right');schedule();
   },9000+Math.random()*6000);};
  schedule();
  return ()=>{alive=false;clearTimeout(wait);clearTimeout(hold);};
 },[open,busy]);
 const mood:BoodyMood=useMemo(()=>{void ambientTick;
  if(eventMood)return eventMood;
  const now=new Date();const mins=cairoMinutesOfDay(now);
  let minutesToPrayer:number|null=null;
  try{const s=getWorshipSettings();const np=getNextPrayer(now,{cityId:s.cityId,asrMethod:s.asrMethod});
   minutesToPrayer=np?Math.round(np.msUntil/60000):null;}catch{}
  const hijri=getHijriDate(now);
  const lessonSoon=(app.lessons||[]).some((l:any)=>l.date===snapshot.today&&!['completed','cancelled'].includes(l.status)
   &&(()=>{const [h,m]=String(l.time||'').split(':').map(Number);const start=(h||0)*60+(m||0);return start-mins>=0&&start-mins<=15;})());
  const unread=(app.notifications||[]).filter((n:any)=>n&&!n.read&&!n.deletedAt).length;
  const idleMs=Date.now()-lastActRef.current;
  if(idleMs>=5*60*1000)wasSleepRef.current=true;
  return boodyAmbientMood({hour:Math.floor(mins/60),weekday:new Date(snapshot.today+'T12:00:00Z').getUTCDay(),
   hijriMonth:hijri.month,hijriDay:hijri.day,minutesToPrayer,lessonSoon,
   unread,online,idleMs,busy,updateReady});
 },[eventMood,ambientTick,app.lessons,app.notifications,snapshot.today,online,busy,updateReady]);
 const save=(m:any[])=>{const capped=m.slice(-40);setMsgs(capped);try{localStorage.setItem(HIST,JSON.stringify(capped))}catch{}};
 const dropCache=()=>{try{localStorage.removeItem(CACHE)}catch{}};

 const reportTransfers=(base:any[],pend:DetectedTransfer[],prefix:string)=>{
  if(!pend.length){save([...base,{role:'assistant',text:prefix+'مفيش تحويلات دفع مستنية تأكيد.'}]);return;}
  const lines=summarizeDetectedTransfers(pend,app.students||[]);
  save([...base,{role:'assistant',text:prefix+'لقيت '+pend.length+' تحويل مستني تأكيدك:\n'+lines.map((l,i)=>(i+1)+'. '+l.text).join('\n')+'\nالتسجيل مش بيحصل لوحده — أكد من الكروت اللي تحت.'}]);};
 const scanPayments=async(base:any[])=>{setBusyBoth(true);
  try{const sum=await scanTransferMessages(capacitorSmsReader,localDetectionStore,app.students||[],dueCycles);
   const pend=await reloadTransfers();
   if(!sum.available)save([...base,{role:'assistant',text:'قراءة الرسائل بتشتغل على الموبايل بس. هنا الصق نص رسالة التحويل في الشات وأنا أقرأها، أو افتح المالية واكشف الدفع من هناك.'}]);
   else if(!sum.permissionGranted)save([...base,{role:'assistant',text:'محتاج إذن قراءة الرسائل عشان أفحص تحويلات الدفع — فعّله من إعدادات التطبيق وبعدين اسألني «مين دفع؟» تاني.'}]);
   else reportTransfers(base,pend,'فحصت رسائل آخر أسبوع. ');
  }catch{save([...base,{role:'assistant',text:'تعذر فحص الرسائل، جرب تاني.'}]);}setBusyBoth(false);};
 const confirmTransfer=async(t:DetectedTransfer)=>{if(busyRef.current)return;
  const student=(app.students||[]).find((x:any)=>x.id===t.suggestedStudentId);if(!student)return;
  const familyIds=new Set(familyStudentsFor(student.id,app.students||[]).map((x:any)=>x.id));
  const ids=t.matchedCycleIds?.length?t.matchedCycleIds:(t.matchedCycleId?[t.matchedCycleId]:[]);
  const selected=dueCycles.filter((c:any)=>familyIds.has(c.studentId)&&ids.includes(c.id));
  if(!selected.length||t.amount<=0)return;
  const block=confirmRemainderBlock(t,selected);
  if(block){save([...msgs,{role:'assistant',text:'فيه جزء من التحويل ده اتسجل قبل كده والباقي محتاج مراجعة من كارت كشف الدفع في المالية عشان ما يتسجلش مرتين.'}]);return;}
  const remaining=remainingTransferAllocations(t,selected);
  const allocations=splitAmountAcrossCycles(remaining.amountLeft,remaining.cycles);
  const accountId=suggestTransferAccountId(t,app.financeAccounts||[])||(app.financeAccounts||[])[0]?.id;
  setBusyBoth(true);let failed=0;const names:string[]=[];try{
  for(const {cycle,amountPaid} of allocations){
   const cs=(app.students||[]).find((x:any)=>x.id===cycle.studentId)||student;
   const res=await app.markCyclePaymentPaid({studentId:cycle.studentId,studentName:cs.name,groupId:cycle.groupId,groupName:cycle.groupName,amountDue:cycle.amountDue,amountPaid,lessonDates:cycle.lessonDates,lessonIds:cycle.lessonIds,existingPaymentRecordId:cycle.existingPaymentRecordId,bundleSize:freshShareBundleSize(cycle),notes:'تحويل '+transferChannelLabel(t.source)+' — مرجع '+t.reference,accountId:accountId||undefined,paidDate:t.transferDateIso?String(t.transferDateIso).slice(0,10):undefined});
   if(res?.ok){names.push(cs.nameAr||cs.name);await recordTransferAllocation(localDetectionStore,t.id,{cycleId:cycle.id,studentId:cycle.studentId,amount:amountPaid});}
   else failed++;}
  if(failed){await reloadTransfers();save([...msgs,{role:'assistant',text:'تعذر تسجيل بعض الدورات — اللي اتسجل محفوظ ومش هيتكرر، راجع الباقي من المالية.'}]);setBusyBoth(false);return;}
  await learnSenderMapping(localDetectionStore,t,student.id);
  await markDetectedConfirmed(localDetectionStore,t.id);
  await reloadTransfers();setBusyBoth(false);
  save([...msgs,{role:'assistant',text:'تمام، سجلت '+t.amount+' جنيه دفعة لـ '+[...new Set(names)].join('، ')+' واتعلمت إن المرسل ده بتاعهم.'}]);}catch{await reloadTransfers();setBusyBoth(false);save([...msgs,{role:'assistant',text:'تعذر تسجيل التحويل — اللي اتسجل محفوظ ومش هيتكرر، راجع من المالية.'}]);}};
 const dismissTransfer=async(t:DetectedTransfer)=>{if(busyRef.current)return;await markDetectedDismissed(localDetectionStore,t.id);await reloadTransfers();};
 const pickImages=async(e:any)=>{const files=Array.from(e.target.files||[]).slice(0,6-images.length);e.target.value='';if(!files.length)return;try{const {inputs,errors}=await preparePageImagesForExtraction(files as File[],images.length+1);setImages([...images,...inputs].slice(0,6));if(errors.length)save([...msgs,{role:'assistant',text:errors.join(' ')}]);}catch{save([...msgs,{role:'assistant',text:'تعذرت قراءة الصور.'}]);}};
 // Native capture: Android WebView ignores <input capture> and opens the
 // gallery, so the camera button opens an in-app camera (getUserMedia, same
 // proven path as the QR pairing scanner) and captures frames to the same
 // image pipeline. File-input capture stays only as a no-camera fallback.
 const stopCamera=()=>{streamRef.current?.getTracks().forEach(t=>t.stop());streamRef.current=null;setCamOpen(false);};
 useEffect(()=>()=>{streamRef.current?.getTracks().forEach(t=>t.stop());},[]);
 const openCamera=async()=>{setAttachOpen(false);setCamError('');
  if(!navigator.mediaDevices?.getUserMedia){cameraRef.current?.click();return;}
  try{const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:1920},height:{ideal:1080}},audio:false});
   streamRef.current=stream;setCamOpen(true);
   requestAnimationFrame(()=>{if(videoRef.current){videoRef.current.srcObject=stream;videoRef.current.play().catch(()=>{});}});
  }catch{setCamError('معرفتش أفتح الكاميرا — اتأكد إن إذن الكاميرا مفعّل للبرنامج، أو اختار من معرض الصور.');setCamOpen(true);}};
 const capturePhoto=async()=>{const v=videoRef.current;if(!v||!v.videoWidth||images.length>=6)return;
  const canvas=document.createElement('canvas');canvas.width=v.videoWidth;canvas.height=v.videoHeight;
  canvas.getContext('2d')?.drawImage(v,0,0);
  const blob=await new Promise<Blob|null>(r=>canvas.toBlob(r,'image/jpeg',0.92));if(!blob)return;
  try{const file=new File([blob],`boody-camera-${Date.now()}.jpg`,{type:'image/jpeg'});
   const {inputs,errors}=await preparePageImagesForExtraction([file],images.length+1);
   setImages(prev=>[...prev,...inputs].slice(0,6));
   if(errors.length)setCamError(errors.join(' '));
   if(images.length+inputs.length>=6)stopCamera();
  }catch{setCamError('تعذرت قراءة الصورة، جرب تاني.');}};
 const ask=async(q:string)=>{if((!q.trim()&&!images.length)||busyRef.current)return;
  // Chat left open across midnight: today/tomorrow must recompute.
  const snap=snapshot.today===localDate(new Date())?snapshot:buildAssistantSnapshot({...app,dueCycles});
  const text=q.trim()||'اعمل مجموعة تعليمية من الصور دي';
  const next=[...msgs,{role:'user',text:images.length?`${text} (📷 ${images.length})`:text}];save(next);setInput('');setPending(null);
  if(images.length){const pages=images.slice(0,6).map((p:any)=>({mimeType:p.mimeType||'image/jpeg',base64Data:p.dataUrl.slice(p.dataUrl.indexOf(',')+1)}));setBusyBoth(true);
   try{const {draft,warnings}=await extractLernstudioSetFromImages(pages,text,{});
    const words=(draft.items||[]).slice(0,12).map((i:any)=>`${i.german||i.word||''}${i.arabic?' = '+i.arabic:''}`).filter(Boolean).join('، ');
    save([...next,{role:'assistant',text:`عملت مسودة مجموعة «${draft.title||'من الصور'}» فيها ${(draft.items||[]).length} عنصر${words?': '+words:''}${warnings?.length?' — '+warnings.join(' '):''}. أحفظها في مجموعاتي؟`}]);
    setImages([]);setPendingSet(draft);
   }catch(e:any){playMood('dizzy');save([...next,{role:'assistant',text:e?.message?.includes('quota')||e?.name?.includes('Quota')?'حصة جيميناي المجانية خلصت دلوقتي — بتتجدد يوميًا، جرب بعدين أو اسألني سؤال محلي زي «عندي إيه النهاردة؟».':'معرفتش أستخرج مجموعة من الصور، اتأكد إنها واضحة وجرب تاني.'}]);}
   setBusyBoth(false);return;}
  const learn=learnFromUserText(q);
  if(learn){const m=applyMemory(memory,learn.kind,learn.text);setMemory(m);dropCache();try{localStorage.setItem(MEM,JSON.stringify(m))}catch{}
   save([...next,{role:'assistant',text:learn.kind==='remember'?`حاضر، افتكرت: ${learn.text}`:`تمام، نسيت: ${learn.text}`}]);return;}
  if(isPaymentMessagesQuestion(q)){await scanPayments(next);return;}
  if(looksLikePastedTransfer(q)){setBusyBoth(true);try{const r=await parsePastedSmsTextWithAi(q.trim(),{enabled:true});if(r.ok){await ingestParsedTransfers(localDetectionStore,[r.transfer],app.students||[],dueCycles);const pend=await reloadTransfers();reportTransfers(next,pend,'قريت الرسالة. ');}else save([...next,{role:'assistant',text:'النص ده مش باين إنه رسالة تحويل واردة — انسخ الرسالة كاملة وجرب تاني.'}]);}catch{save([...next,{role:'assistant',text:'تعذرت قراءة رسالة التحويل، جرب تاني.'}]);}setBusyBoth(false);return;}
  const reportDraft=localReportDraft(q,snap);
  if(reportDraft){save([...next,{role:'assistant',text:reportDraft.reply,draft:reportDraft.draft}]);return;}
  if(isHardQuestion(q))playMood('scratch');
  const instant=localInstantAnswer(q,snap);
  if(instant){save([...next,{role:'assistant',text:instant}]);return;}
  const cache=load(CACHE,{});const key=assistantCacheKey(q,snap);const hit=cache[key];
  const followUp=q.trim().split(/\s+/).filter(Boolean).length<=4&&/^(طب|وهي|وهو|وده|ودي|كمل|كام|امتى|الغيها|غيرها)/.test(q.trim());
  if(!followUp&&hit&&Date.now()-hit.at<6*3600*1000&&!cachedReplyStale(hit.reply,snap)){save([...next,{role:'assistant',text:correctWeekdays(hit.reply,snap),followUps:hit.followUps,draft:hit.draft}]);return;}
  if(typeof navigator!=='undefined'&&navigator.onLine===false){save([...next,{role:'assistant',text:'إنت أوفلاين دلوقتي — الأسئلة المحلية شغالة، وجرب تاني لما النت يرجع.'}]);return;}
  setBusyBoth(true);
  try{const raw=await generateAiText(buildAssistantPrompt(q,snap,memory,next,soul));const r=parseAssistantReply(raw,snap,q);
   save([...next,{role:'assistant',text:r.reply,followUps:r.followUps,draft:r.draft}]);if(r.actions?.length)setPending(r.actions);
   if(!followUp&&!r.actions?.length){try{cache[key]={at:Date.now(),reply:r.reply,followUps:r.followUps,draft:r.draft};localStorage.setItem(CACHE,JSON.stringify(Object.fromEntries(Object.entries(cache).slice(-30))))}catch{}}
  }catch(e:any){playMood('dizzy');save([...next,{role:'assistant',text:e?.message?.includes('quota')||e?.name?.includes('Quota')?'حصة جيميناي المجانية خلصت دلوقتي — بتتجدد يوميًا، جرب بعدين أو اسألني سؤال محلي زي «عندي إيه النهاردة؟».':'معرفتش أوصل لجيميناي، اتأكد من النت وتسجيل الدخول وجرب تاني.'}]);}
  setBusyBoth(false);};
 const pushLog=(e:ActionLogEntry)=>{setLog(prev=>{const n=[e,...prev].slice(0,30);try{localStorage.setItem(LOG,JSON.stringify(n))}catch{}return n;});};
 const execute=async()=>{if(!pending||busyRef.current)return;setBusyBoth(true);const labels:string[]=[];const notes:string[]=[];const todo=pending;setPending(null);
  for(const a of todo as any[]){try{
   let undo:ActionLogEntry['undo'];
   if(a.type==='navigate'){app.setActiveTab(a.tab);setOpen(false);}
   if(a.type==='add_todo'){const t=app.addTodo(a.text,{dueDate:a.dueDate});if(t?.id)undo={kind:'delete_todo',id:t.id};}
   if(a.type==='cancel_lesson')app.cancelLesson(a.lessonId);
   if(a.type==='reschedule_lesson'){const before=app.lessons.find((l:any)=>l.id===a.lessonId);await app.updateLesson(a.lessonId,{date:a.date,time:a.time},before);
    // Zoom meeting moves with the lesson (same link); Calendar series
    // reconciles via auto-sync triggers for the group.
    const g=before&&app.groups.find((x:any)=>x.id===before.groupId);
    if(before&&g&&isEffectivelyOnlineLesson(before,g)&&!isMeetGroup(g)){
     const session=resolveActiveWeeklySessionForLesson({group:g,lesson:before,groupWeeklySessions:app.groupWeeklySessions||[]});
     if(session){const z=await patchZoomMeetingForLessonReschedule({session,newDate:a.date,newTime:a.time,durationMinutes:before.durationMinutes||g.lessonDurationMinutes||60,timezone:session.timezone,originalDate:before.date,originalTime:before.time});
      if(!z.ok&&!z.skipped)notes.push('تعذّر نقل اجتماع Zoom — الرابط لسه على الميعاد القديم');}else notes.push('معرفتش أتأكد إن اجتماع Zoom اتنقل — راجع الرابط');}
    app.refreshCalendarAndDashboard?.();}
   if(a.type==='change_group_time'){const g=app.groups.find((x:any)=>x.id===a.groupId);if(!g)throw new Error('group gone');app.updateGroup(g.id,buildGroupTimeChangeSlots(g,a.weekday,a.time,a.moveFromWeekday??null));app.refreshCalendarAndDashboard?.();}
   if(a.type==='add_student'){const st=app.addStudent({name:a.name,groupId:a.groupId||'',schoolGrade:a.grade,notes:a.notes});if(st?.id)undo={kind:'delete_student',id:st.id};}
   if(a.type==='add_group'){const EN=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];const days=a.days.map((d:number)=>EN[d]);const per=a.sessionCount===1;const g=app.addGroup({name:a.name,grade:a.grade||'',type:a.groupType||'online',color:'#b91c1c',sessionCount:a.sessionCount||4,monthlyPackagePrice:a.price||0,pricePerSession:per?(a.price||0):undefined,paymentCycle:per?'per_lesson':'monthly',lessonDurationMinutes:60,scheduleDays:days,scheduleTime:a.time,scheduleDayTimes:Object.fromEntries(days.map((d:string)=>[d,a.time])),schedules:days.map((d:string)=>({day:d,time:a.time}))});if(g?.id){undo={kind:'delete_group',id:g.id};try{app.generateGroupScheduleLessons?.(g.id,days,a.time,52,Object.fromEntries(days.map((d:string)=>[d,a.time])),g);}catch{}}}
   if(a.type==='add_lesson'){const g=app.groups.find((x:any)=>x.id===a.groupId);if(!g)throw new Error('group gone');{const created=app.addLesson({groupId:g.id,groupName:g.name,title:g.name,date:a.date,time:a.time,durationMinutes:g.durationMinutes||60,type:g.type,grade:g.grade,status:'scheduled',paymentStatus:'pending',amountDue:0,amountPaid:0});const id=Array.isArray(created)?created[0]?.id:created?.id;if(id)undo={kind:'delete_lesson',id};}}
   if(a.type==='record_payment')app.recordPayment(a.paymentId,a.amount,a.method||'cash');
   if(a.type==='update_student')app.updateStudent(a.studentId,{...(a.name?{name:a.name}:{}) ,...(a.grade?{schoolGrade:a.grade}:{}) ,...(a.notes!==undefined?{notes:a.notes}:{})});
   if(a.type==='move_student')app.moveStudent(a.studentId,a.groupId);
   if(a.type==='archive_student')app.archiveStudent(a.studentId);
   if(a.type==='delete_student'){app.deleteStudent(a.studentId);undo={kind:'restore_student',id:a.studentId};}
   if(a.type==='update_group')app.updateGroup(a.groupId,{...(a.name?{name:a.name}:{}) ,...(a.price!==undefined?{monthlyPackagePrice:a.price}:{}) ,...(a.sessionCount?{sessionCount:a.sessionCount}:{})});
   if(a.type==='archive_group')app.archiveGroup(a.groupId);
   if(a.type==='delete_group'){app.deleteGroup(a.groupId);undo={kind:'restore_group',id:a.groupId};}
   if(a.type==='delete_lesson'){app.deleteLesson(a.lessonId);undo={kind:'restore_lesson',id:a.lessonId};}
   if(a.type==='complete_lesson')app.updateLesson(a.lessonId,{status:'completed'});
   if(a.type==='toggle_todo')app.toggleTodo(a.todoId);
   if(a.type==='delete_todo')app.deleteTodo(a.todoId);
   if(a.type==='add_finance')app.addFinanceTransaction({type:a.kind,amount:a.amount,accountId:(app.financeAccounts||[]).find((x:any)=>!x.deletedAt&&(x.currency||'EGP')==='EGP'&&x.type!=='credit')?.id||app.financeAccounts?.[0]?.id||'',date:localDate(new Date()),note:a.note||'بودي'});
   if(a.type==='set_appearance'){if(a.theme)app.setTheme(a.theme);if(a.language)app.setLanguage(a.language);if(a.accent)app.setAccentColor(a.accent);}
   if(a.type==='refresh_data')app.refreshCalendarAndDashboard?.();
   if(a.type==='sync_now'){const r=await app.syncAllPeers?.();if(!r?.syncedCount)notes.push('المزامنة ما وصلتش لأي جهاز — اتأكد إن الجهاز التاني مفتوح ومقترن');}
   if(a.type==='backup_now'){const r=await app.performBackup?.();if(r===false)notes.push('النسخة الاحتياطية ما اتعملتش');}
   if(a.type==='export_backup')app.exportBackupFile?.();
   if(a.type==='mark_notifications_read')app.markAllNotificationsRead?.();
   if(a.type==='restore_item')app.restoreItem(a.itemType,a.itemId);
   if(a.type==='delete_set')app.deleteLernstudioSet(a.setId);
   if(a.type==='duplicate_group'){const g=app.groups.find((x:any)=>x.id===a.groupId);if(!g)throw new Error('group gone');{const ng=app.addGroup({...g,id:undefined,name:g.name+' (نسخة)',students:[],zoomLink:undefined,meetLink:undefined,whatsAppGroupLink:undefined,calendarEventId:undefined,archived:false});if(ng?.id)undo={kind:'delete_group',id:ng.id};notes.push('النسخة من غير طلاب ولا روابط زوم/واتساب — ضيف الطلاب واعمل رابط جديد');}}
   if(a.type==='add_certificate'){const st=app.students.find((x:any)=>x.id===a.studentId);if(!st)throw new Error('student gone');app.addCertificate({studentId:st.id,studentName:st.name,recipientName:st.certificateName||st.nameEn||st.name,groupId:st.groupId,certificateType:'achievement',language:'ar',template:'classic',title:a.title,description:a.title,issueDate:localDate(new Date())});}
   if(a.type==='add_school_note')app.addSchoolNote({text:a.text,title:a.text.slice(0,60)});
   if(a.type==='advance_payment'){const st=app.students.find((x:any)=>x.id===a.studentId);const g=st&&app.groups.find((x:any)=>x.id===st.groupId);if(!st)throw new Error('student gone');app.recordAdvancePayment({studentId:st.id,studentName:st.name,groupId:st.groupId||'',groupName:g?.name||'',numberOfLessons:a.lessons,amount:a.amount,accountId:(app.financeAccounts||[]).find((x:any)=>!x.deletedAt&&(x.currency||'EGP')==='EGP')?.id});}
   if(a.type==='exempt_lesson')app.exemptSingleLesson(a.lessonId);
   if(a.type==='update_payment_plan')app.updateStudentPaymentPlan(a.studentId,a.plan,a.price,a.bundleSize,a.price);
   if(a.type==='open_lesson'){const l=app.lessons.find((x:any)=>x.id===a.lessonId);if(!l)throw new Error('lesson gone');app.openLessonControl(l);setOpen(false);}
   if(a.type==='add_finance_account')app.addFinanceAccount({name:a.name,initialBalance:0,currentBalance:0,currency:'EGP'});
   if(a.type==='remember'||a.type==='forget'){const m=applyMemory(memory,a.type,a.text);setMemory(m);dropCache();try{localStorage.setItem(MEM,JSON.stringify(m))}catch{}}
   labels.push(a.label||a.type);pushLog({at:Date.now(),label:a.label||a.type,type:a.type,undo});}catch{notes.push('تعذر تنفيذ: '+(a.label||a.type));}
  }
  if(labels.length)playMood('wink');else playMood('dizzy');
  save([...msgs,{role:'assistant',text:labels.length?`تمام، نفذت: ${labels.join('، ')}${notes.length?' — '+notes.join('، '):''}`:(notes.join('، ')||'معرفتش أنفذ.')} ]);setBusyBoth(false);};
 const undoLast=()=>{const e=log[0];if(!e?.undo){save([...msgs,{role:'assistant',text:'آخر تنفيذ مفيهوش تراجع مباشر — استخدم سلة المحذوفات لو كان حذف.'}]);return;}
  if(e.undo.kind==='delete_todo')app.deleteTodo(e.undo.id);
  if(e.undo.kind==='delete_lesson')app.deleteLesson(e.undo.id);
  if(e.undo.kind==='delete_student')app.deleteStudent(e.undo.id);
  if(e.undo.kind==='delete_group')app.deleteGroup(e.undo.id);
  if(e.undo.kind==='restore_lesson')app.restoreItem('lesson',e.undo.id);
  if(e.undo.kind==='restore_student')app.restoreItem('student',e.undo.id);
  if(e.undo.kind==='restore_group')app.restoreItem('group',e.undo.id);
  const n=log.filter(x=>x!==e);setLog(n);try{localStorage.setItem(LOG,JSON.stringify(n))}catch{}
  save([...msgs,{role:'assistant',text:`رجعت في: ${e.label}`}]);};
 const clearChat=()=>{if(busyRef.current)return;setMsgs([]);setPending(null);setPendingSet(null);setClearAsk(false);try{localStorage.removeItem(HIST);localStorage.removeItem(CACHE);}catch{}};
 const chips=['إيه أهم حاجة النهاردة؟','مين دفع؟ اقرأ الرسائل','مين عليه فلوس؟','حضرلي حصة بكرة','إيه اللي ناقص أتابعه؟'];
 return <>
  {!open&&<>
  {/* Peek pose (mobile): Boody stands BEHIND the dock (z-35 < dock
      z-40), only his upper body shows, hands on the dock's top edge.
      He rides the dock morph: top offset down + edge offset inward,
      leaning a touch as it shrinks. Desktop (no dock) keeps the
      tucked full robot. Inline-end inset keeps BOTH hands on the
      dock's straight top edge: the dock is 92% wide and centred, so
      its edge sits ~4%+4px in from the screen edge — anchoring
      Boody at the screen edge left his outer hand floating past
      the dock's rounded corner (Abdo 2026-12-19); +20px more puts
      that hand inside the corner radius. The max() branch covers
      wide phones/tablets where the dock caps at max-w-lg. */}
  <button onClick={()=>{playMood('tap');setTimeout(()=>{setBriefOpen(true);setOpen(true);},260);}} aria-label="بودي" title="بودي"
    className="fixed z-[35] bottom-[calc(62px+env(safe-area-inset-bottom,0px))] w-[52px] h-[76px] sm:bottom-24 sm:w-16 sm:h-16 bg-transparent border-0 shadow-none flex items-center justify-center [&>span]:w-full [&>span]:h-full"
    style={{insetInlineEnd:'max(calc(4% + 26px), calc(50% - 218px))',transform:'translate(var(--gluck-dock-edge-x,0px), var(--gluck-dock-top-offset,0px))'}}>
    <Character busy={busy} peek float mood={mood}/>
    <Character busy={busy} float mood={mood}/>
    {boodyBadgeCount(brief.length,briefDay,snapshot.today)>0&&<span className="boody-badge-pulse absolute top-3 -start-1 sm:-top-0.5 min-w-5 h-5 px-1 rounded-full bg-primary text-[var(--primary-fg,#fff)] text-[11px] font-black flex items-center justify-center">{boodyBadgeCount(brief.length,briefDay,snapshot.today)}</span>}
  </button>
  {/* Hands in FRONT of the dock edge (z-41) so he reads as gripping
      it, not cut off by it. Hands-only asset: the torso between the
      hands is transparent — clipping the full peek image here left a
      rectangular torso slab over the dock icons (Abdo 2026-12-19). */}
  <span aria-hidden="true" className="fixed z-[41] bottom-[calc(62px+env(safe-area-inset-bottom,0px))] w-[52px] h-[76px] pointer-events-none select-none sm:hidden"
    style={{insetInlineEnd:'max(calc(4% + 26px), calc(50% - 218px))',transform:'translate(var(--gluck-dock-edge-x,0px), var(--gluck-dock-top-offset,0px))'}}>
    <span className="boody-peek-lean relative block w-full h-full">
     <span className={`boody-mood boody-mood-${mood} ${mood==='clap'?'boody-hands-mood-clap':''} relative block w-full h-full`}>
     <span className="boody-breathe relative block w-full h-full">
      <img src={BOODY_PEEK_HANDS_IMG} alt="" draggable={false} className="boody-hands-img w-full h-full object-contain"/>
     </span>
     </span>
    </span>
  </span>
  </>}
  {open&&<div dir="rtl" role="dialog" aria-modal="true" aria-label="بودي" onKeyDown={e=>e.key==='Escape'&&(stopCamera(),setOpen(false))} className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
   <div className="absolute inset-0 bg-black/45" onClick={()=>{stopCamera();setOpen(false);}}/>
   <div className="relative w-full sm:max-w-lg h-[86dvh] sm:h-[78dvh] bg-background rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
    <div className="shrink-0 flex items-center gap-2 px-3 py-2 border-b border-surface-border bg-surface">
     <span className="inline-flex [&>span]:w-9 [&>span]:h-9"><Character busy={busy} mood={busy?'thinking':mood}/></span>
     <div className="flex-1 min-w-0"><p className="font-black text-sm leading-tight">بودي</p><p className="text-[11px] text-text-muted leading-tight">عارف بيانات البرنامج • ذاكرة {memory.length}</p></div>
     <button onClick={()=>{setSoulDraft(soul);setSoulOpen(!soulOpen);}} aria-label="روح بودي وذاكرته" title="روح بودي وذاكرته" className="w-11 h-11 rounded-full border border-surface-border flex items-center justify-center"><Lightbulb className="w-5 h-5"/></button>{msgs.length>0&&<button onClick={()=>setClearAsk(!clearAsk)} aria-label="امسح المحادثة" title="امسح المحادثة" className="w-11 h-11 rounded-full border border-surface-border flex items-center justify-center"><Trash2 className="w-5 h-5"/></button>}<button onClick={()=>{stopCamera();setOpen(false);}} aria-label="إغلاق" className="w-11 h-11 rounded-full border border-surface-border flex items-center justify-center"><X className="w-4 h-4"/></button>
    </div>
    {clearAsk&&<div className="shrink-0 flex items-center gap-1 px-3 py-2 border-b border-surface-border bg-surface"><p className="flex-1 text-sm font-bold">أمسح المحادثة كلها؟ الذاكرة والروح هيفضلوا.</p><button onClick={clearChat} className="min-h-11 px-3 rounded-xl bg-primary text-[var(--primary-fg,#fff)] text-sm font-bold">امسح</button><button onClick={()=>setClearAsk(false)} className="min-h-11 px-3 rounded-xl border border-surface-border text-sm font-bold">لأ</button></div>}
    {camOpen&&<div className="absolute inset-0 z-20 bg-black flex flex-col">
     <div className="flex items-center gap-2 p-2 text-white"><p className="flex-1 text-sm font-bold">صوّر صفحة الكتاب ({images.length}/6)</p>
      <button onClick={stopCamera} aria-label="اقفل الكاميرا" className="w-11 h-11 rounded-full bg-white/15 flex items-center justify-center"><X className="w-5 h-5"/></button></div>
     {camError?<div className="flex-1 flex flex-col items-center justify-center gap-3 p-4 text-center"><p className="text-white text-sm leading-7">{camError}</p>
      <button onClick={()=>{stopCamera();fileRef.current?.click();}} className="min-h-11 px-4 rounded-2xl bg-primary text-[var(--primary-fg,#fff)] font-bold">اختار من معرض الصور</button></div>
     :<><video ref={videoRef} playsInline muted className="flex-1 min-h-0 w-full object-cover"/>
     <div className="flex items-center justify-center gap-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
      <button onClick={stopCamera} className="min-h-11 px-4 rounded-2xl bg-white/15 text-white font-bold">تمام ({images.length})</button>
      <button onClick={capturePhoto} aria-label="صوّر" className="w-16 h-16 rounded-full bg-white border-4 border-primary flex items-center justify-center"><Camera className="w-7 h-7 text-primary"/></button>
      <span className="min-w-[76px]"/></div></>}
    </div>}
    {soulOpen&&<div className="shrink-0 max-h-[45dvh] overflow-y-auto border-b border-surface-border bg-surface px-3 py-2 space-y-2">
     <p className="text-xs font-black">ملف روح بودي — شخصيته، عدّلها واحفظ</p>
     <textarea maxLength={2000} value={soulDraft} onChange={e=>setSoulDraft(e.target.value)} rows={5} className="w-full rounded-xl bg-background border border-surface-border p-2 text-[13px] outline-none"/>
     <div className="flex gap-1"><button onClick={()=>{const v=soulDraft.trim()||DEFAULT_BOODY_SOUL;setSoul(v);dropCache();let ok=true;try{localStorage.setItem(SOUL,v)}catch{ok=false}save([...msgs,{role:'assistant',text:ok?'تمام، حفظت ملف روحي الجديد وهشتغل بيه من دلوقتي.':'معرفتش أحفظ ملف الروح — مساحة التخزين مليانة.'}]);}} className="flex-1 min-h-11 rounded-xl bg-primary text-[var(--primary-fg,#fff)] text-sm font-bold">احفظ الروح</button><button onClick={()=>setSoulDraft(DEFAULT_BOODY_SOUL)} className="flex-1 min-h-11 rounded-xl border border-surface-border text-sm font-bold">رجع الافتراضي</button></div>
     <p className="text-xs font-black">ملف ذاكرة بودي ({memory.length})</p>
     {memory.length===0&&<p className="text-[12px] text-text-muted">لسه مفيش ذكريات — قولي «افتكر إن…» أو ضيف من هنا.</p>}
     {memory.map((m,i)=><div key={i} className="flex items-center gap-1 text-[13px]"><span className="flex-1 min-w-0">{m.text}</span><button aria-label="امسح الذكرى" onClick={()=>{const n=memory.filter((_,j)=>j!==i);setMemory(n);dropCache();try{localStorage.setItem(MEM,JSON.stringify(n))}catch{}}} className="w-7 h-7 shrink-0 rounded-full border border-surface-border flex items-center justify-center"><X className="w-3.5 h-3.5"/></button></div>)}
     <div className="flex gap-1"><input value={memDraft} onChange={e=>setMemDraft(e.target.value)} placeholder="ضيف ذكرى…" className="flex-1 min-w-0 h-9 rounded-xl bg-background border border-surface-border px-2 text-sm outline-none"/><button onClick={()=>{if(!memDraft.trim())return;const n=applyMemory(memory,'remember',memDraft.trim());setMemory(n);dropCache();try{localStorage.setItem(MEM,JSON.stringify(n))}catch{}setMemDraft('');}} className="h-9 px-3 rounded-xl bg-primary text-[var(--primary-fg,#fff)] text-sm font-bold">ضيف</button></div>
    </div>}
    <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-3 py-2 space-y-2">
     {brief.length>0&&briefDay!==snapshot.today&&<div className="rounded-2xl bg-primary/10 px-2.5 py-1.5">
      <div className="flex items-center gap-1">
       <button onClick={()=>setBriefOpen(!briefOpen)} aria-expanded={briefOpen} className="flex-1 min-w-0 min-h-9 flex items-center gap-1 text-[13px] font-bold text-start"><Lightbulb className="w-4 h-4 shrink-0 text-primary"/><span className="truncate">ملخص النهاردة ({brief.length})</span><ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${briefOpen?'rotate-180':''}`}/></button>
       <button onClick={()=>{setBriefDay(snapshot.today);try{localStorage.setItem('gluck_assistant_brief_day',snapshot.today);}catch{}}} aria-label="اخفي الملخص النهاردة" className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center"><X className="w-4 h-4"/></button>
      </div>
      {briefOpen&&<div className="space-y-1 pb-1">{brief.map((b,i)=><p key={i} className="text-[13px] flex gap-1"><Lightbulb className="w-4 h-4 shrink-0 text-primary"/>{b}</p>)}</div>}
     </div>}
     {log.length>0&&<div className="flex items-center gap-2 text-[11px] text-text-muted"><span>آخر تنفيذ: {log[0].label}</span>{log[0]&&<button onClick={undoLast} className="inline-flex items-center gap-1 text-primary font-bold"><Undo2 className="w-3.5 h-3.5"/>تراجع</button>}</div>}
     {msgs.length<3&&<div className="flex flex-wrap gap-1">{chips.map(c=><button key={c} onClick={()=>ask(c)} className="min-h-9 text-xs px-2 py-1 rounded-full bg-surface border border-surface-border">{c}</button>)}</div>}
     {msgs.map((m,i)=><div dir="auto" key={i} className={m.role==='user'?'flex justify-start':'flex justify-end'}><div className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm leading-7 break-words whitespace-pre-wrap [unicode-bidi:plaintext] ${m.role==='user'?'bg-primary text-[var(--primary-fg,#fff)]':'bg-surface border border-surface-border'}`}>{m.text}{m.draft&&<span className="block mt-2 rounded-xl bg-background border border-surface-border p-2"><b className="block text-xs mb-1">{m.draft.title}</b><span className="whitespace-pre-wrap text-[13px]">{m.draft.text}</span><button onClick={()=>navigator.clipboard?.writeText(m.draft.text)} className="mt-2 h-8 px-3 rounded-lg bg-primary text-[var(--primary-fg,#fff)] text-xs font-bold inline-flex items-center gap-1"><Copy className="w-3.5 h-3.5"/>انسخ المسودة</button></span>}{m.followUps?.map((f:string)=><button key={f} onClick={()=>ask(f)} className="block mt-1 text-xs text-primary underline text-start">{f}</button>)}</div></div>)}
     {busy&&<p className="text-sm text-text-muted animate-pulse">بيفكر…</p>}
     {transfers.length>0&&<div className="space-y-1">{summarizeDetectedTransfers(transfers,app.students||[]).map((l,i)=>{const t=transfers[i];return <div key={l.id} className="rounded-2xl border-2 border-primary p-3 bg-surface"><p className="text-sm">{l.text}</p><div className="flex gap-1 mt-2">{l.canConfirm&&<button disabled={busy} onClick={()=>confirmTransfer(t)} className="flex-1 min-h-11 rounded-xl bg-primary text-[var(--primary-fg,#fff)] font-bold flex items-center justify-center gap-1 disabled:opacity-50"><Check className="w-4 h-4"/>سجل الدفع</button>}<button disabled={busy} onClick={()=>dismissTransfer(t)} className="flex-1 min-h-11 rounded-xl border border-surface-border font-bold flex items-center justify-center gap-1 disabled:opacity-50"><X className="w-4 h-4"/>تجاهل</button></div>{!l.canConfirm&&<p className="text-[11px] text-text-muted mt-1">اختيار الطالب أو مراجعة الباقي من كارت كشف الدفع في المالية.</p>}</div>;})}</div>}
     {pendingSet&&<div className="rounded-2xl border-2 border-primary p-3 bg-surface"><p className="font-bold text-sm">أحفظ مجموعة «{pendingSet.title||'من الصور'}»؟</p><div className="flex gap-1 mt-2"><button onClick={()=>{app.saveLernstudioSet(pendingSet);save([...msgs,{role:'assistant',text:`تمام، حفظت مجموعة «${pendingSet.title||''}» في مجموعاتك.`}]);setPendingSet(null);}} className="flex-1 min-h-11 rounded-xl bg-primary text-[var(--primary-fg,#fff)] font-bold flex items-center justify-center gap-1"><Check className="w-4 h-4"/>احفظ</button><button onClick={()=>setPendingSet(null)} className="flex-1 min-h-11 rounded-xl border border-surface-border font-bold flex items-center justify-center gap-1"><X className="w-4 h-4"/>لأ</button></div></div>}
     {pending&&<div className="rounded-2xl border-2 border-primary p-3 bg-surface"><p className="font-bold text-sm">أنفذ دول؟</p>{pending.map((a:any,i:number)=><p key={i} className="text-sm">{i+1}. {a.label||a.type}</p>)}<div className="flex gap-1 mt-2"><button onClick={execute} className="flex-1 min-h-11 rounded-xl bg-primary text-[var(--primary-fg,#fff)] font-bold flex items-center justify-center gap-1"><Check className="w-4 h-4"/>نفذ</button><button onClick={()=>setPending(null)} className="flex-1 min-h-11 rounded-xl border border-surface-border font-bold flex items-center justify-center gap-1"><X className="w-4 h-4"/>لأ</button></div></div>}
    </div>
    {images.length>0&&<div className="shrink-0 flex gap-1 px-2 pt-2 bg-surface">{images.map((im:any,i:number)=><span key={i} className="relative"><img src={im.dataUrl} alt="" className="w-12 h-12 rounded-lg object-cover border border-surface-border"/><button onClick={()=>setImages(images.filter((_:any,j:number)=>j!==i))} aria-label="شيل الصورة" className="absolute -top-1 -start-1 w-5 h-5 rounded-full bg-primary text-[var(--primary-fg,#fff)] flex items-center justify-center"><X className="w-3 h-3"/></button></span>)}</div>}
    <div className="shrink-0 flex gap-1 p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] border-t border-surface-border bg-surface">
     <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={pickImages}/>
     <input ref={cameraRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" onChange={pickImages}/>
     <span className="relative shrink-0">
      {attachOpen&&<span className="absolute bottom-full mb-1 start-0 z-10 flex flex-col gap-1 rounded-2xl border border-surface-border bg-surface p-1 shadow-lg">
       <button onClick={openCamera} className="h-10 px-3 rounded-xl hover:bg-surface-hover flex items-center gap-2 text-sm font-bold whitespace-nowrap"><Camera className="w-4 h-4"/>كاميرا</button>
       <button onClick={()=>{setAttachOpen(false);fileRef.current?.click();}} className="h-10 px-3 rounded-xl hover:bg-surface-hover flex items-center gap-2 text-sm font-bold whitespace-nowrap"><Image className="w-4 h-4"/>معرض الصور</button>
      </span>}
      <button onClick={()=>setAttachOpen(!attachOpen)} aria-label="ضيف صور" aria-expanded={attachOpen} title={`ضيف صور (${images.length}/6) من الكاميرا أو المعرض واعمل منها مجموعة`} disabled={images.length>=6} className="w-11 h-11 rounded-2xl border border-surface-border flex items-center justify-center"><Plus className={`w-5 h-5 transition-transform ${attachOpen?'rotate-45':''}`}/></button>
     </span>
     <input value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>e.key==='Enter'&&ask(input)} placeholder={images.length?'اكتب عنوان المجموعة أو ابعت على طول…':'اسأل أو اطلب أي حاجة…'} className="flex-1 min-w-0 h-11 rounded-2xl bg-background border border-surface-border px-3 text-sm outline-none"/>
     <button onClick={()=>ask(input)} disabled={busy} aria-label="إرسال" className="w-11 h-11 shrink-0 rounded-2xl bg-primary text-[var(--primary-fg,#fff)] flex items-center justify-center disabled:opacity-50"><Send className="w-5 h-5 -scale-x-100"/></button>
    </div>
   </div>
  </div>}
 </>;};
