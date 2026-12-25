import React,{useEffect,useId,useMemo,useRef,useState} from 'react';
import {Send,Check,X,Lightbulb,Copy,Undo2,Plus,Camera,Image,Trash2,ChevronDown,Mic,Square,Volume2,VolumeX} from 'lucide-react';
import {useApp} from '../context/AppContext';
import {extractLernstudioSetFromImages} from '../services/aiLogicService';
import {generateAssistantText} from '../services/groqService';
import {transcribeBoodyAudio,speakBoodyText,stopBoodySpeech} from '../services/boodyVoice';
import {preparePageImagesForExtraction} from '../shared/components/LernstudioAiModal';
import {buildGroupTimeChangeSlots,executeTeacherCommand,validateSetWordsInput,findLearningSetDenylistHit} from '../services/teacherCommandExecutors';
import {resolveActiveWeeklySessionForLesson} from '../services/zoomSessionStandardizer';
import {patchZoomMeetingForLessonReschedule} from '../services/zoomService';
import {isEffectivelyOnlineLesson} from '../utils/lessonUtils';
import {isMeetGroup} from '../utils/groupPlatformUtils';
import {buildAssistantSnapshot,buildAssistantPrompt,parseAssistantReply,proactiveBriefing,boodyBadgeCount,normalizeMemory,applyMemory,learnFromUserText,localInstantAnswer,localReportDraft,cachedReplyStale,correctWeekdays,assistantCacheKey,isPaymentMessagesQuestion,looksLikePastedTransfer,summarizeDetectedTransfers,DEFAULT_BOODY_SOUL,localDate,parseLocalCommand,isMutationRequest,isQuestionOnlyRequest,isNavigateRequest,scrubPhones,scrubPortalUrls,sanitizeAssistantText,summarizeGrainFetch,normalizeBoodyTasks,parseBoodyTaskRequest,isBoodyTaskListRequest,parseBoodyTaskCancel,addBoodyTask,cancelBoodyTask,completeBoodyTask,formatBoodyTasks,boodyBackgroundCheck,shouldRunBoodyBackgroundCheck,isBoodyQuietTime,isWeakBoodyAffirmation,isExplicitBoodyConfirm,boodyExecutionClaim,BOODY_TASKS_KEY,BOODY_BG_STATE_KEY,ALL_ACTION_TYPES,type BoodyTask,type PendingCommand,type AssistantAction,type MemoryEntry,type ActionLogEntry} from '../utils/aiAssistant';
import { executeParityAction,isDangerousBoodyAction } from '../utils/boodyParity';
import {toEnglishGroupName} from '../utils/nameUtils';
import {capacitorSmsReader,localDetectionStore,scanTransferMessages,parsePastedSmsTextWithAi,ingestParsedTransfers,learnSenderMapping,markDetectedConfirmed,markDetectedDismissed,recordTransferAllocation,remainingTransferAllocations,confirmRemainderBlock,splitAmountAcrossCycles,suggestTransferAccountId,familyStudentsFor,transferChannelLabel,type DetectedTransfer} from '../services/autoPaymentDetectionService';
import {freshShareBundleSize,getStudentCyclePricing} from '../utils/paymentUtils';
import {selectDuePaymentCycles} from '../utils/duePaymentCyclesSelector';
import {buildBoodyClosedSummary,createClosedSummaryRefresher,type ClosedSummaryRefresher} from '../utils/boodyClosedSummary';
import {isStudentMatchingLessonWeek} from '../utils/scheduleUtils';
import {goToTabWhenPagesClosed} from '../shared/deferredTabSwitch';
import {auth,getVercelPublicDomain} from '../shared/firebaseCloudSync';
import {listParentPortalTokens,createParentPortalToken,regenerateParentPortalToken,revokeParentPortalToken,mergeParentPortalTokensIntoFamily,isParentPortalPartialError} from '../shared/parentPortalService';
import {pickReusableParentPortalToken,isLivePortalTokenDocForStudent,getFamilyStudentIds,findSiblingGroups,buildParentPortalLink} from '../shared/parentPortalToken';
import {publishParentPortalSnapshotForStudentNow} from '../services/parentPortalSnapshotPublisher';
import {requestPortalRepublish} from '../shared/portalPublishEvents';
import {buildWhatsAppUrl,openWhatsAppUrl,formatWhatsAppPhone} from '../utils/phoneUtils';
import {loadGrainIntegrationMeta,syncGrainRecordingsIncrementally} from '../services/grainService';
import {hasAnyRecordingMirror} from '../shared/recordingMirrors';
import {BOODY_ROBOT_IMG,BOODY_PEEK_IMG,BOODY_PEEK_HANDS_IMG} from '../assets/boodyRobot';
import {useBoodyLiving} from './boodyLiving';
import {boodyCounts,boodyEventMood,boodyAmbientMood,isHardQuestion,BOODY_MOOD_MS,type BoodyMood,type BoodyCounts} from '../utils/boodyAnimations';
import {getNextPrayer,getHijriDate,cairoMinutesOfDay} from '../services/worship/prayerTimes';
import {getWorshipSettings} from '../services/worship/worshipSettings';
import {getLocalAssignments} from '../shared/homeworkStorageSync';
import {requestWorshipSection} from '../services/worship/worshipNav';
import {SEMANTIC_MODELS,semanticState,onSemanticState,downloadSemanticModel,removeSemanticModel,semanticMemoryTexts,type SemanticState} from '../services/boodySemanticMemory';
const MEM='gluck_assistant_memory';const SOUL='gluck_assistant_soul';const HIST='gluck_assistant_history';const LOG='gluck_assistant_log';const CACHE='gluck_assistant_cache';const PEND='gluck_assistant_pending_command';
const load=(k:string,f:any)=>{try{return JSON.parse(localStorage.getItem(k)||'')??f}catch{return f}};
// Phones / portal links / pasted SMS never persist in chat history.
const scrubMsgText=(t:string)=>scrubPortalUrls(scrubPhones(String(t||'')));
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
 const uid=useId().replace(/[^a-zA-Z0-9]/g,'');
 const top=peek?'2%':'-2%';
 const defs=(id:string)=>(
  <defs>
   <linearGradient id={`${uid}-bg-${id}`} x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stopColor="#fff" stopOpacity=".95"/>
    <stop offset="55%" stopColor="var(--primary)" stopOpacity=".35"/>
    <stop offset="100%" stopColor="var(--primary)" stopOpacity=".65"/>
   </linearGradient>
   <radialGradient id={`${uid}-coin-${id}`} cx=".35" cy=".3" r=".9">
    <stop offset="0%" stopColor="#fff7d6"/><stop offset="45%" stopColor="#ffd95e"/>
    <stop offset="80%" stopColor="#f5a623"/><stop offset="100%" stopColor="#d9820b"/>
   </radialGradient>
   <radialGradient id={`${uid}-tear-${id}`} cx=".35" cy=".3" r=".95">
    <stop offset="0%" stopColor="#eaf7ff"/><stop offset="55%" stopColor="#7dd3fc"/>
    <stop offset="100%" stopColor="#0284c7"/>
   </radialGradient>
   <linearGradient id={`${uid}-heart-${id}`} x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stopColor="#fda4af"/><stop offset="100%" stopColor="#e11d48"/>
   </linearGradient>
   <linearGradient id={`${uid}-moon-${id}`} x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stopColor="#fef9c3"/><stop offset="100%" stopColor="#f59e0b"/>
   </linearGradient>
  </defs>);
 const svg=(id:string,paths:React.ReactNode,style:React.CSSProperties,cls='boody-overlay-float',size='36%')=>(
  <svg aria-hidden="true" viewBox="0 0 48 48" className={`boody-overlay ${cls}`}
   style={{width:size,height:size,filter:'drop-shadow(0 3px 5px rgba(0,0,0,.28))',...style}}>{defs(id)}{paths}</svg>);
 const badge=(id:string,inner:React.ReactNode,style:React.CSSProperties,cls='boody-overlay-float')=>svg(id,<>
   <circle cx="24" cy="24" r="20" fill={`url(#${uid}-bg-${id})`} stroke="rgba(255,255,255,.85)" strokeWidth="1.6"/>
   <ellipse cx="17" cy="13" rx="9" ry="5" fill="#fff" opacity=".55" transform="rotate(-24 17 13)"/>
   {inner}</>,style,cls);
 const spark=(x:number,y:number,s:number,d:string,c='#ffd95e')=>(
  <path key={`${x}-${y}`} d={`M${x} ${y-s} Q${x+s*.18} ${y-s*.18} ${x+s} ${y} Q${x+s*.18} ${y+s*.18} ${x} ${y+s} Q${x-s*.18} ${y+s*.18} ${x-s} ${y} Q${x-s*.18} ${y-s*.18} ${x} ${y-s}Z`}
   fill={c} className="boody-sparkle" style={{animationDelay:d}}/>);
 const coin=(id:string,style:React.CSSProperties)=>svg(id,<>
   <circle cx="24" cy="24" r="19" fill={`url(#${uid}-coin-${id})`} stroke="#b45309" strokeWidth="1.6"/>
   <circle cx="24" cy="24" r="14.5" fill="none" stroke="#fff3c4" strokeWidth="1.6" opacity=".8"/>
   <text x="24" y="31" textAnchor="middle" fontSize="19" fontWeight="800" fill="#92400e" fontFamily="inherit">$</text>
   <ellipse cx="16" cy="13" rx="8" ry="4.5" fill="#fff" opacity=".65" transform="rotate(-28 16 13)"/>
  </>,style,'boody-overlay-coin');
 const miniHeart=(id:string,style:React.CSSProperties)=>svg(id,<>
   <path d="M24 40S9 30.5 6.8 20.8A9.2 9.2 0 0 1 24 12a9.2 9.2 0 0 1 17.2 8.8C39 30.5 24 40 24 40z" fill={`url(#${uid}-heart-${id})`}/>
   <ellipse cx="16.5" cy="17.5" rx="4.6" ry="3" fill="#fff" opacity=".75" transform="rotate(-24 16.5 17.5)"/>
  </>,style,'boody-overlay-heart-float','26%');
 switch(mood){
  case 'cry':return <>{['16%','56%'].map((l,i)=>svg(`cry${i}`,<>
    <path d="M24 4c6 9 11 15 11 22a11 11 0 1 1-22 0c0-7 5-13 11-22z" fill={`url(#${uid}-tear-cry${i})`} opacity=".95"/>
    <ellipse cx="18.5" cy="27" rx="3.4" ry="6" fill="#fff" opacity=".75" transform="rotate(-14 18.5 27)"/>
   </>,{left:l,top:'40%',animationDelay:`${i*.45}s`},'boody-overlay-tear','30%'))}</>;
  case 'money':return <>{coin('m1',{left:'-4%',top})}{coin('m2',{right:'-4%',top,animationDelay:'.35s'})}
   {svg('ms',<>{spark(12,14,7,'0s')}{spark(36,10,5,'.4s')}{spark(38,34,6,'.8s')}</>,{left:'27%',top:'-6%'},'boody-overlay-none','46%')}
   {miniHeart('mh',{left:'38%',top:'-8%',animationDelay:'.3s'})}</>;
  case 'check':return <>{badge('ck',<path d="m15 25 6.5 6.5L34 18" fill="none" stroke="#fff" strokeWidth="5"
    strokeLinecap="round" strokeLinejoin="round" className="boody-check-draw"/>,{right:'-2%',top})}
   {miniHeart('ch',{left:'-2%',top:'6%',animationDelay:'.2s'})}</>;
  case 'headphones':return svg('hp',<>
    <path d="M8 30v-6a16 16 0 0 1 32 0v6" fill="none" stroke="var(--primary)" strokeWidth="5" strokeLinecap="round"/>
    <rect x="3" y="27" width="10" height="16" rx="5" fill={`url(#${uid}-bg-hp)`} stroke="rgba(255,255,255,.8)"/>
    <rect x="35" y="27" width="10" height="16" rx="5" fill={`url(#${uid}-bg-hp)`} stroke="rgba(255,255,255,.8)"/>
   </>,{left:'31%',top:'-8%'},'boody-overlay-float','38%');
  case 'clock':return badge('cl',<>
    <circle cx="24" cy="24" r="13" fill="#fff" opacity=".92"/>
    <path d="M24 16v8l6 4" fill="none" stroke="var(--primary)" strokeWidth="3.4" strokeLinecap="round"/>
    <circle cx="24" cy="24" r="2.2" fill="var(--primary)"/></>,{right:'-2%',top});
  case 'prayer':case 'ramadan':return svg('mn',<>
    <path d="M36 30A17 17 0 1 1 18 6a13.5 13.5 0 0 0 18 24z" fill={`url(#${uid}-moon-mn)`}/>
    {spark(38,10,5,'0s','#fde68a')}{spark(43,22,3.6,'.5s','#fde68a')}{spark(31,4,3,'.9s','#fff7d6')}
   </>,{right:'-2%',top},'boody-overlay-glow');
  case 'eid':return svg('eid',<>
    <path d="M7 34a17 13 0 0 1 34 0z" fill={`url(#${uid}-bg-eid)`} stroke="rgba(255,255,255,.85)" strokeWidth="1.6"/>
    <rect x="4" y="33" width="40" height="5" rx="2.5" fill="#f59e0b"/>
    <circle cx="24" cy="17" r="4" fill={`url(#${uid}-coin-eid)`}/></>,{left:'31%',top:'-9%'},'boody-overlay-float','38%');
  case 'sleep':return svg('sl',<>
    <circle cx="15" cy="35" r="7" fill="#fff" opacity=".35"/>
    <circle cx="27" cy="24" r="10" fill="#fff" opacity=".45"/>
    <text x="27" y="30" textAnchor="middle" fontSize="15" fontWeight="800" fill="var(--primary)">Z</text>
    <text x="39" y="14" textAnchor="middle" fontSize="12" fontWeight="800" fill="var(--primary)" opacity=".75">z</text>
    {spark(8,12,4,'0s','#fde68a')}{spark(14,26,3,'.6s','#fff7d6')}
   </>,{right:'-2%',top},'boody-overlay-float');
  case 'offline':return badge('off',<>
    <path d="M13 21a16 16 0 0 1 22 0M17.5 27a10 10 0 0 1 13 0" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" opacity=".9"/>
    <circle cx="24" cy="34" r="2.6" fill="#fff"/>
    <path d="m13 37 22-26" stroke="#f43f5e" strokeWidth="4.4" strokeLinecap="round"/></>,{right:'-2%',top});
  case 'update':return badge('up',<path d="M24 13v17m0 0 7.5-7.5M24 30l-7.5-7.5" fill="none" stroke="#fff"
    strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>,{right:'-2%',top},'boody-overlay-bob');
  case 'wink':return <>{svg('wk',<>
    <path d="M24 41S8 31 5.6 20.4A9.6 9.6 0 0 1 24 11a9.6 9.6 0 0 1 18.4 9.4C40 31 24 41 24 41z" fill={`url(#${uid}-heart-wk)`}/>
    <ellipse cx="16" cy="17" rx="5" ry="3.4" fill="#fff" opacity=".7" transform="rotate(-24 16 17)"/>
   </>,{right:'-2%',top},'boody-overlay-heart')}
   {miniHeart('wh1',{left:'-4%',top:'2%',animationDelay:'.15s'})}
   {miniHeart('wh2',{left:'34%',top:'-10%',animationDelay:'.55s'})}</>;
  case 'scratch':return badge('sc',<>
    <text x="24" y="33" textAnchor="middle" fontSize="26" fontWeight="800" fill="#fff">?</text></>,{right:'-2%',top});
  case 'dizzy':return svg('dz',<>
    <path d="M24 24a3.5 3.5 0 1 1 3.5 3.5 7 7 0 1 1-7-7 11 11 0 1 1 11 11" fill="none"
     stroke="var(--primary)" strokeWidth="3.6" strokeLinecap="round"/>
    {spark(40,8,4,'0s')}{spark(7,38,4,'.5s')}</>,{right:'-2%',top},'boody-overlay-spin-slow');
  case 'clap':return <>{svg('cp',<>{spark(8,16,6,'0s')}{spark(40,14,7,'.25s')}{spark(24,5,5,'.5s')}
    {spark(5,34,4,'.4s','#fff')}{spark(43,34,4,'.15s','#fff')}</>,
    {left:'24%',top:'-10%'},'boody-overlay-none','52%')}
   {miniHeart('clh1',{left:'-4%',top:'0%',animationDelay:'.1s'})}
   {miniHeart('clh2',{right:'-4%',top:'4%',animationDelay:'.45s'})}</>;
  case 'celebrate':return <>{[
    [4,'#f59e0b',0],[16,'var(--primary)',.15],[28,'#38bdf8',.3],[42,'#f43f5e',.1],
    [56,'#a78bfa',.4],[68,'#34d399',.22],[80,'#ffd95e',.35],[90,'var(--primary)',.05],
   ].map(([l,c,d],i)=><span key={i} aria-hidden="true"
     className={`boody-overlay boody-confetti-piece ${i%3===0?'boody-confetti-ribbon':i%3===1?'boody-confetti-dot':'boody-confetti-star'}`}
     style={{left:`${l}%`,top:'-4%',background:c as string,animationDelay:`${d}s`}}/>)}
   {svg('cb',<>{spark(10,12,6,'0s')}{spark(38,8,7,'.3s')}{spark(24,20,5,'.6s','#fff')}</>,
     {left:'26%',top:'-12%'},'boody-overlay-none','48%')}
   {miniHeart('cbh1',{left:'2%',top:'8%',animationDelay:'.25s'})}
   {miniHeart('cbh2',{right:'2%',top:'2%',animationDelay:'.6s'})}</>;
  case 'thinking':return <>{[0,1,2].map(i=><span key={i} aria-hidden="true"
    className="boody-overlay boody-think-dot" style={{right:`${i*15}%`,top:'-2%',animationDelay:`${i*.22}s`}}/>)}</>;
  default:return null;
 }};
// Memoized (hang 2026-12-24): props are stable primitives, so parent
// re-renders (snapshot idle rebuild, briefing, sync bursts) no longer
// re-render the robot/overlay SVG or touch the living hook. Mood /
// nonce / busy changes still pass through exactly as before.
const Character=React.memo(({busy,peek,float,mood='idle',nonce=0}:{busy?:boolean;peek?:boolean;float?:boolean;mood?:BoodyMood;nonce?:number})=>{
 const rootRef=useRef<HTMLSpanElement>(null);
 // Float renders peek (<768, dock present) OR desktop robot, never
 // both: the CSS-hidden twin still ran GSAP loops + pointer
 // listeners on a display:none node. isMd folds into the living
 // nonce so crossing the breakpoint rebinds the hook to the
 // newly-mounted span.
 const [isMd,setIsMd]=useState(()=>typeof matchMedia!=='undefined'&&matchMedia('(min-width: 768px)').matches);
 useEffect(()=>{if(!float||typeof matchMedia==='undefined')return;
  const mq=matchMedia('(min-width: 768px)');const on=()=>setIsMd(mq.matches);on();
  mq.addEventListener?.('change',on);return ()=>mq.removeEventListener?.('change',on);},[float]);
 useBoodyLiving(rootRef,mood,peek,nonce+(isMd?100000:0));
 if(float&&(peek?isMd:!isMd))return null;
 return (
 <span ref={rootRef} className={`relative w-full h-full ${float?(peek?'inline-flex md:hidden':'hidden md:inline-flex'):'inline-flex'}`}>
  <span className={peek?'boody-peek-lean relative block w-full h-full':'relative block w-full h-full'}>
  <span className={`boody-mood boody-mood-${mood} relative block w-full h-full`}>
  <span className="boody-wander relative block w-full h-full">
  <span className="boody-live relative block w-full h-full">
  <span className="boody-breathe relative block w-full h-full">
   <img src={peek?BOODY_PEEK_IMG:BOODY_ROBOT_IMG} alt="" aria-hidden="true" draggable={false} className="boody-robot-img w-full h-full object-contain select-none"/>
   <span aria-hidden="true" className="boody-antenna-glow" style={peek?{left:'27%',top:'1%'}:{left:'35%',top:'0%'}}/>
   <span aria-hidden="true" className="boody-eyelid" style={peek?{left:'34%',top:'38%'}:{left:'38%',top:'31.5%'}}/>
   <span aria-hidden="true" className="boody-eyelid" style={peek?{left:'63%',top:'36.5%'}:{left:'57%',top:'31.5%'}}/>
   <span aria-hidden="true" className="boody-blush" style={peek?{left:'24%',top:'47%'}:{left:'29%',top:'41%'}}/>
   <span aria-hidden="true" className="boody-blush" style={peek?{left:'66%',top:'45.5%'}:{left:'60%',top:'41%'}}/>
   <MoodOverlay mood={mood} peek={peek}/>
  </span>
  </span>
  </span>
  </span>
  </span>
  {busy&&<span className={`absolute ${peek?'top-8 end-0':'bottom-0 end-0'} w-3 h-3 rounded-full bg-amber-400 border-2 border-surface`}/>}
 </span>);});
export const AiAssistantView:React.FC=()=>{
 const app:any=useApp();const [open,setOpen]=useState(false);
 const [msgs,setMsgs]=useState<any[]>(()=>{const h=load(HIST,[]);return (Array.isArray(h)?h:[]).filter((m:any)=>m&&typeof m==='object').map((m:any)=>({...m,text:scrubMsgText(m.text||'')}));});const [input,setInput]=useState('');const [busy,setBusy]=useState(false);const [pending,setPending]=useState<AssistantAction[]|null>(null);const [pendingCmd,setPendingCmd]=useState<PendingCommand|null>(()=>{const v=load(PEND,null);return v&&Date.now()-(v.at||0)<10*60*1000?v:null});const savePendingCmd=(v:PendingCommand|null)=>{const stamped=v?{...v,at:Date.now()}:null;setPendingCmd(stamped);try{if(stamped){const {parentPhone,...slots}=stamped.slots||{};if(slots.originalQuestion)slots.originalQuestion=scrubMsgText(String(slots.originalQuestion));localStorage.setItem(PEND,JSON.stringify({...stamped,slots}));}else localStorage.removeItem(PEND)}catch{}};
 const [portalNotes,setPortalNotes]=useState<Record<number,string>>({});const pendingAtRef=useRef(0);const lastQuestionRef=useRef('');
 const setPendingBoth=(v:AssistantAction[]|null)=>{pendingAtRef.current=v?Date.now():0;setPending(v);
  // Portal card subtitle from server truth (names/consequences only —
  // the token itself never enters state, chat, history or logs).
  if(v&&v.some((a:any)=>a.type==='portal_link')){const uid=auth?.currentUser?.uid;
   if(uid)listParentPortalTokens(uid).then(docs=>{const notes:Record<number,string>={};
    v.forEach((a:any,i:number)=>{if(a.type!=='portal_link')return;
     const pick=pickReusableParentPortalToken(docs,a.studentId);
     const doc=pick?.reuse&&isLivePortalTokenDocForStudent(pick.reuse,a.studentId)?pick.reuse:null;
     if(!doc){notes[i]='حالة الرابط دلوقتي: مفيش رابط شغال.';return;}
     const ids=getFamilyStudentIds(doc);
     const names=ids.map((id:string)=>{const st=(app.students||[]).find((x:any)=>x.id===id);return st?.nameAr||st?.name||'طالب';}).join('، ');
     notes[i]=ids.length>1?`حالة الرابط دلوقتي: رابط عائلة شغال بيغطي ${names}.`:'حالة الرابط دلوقتي: رابط فردي شغال.';
    });setPortalNotes(notes);}).catch(()=>setPortalNotes({}));
  } else setPortalNotes({});};const [log,setLog]=useState<ActionLogEntry[]>(()=>{const l=load(LOG,[]);return Array.isArray(l)?l.filter((x:any)=>x&&typeof x==='object'):[];});const [memory,setMemory]=useState<MemoryEntry[]>(()=>normalizeMemory(load(MEM,[])));
 const busyRef=useRef(false);const setBusyBoth=(v:boolean)=>{busyRef.current=v;setBusy(v);};
 const scrollRef=useRef<HTMLDivElement>(null);const fileRef=useRef<HTMLInputElement>(null);const cameraRef=useRef<HTMLInputElement>(null);const [attachOpen,setAttachOpen]=useState(false);
 const videoRef=useRef<HTMLVideoElement>(null);const streamRef=useRef<MediaStream|null>(null);const [camOpen,setCamOpen]=useState(false);const [camError,setCamError]=useState('');
 const [recording,setRecording]=useState(false);const [transcribing,setTranscribing]=useState(false);const [voiceReply,setVoiceReply]=useState(()=>{try{return localStorage.getItem('gluck_assistant_voice_reply')==='1'}catch{return false}});const recRef=useRef<any>(null);const recStartingRef=useRef(false);const recDiscardRef=useRef(false);const camStartingRef=useRef(false);const tapTimerRef=useRef<any>(null);const msgsRef=useRef<any[]>(msgs);const micStreamRef=useRef<MediaStream|null>(null);const recTimerRef=useRef<any>(null);const speakNextRef=useRef(false);
 const [images,setImages]=useState<any[]>([]);const [pendingSet,setPendingSet]=useState<any>(null);const [transfers,setTransfers]=useState<DetectedTransfer[]>([]);const [soul,setSoul]=useState<string>(()=>{try{return localStorage.getItem(SOUL)||DEFAULT_BOODY_SOUL}catch{return DEFAULT_BOODY_SOUL}});const [briefOpen,setBriefOpen]=useState(()=>{const h=load(HIST,[]);return !Array.isArray(h)||h.length===0;});const [briefKept,setBriefKept]=useState(false);const [briefDay,setBriefDay]=useState<string>(()=>{try{return localStorage.getItem('gluck_assistant_brief_day')||''}catch{return ''}});const [clearAsk,setClearAsk]=useState(false);const [soulOpen,setSoulOpen]=useState(false);const [sem,setSem]=useState<SemanticState>(()=>semanticState());const [semDeleteAsk,setSemDeleteAsk]=useState(false);useEffect(()=>onSemanticState(setSem),[]);const [soulDraft,setSoulDraft]=useState('');const [memDraft,setMemDraft]=useState('');
 const openRef=useRef(open);openRef.current=open;
 const todayStr=localDate(new Date());
 // Canonical dues for OPEN paths only (snapshot build, ask, execute,
 // transfer scan/confirm — all run with the chat open). The closed
 // badge/briefing dues come from buildBoodyClosedSummary instead:
 // tying dues to `open` zeroed dueTotals while closed (hang4 hold).
 const computeDueCycles=()=>{try{return selectDuePaymentCycles(app.students||[],app.groups||[],app.lessons||[],app.payments||[])}catch{return[]}};
 const reloadTransfers=async()=>{try{const list=await localDetectionStore.loadDetected();const pend=list.filter((d:any)=>d.status==='pending');setTransfers(pend);return pend;}catch{return[];}};
 useEffect(()=>{reloadTransfers();},[open]);
 // Split closed/open work (hang 2026-12-24): buildAssistantSnapshot
 // is heavy (profiles/rosters/sets/finance) and used to rebuild
 // synchronously on EVERY change to ~30 collections even closed —
 // a resume sync burst meant several full builds on the tap path.
 // Now the snapshot builds ONLY when Boody opens, on ask, and on
 // execute-card revalidation. While closed, badge / briefing /
 // background alerts read the lightweight closed summary (canonical
 // dues via the identity-cached selector + cheap filters): built
 // once at mount so the badge is right at first paint, then a dep
 // change while closed only marks it stale (previous value stays,
 // never a fabricated zero) and coalesces into ONE idle refresh
 // (2s cap, cancel/reschedule per change, setTimeout fallback).
 const buildSnapRef=useRef<()=>any>(()=>({today:localDate(new Date())}));
 buildSnapRef.current=()=>{try{return buildAssistantSnapshot({...app,dueCycles:computeDueCycles(),activeTab:app.activeTab,homeworkAssignments:getLocalAssignments(),matchingWeek:isStudentMatchingLessonWeek,feeForStudent:(st:any,grp:any)=>getStudentCyclePricing(st,grp).pricePerSession});}catch(e){console.error('[boody snapshot]',e);try{return buildAssistantSnapshot({});}catch{return {today:localDate(new Date())};}}};
 const [snapshot,setSnapshot]=useState<any>(()=>({today:localDate(new Date())}));
 const snapshotStaleRef=useRef(true);
 const buildClosedRef=useRef<()=>any>(()=>null);
 const [closedSummary,setClosedSummary]=useState<any>(()=>{try{return buildBoodyClosedSummary({...app,homeworkAssignments:getLocalAssignments()},localDate(new Date()));}catch{return null;}});
 const closedSummaryRef=useRef(closedSummary);closedSummaryRef.current=closedSummary;
 // Visible stale state: while the closed summary is refreshing in
 // idle, Boody's button shows an updating dot + aria note — the old
 // badge value is never presented as current without a mark.
 // Mount build failed (closedSummary null): stale from first paint,
 // never a clean-looking empty badge; the open/close effect below
 // schedules the idle retry (today mismatch) and the refresher's
 // backoff keeps retrying until a build lands.
 const [closedStale,setClosedStale]=useState(()=>closedSummary==null);
 buildClosedRef.current=()=>{try{return buildBoodyClosedSummary({...app,homeworkAssignments:getLocalAssignments()},localDate(new Date()));}catch(e){console.error('[boody closed summary]',e);return null;}};
 const closedRefresherRef=useRef<ClosedSummaryRefresher|null>(null);
 if(!closedRefresherRef.current){closedRefresherRef.current=createClosedSummaryRefresher({
  build:()=>buildClosedRef.current(),
  onValue:(s:any)=>{closedSummaryRef.current=s;setClosedSummary(s);setClosedStale(false);}});
  if(closedSummary==null)closedRefresherRef.current.setStale(true);}
 const cancelClosedIdle=()=>closedRefresherRef.current?.cancel();
 const scheduleClosedIdle=(onDone?:()=>void,key?:string)=>{setClosedStale(true);closedRefresherRef.current?.markStale(onDone,key);};
 const snapshotMountedRef=useRef(false);
 // Closed-summary inputs only: a change here refreshes the badge
 // summary in idle while closed (and the snapshot while open).
 useEffect(()=>{
  if(!snapshotMountedRef.current){snapshotMountedRef.current=true;return;}
  if(openRef.current){cancelClosedIdle();closedRefresherRef.current?.setStale(true);setClosedStale(false);snapshotStaleRef.current=false;setSnapshot(buildSnapRef.current());return;}
  snapshotStaleRef.current=true;
  scheduleClosedIdle();
 },[app.students,app.groups,app.lessons,app.payments,app.todos,app.homeworkAssignments,app.notifications]);
 // Snapshot-only inputs: live-rebuild while open; while closed they
 // only mark the snapshot stale — no closed idle work for data the
 // badge/briefing/background summary never reads.
 const snapshotOnlyMountedRef=useRef(false);
 useEffect(()=>{
  if(!snapshotOnlyMountedRef.current){snapshotOnlyMountedRef.current=true;return;}
  if(openRef.current){snapshotStaleRef.current=false;setSnapshot(buildSnapRef.current());return;}
  snapshotStaleRef.current=true;
 },[app.financeAccounts,app.financeTransactions,app.lernstudioSets,app.certificates,app.recentlyDeleted,app.financeRecurring,app.financeInstallments,app.schoolNotes,app.theme,app.language,app.accentColor,app.profile,app.hodStudents,app.hodComplaints,app.hodActionPlans,app.hodVisits,app.autoSyncEnabled,app.isSyncReady,app.lastBackupTime]);
 useEffect(()=>{
  if(open){cancelClosedIdle();setClosedStale(false);snapshotStaleRef.current=false;setSnapshot(buildSnapRef.current());return;}
  if(closedRefresherRef.current?.isStale()||closedSummaryRef.current?.today!==localDate(new Date()))scheduleClosedIdle();
 },[open]);
 useEffect(()=>()=>cancelClosedIdle(),[]);
 // Background tasks + proactive thinking (2026-12-20): persistent task
 // queue in localStorage, periodic LOCAL check (zero Gemini quota)
 // while the app is open and on return/visibility. Fresh alerts join
 // the briefing/badge; nothing ever executes without Abdo's tap.
 const [bgTasks,setBgTasks]=useState<BoodyTask[]>(()=>normalizeBoodyTasks(load(BOODY_TASKS_KEY,[])));
 const [bgAlerts,setBgAlerts]=useState<string[]>([]);
 const bgTasksRef=useRef(bgTasks);bgTasksRef.current=bgTasks;
 const snapshotRef=useRef(snapshot);snapshotRef.current=snapshot;
 const transfersRef=useRef(transfers);transfersRef.current=transfers;
 const saveBgTasks=(t:BoodyTask[])=>{setBgTasks(t);bgTasksRef.current=t;try{localStorage.setItem(BOODY_TASKS_KEY,JSON.stringify(t))}catch{}};
 const lastBgCheckAtRef=useRef(0);
 const runBgCheck=(force=false)=>{
  try{
  // Tab-return fires visibility+focus+online together: coalesce
  // forced checks inside 3s into the one that already ran.
  if(force&&Date.now()-lastBgCheckAtRef.current<3000)return;
  const st=load(BOODY_BG_STATE_KEY,{at:0,keys:[]});
  if(!force&&!shouldRunBoodyBackgroundCheck(Number(st.at||0)))return;
  // Background alerts must judge fresh data. Open: force a fresh
  // snapshot. Closed: judge the closed summary — if it is stale,
  // refresh it in idle first and re-run this check then (seen keys
  // do not advance, so no alert is swallowed by the deferral).
  let source:any;
  if(openRef.current){
   if(snapshotStaleRef.current||snapshotRef.current?.today!==localDate(new Date())||!snapshotRef.current?.upcomingLessons){snapshotStaleRef.current=false;const fresh=buildSnapRef.current();snapshotRef.current=fresh;setSnapshot(fresh);}
   source=snapshotRef.current;
  }else{
   if(closedRefresherRef.current?.isStale()||!closedSummaryRef.current||closedSummaryRef.current?.today!==localDate(new Date())){scheduleClosedIdle(()=>runBgCheckRef.current(force),'bg-check');return;}
   source=closedSummaryRef.current;
  }
  lastBgCheckAtRef.current=Date.now();
  const r=boodyBackgroundCheck(source,bgTasksRef.current,{seenKeys:Array.isArray(st.keys)?st.keys:[],pendingConfirmations:transfersRef.current.length});
  saveBgTasks(r.tasks);
  if(r.fresh.length)setBgAlerts(prev=>[...new Set([...r.fresh.map(a=>a.text),...prev])].slice(0,6));
  try{localStorage.setItem(BOODY_BG_STATE_KEY,JSON.stringify({at:Date.now(),keys:r.seenKeys}))}catch{}
  }catch(e){console.error('[boody bg check]',e);}};
 const runBgCheckRef=useRef(runBgCheck);runBgCheckRef.current=runBgCheck;
 useEffect(()=>{runBgCheckRef.current(true);
  const iv=setInterval(()=>{if(!document.hidden)runBgCheckRef.current();},5*60*1000);
  const vis=()=>{if(!document.hidden)runBgCheckRef.current(true);};
  document.addEventListener('visibilitychange',vis);window.addEventListener('focus',vis);window.addEventListener('online',vis);
  return ()=>{clearInterval(iv);document.removeEventListener('visibilitychange',vis);window.removeEventListener('focus',vis);window.removeEventListener('online',vis);};},[]);
 const dueBgTasks=isBoodyQuietTime()?[]:bgTasks.filter(t=>t.dueAt&&t.dueAt<=Date.now());
 const brief=useMemo(()=>{let b:string[]=[];
  // Open with a built snapshot: full briefing. Closed (or the first
  // open render before the effect builds): closed-summary briefing,
  // whose due line carries the canonical count/total.
  const source=(open&&Array.isArray(snapshot?.upcomingLessons))?snapshot:closedSummary;
  try{if(source)b=proactiveBriefing(source);}catch{/* briefing is decoration on mount */}
  const head=[...(transfers.length?[`عندك ${transfers.length} تحويل دفع مستني تأكيدك — اسألني «مين دفع؟».`]:[]),...bgAlerts,
   ...(bgTasks.length?[`عندي ${bgTasks.length} مهمة بتابعها في الخلفية — اسألني «إيه مهامك؟».`]:[])];
  return [...new Set([...head,...b])].slice(0,6);},[open,snapshot,closedSummary,transfers.length,bgAlerts,bgTasks.length]);
 // Fresh background alerts re-light the badge even after today's
 // briefing was dismissed — something changed since he last looked.
 const markBriefRead=()=>{setBriefDay(todayStr);try{localStorage.setItem('gluck_assistant_brief_day',todayStr);}catch{}};
 const badgeCount=briefDay===todayStr?bgAlerts.length+transfers.length:boodyBadgeCount(brief.length,briefDay,todayStr);
 useEffect(()=>{const el=scrollRef.current;if(!el)return;const go=()=>{el.scrollTop=el.scrollHeight;};requestAnimationFrame(go);const id=setTimeout(go,80);return ()=>clearTimeout(id);},[msgs,busy,open,pending,briefOpen]);
 // --- Boody mood system (28 animations) ---
 const [eventMood,setEventMood]=useState<BoodyMood|null>(null);
 const [moodNonce,setMoodNonce]=useState(0);
 const [ambientTick,setAmbientTick]=useState(0);
 const moodTimer=useRef<any>(null);
 const playMood=(m:BoodyMood)=>{setEventMood(m);setMoodNonce(n=>n+1);clearTimeout(moodTimer.current);
  moodTimer.current=setTimeout(()=>setEventMood(null),BOODY_MOOD_MS[m]??1800);};
 const playMoodRef=useRef(playMood);playMoodRef.current=playMood;
 const eventMoodRef=useRef<BoodyMood|null>(null);eventMoodRef.current=eventMood;
 // Event moods from real data changes; first sight is baseline only.
 const countsRef=useRef<BoodyCounts|null>(null);
 useEffect(()=>{const next=boodyCounts(app,todayStr);
  const m=boodyEventMood(countsRef.current,next);countsRef.current=next;
  if(m&&!open)playMoodRef.current(m);
 },[app.lessons,app.payments,app.homeworkAssignments,todayStr]);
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
  const lessonSoon=(app.lessons||[]).some((l:any)=>l.date===todayStr&&!['completed','cancelled'].includes(l.status)
   &&(()=>{const [h,m]=String(l.time||'').split(':').map(Number);const start=(h||0)*60+(m||0);return start-mins>=0&&start-mins<=15;})());
  const unread=(app.notifications||[]).filter((n:any)=>n&&!n.read&&!n.deletedAt).length;
  const idleMs=Date.now()-lastActRef.current;
  if(idleMs>=5*60*1000)wasSleepRef.current=true;
  return boodyAmbientMood({hour:Math.floor(mins/60),weekday:new Date(todayStr+'T12:00:00Z').getUTCDay(),
   hijriMonth:hijri.month,hijriDay:hijri.day,minutesToPrayer,lessonSoon,
   unread,online,idleMs,busy,updateReady});
 },[eventMood,ambientTick,app.lessons,app.notifications,todayStr,online,busy,updateReady]);
 const save=(m:any[])=>{const capped=m.slice(-40).map((x:any)=>({...x,text:scrubMsgText(x.text||'')}));msgsRef.current=capped;setMsgs(capped);try{localStorage.setItem(HIST,JSON.stringify(capped))}catch{} const last=capped[capped.length-1];if(speakNextRef.current&&last?.role==='assistant'&&last.text){speakNextRef.current=false;speakBoodyText(last.text);}};
 const dropCache=()=>{try{localStorage.removeItem(CACHE)}catch{}};

 const reportTransfers=(base:any[],pend:DetectedTransfer[],prefix:string)=>{
  if(!pend.length){save([...base,{role:'assistant',text:prefix+'مفيش تحويلات دفع مستنية تأكيد.'}]);return;}
  const lines=summarizeDetectedTransfers(pend,app.students||[]);
  save([...base,{role:'assistant',text:prefix+'لقيت '+pend.length+' تحويل مستني تأكيدك:\n'+lines.map((l,i)=>(i+1)+'. '+l.text).join('\n')+'\nالتسجيل مش بيحصل لوحده — أكد من الكروت اللي تحت.'}]);};
 const scanPayments=async(base:any[])=>{setBusyBoth(true);
  try{const sum=await scanTransferMessages(capacitorSmsReader,localDetectionStore,app.students||[],computeDueCycles());
   const pend=await reloadTransfers();
   if(!sum.available)save([...base,{role:'assistant',text:'قراءة الرسائل بتشتغل على الموبايل بس. هنا الصق نص رسالة التحويل في الشات وأنا أقرأها، أو افتح المالية واكشف الدفع من هناك.'}]);
   else if(!sum.permissionGranted)save([...base,{role:'assistant',text:'محتاج إذن قراءة الرسائل عشان أفحص تحويلات الدفع — فعّله من إعدادات التطبيق وبعدين اسألني «مين دفع؟» تاني.'}]);
   else reportTransfers(base,pend,'فحصت رسائل آخر أسبوع. ');
  }catch{save([...base,{role:'assistant',text:'تعذر فحص الرسائل، جرب تاني.'}]);}setBusyBoth(false);};
 const confirmTransfer=async(t:DetectedTransfer)=>{if(busyRef.current)return;
  const student=(app.students||[]).find((x:any)=>x.id===t.suggestedStudentId);if(!student)return;
  const familyIds=new Set(familyStudentsFor(student.id,app.students||[]).map((x:any)=>x.id));
  const ids=t.matchedCycleIds?.length?t.matchedCycleIds:(t.matchedCycleId?[t.matchedCycleId]:[]);
  const selected=computeDueCycles().filter((c:any)=>familyIds.has(c.studentId)&&ids.includes(c.id));
  if(!selected.length||t.amount<=0)return;
  const block=confirmRemainderBlock(t,selected);
  if(block){save([...msgsRef.current,{role:'assistant',text:'فيه جزء من التحويل ده اتسجل قبل كده والباقي محتاج مراجعة من كارت كشف الدفع في المالية عشان ما يتسجلش مرتين.'}]);return;}
  const remaining=remainingTransferAllocations(t,selected);
  const allocations=splitAmountAcrossCycles(remaining.amountLeft,remaining.cycles);
  const accountId=suggestTransferAccountId(t,app.financeAccounts||[])||(app.financeAccounts||[])[0]?.id;
  setBusyBoth(true);let failed=0;const names:string[]=[];try{
  for(const {cycle,amountPaid} of allocations){
   const cs=(app.students||[]).find((x:any)=>x.id===cycle.studentId)||student;
   const res=await app.markCyclePaymentPaid({studentId:cycle.studentId,studentName:cs.name,groupId:cycle.groupId,groupName:cycle.groupName,amountDue:cycle.amountDue,amountPaid,lessonDates:cycle.lessonDates,lessonIds:cycle.lessonIds,existingPaymentRecordId:cycle.existingPaymentRecordId,bundleSize:freshShareBundleSize(cycle),notes:'تحويل '+transferChannelLabel(t.source)+' — مرجع '+t.reference,accountId:accountId||undefined,paidDate:t.transferDateIso?String(t.transferDateIso).slice(0,10):undefined});
   if(res?.ok){names.push(cs.nameAr||cs.name);await recordTransferAllocation(localDetectionStore,t.id,{cycleId:cycle.id,studentId:cycle.studentId,amount:amountPaid});}
   else failed++;}
  if(failed){await reloadTransfers();save([...msgsRef.current,{role:'assistant',text:'تعذر تسجيل بعض الدورات — اللي اتسجل محفوظ ومش هيتكرر، راجع الباقي من المالية.'}]);setBusyBoth(false);return;}
  await learnSenderMapping(localDetectionStore,t,student.id);
  await markDetectedConfirmed(localDetectionStore,t.id);
  await reloadTransfers();setBusyBoth(false);
  save([...msgsRef.current,{role:'assistant',text:'تمام، سجلت '+t.amount+' جنيه دفعة لـ '+[...new Set(names)].join('، ')+' واتعلمت إن المرسل ده بتاعهم.'}]);}catch{await reloadTransfers();setBusyBoth(false);save([...msgsRef.current,{role:'assistant',text:'تعذر تسجيل التحويل — اللي اتسجل محفوظ ومش هيتكرر، راجع من المالية.'}]);}};
 const dismissTransfer=async(t:DetectedTransfer)=>{if(busyRef.current)return;await markDetectedDismissed(localDetectionStore,t.id);await reloadTransfers();};
 const toggleVoiceReply=()=>{const n=!voiceReply;setVoiceReply(n);try{localStorage.setItem('gluck_assistant_voice_reply',n?'1':'0')}catch{} if(!n){speakNextRef.current=false;stopBoodySpeech();}};
 // Voice (Groq Whisper ears + device-voice mouth): tap mic, talk in
 // Egyptian Arabic, tap again — transcript runs through the same
 // ask() pipeline as typing, reply is spoken aloud. 60s cap.
 const toggleRecord=async()=>{
  if(recording){try{recRef.current?.stop()}catch{} return;}
  if(busyRef.current||transcribing||recStartingRef.current)return;
  recStartingRef.current=true;recDiscardRef.current=false;
  stopBoodySpeech();speakNextRef.current=false;
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){recStartingRef.current=false;
   save([...msgsRef.current,{role:'assistant',text:'المايك مش متاح هنا — اكتبلي بدل الصوت.'}]);return;}
  let stream:MediaStream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});}
  catch{recStartingRef.current=false;save([...msgsRef.current,{role:'assistant',text:'معرفتش أوصل للمايك — اتأكد إن إذن المايك مفعّل للبرنامج وجرب تاني.'}]);return;}
  micStreamRef.current=stream;
  const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus'].find(m=>{try{return MediaRecorder.isTypeSupported(m)}catch{return false}});
  const rec=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);
  const chunks:Blob[]=[];
  rec.ondataavailable=(e:any)=>{if(e.data?.size)chunks.push(e.data);};
  rec.onstop=async()=>{
   if(recTimerRef.current)clearTimeout(recTimerRef.current);
   if(recDiscardRef.current){recDiscardRef.current=false;micStreamRef.current?.getTracks().forEach(t=>t.stop());micStreamRef.current=null;recRef.current=null;setRecording(false);return;}
   micStreamRef.current?.getTracks().forEach(t=>t.stop());micStreamRef.current=null;recRef.current=null;setRecording(false);
   const blob=new Blob(chunks,{type:rec.mimeType||mime||'audio/webm'});
   if(blob.size<1000){save([...msgsRef.current,{role:'assistant',text:'الصوت كان قصير أوي، دوس المايك واتكلم على طول.'}]);return;}
   setTranscribing(true);
   try{const text=await transcribeBoodyAudio(blob);setTranscribing(false);if(busyRef.current){setInput(text);save([...msgsRef.current,{role:'assistant',text:'سمعتك وكتبتها في خانة الكتابة — ابعتها لما أخلص اللي في إيدي.'}]);}else await ask(text,true);}
   catch(e:any){setTranscribing(false);save([...msgsRef.current,{role:'assistant',text:e?.status===503?'لسه مفتاح Groq ما اتحطش في Vercel، فالصوت مش شغال دلوقتي — اكتبلي لحد ما يتحط.':e?.status===429?'حصة الصوت المجانية خلصت دلوقتي، جرب بعد شوية أو اكتبلي.':'معرفتش أفهم الصوت، اتأكد من النت وجرب تاني أو اكتبلي.'}]);}
  };
  recRef.current=rec;rec.start();recStartingRef.current=false;setRecording(true);
  recTimerRef.current=setTimeout(()=>{try{recRef.current?.stop()}catch{}},60000);
 };
 useEffect(()=>()=>{if(recTimerRef.current)clearTimeout(recTimerRef.current);clearTimeout(moodTimer.current);if(tapTimerRef.current)clearTimeout(tapTimerRef.current);recDiscardRef.current=true;try{recRef.current?.stop()}catch{} micStreamRef.current?.getTracks().forEach(t=>t.stop());stopBoodySpeech();},[]);
 const pickImages=async(e:any)=>{const files=Array.from(e.target.files||[]).slice(0,6-images.length);e.target.value='';if(!files.length)return;try{const {inputs,errors}=await preparePageImagesForExtraction(files as File[],images.length+1);setImages([...images,...inputs].slice(0,6));if(errors.length)save([...msgsRef.current,{role:'assistant',text:errors.join(' ')}]);}catch{save([...msgsRef.current,{role:'assistant',text:'تعذرت قراءة الصور.'}]);}};
 // Native capture: Android WebView ignores <input capture> and opens the
 // gallery, so the camera button opens an in-app camera (getUserMedia, same
 // proven path as the QR pairing scanner) and captures frames to the same
 // image pipeline. File-input capture stays only as a no-camera fallback.
 const stopCamera=()=>{streamRef.current?.getTracks().forEach(t=>t.stop());streamRef.current=null;setCamOpen(false);};
 // Closing the chat must not leave the mic recording (transcript
 // would run + speak while closed) or speech playing.
 const closeChat=()=>{stopCamera();speakNextRef.current=false;stopBoodySpeech();
  if(recRef.current){recDiscardRef.current=true;try{recRef.current.stop()}catch{}} setOpen(false);};
 useEffect(()=>()=>{streamRef.current?.getTracks().forEach(t=>t.stop());},[]);
 const openCamera=async()=>{if(camStartingRef.current||streamRef.current)return;camStartingRef.current=true;setAttachOpen(false);setCamError('');
  if(!navigator.mediaDevices?.getUserMedia){camStartingRef.current=false;cameraRef.current?.click();return;}
  try{const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:1920},height:{ideal:1080}},audio:false});
   streamRef.current=stream;camStartingRef.current=false;setCamOpen(true);
   requestAnimationFrame(()=>{if(videoRef.current){videoRef.current.srcObject=stream;videoRef.current.play().catch(()=>{});}});
  }catch{camStartingRef.current=false;setCamError('معرفتش أفتح الكاميرا — اتأكد إن إذن الكاميرا مفعّل للبرنامج، أو اختار من معرض الصور.');setCamOpen(true);}};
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
 const ask=async(q:string,voice=false)=>{if((!q.trim()&&!images.length)||busyRef.current)return; if(voice||voiceReply)speakNextRef.current=true;
  // Chat left open across midnight: today/tomorrow must recompute.
  // A lazy-stale snapshot (closed dep changes not yet idle-rebuilt)
  // is likewise forced fresh here — ask never acts on stale data.
  const buildSnap=()=>{cancelClosedIdle();snapshotStaleRef.current=false;const fresh=buildSnapRef.current();snapshotRef.current=fresh;setSnapshot(fresh);return fresh;};
  const snap={...((Array.isArray(snapshot?.upcomingLessons)&&snapshot.today===localDate(new Date())&&!snapshotStaleRef.current)?snapshot:buildSnap()),tasks:bgTasksRef.current};
  const text=q.trim()||'اعمل مجموعة تعليمية من الصور دي';
  // Keep the ORIGINAL request for card revalidation: overwriting it
  // with «تأكيد الحصة» would un-ground the lesson date/time.
  if(!isWeakBoodyAffirmation(text)&&!isExplicitBoodyConfirm(text)&&!(pending?.length&&isQuestionOnlyRequest(text)))lastQuestionRef.current=q;
  const next=[...msgsRef.current,{role:'user',text:images.length?`${text} (📷 ${images.length})`:text}];save(next);setInput('');
  // A pending confirmation card survives follow-up questions
  // («مظهرتش ليه؟» must not silently destroy the unconfirmed lesson,
  // 2026-12-20). «تأكيد الحصة» executes THAT card once — it never
  // re-runs the request as a new command.
  if(pending?.length&&(isExplicitBoodyConfirm(text)||isWeakBoodyAffirmation(text))){
   // Weak «تمام/ايوه/اه/ماشي» NEVER executes a dangerous card (it
   // may just mean «understood»); pending cards are dangerous by
   // construction. Only explicit «نفذ» or the card button executes.
   if(!isExplicitBoodyConfirm(text)){save([...next,{role:'assistant',text:`لسه ما نفذتش حاجة. الكارت المستني: ${pending.map((a:any)=>a.label).join('، ')}. لو قصدك أنفذه قولي «نفذ» صراحة أو دوس زرار «نفذ» على الكارت، ولو لا قولي «الغي الكارت».`}]);return;}
   await execute(undefined,next);return;}
  if(pending?.length&&/^(لا|الغاء|إلغاء|كنسل|كنسلها|الغي الكارت|مش عايز|مش عايزها|لا متعملش|متعملش|بلاش|لا بلاش|سيبها|سيبه)$/.test(text.trim())){setPendingBoth(null);save([...next,{role:'assistant',text:'تمام، لغيت كارت التأكيد ومش هنفذ حاجة.'}]);return;}
  if(images.length){const pages=images.slice(0,6).map((p:any)=>({mimeType:p.mimeType||'image/jpeg',base64Data:p.dataUrl.slice(p.dataUrl.indexOf(',')+1)}));setBusyBoth(true);
   try{const {draft,warnings}=await extractLernstudioSetFromImages(pages,text,{});
    const words=(draft.items||[]).slice(0,12).map((i:any)=>`${i.german||i.word||''}${i.arabic?' = '+i.arabic:''}`).filter(Boolean).join('، ');
    save([...next,{role:'assistant',text:`عملت مسودة مجموعة «${draft.title||'من الصور'}» فيها ${(draft.items||[]).length} عنصر${words?': '+words:''}${warnings?.length?' — '+warnings.join(' '):''}. أحفظها في مجموعاتي؟`}]);
    setImages([]);setPendingSet(draft);
   }catch(e:any){playMood('dizzy');save([...next,{role:'assistant',text:e?.message?.includes('quota')||e?.name?.includes('Quota')?'حصة جيميناي المجانية خلصت دلوقتي — بتتجدد يوميًا، جرب بعدين أو اسألني سؤال محلي زي «عندي إيه النهاردة؟».':'معرفتش أستخرج مجموعة من الصور، اتأكد إنها واضحة وجرب تاني.'}]);}
   setBusyBoth(false);return;}
  // Background tasks: accept/list/cancel locally, zero quota. A task
  // is only stored here — execution later still needs a confirm tap.
  if(isBoodyTaskListRequest(q)){save([...next,{role:'assistant',text:formatBoodyTasks(bgTasksRef.current)}]);return;}
  const cancelTask=parseBoodyTaskCancel(q,bgTasksRef.current);
  if(cancelTask){saveBgTasks(cancelBoodyTask(bgTasksRef.current,cancelTask.id));
   save([...next,{role:'assistant',text:`تمام، وقفت متابعة «${cancelTask.text}».`}]);return;}
  const taskReq=parseBoodyTaskRequest(q);
  if(taskReq){const r=addBoodyTask(bgTasksRef.current,taskReq);saveBgTasks(r.tasks);
   save([...next,{role:'assistant',text:r.duplicate?`دي عندي أصلًا وبنتابعها: «${r.task.text}».`
    :`تمام، خدتها مهمة عندي: «${r.task.text}»${r.task.dueAt?` — هفكرك ${new Date(r.task.dueAt).toLocaleString('ar-EG',{weekday:'long',hour:'numeric',minute:'2-digit'})}`:' — هتابعها في الخلفية وأقولك لو حصل جديد'}. اسألني «إيه مهامك؟» في أي وقت.`}]);return;}
  const learn=learnFromUserText(q);
  if(learn){const m=applyMemory(memory,learn.kind,scrubMsgText(learn.text));setMemory(m);dropCache();try{localStorage.setItem(MEM,JSON.stringify(m))}catch{}
   save([...next,{role:'assistant',text:learn.kind==='remember'?`حاضر، افتكرت: ${learn.text}`:`تمام، نسيت: ${learn.text}`}]);return;}
  if(isPaymentMessagesQuestion(q)){await scanPayments(next);return;}
  if(looksLikePastedTransfer(q)){setBusyBoth(true);try{const r=await parsePastedSmsTextWithAi(q.trim(),{enabled:true});if(r.ok){await ingestParsedTransfers(localDetectionStore,[r.transfer],app.students||[],computeDueCycles());const pend=await reloadTransfers();reportTransfers(next,pend,'قريت الرسالة. ');}else save([...next,{role:'assistant',text:'النص ده مش باين إنه رسالة تحويل واردة — انسخ الرسالة كاملة وجرب تاني.'}]);}catch{save([...next,{role:'assistant',text:'تعذرت قراءة رسالة التحويل، جرب تاني.'}]);}setBusyBoth(false);return;}
  const livePending=pendingCmd&&Date.now()-((pendingCmd as any).at||0)<10*60*1000?pendingCmd:null;
  if(pendingCmd&&!livePending)savePendingCmd(null);
  const pendingOriginal=livePending?.slots?.originalQuestion||'';
  const localCmd=parseLocalCommand(q,snap,livePending,msgsRef.current); if(livePending&&!localCmd)savePendingCmd(null);
  if(localCmd){
    if(localCmd.kind==='clarify'){savePendingCmd(localCmd.pending);save([...next,{role:'assistant',text:localCmd.reply}]);return;}
    savePendingCmd(null);
    if(localCmd.actions.length){
      // Name-only slot-fill follow-up: re-parse against the ORIGINAL
      // request + answer, or verb binding drops the portal action.
      const effectiveQ=pendingOriginal?`${pendingOriginal} ${q}`:q;
      lastQuestionRef.current=effectiveQ;
      const parsed=parseAssistantReply(JSON.stringify({reply:localCmd.reply,actions:localCmd.actions}),snap,effectiveQ,{local:true,history:msgsRef.current});
      if(!parsed.actions?.length){save([...next,{role:'assistant',text:'معرفتش أنفذ الطلب ده، قولي البيانات الناقصة وأنا أكمل.'}]);return;}
      // Navigate/open-only local batch: safe + Arabic labels, so it
      // executes immediately without a confirmation card.
      const safeLocal=parsed.actions.filter((a:any)=>!isDangerousBoodyAction(a));
      const dangerLocal=parsed.actions.filter((a:any)=>isDangerousBoodyAction(a));
      save([...next,{role:'assistant',text:parsed.reply}]);
      if(safeLocal.length)await execute(safeLocal,next);
      if(dangerLocal.length)setPendingBoth(dangerLocal);
      return;}
    save([...next,{role:'assistant',text:localCmd.reply}]);return;}
  const reportDraft=localReportDraft(q,snap);
  if(reportDraft){save([...next,{role:'assistant',text:reportDraft.reply,draft:reportDraft.draft}]);return;}
  if(isHardQuestion(q))playMood('scratch');
  const instant=localInstantAnswer(q,snap,msgsRef.current,pending||[]);
  if(instant){save([...next,{role:'assistant',text:instant}]);return;}
  const cache=load(CACHE,{});const key=assistantCacheKey(q,snap);const hit=cache[key];
  const followUp=q.trim().split(/\s+/).filter(Boolean).length<=4&&/^(طب|وهي|وهو|وده|ودي|كمل|كام|امتى|الغيها|غيرها)/.test(q.trim());
  if(!followUp&&hit&&Date.now()-hit.at<6*3600*1000&&!cachedReplyStale(hit.reply,snap)&&!boodyExecutionClaim(hit.reply)){save([...next,{role:'assistant',text:correctWeekdays(hit.reply,snap),followUps:hit.followUps,draft:hit.draft}]);return;}
  if(typeof navigator!=='undefined'&&navigator.onLine===false){save([...next,{role:'assistant',text:'إنت أوفلاين دلوقتي — الأسئلة المحلية شغالة، وجرب تاني لما النت يرجع.'}]);return;}
  setBusyBoth(true);
  try{const semMem=await semanticMemoryTexts(memory,q).catch(()=>null);const raw=(await generateAssistantText(buildAssistantPrompt(q,snap,memory,next,soul,semMem))).text;const r=parseAssistantReply(raw,snap,q,{history:msgsRef.current});
   save([...next,{role:'assistant',text:r.reply,followUps:r.followUps,draft:r.draft}]);
   if(r.actions?.length){const safe=r.actions.filter((a:any)=>!isDangerousBoodyAction(a));
    const danger=r.actions.filter((a:any)=>isDangerousBoodyAction(a));
    if(safe.length){setBusyBoth(false);await execute(safe,next);}
    if(danger.length)setPendingBoth(danger);}
   if(!followUp&&!r.actions?.length&&!isMutationRequest(q)&&!isNavigateRequest(q)){try{cache[key]={at:Date.now(),reply:r.reply,followUps:r.followUps,draft:r.draft};localStorage.setItem(CACHE,JSON.stringify(Object.fromEntries(Object.entries(cache).slice(-30))))}catch{}}
  }catch(e:any){playMood('dizzy');save([...next,{role:'assistant',text:e?.message?.includes('quota')||e?.name?.includes('Quota')?'حصة جيميناي المجانية خلصت دلوقتي — بتتجدد يوميًا، جرب بعدين أو اسألني سؤال محلي زي «عندي إيه النهاردة؟».':'معرفتش أوصل لجيميناي، اتأكد من النت وتسجيل الدخول وجرب تاني.'}]);}
  setBusyBoth(false);};
 const pushLog=(e:ActionLogEntry)=>{setLog(prev=>{
   // Only the latest log entry keeps its undo prev payload (sets can
   // be 50KB each); older entries keep label/kind only.
   const stripPrev=(x:ActionLogEntry)=>x.undo?.prev?{...x,undo:{...x.undo,prev:undefined}}:x;
   const n=[e,...prev.map(stripPrev)].slice(0,30);
   try{localStorage.setItem(LOG,JSON.stringify(n))}catch{}return n;});};
 const execPortalLink=async(a:any,notes:string[])=>{
  const student=(app.students||[]).find((x:any)=>x.id===a.studentId);
  if(!student)throw new Error('student gone');
  // Executor-layer archived guard (stale cards included): only
  // revoke may touch an archived student's portal link.
  if((student.archived===true||student.status==='archived')&&a.op!=='revoke')
   throw new Error(`${student.nameAr||student.name} مؤرشف — رابط البوابة مش هيتفتح ولا يتبعت ولا يتعمل له جديد`);
  const uid=auth?.currentUser?.uid||'';
  if(!uid)throw new Error('محتاج تسجيل دخول عشان أتعامل مع روابط البوابة');
  const name=student.nameAr||student.name;
  const publish=async(token:string)=>{
   const ok=await publishParentPortalSnapshotForStudentNow(student,(app.groups||[]).find((g:any)=>g.id===student.groupId),
    app.getFullLessonsSnapshot?app.getFullLessonsSnapshot():(app.lessons||[]),app.groups||[],app.groupWeeklySessions||[],uid,app.payments||[],undefined,token,app.certificates||[]);
   if(!ok){requestPortalRepublish({studentIds:[student.id]});notes.push(`رابط ${name} جاهز، بس نشر البيانات اتأجل وهيتعاد تلقائيًا`);}};
  if(a.op==='create'||a.op==='regenerate'){
   let token='';let partial='';
   try{token=a.op==='create'
     ?await createParentPortalToken(student.id,{studentStatus:student.status})
     :await regenerateParentPortalToken(student.id,{studentStatus:student.status});}
   catch(e:any){if(isParentPortalPartialError(e)){token=e.token;partial=e.message;}else throw e;}
   await publish(token);
   notes.push(partial||(a.op==='create'?`رابط بوابة ${name} جاهز وبياناته اتنشرت`:`اتجدد رابط بوابة ${name} والقديم وقف`));
   return;}
  if(a.op==='revoke'){
   const ok=await revokeParentPortalToken(student.id);
   if(!ok)throw new Error(`تعذر إيقاف رابط ${name} — الرابط لسه شغال`);
   notes.push(`وقف رابط بوابة ${name}`);return;}
  if(a.op==='merge_family'){
   const fam=findSiblingGroups(app.students||[]).find((g:any)=>g.students.some((x:any)=>x.id===student.id));
   if(!fam)throw new Error(`مفيش إخوات لـ ${name} على نفس رقم ولي الأمر عشان أدمجهم`);
   const ids=fam.students.map((x:any)=>x.id);
   const tokens=new Map<string,string>();
   for(const id of ids){const st=(app.students||[]).find((x:any)=>x.id===id);
    try{tokens.set(id,await createParentPortalToken(id,{studentStatus:st?.status}));}
    catch(e:any){if(isParentPortalPartialError(e)){tokens.set(id,e.token);notes.push(e.message);}else throw e;}}
   const keep=tokens.get(student.id)||tokens.get(ids[0])||'';
   for(const id of ids){const tok=tokens.get(id);if(!tok||tok===keep)continue;
    try{await mergeParentPortalTokensIntoFamily(keep,tok,ids);}
    catch(e:any){if(isParentPortalPartialError(e))notes.push(e.message);else throw e;}}
   requestPortalRepublish({studentIds:ids});
   notes.push(`بقوا على رابط عائلة واحد: ${fam.students.map((x:any)=>x.name).join('، ')}`);return;}
  // status/copy/whatsapp/open: verify against the server first.
  const docs=await listParentPortalTokens(uid);
  const pick=pickReusableParentPortalToken(docs,student.id);
  const doc=pick?.reuse&&isLivePortalTokenDocForStudent(pick.reuse,student.id)?pick.reuse:null;
  if(a.op==='status'){
   if(!doc){notes.push(`مفيش رابط بوابة شغال لـ ${name} دلوقتي`);return;}
   const ids=getFamilyStudentIds(doc);
   const names=ids.map((id:string)=>{const st=(app.students||[]).find((x:any)=>x.id===id);return st?.nameAr||st?.name||'طالب';}).join('، ');
   notes.push(ids.length>1?`رابط بوابة ${name} شغال، وهو رابط عائلة بيغطي: ${names}`:`رابط بوابة ${name} شغال (رابط فردي)`);
   return;}
  if(!doc)throw new Error(`مفيش رابط بوابة شغال لـ ${name} — اعمل رابط الأول`);
  const link=buildParentPortalLink(getVercelPublicDomain(),doc.token);
  if(a.op==='copy'){await navigator.clipboard.writeText(link);notes.push(`اتنسخ رابط بوابة ${name} — الصقه في أي حتة`);return;}
  if(a.op==='open'){window.open(link,'_blank');notes.push(`فتحت رابط بوابة ${name}`);return;}
  if(a.op==='whatsapp'){
   const phone=String(student.parentPhone||'').trim();
   const formatted=formatWhatsAppPhone(phone);
   // Never buildWhatsAppUrl with an unformattable phone: that opens
   // the share picker instead of the parent's chat.
   if(!/^\d{10,15}$/.test(formatted))throw new Error(`رقم ولي أمر ${name} مش صالح للإرسال واتساب — مش هبعت ومش هفتح اختيار مشاركة`);
   openWhatsAppUrl(buildWhatsAppUrl(phone,`رابط متابعة ${student.name}: ${link}`));
   notes.push(`فتحت واتساب ولي أمر ${name} والرابط جاهز للإرسال`);return;}
 };
 const execute=async(todoArg?:AssistantAction[],baseMsgs?:any[])=>{
  const initial=todoArg||pending; if(!initial?.length||busyRef.current)return;
  const cardAt=pendingAtRef.current; // capture before clearing (clearing zeroes it)
  setBusyBoth(true);const labels:string[]=[];const notes:string[]=[];setPendingBoth(null);
  // Confirmation expiry + revalidation against FRESH data, fail-CLOSED:
  // a stale card never executes on old targets/consequences. Expired
  // (>10min) or materially changed labels -> show the fresh card and
  // re-ask; a revalidation error aborts honestly.
  let todo:any[]=initial as any[];
  if(!todoArg){
   const expired=!!cardAt&&Date.now()-cardAt>10*60*1000;
   let re:any;
   try{
    const fresh={...buildAssistantSnapshot({...app,dueCycles:computeDueCycles(),activeTab:app.activeTab,homeworkAssignments:getLocalAssignments(),matchingWeek:isStudentMatchingLessonWeek,feeForStudent:(st:any,grp:any)=>getStudentCyclePricing(st,grp).pricePerSession,boodyTasks:bgTasksRef.current}),tasks:bgTasksRef.current};
    re=parseAssistantReply(JSON.stringify({reply:'x',actions:todo}),fresh,lastQuestionRef.current,{local:true,history:msgsRef.current});
   }catch{
    save([...(baseMsgs||msgsRef.current),{role:'assistant',text:'معرفتش أراجع كارت التأكيد على البيانات الحالية، فمش هنفذ حاجة قديمة. اطلب الطلب تاني.'}]);
    setBusyBoth(false);return;
   }
   const freshActions=(re.actions||[]) as any[];
   const canon=(v:any):string=>Array.isArray(v)?`[${v.map(canon).join(',')}]`
     :v&&typeof v==='object'?`{${Object.keys(v).filter(k=>k!=='label').sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')}}`
     :JSON.stringify(v)??'null';
   const labelsChanged=freshActions.length!==todo.length
     ||freshActions.some((a:any,i:number)=>canon(a)!==canon(todo[i])||String(a.label||'')!==String(todo[i]?.label||''));
   if(expired||labelsChanged){
    if(freshActions.length){
     setPendingBoth(freshActions);
     save([...(baseMsgs||msgsRef.current),{role:'assistant',text:expired
       ?'كارت التأكيد ده قديم (أكتر من ١٠ دقايق)، فراجعته على البيانات الحالية — راجع الكارت الجديد وأكد تاني لو تمام:'
       :'البيانات اتغيرت من وقت ما الكارت ظهر، فالتنفيذ أو عواقبه اختلفت — راجع الكارت الجديد وأكد تاني لو تمام:'}]);
    }else{
     save([...(baseMsgs||msgsRef.current),{role:'assistant',text:'البيانات اتغيرت والخطوات دي مبقتش صالحة، فمش هنفذها. اطلب الطلب تاني بالبيانات الحالية.'}]);
    }
    setBusyBoth(false);return;
   }
   todo=freshActions;
  }
  const mustOk=(v:any)=>{if(v===false)throw new Error('rejected');};
  const teacherCmd=async(type:string,payload:any)=>{
   const r=await executeTeacherCommand({id:`boody_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,type,payload} as any,{...app,app} as any);
   if(!r?.ok)throw new Error(r?.message||'تعذر التنفيذ');
   return r;};
  const KNOWN_ACTIONS=new Set<string>(ALL_ACTION_TYPES as unknown as string[]);
  for(const a of todo as any[]){try{
   if(!KNOWN_ACTIONS.has(a.type))throw new Error('خطوة مش معروفة في النسخة دي — حدّث البرنامج');
   let undo:ActionLogEntry['undo'];
   if(a.type==='navigate'){
    // Re-stamp the pending sub when the tab actually lands: a deferred
    // tab switch (drill-in page open) can outlive the 30s intent.
    const land=(tab:string)=>{if(a.sub){try{sessionStorage.setItem('gluck_pending_sub',JSON.stringify({tab:a.tab,sub:a.sub,at:Date.now()}))}catch{} if(a.tab==='settings')(window as any).__glueckPendingSettingsCategory=a.sub; if(a.tab==='worship')requestWorshipSection(a.sub); window.dispatchEvent(new CustomEvent('gluck-pending-sub',{detail:{tab:a.tab,sub:a.sub}}));} app.setActiveTab(tab);};
    goToTabWhenPagesClosed(a.tab,land);closeChat();}
   if(a.type==='open_student'){goToTabWhenPagesClosed('students',app.setActiveTab);app.setGlobalSearchTarget?.({kind:'student',id:a.studentId,nonce:Date.now()});closeChat();}
   if(a.type==='open_group'){goToTabWhenPagesClosed('students',app.setActiveTab);app.setGlobalSearchTarget?.({kind:'group',id:a.groupId,nonce:Date.now()});closeChat();}
   if(a.type==='open_modal'){const m:any={add_student:()=>app.setIsAddStudentModalOpen(true),add_group:()=>app.setIsAddGroupModalOpen(true),add_lesson:()=>app.setIsAddLessonModalOpen(true),add_quick_lesson:()=>app.setIsAddQuickLessonModalOpen(true),start_lesson:()=>app.setIsStartLessonNowModalOpen(true),backup:()=>app.setIsBackupModalOpen(true),search:()=>app.setIsGlobalSearchOpen(true),trash:()=>app.setIsRecentlyDeletedModalOpen(true),notifications:()=>window.dispatchEvent(new CustomEvent('gluck-open-notifications')),sync:()=>{try{sessionStorage.setItem('gluck_pending_sub',JSON.stringify({tab:'settings',sub:'sync',at:Date.now()}))}catch{} (window as any).__glueckPendingSettingsCategory='sync';window.dispatchEvent(new CustomEvent('gluck-pending-sub',{detail:{tab:'settings',sub:'sync'}}));goToTabWhenPagesClosed('settings',app.setActiveTab);},reorder_nav:()=>app.setIsReorderBottomNavOpen(true)}; if(!m[a.modal])throw new Error('modal'); m[a.modal](); closeChat();}
   if(a.type==='unarchive_student'){mustOk(app.updateStudent(a.studentId,{status:'active',archived:false}));notes.push('رابط البوابة القديم مش هيرجع يشتغل — اعمل رابط جديد لو محتاجه');}
   if(a.type==='unarchive_group')mustOk(app.updateGroup(a.groupId,{status:'active',archived:false}));
   if(a.type==='add_todo'){const t=app.addTodo(a.text,{dueDate:a.dueDate});if(t?.id)undo={kind:'delete_todo',id:t.id};}
   if(a.type==='cancel_lesson'){if(!(app.lessons||[]).some((l:any)=>l.id===a.lessonId&&!l.deleted))throw new Error('الحصة دي مش موجودة دلوقتي');mustOk(await app.cancelLesson(a.lessonId));}
   if(a.type==='reschedule_lesson'){const before=app.lessons.find((l:any)=>l.id===a.lessonId);await app.updateLesson(a.lessonId,{date:a.date,time:a.time},before);
    const g=before&&app.groups.find((x:any)=>x.id===before.groupId);
    if(before&&g&&isEffectivelyOnlineLesson(before,g)&&!isMeetGroup(g)){
     const session=resolveActiveWeeklySessionForLesson({group:g,lesson:before,groupWeeklySessions:app.groupWeeklySessions||[]});
     if(session){const z=await patchZoomMeetingForLessonReschedule({session,newDate:a.date,newTime:a.time,durationMinutes:before.durationMinutes||g.lessonDurationMinutes||60,timezone:session.timezone,originalDate:before.date,originalTime:before.time});
      if(!z.ok&&!z.skipped)notes.push('تعذّر نقل اجتماع Zoom — الرابط لسه على الميعاد القديم');}else notes.push('معرفتش أتأكد إن اجتماع Zoom اتنقل — راجع الرابط');}
    app.refreshCalendarAndDashboard?.();}
   if(a.type==='change_group_time'){const g=app.groups.find((x:any)=>x.id===a.groupId);if(!g)throw new Error('group gone');
    undo={kind:'restore_group_slots',id:g.id,prev:{scheduleDays:g.scheduleDays,scheduleTime:g.scheduleTime,scheduleDayTimes:g.scheduleDayTimes,schedules:g.schedules}};
    mustOk(app.updateGroup(g.id,buildGroupTimeChangeSlots(g,a.weekday,a.time,a.moveFromWeekday??null)));app.refreshCalendarAndDashboard?.();}
   if(a.type==='add_student'){const before=new Set((app.students||[]).map((x:any)=>x.id));const st=app.addStudent({name:a.name,certificateName:a.name,groupId:a.groupId||'',grade:a.grade,schoolGrade:a.grade,notes:a.notes,...(a.school?{school:a.school}:{}),...(a.curriculumType?{curriculumType:a.curriculumType}:{}),parentPhone:a.parentPhone?('+20'+String(a.parentPhone).replace(/\D/g,'').replace(/^20/,'').replace(/^0/,'')):undefined});if(!st?.id||before.has(st.id))throw new Error('student not created');if(a.groupId&&st.groupId!==a.groupId)notes.push('الطالب اتسجل بس مش باين في الجروب المطلوب — راجع ملفه');undo={kind:'delete_student',id:st.id};}
   if(a.type==='add_group'){const EN=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];const days=a.days.map((d:number)=>EN[d]);const per=a.sessionCount===1;const g=app.addGroup({name:a.name,grade:a.grade||'',type:a.groupType||'online',color:'#b91c1c',sessionCount:a.sessionCount||4,monthlyPackagePrice:a.price||0,pricePerSession:per?(a.price||0):undefined,paymentCycle:per?'per_lesson':'monthly',lessonDurationMinutes:60,scheduleDays:days,scheduleTime:a.time,scheduleDayTimes:Object.fromEntries(days.map((d:string)=>[d,a.time])),schedules:days.map((d:string)=>({day:d,time:a.time}))});if(!g?.id)throw new Error('group not created');undo={kind:'delete_group',id:g.id};try{app.generateGroupScheduleLessons?.(g.id,days,a.time,52,Object.fromEntries(days.map((d:string)=>[d,a.time])),g);}catch{}}
   if(a.type==='add_lesson'){const g=app.groups.find((x:any)=>x.id===a.groupId);if(!g)throw new Error('group gone');
    const fee=g.pricePerSession||(g.monthlyPackagePrice&&g.sessionCount?Math.round(g.monthlyPackagePrice/g.sessionCount):0);
    const beforeIds=new Set((app.lessons||[]).map((x:any)=>x.id));
    const created=app.addLesson({groupId:g.id,groupName:g.name,title:g.name,date:a.date,time:a.time,durationMinutes:g.durationMinutes||60,type:g.type,grade:g.grade,status:'scheduled',paymentStatus:'pending',amountDue:fee,amountPaid:0});const id=Array.isArray(created)?created[0]?.id:created?.id;
    // Verify the effect before claiming success: no created lesson =
    // honest failure; a pre-existing id = duplicate, said out loud.
    if(!id)throw new Error('الحصة ما اتسجلتش في الكالندر — راجع الجروب والميعاد');
    if(beforeIds.has(id))notes.push(`حصة ${g.name} ${a.date} ${a.time} موجودة أصلًا في الكالندر، فما سجلتهاش تاني`);
    else{undo={kind:'delete_lesson',id};app.refreshCalendarAndDashboard?.();notes.push(`بانت في الكالندر${a.date===localDate(new Date())?' وفي حصص النهاردة في الهومسكرين':''}: ${g.name} ${a.date} الساعة ${a.time}`);}}
   if(a.type==='record_payment'){if(!(app.payments||[]).some((x:any)=>x.id===a.paymentId&&!x.deleted))throw new Error('سجل الدفع ده مش موجود دلوقتي');mustOk(await app.recordPayment(a.paymentId,a.amount,a.method||'cash'));
    notes.push(`اتسجل دفع ${a.amount} جنيه`);}
   if(a.type==='update_student')mustOk(app.updateStudent(a.studentId,{...(a.name?{name:a.name}:{}) ,...(a.grade?{grade:a.grade,schoolGrade:a.grade}:{}) ,...(a.notes!==undefined?{notes:a.notes}:{}) ,...(a.level?{level:a.level}:{}) ,...(a.certificateName?{certificateName:a.certificateName}:{}) ,...(a.school!==undefined?{school:a.school}:{}) ,...(a.curriculumType!==undefined?{curriculumType:a.curriculumType}:{})}));
   if(a.type==='move_student')mustOk(app.moveStudent(a.studentId,a.groupId));
   if(a.type==='archive_student'){if(!(app.students||[]).some((x:any)=>x.id===a.studentId&&!x.deleted))throw new Error('الطالب ده مش موجود دلوقتي');mustOk(await app.archiveStudent(a.studentId));undo={kind:'unarchive_student',id:a.studentId};}
   if(a.type==='delete_student'){const st0=(app.students||[]).find((x:any)=>x.id===a.studentId&&!x.deleted);if(!st0)throw new Error('الطالب ده مش موجود دلوقتي — ما اتحذفش حاجة');mustOk(await app.deleteStudent(a.studentId));undo={kind:'restore_student',id:a.studentId};notes.push(`اتحذف ${st0.nameAr||st0.name} وراح السلة`);}
   if(a.type==='update_group')mustOk(app.updateGroup(a.groupId,{...(a.name?{name:a.name}:{}) ,...(a.price!==undefined?{monthlyPackagePrice:a.price}:{}) ,...(a.pricePerSession!==undefined?{pricePerSession:a.pricePerSession,monthlyPackagePrice:a.pricePerSession*((app.groups.find((g:any)=>g.id===a.groupId)?.sessionCount)||1)}:{}) ,...(a.sessionCount?{sessionCount:a.sessionCount}:{}) ,...(a.grade?{grade:a.grade}:{}) ,...(a.groupType?{type:a.groupType}:{}) ,...(a.durationMinutes?{lessonDurationMinutes:a.durationMinutes}:{}) ,...(a.color?{color:a.color}:{})}));
   if(a.type==='archive_group'){if(!(app.groups||[]).some((g:any)=>g.id===a.groupId&&!g.deleted))throw new Error('المجموعة دي مش موجودة دلوقتي');mustOk(await app.archiveGroup(a.groupId));undo={kind:'unarchive_group',id:a.groupId};}
   if(a.type==='delete_group'){const g0=(app.groups||[]).find((g:any)=>g.id===a.groupId&&!g.deleted);if(!g0)throw new Error('المجموعة دي مش موجودة دلوقتي — ما اتحذفش حاجة');
    // Awaited: success only after the async group delete completes.
    mustOk(await app.deleteGroup(a.groupId));undo={kind:'restore_group',id:a.groupId};notes.push(`اتحذفت مجموعة ${g0.name} وراحت السلة`);}
   if(a.type==='delete_lesson'){const dl=await app.deleteLesson(a.lessonId);if(dl===false)throw new Error('الحصة دي ما اتمسحتش — ممكن تكون مدفوعة أو مكتملة');undo={kind:'restore_lesson',id:a.lessonId};}
   if(a.type==='complete_lesson'||a.type==='save_lesson_report'){
    const les=(app.lessons||[]).find((l:any)=>l.id===a.lessonId);
    const lesGroup=les&&(app.groups||[]).find((g:any)=>g.id===les.groupId);
    const lesStudent=les?.studentId&&(app.students||[]).find((x:any)=>x.id===les.studentId);
    if((lesGroup&&(lesGroup.archived===true||lesGroup.status==='archived'))
      ||(lesStudent&&(lesStudent.archived===true||lesStudent.status==='archived')))
     throw new Error('الحصة دي لطالب أو مجموعة مؤرشفة — مش هحفظ تقريرها');
    const r=await teacherCmd('complete_lesson',{lessonId:a.lessonId,attendance:a.attendance||{},
     ...(a.taught?{taught:a.taught}:{}),...(a.homework?{homework:a.homework}:{}),
     ...(a.performance?{performance:a.performance}:{})});
    if(r.message)notes.push(sanitizeAssistantText(r.message));}
   if(a.type==='portal_link')await execPortalLink(a,notes);
   if(['add_set_words','update_set_word','delete_set_word','update_set'].includes(a.type)){
    const prev=(app.lernstudioSets||[]).find((x:any)=>x.id===a.setId);
    if(a.type==='add_set_words'){const v=validateSetWordsInput(a.words);if(v.ok===false)throw new Error(v.reason);}
    if(a.type==='update_set_word'){const hit=findLearningSetDenylistHit(a.german||'',a.arabic||'');if(hit)throw new Error(`محتوى غير مناسب للأطفال — تم رفض كلمة تحتوي على «${hit}»`);}
    const {label:_l,type:_t,...payload}=a;
    const r=await teacherCmd(a.type,payload);
    if(r.message)notes.push(sanitizeAssistantText(r.message));
    if(prev){const prevJson=JSON.stringify(prev);
     if(prevJson.length<=50000){
      // Expected post-action state, so undo can refuse when the set
      // changed again after Boody's step (freshness check).
      const post:any={title:a.type==='update_set'&&a.name?a.name:prev.title,
       topic:a.type==='update_set'&&a.lesson?a.lesson:prev.topic,
       count:(prev.items||[]).length+(a.type==='add_set_words'?a.words.length:a.type==='delete_set_word'?-1:0),
       ids:(prev.items||[]).map((it:any)=>it.id).filter((id:string)=>!(a.type==='delete_set_word'&&id===a.wordId))};
      if(a.type==='update_set_word'){const it=(prev.items||[]).find((x:any)=>x.id===a.wordId);
       post.word={id:a.wordId,german:a.german!==undefined?a.german:it?.german,arabic:a.arabic!==undefined?a.arabic:it?.arabic};}
      undo={kind:'restore_set',id:prev.id,prev:JSON.parse(prevJson),post} as any;
     }
     else notes.push('المجموعة كبيرة، فالتراجع المباشر مش متاح للخطوة دي');}}
   if(a.type==='fetch_grain_recordings'){
    const meta=loadGrainIntegrationMeta();
    if(!meta.connected||!meta.enabled)throw new Error('Grain مش متصل أو التكامل مقفول — فعّله من الإعدادات الأول');
    const result=await syncGrainRecordingsIncrementally({lessons:app.lessons||[],groups:app.groups||[],students:app.students||[],
     weeklySessions:app.groupWeeklySessions||[],zoomMeetingHistory:app.zoomMeetingHistory||[],onUpdateLesson:app.updateLesson});
    const lessonsById=Object.fromEntries((app.lessons||[]).map((l:any)=>[l.id,l]));
    const target=a.lessonId?lessonsById[a.lessonId]:undefined;
    notes.push(summarizeGrainFetch(result,{targetLesson:target?{...target,group:target.groupName}:undefined,lessonsById}));
    if(!result.success)throw new Error('grain fetch failed');
    void (async()=>{try{const matchedIds=result.autoMatchedLessonIds||[];if(!matchedIds.length)return;
     const ids:string[]=[];for(const rec of result.recordings||[]){const linkedId=(rec as any).confirmedLessonId||(rec as any).suggestedLessonId;
      if(linkedId&&matchedIds.includes(linkedId)&&(rec as any).id)ids.push((rec as any).id);}
     if(ids.length&&await hasAnyRecordingMirror(ids))requestPortalRepublish({lessonIds:matchedIds});}catch{}})();}
   if(a.type==='toggle_todo')mustOk(app.toggleTodo(a.todoId));
   if(a.type==='delete_todo')mustOk(app.deleteTodo(a.todoId));
   if(a.type==='add_finance'){const tx=await app.addFinanceTransaction({type:a.kind,amount:a.amount,accountId:(app.financeAccounts||[]).find((x:any)=>!x.deletedAt&&(x.currency||'EGP')==='EGP'&&x.type!=='credit')?.id||app.financeAccounts?.[0]?.id||'',date:localDate(new Date()),note:a.note||'بودي'});if(!tx?.id)throw new Error('المعاملة المالية ما اتسجلتش');}
   if(a.type==='set_appearance'){if(a.theme)app.setTheme(a.theme);if(a.language)app.setLanguage(a.language);if(a.accent)app.setAccentColor(a.accent);if(a.reportLanguage)app.setReportLanguage(a.reportLanguage);if(a.showAbsentNames!==undefined)app.setShowAbsentNamesInGroupReport(a.showAbsentNames);}
   if(a.type==='refresh_data')app.refreshCalendarAndDashboard?.();
   if(a.type==='sync_now'){const r=await app.syncAllPeers?.();if(!r?.syncedCount)throw new Error('المزامنة ما وصلتش لأي جهاز — اتأكد إن الجهاز التاني مفتوح ومقترن');}
   if(a.type==='backup_now'){const r=await app.performBackup?.();if(r===false)notes.push('النسخة الاحتياطية ما اتعملتش');}
   if(a.type==='export_backup'){if(!app.exportBackupFile)throw new Error('تصدير النسخة مش متاح');await app.exportBackupFile();}
   if(a.type==='mark_notifications_read')app.markAllNotificationsRead?.();
   if(a.type==='restore_item')mustOk(app.restoreItem(a.itemType,a.itemId));
   if(a.type==='delete_set')mustOk(app.deleteLernstudioSet(a.setId));
   if(a.type==='duplicate_group'){const g=app.groups.find((x:any)=>x.id===a.groupId);if(!g)throw new Error('group gone');
    // Allowlist only — never copy links/ids/students into the duplicate.
    const ng=app.addGroup({name:toEnglishGroupName(g.name,(app.students||[]).filter((x:any)=>x.groupId===g.id))+' (Copy)',grade:g.grade,type:g.type,color:g.color,sessionCount:g.sessionCount,
     monthlyPackagePrice:g.monthlyPackagePrice,pricePerSession:g.pricePerSession,paymentCycle:g.paymentCycle,
     lessonDurationMinutes:g.lessonDurationMinutes,scheduleDays:g.scheduleDays,scheduleTime:g.scheduleTime,
     scheduleDayTimes:g.scheduleDayTimes,schedules:g.schedules,students:[],archived:false});
    if(!ng?.id)throw new Error('group not created');undo={kind:'delete_group',id:ng.id};
    notes.push('النسخة من غير طلاب ولا روابط زوم/واتساب — ضيف الطلاب واعمل رابط جديد');}
   if(a.type==='add_certificate'){const st=app.students.find((x:any)=>x.id===a.studentId);if(!st)throw new Error('student gone');const certMade=await app.addCertificate({studentId:st.id,studentName:st.name,recipientName:st.certificateName||st.nameEn||st.name,groupId:st.groupId,certificateType:'achievement',language:'ar',template:'classic',title:a.title,description:a.title,issueDate:localDate(new Date())});if(!certMade?.id)throw new Error('الشهادة ما اتعملتش');}
   if(a.type==='add_school_note'){const noteMade=await app.addSchoolNote({text:a.text,title:a.text.slice(0,60)});if(!noteMade?.id)throw new Error('الملحوظة ما اتسجلتش');}
   if(a.type==='advance_payment'){const st=app.students.find((x:any)=>x.id===a.studentId);const g=st&&app.groups.find((x:any)=>x.id===st.groupId);if(!st)throw new Error('student gone');app.recordAdvancePayment({studentId:st.id,studentName:st.name,groupId:st.groupId||'',groupName:g?.name||'',numberOfLessons:a.lessons,amount:a.amount,accountId:(app.financeAccounts||[]).find((x:any)=>!x.deletedAt&&(x.currency||'EGP')==='EGP')?.id});}
   if(a.type==='exempt_lesson'){if(!(app.lessons||[]).some((l:any)=>l.id===a.lessonId&&!l.deleted))throw new Error('الحصة دي مش موجودة دلوقتي');mustOk(await app.exemptSingleLesson(a.lessonId));}
   if(a.type==='update_payment_plan'){if(!(app.students||[]).some((x:any)=>x.id===a.studentId&&!x.deleted))throw new Error('الطالب ده مش موجود دلوقتي');mustOk(await app.updateStudentPaymentPlan(a.studentId,a.plan,a.price,a.bundleSize,a.price));}
   if(a.type==='open_lesson'){const l=app.lessons.find((x:any)=>x.id===a.lessonId);if(!l)throw new Error('lesson gone');app.openLessonControl(l);closeChat();}
   if(a.type==='add_finance_account'){const accMade=await app.addFinanceAccount({name:a.name,initialBalance:0,currentBalance:0,currency:'EGP'});if(!accMade?.id)throw new Error('الحساب ما اتعملش');}
   if(a.type==='update_todo')mustOk(app.updateTodo(a.todoId,{...(a.text?{text:a.text}:{}),...(a.dueDate?{dueDate:a.dueDate}:{})}));
   if(a.type==='add_finance_category'){const catMade=await app.addFinanceCategory({name:a.name,type:a.kind,isActive:true});if(!catMade?.id)throw new Error('التصنيف ما اتعملش');}
   if(a.type==='add_finance_recurring'||a.type==='add_finance_installment'){
    const accountId=a.accountId||(app.financeAccounts||[]).find((x:any)=>!x.deletedAt&&!x.deleted&&(x.currency||'EGP')==='EGP'&&x.type!=='credit')?.id||app.financeAccounts?.[0]?.id||'';
    const categoryId=a.categoryId||(app.financeCategories||[]).find((c:any)=>!c.deleted&&c.isActive!==false&&c.type===(a.type==='add_finance_recurring'?a.kind:'expense'))?.id||'';
    if(a.type==='add_finance_recurring'){
     const todayD=new Date();const next=new Date(todayD);
     if(a.frequency==='daily')next.setDate(next.getDate()+1);
     else if(a.frequency==='weekly')next.setDate(next.getDate()+7);
     else if(a.frequency==='yearly')next.setFullYear(next.getFullYear()+1);
     else{const day=Math.min(a.dueDayOfMonth||todayD.getDate(),28);next.setDate(day);if(next<=todayD)next.setMonth(next.getMonth()+1);}
     const recMade=await app.addFinanceRecurring({name:a.name,type:a.kind,amount:a.amount,categoryId,accountId,frequency:a.frequency,
      dueDayOfMonth:a.frequency==='monthly'?(a.dueDayOfMonth||todayD.getDate()):undefined,
      startDate:localDate(todayD),nextDueDate:localDate(next),autoGenerateTransaction:false,notificationsEnabled:true,isActive:true});if(!recMade?.id)throw new Error('المعاملة المتكررة ما اتعملتش');
     notes.push('المتكرر هيظهر في ميعاده للتأكيد، ومش هيتسجل لوحده في الحساب');}
    else{
     const down=Number(a.downPayment||0);const remaining=Math.max(0,a.originalAmount-down);
     const created=await app.addFinanceInstallment({name:a.name,categoryId,accountId,originalAmount:a.originalAmount,downPayment:down,
      installmentAmount:a.installmentAmount,totalInstallments:a.totalInstallments,paidInstallments:0,remainingAmount:remaining,
      frequency:'monthly',firstDueDate:a.firstDueDate,nextDueDate:a.firstDueDate,
      status:remaining<=0?'completed':'active',notificationsEnabled:true});if(!created?.id)throw new Error('القسط ما اتعملش');
     if(down>0)app.addFinanceTransaction({type:'expense',amount:down,accountId,categoryId,date:localDate(new Date()),
      relatedInstallmentId:created?.id,note:`${a.name} - مقدم قسط`});}}
   if(a.type==='delete_finance_recurring')mustOk(app.deleteFinanceRecurring(a.recurringId));
   if(a.type==='delete_finance_installment')mustOk(app.deleteFinanceInstallment(a.installmentId));
   if(a.type==='delete_finance_transaction')mustOk(app.deleteFinanceTransaction(a.transactionId));
   if(a.type==='update_finance_account')mustOk(app.updateFinanceAccount(a.accountId,{name:a.name}));
   if(a.type==='delete_certificate')mustOk(app.deleteCertificate(a.certificateId));
   if(a.type==='update_school_note')mustOk(app.updateSchoolNote(a.noteId,{text:a.text}));
   if(a.type==='delete_school_note')mustOk(app.deleteSchoolNote(a.noteId));
   if(a.type==='mark_notification_read')mustOk(app.markNotificationRead(a.notificationId));
   if(a.type==='clear_notifications')mustOk(app.clearAllNotifications());
   if(a.type==='rebuild_notifications'){const r=await app.rebuildNotificationSchedules?.();
    notes.push(r?`اتجدولت تنبيهات ${r.count} حصة${r.nextScheduledTime?'، وأقرب تنبيه '+new Date(r.nextScheduledTime).toLocaleString('ar-EG',{weekday:'long',hour:'numeric',minute:'2-digit'}):''}`:'معرفتش أعيد جدولة التنبيهات');}
   if(a.type==='verify_backup'){const r=app.verifyBackupIntegrity?.();
    notes.push(r?(r.isValid?`البيانات سليمة: ${r.totalRecords} سجل (طلاب ${r.details?.studentsCount??0}، مجموعات ${r.details?.groupsCount??0}، حصص ${r.details?.lessonsCount??0}، دفعات ${r.details?.paymentsCount??0})`:`فيه مشاكل في البيانات: ${(r.messages||[]).slice(0,3).join('، ')||'راجع مركز النسخ الاحتياطي'}`):'معرفتش أتحقق من سلامة البيانات');}
   if(a.type==='start_lesson_timer'){const l=app.lessons.find((x:any)=>x.id===a.lessonId);if(!l)throw new Error('lesson gone');
    if(app.startActiveLessonTimer(l)===false)throw new Error('فيه مؤقت حصة تانية شغال أصلًا — انهيه الأول');}
   if(a.type==='lesson_timer'){if(!app.activeLessonSession)throw new Error('مفيش مؤقت حصة شغال دلوقتي');
    if(a.op==='pause')app.pauseActiveLessonTimer();else if(a.op==='resume')app.resumeActiveLessonTimer();
    else if(a.op==='end')app.endActiveLessonTimer();else app.cancelActiveLessonTimer();}
   if(a.type==='add_inspiration'){const inspMade=await app.addInspirationMessage(a.text);if(!inspMade?.id)throw new Error('رسالة الإلهام ما اتسجلتش');}
   if(a.type==='set_auto_sync')app.setAutoSyncEnabled(a.enabled);
   if(a.type==='add_task'){const dueAt=a.dueDate?new Date(`${a.dueDate}T09:00:00`).getTime():undefined;
    const r=addBoodyTask(bgTasksRef.current,{text:a.text,kind:a.kind,...(dueAt?{dueAt}:{})});saveBgTasks(r.tasks);
    if(r.duplicate)notes.push('المهمة دي عندي أصلًا وبنتابعها');else undo={kind:'cancel_task',id:r.task.id};}
   if(a.type==='cancel_task'||a.type==='complete_task'){
    if(!bgTasksRef.current.some((t:any)=>t.id===a.taskId))throw new Error('المهمة دي مش موجودة دلوقتي');
    saveBgTasks(a.type==='cancel_task'?cancelBoodyTask(bgTasksRef.current,a.taskId):completeBoodyTask(bgTasksRef.current,a.taskId));}
   if(a.type==='duplicate_set'||a.type==='archive_set'){
    const prev=(app.lernstudioSets||[]).find((x:any)=>x.id===a.setId);if(!prev)throw new Error('المجموعة دي مش موجودة دلوقتي');
    if(a.type==='archive_set'){const prevJson=JSON.stringify(prev);
     app.saveLernstudioSet({...prev,isArchived:true},{silent:true});
     if(prevJson.length<=50000)undo={kind:'restore_set',id:prev.id,prev:JSON.parse(prevJson),
      post:{title:prev.title,topic:prev.topic,count:(prev.items||[]).length,ids:(prev.items||[]).map((it:any)=>it.id)}} as any;}
    else{const stamp=Date.now();const copy=JSON.parse(JSON.stringify(prev));
     copy.id=`set_${stamp}_${Math.random().toString(36).slice(2,7)}`;copy.title=`${prev.title} (نسخة)`;
     copy.items=(copy.items||[]).map((it:any,i:number)=>({...it,id:`${copy.id}_w${i}`}));
     delete copy.createdByCommandId;delete copy.assignedGroupId;delete copy.published;delete copy.publishedAt;
     delete copy.isArchived;delete copy.deleted;delete copy.originDeviceId;delete copy.originRevision;delete copy.lastSyncedAt;
     copy.contentOrigin='teacher_created';copy.createdAt=new Date().toISOString();copy.updatedAt=stamp;copy.version=1;
     app.saveLernstudioSet(copy,{silent:true});undo={kind:'delete_set',id:copy.id};}}
   if(a.type==='create_homework'){const {label:_lh,type:_th,...payload}=a;
    const r=await teacherCmd('create_homework',{...payload,inApp:true});
    if(r.message)notes.push(sanitizeAssistantText(r.message));}
   if(a.type==='app_command')await executeParityAction(a,app,teacherCmd,notes,localDate(new Date()));
   if(a.type==='remember'||a.type==='forget'){const m=applyMemory(memory,a.type,scrubMsgText(a.text));setMemory(m);dropCache();try{localStorage.setItem(MEM,JSON.stringify(m))}catch{}}
   labels.push((a.label||a.type).split('\n')[0]);pushLog({at:Date.now(),label:(a.label||a.type).split('\n')[0],type:a.type,undo});}
  catch(e:any){notes.push('تعذر تنفيذ: '+((a.label||a.type).split('\n')[0])+(e?.message&&!/^(student|group|lesson) gone$|^modal$|^rejected$|^grain fetch failed$/.test(e.message)?' — '+sanitizeAssistantText(e.message):''));}
  }
  if(labels.length)playMood('wink');else playMood('dizzy');
  const summary=labels.length?`تمام، نفذت: ${labels.join('، ')}${notes.length?' — '+notes.join('، '):''}`:(notes.join('، ')||'معرفتش أنفذ.');
  // Navigation closes the chat — the summary must still be visible.
  if(todo.some((a:any)=>['navigate','open_modal','open_student','open_group','open_lesson'].includes(a.type)))
   try{app.triggerToast?.(summary.slice(0,180));}catch{}
  save([...(baseMsgs||msgsRef.current),{role:'assistant',text:summary}]);setBusyBoth(false);};
 const undoLast=()=>{if(busyRef.current)return;const e=log[0];if(!e?.undo){save([...msgsRef.current,{role:'assistant',text:'آخر تنفيذ مفيهوش تراجع مباشر — استخدم سلة المحذوفات لو كان حذف.'}]);return;}
  if(e.undo.kind==='delete_todo')app.deleteTodo(e.undo.id);
  if(e.undo.kind==='delete_set')app.deleteLernstudioSet(e.undo.id);
  if(e.undo.kind==='cancel_task')saveBgTasks(cancelBoodyTask(bgTasksRef.current,e.undo.id));
  if(e.undo.kind==='delete_lesson')app.deleteLesson(e.undo.id);
  if(e.undo.kind==='delete_student')app.deleteStudent(e.undo.id);
  if(e.undo.kind==='delete_group')app.deleteGroup(e.undo.id);
  if(e.undo.kind==='restore_lesson')app.restoreItem('lesson',e.undo.id);
  if(e.undo.kind==='restore_student')app.restoreItem('student',e.undo.id);
  if(e.undo.kind==='restore_group')app.restoreItem('group',e.undo.id);
  if(e.undo.kind==='restore_set'&&e.undo.prev){
   const cur=(app.lernstudioSets||[]).find((x:any)=>x.id===e.undo!.id);
   const post=(e.undo as any).post;
   const freshOk=!post||(cur&&cur.title===post.title&&(cur.topic||'')===(post.topic||'')
     &&(cur.items||[]).length===post.count
     &&post.ids.every((id:string)=>(cur.items||[]).some((it:any)=>it.id===id))
     &&(!post.word||(()=>{const it=(cur.items||[]).find((x:any)=>x.id===post.word.id);
        return it&&it.german===post.word.german&&(post.word.arabic===undefined||it.arabic===post.word.arabic);})()));
   if(!cur||!freshOk){save([...msgsRef.current,{role:'assistant',text:'المجموعة اتغيرت بعد تنفيذي، فالتراجع المباشر ممكن يمسح تعديلات أحدث — مش هرجعها، عدّلها يدويًا من مجموعات التعلم.'}]);return;}
   app.saveLernstudioSet(e.undo.prev as any,{silent:true});}
  if(e.undo.kind==='unarchive_student')app.updateStudent(e.undo.id,{status:'active',archived:false});
  if(e.undo.kind==='unarchive_group')app.updateGroup(e.undo.id,{status:'active',archived:false});
  if(e.undo.kind==='restore_group_slots'&&e.undo.prev){app.updateGroup(e.undo.id,e.undo.prev);app.refreshCalendarAndDashboard?.();}
  const n=log.filter(x=>x!==e);setLog(n);try{localStorage.setItem(LOG,JSON.stringify(n))}catch{}
  save([...msgsRef.current,{role:'assistant',text:`رجعت في: ${e.label}`}]);};
 const clearChat=()=>{if(busyRef.current)return;msgsRef.current=[];setMsgs([]);setPendingBoth(null);savePendingCmd(null);setPendingSet(null);setClearAsk(false);try{localStorage.removeItem(HIST);localStorage.removeItem(CACHE);}catch{}};
 const chips=['إيه أهم حاجة النهاردة؟','مين دفع؟ اقرأ الرسائل','مين عليه فلوس؟','حضرلي حصة بكرة','إيه مهامك؟','تابع التسجيلات الناقصة'];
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
      wide phones/tablets where the dock caps at max-w-lg.
      No [&>span]:w-full/h-full on this button: the briefing badge is
      also a direct span child, so that rule stretched the tiny badge
      over Boody's whole body as a solid theme-colour arch with the
      count in its centre (device screenshot 2026-12-20). Character
      already carries w-full h-full itself. */}
  <button onClick={()=>{playMood('tap');if(tapTimerRef.current)clearTimeout(tapTimerRef.current);tapTimerRef.current=setTimeout(()=>{setBriefOpen(true);setBriefKept(true);markBriefRead();setBgAlerts([]);setOpen(true);},260);}} aria-label={(badgeCount>0?`بودي، ${badgeCount} تنبيه`:'بودي')+(closedStale?'، الأرقام بتتحدث':'')} title="بودي"
    className="fixed z-[35] bottom-[calc(62px+env(safe-area-inset-bottom,0px))] w-[52px] h-[76px] md:bottom-24 md:w-16 md:h-16 bg-transparent border-0 shadow-none flex items-center justify-center"
    style={{insetInlineEnd:'max(calc(4% + 26px), calc(50% - 218px))',transform:'translate(var(--gluck-dock-edge-x,0px), var(--gluck-dock-top-offset,0px))'}}>
    <Character busy={busy} peek float mood={mood} nonce={moodNonce}/>
    <Character busy={busy} float mood={mood} nonce={moodNonce}/>
    {badgeCount>0&&<span className="boody-badge-pulse absolute top-3 -start-1 md:-top-0.5 min-w-5 h-5 px-1 rounded-full bg-primary text-[var(--primary-fg,#fff)] text-[11px] font-black flex items-center justify-center">{badgeCount>9?'9+':badgeCount}</span>}
    {closedStale&&<span aria-hidden="true" title="الأرقام بتتحدث" className="absolute bottom-1 -end-0.5 w-2.5 h-2.5 rounded-full bg-amber-400 border border-surface animate-pulse"/>}
  </button>
  {/* Hands in FRONT of the dock edge (z-41) so he reads as gripping
      it, not cut off by it. Hands-only asset: the torso between the
      hands is transparent — clipping the full peek image here left a
      rectangular torso slab over the dock icons (Abdo 2026-12-19). */}
  <span aria-hidden="true" className="fixed z-[41] bottom-[calc(62px+env(safe-area-inset-bottom,0px))] w-[52px] h-[76px] pointer-events-none select-none md:hidden"
    style={{insetInlineEnd:'max(calc(4% + 26px), calc(50% - 218px))',transform:'translate(var(--gluck-dock-edge-x,0px), var(--gluck-dock-top-offset,0px))'}}>
    <span className="boody-peek-lean relative block w-full h-full">
     <span className="boody-wander-hands relative block w-full h-full">
     <span className={`boody-live-hands boody-mood boody-mood-${mood} relative block w-full h-full`}>
     <span className="boody-breathe relative block w-full h-full">
      <img src={BOODY_PEEK_HANDS_IMG} alt="" draggable={false} className="boody-hands-img w-full h-full object-contain"/>
     </span>
     </span>
     </span>
    </span>
  </span>
  </>}
  {open&&<div dir="rtl" role="dialog" aria-modal="true" aria-label="بودي" onKeyDown={e=>e.key==='Escape'&&closeChat()} className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
   <div className="absolute inset-0 bg-black/45" onClick={closeChat}/>
   <div className="relative w-full sm:max-w-lg h-[86dvh] sm:h-[78dvh] bg-background rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
    <div className="shrink-0 flex items-center gap-2 px-3 py-2 border-b border-surface-border bg-surface">
     <span className="inline-flex [&>span]:w-9 [&>span]:h-9"><Character busy={busy} mood={busy?'thinking':mood} nonce={moodNonce}/></span>
     <div className="flex-1 min-w-0"><p className="font-black text-sm leading-tight">بودي</p><p className="text-[11px] text-text-muted leading-tight">عارف بيانات البرنامج • ذاكرة {memory.length}</p></div>
     <button onClick={()=>{setSoulDraft(soul);setSoulOpen(!soulOpen);}} aria-label="روح بودي وذاكرته" title="روح بودي وذاكرته" className="w-11 h-11 rounded-full border border-surface-border flex items-center justify-center"><Lightbulb className="w-5 h-5"/></button>{msgs.length>0&&<button onClick={()=>setClearAsk(!clearAsk)} aria-label="امسح المحادثة" title="امسح المحادثة" className="w-11 h-11 rounded-full border border-surface-border flex items-center justify-center"><Trash2 className="w-5 h-5"/></button>}<button onClick={closeChat} aria-label="إغلاق" className="w-11 h-11 rounded-full border border-surface-border flex items-center justify-center"><X className="w-4 h-4"/></button>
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
     <div className="flex gap-1"><button onClick={()=>{const v=soulDraft.trim()||DEFAULT_BOODY_SOUL;setSoul(v);dropCache();let ok=true;try{localStorage.setItem(SOUL,v)}catch{ok=false}save([...msgsRef.current,{role:'assistant',text:ok?'تمام، حفظت ملف روحي الجديد وهشتغل بيه من دلوقتي.':'معرفتش أحفظ ملف الروح — مساحة التخزين مليانة.'}]);}} className="flex-1 min-h-11 rounded-xl bg-primary text-[var(--primary-fg,#fff)] text-sm font-bold">احفظ الروح</button><button onClick={()=>setSoulDraft(DEFAULT_BOODY_SOUL)} className="flex-1 min-h-11 rounded-xl border border-surface-border text-sm font-bold">رجع الافتراضي</button></div>
     <p className="text-xs font-black">ملف ذاكرة بودي ({memory.length})</p>
     {memory.length===0&&<p className="text-[12px] text-text-muted">لسه مفيش ذكريات — قولي «افتكر إن…» أو ضيف من هنا.</p>}
     {memory.map((m,i)=><div key={i} className="flex items-center gap-1 text-[13px]"><span className="flex-1 min-w-0">{scrubMsgText(m.text)}</span><button aria-label="امسح الذكرى" onClick={()=>{const n=memory.filter((_,j)=>j!==i);setMemory(n);dropCache();try{localStorage.setItem(MEM,JSON.stringify(n))}catch{}}} className="w-11 h-11 shrink-0 rounded-full border border-surface-border flex items-center justify-center"><X className="w-4 h-4"/></button></div>)}
     <p className="text-xs font-black">ذاكرة بودي الذكية — يفتكر بالمعنى مش بالكلمة</p>
     {sem.status==='ready'?<div className="flex items-center gap-1 text-[13px]"><span className="flex-1">شغالة على الجهاز ({SEMANTIC_MODELS.find(m=>m.id===sem.model)?.label||''})، من غير نت ولا كوتا.</span><button onClick={()=>{if(!semDeleteAsk){setSemDeleteAsk(true);return;}setSemDeleteAsk(false);void removeSemanticModel();}} className={`min-h-11 px-3 rounded-xl border text-sm font-bold shrink-0 ${semDeleteAsk?'border-red-500 text-red-500':'border-surface-border'}`}>{semDeleteAsk?'متأكد؟ امسح':'امسح النموذج'}</button></div>
     :sem.status==='downloading'?<div className="space-y-1"><p className="text-[13px]">بينزّل النموذج على التليفون… {Math.min(100,Math.max(0,Math.round(sem.progress)))}%</p><div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.max(0,Math.round(sem.progress)))} aria-label="تقدم تنزيل النموذج" className="h-2 rounded-full bg-background overflow-hidden"><div className="h-full bg-primary transition-all" style={{width:`${Math.min(100,Math.max(0,sem.progress))}%`}}/></div></div>
     :<><p className="text-[12px] text-text-muted">النموذج بيتنزّل مرة واحدة من جوه البرنامج ويتحفظ على التليفون، ومش بيزوّد حجم البرنامج. نزّله على الواي فاي.</p>{sem.status==='error'&&<p className="text-[12px] text-red-500">التنزيل مكملش — اتأكد من النت وحاول تاني.</p>}<div className="flex gap-1">{SEMANTIC_MODELS.map(m=><button key={m.id} onClick={()=>{void downloadSemanticModel(m.id);}} className="flex-1 min-w-0 min-h-11 px-2 rounded-xl bg-primary text-[var(--primary-fg,#fff)] text-sm font-bold leading-tight">نزّل {m.label} ({m.sizeMb} ميجا)</button>)}</div></>}
     <p className="text-xs font-black">عقل بودي التقيل — Groq</p><p className="text-[12px] text-text-muted">بودي بيفكر بـ Groq الأول عن طريق السيرفر، ولو الكوتا خلصت أو السيرفر مش جاهز يرجع Gemini لوحده. مفيش مفتاح على التليفون.</p>
     <div className="flex gap-1"><input value={memDraft} onChange={e=>setMemDraft(e.target.value)} placeholder="ضيف ذكرى…" className="flex-1 min-w-0 h-11 rounded-xl bg-background border border-surface-border px-2 text-sm outline-none"/><button onClick={()=>{if(!memDraft.trim())return;const n=applyMemory(memory,'remember',scrubMsgText(memDraft.trim()));setMemory(n);dropCache();try{localStorage.setItem(MEM,JSON.stringify(n))}catch{}setMemDraft('');}} className="min-h-11 px-3 rounded-xl bg-primary text-[var(--primary-fg,#fff)] text-sm font-bold">ضيف</button></div>
    </div>}
    <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-3 py-2 space-y-2">
     {brief.length>0&&(briefDay!==todayStr||bgAlerts.length>0||transfers.length>0||briefKept)&&<div className="rounded-2xl bg-primary/10 px-2.5 py-1.5">
      <div className="flex items-center gap-1">
       <button onClick={()=>{const next=!briefOpen;setBriefOpen(next);if(next){setBriefKept(true);markBriefRead();setBgAlerts([]);}}} aria-expanded={briefOpen} className="flex-1 min-w-0 min-h-11 flex items-center gap-1 text-[13px] font-bold text-start"><Lightbulb className="w-4 h-4 shrink-0 text-primary"/><span className="truncate">ملخص النهاردة ({brief.length})</span><ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${briefOpen?'rotate-180':''}`}/></button>
       <button onClick={()=>{setBriefKept(false);setBriefOpen(false);markBriefRead();setBgAlerts([]);}} aria-label="اخفي الملخص النهاردة" className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center"><X className="w-4 h-4"/></button>
      </div>
      {briefOpen&&<div className="space-y-1 pb-1">{brief.map((b,i)=><p key={i} className="text-[13px] flex gap-1"><Lightbulb className="w-4 h-4 shrink-0 text-primary"/>{b}</p>)}</div>}
     </div>}
     {log.length>0&&<div className="flex items-center gap-2 text-[11px] text-text-muted"><span>آخر تنفيذ: {log[0].label}</span>{log[0]&&<button onClick={undoLast} className="inline-flex min-h-11 px-2 items-center gap-1 text-primary font-bold"><Undo2 className="w-3.5 h-3.5"/>تراجع</button>}</div>}
     {msgs.length<3&&<div className="flex flex-wrap gap-1">{chips.map(c=><button key={c} onClick={()=>ask(c)} className="min-h-11 text-xs px-3 py-1 rounded-full bg-surface border border-surface-border">{c}</button>)}</div>}
     {msgs.map((m,i)=><div dir="auto" key={i} className={m.role==='user'?'flex justify-start':'flex justify-end'}><div className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm leading-7 break-words whitespace-pre-wrap [unicode-bidi:plaintext] ${m.role==='user'?'bg-primary text-[var(--primary-fg,#fff)]':'bg-surface border border-surface-border'}`}>{m.text}{m.draft&&<span className="block mt-2 rounded-xl bg-background border border-surface-border p-2"><b className="block text-xs mb-1">{m.draft.title}</b><span className="whitespace-pre-wrap text-[13px]">{m.draft.text}</span><button onClick={()=>navigator.clipboard?.writeText(m.draft.text)} className="mt-2 min-h-11 px-3 rounded-lg bg-primary text-[var(--primary-fg,#fff)] text-xs font-bold inline-flex items-center gap-1"><Copy className="w-3.5 h-3.5"/>انسخ المسودة</button></span>}{m.followUps?.map((f:string)=><button key={f} onClick={()=>ask(f)} className="flex min-h-11 items-center mt-1 text-xs text-primary underline text-start">{f}</button>)}</div></div>)}
     {busy&&<p className="text-sm text-text-muted animate-pulse">بيفكر…</p>}
     {transfers.length>0&&<div className="space-y-1">{summarizeDetectedTransfers(transfers,app.students||[]).map((l,i)=>{const t=transfers[i];return <div key={l.id} className="rounded-2xl border-2 border-primary p-3 bg-surface"><p className="text-sm">{l.text}</p><div className="flex gap-1 mt-2">{l.canConfirm&&<button disabled={busy} onClick={()=>confirmTransfer(t)} className="flex-1 min-h-11 rounded-xl bg-primary text-[var(--primary-fg,#fff)] font-bold flex items-center justify-center gap-1 disabled:opacity-50"><Check className="w-4 h-4"/>سجل الدفع</button>}<button disabled={busy} onClick={()=>dismissTransfer(t)} className="flex-1 min-h-11 rounded-xl border border-surface-border font-bold flex items-center justify-center gap-1 disabled:opacity-50"><X className="w-4 h-4"/>تجاهل</button></div>{!l.canConfirm&&<p className="text-[11px] text-text-muted mt-1">اختيار الطالب أو مراجعة الباقي من كارت كشف الدفع في المالية.</p>}</div>;})}</div>}
     {pendingSet&&<div className="rounded-2xl border-2 border-primary p-3 bg-surface"><p className="font-bold text-sm">أحفظ مجموعة «{pendingSet.title||'من الصور'}»؟</p><div className="flex gap-1 mt-2"><button disabled={busy} onClick={()=>{if(busyRef.current)return;setBusyBoth(true);app.saveLernstudioSet(pendingSet);setBusyBoth(false);save([...msgsRef.current,{role:'assistant',text:`تمام، حفظت مجموعة «${pendingSet.title||''}» في مجموعاتك.`}]);setPendingSet(null);}} className="flex-1 min-h-11 rounded-xl bg-primary text-[var(--primary-fg,#fff)] font-bold flex items-center justify-center gap-1"><Check className="w-4 h-4"/>احفظ</button><button onClick={()=>setPendingSet(null)} className="flex-1 min-h-11 rounded-xl border border-surface-border font-bold flex items-center justify-center gap-1"><X className="w-4 h-4"/>لأ</button></div></div>}
     {dueBgTasks.map(t=><div key={t.id} className="rounded-2xl border-2 border-primary p-3 bg-surface"><p className="font-bold text-sm break-words">{t.kind==='remind'?'تذكيرك جه':'جه ميعاد مهمة'}: {t.text}</p><div className="flex gap-1 mt-2">{t.kind!=='remind'&&<button disabled={busy} onClick={()=>{saveBgTasks(completeBoodyTask(bgTasksRef.current,t.id));ask(t.text);}} className="flex-1 min-h-11 rounded-xl bg-primary text-[var(--primary-fg,#fff)] font-bold flex items-center justify-center gap-1 disabled:opacity-50"><Check className="w-4 h-4"/>اشتغل عليها</button>}<button disabled={busy} onClick={()=>saveBgTasks(completeBoodyTask(bgTasksRef.current,t.id))} className="flex-1 min-h-11 rounded-xl border border-surface-border font-bold flex items-center justify-center gap-1 disabled:opacity-50"><X className="w-4 h-4"/>{t.kind==='remind'?'تمام':'خلاص، شيلها'}</button></div></div>)}
     {pending&&<div className="rounded-2xl border-2 border-primary p-3 bg-surface"><p className="font-bold text-sm">أنفذ دول؟</p>{pending.map((a:any,i:number)=><div key={i}><p className="text-sm whitespace-pre-wrap break-words">{i+1}. {a.label||a.type}</p>{portalNotes[i]&&<p className="text-xs text-text-muted whitespace-pre-wrap">{portalNotes[i]}</p>}</div>)}<div className="flex gap-1 mt-2"><button disabled={busy} onClick={()=>execute()} className="flex-1 min-h-11 rounded-xl bg-primary text-[var(--primary-fg,#fff)] font-bold flex items-center justify-center gap-1 disabled:opacity-50"><Check className="w-4 h-4"/>نفذ</button><button disabled={busy} onClick={()=>setPendingBoth(null)} className="flex-1 min-h-11 rounded-xl border border-surface-border font-bold flex items-center justify-center gap-1 disabled:opacity-50"><X className="w-4 h-4"/>لأ</button></div></div>}
    </div>
    {images.length>0&&<div className="shrink-0 flex gap-1 px-2 pt-2 bg-surface">{images.map((im:any,i:number)=><span key={i} className="relative"><img src={im.dataUrl} alt="" className="w-12 h-12 rounded-lg object-cover border border-surface-border"/><button onClick={()=>setImages(images.filter((_:any,j:number)=>j!==i))} aria-label="شيل الصورة" className="absolute -top-3 -start-3 w-11 h-11 flex items-center justify-center"><span className="w-6 h-6 rounded-full bg-primary text-[var(--primary-fg,#fff)] flex items-center justify-center shadow"><X className="w-3.5 h-3.5"/></span></button></span>)}</div>}
    <div className="shrink-0 flex gap-1 p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] border-t border-surface-border bg-surface">
     <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={pickImages}/>
     <input ref={cameraRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" onChange={pickImages}/>
     <span className="relative shrink-0">
      {attachOpen&&<span className="absolute bottom-full mb-1 start-0 z-10 flex flex-col gap-1 rounded-2xl border border-surface-border bg-surface p-1 shadow-lg">
       <button onClick={openCamera} className="min-h-11 px-3 rounded-xl hover:bg-surface-hover flex items-center gap-2 text-sm font-bold whitespace-nowrap"><Camera className="w-4 h-4"/>كاميرا</button>
       <button onClick={()=>{setAttachOpen(false);fileRef.current?.click();}} className="min-h-11 px-3 rounded-xl hover:bg-surface-hover flex items-center gap-2 text-sm font-bold whitespace-nowrap"><Image className="w-4 h-4"/>معرض الصور</button>
      </span>}
      <button onClick={()=>setAttachOpen(!attachOpen)} aria-label="ضيف صور" aria-expanded={attachOpen} title={`ضيف صور (${images.length}/6) من الكاميرا أو المعرض واعمل منها مجموعة`} disabled={images.length>=6} className="w-11 h-11 rounded-2xl border border-surface-border flex items-center justify-center"><Plus className={`w-5 h-5 transition-transform ${attachOpen?'rotate-45':''}`}/></button>
     </span>
     <input value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>e.key==='Enter'&&ask(input)} placeholder={recording?'بيسمعك… دوس المايك تاني لما تخلص':transcribing?'بيفهم صوتك…':images.length?'اكتب عنوان المجموعة أو ابعت على طول…':'اسأل أو اطلب أي حاجة…'} className="flex-1 min-w-0 h-11 rounded-2xl bg-background border border-surface-border px-3 text-sm outline-none"/>
     <button onClick={toggleVoiceReply} aria-label={voiceReply?'اقفل الرد الصوتي':'شغل الرد الصوتي'} aria-pressed={voiceReply} title={voiceReply?'بودي بيرد بصوت — دوس تقفله':'خلي بودي يرد بصوت'} className={`w-11 h-11 shrink-0 rounded-2xl border flex items-center justify-center ${voiceReply?'border-primary text-primary':'border-surface-border'}`}>{voiceReply?<Volume2 className="w-5 h-5"/>:<VolumeX className="w-5 h-5"/>}</button>
     <button onClick={toggleRecord} disabled={(busy||transcribing)&&!recording} aria-label={recording?'وقف التسجيل وابعت':'اتكلم مع بودي'} aria-pressed={recording} title={recording?'بيسمعك — دوس تاني لما تخلص':'دوس واتكلم مصري، بودي هيفهم ويرد بصوت'} className={`w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center disabled:opacity-50 ${recording?'bg-red-500 text-white animate-pulse':'border border-surface-border'}`}>{recording?<Square className="w-5 h-5"/>:<Mic className="w-5 h-5"/>}</button>
     <button onClick={()=>ask(input)} disabled={busy} aria-label="إرسال" className="w-11 h-11 shrink-0 rounded-2xl bg-primary text-[var(--primary-fg,#fff)] flex items-center justify-center disabled:opacity-50"><Send className="w-5 h-5 -scale-x-100"/></button>
    </div>
   </div>
  </div>}
 </>;};
