import React,{useEffect,useId,useMemo,useRef,useState} from 'react';
import {Send,Check,X,Lightbulb,Copy,Undo2,Plus,Camera,Image,Trash2,ChevronDown,Mic,Square,Volume2,VolumeX,Ear} from 'lucide-react';
import {useApp} from '../context/AppContext';
import {extractLernstudioSetFromImages} from '../services/aiLogicService';
import {generateAssistantText} from '../services/groqService';
import {transcribeBoodyAudio,speakBoodyText,stopBoodySpeech} from '../services/boodyVoice';
import {speakMorningBriefing,matchWakePhrase,EnergyVad} from '../services/boodyWakeBriefing';
import {preparePageImagesForExtraction} from '../shared/components/LernstudioAiModal';
import {buildGroupTimeChangeSlots,executeTeacherCommand,validateSetWordsInput,findLearningSetDenylistHit} from '../services/teacherCommandExecutors';
import {resolveActiveWeeklySessionForLesson} from '../services/zoomSessionStandardizer';
import {patchZoomMeetingForLessonReschedule} from '../services/zoomService';
import {isEffectivelyOnlineLesson} from '../utils/lessonUtils';
import {isMeetGroup} from '../utils/groupPlatformUtils';
import {buildAssistantSnapshot,buildAssistantPrompt,parseAssistantReply,proactiveBriefing,boodyBadgeCount,normalizeMemory,applyMemory,learnFromUserText,normalizeBoodySoul,BOODY_MEMORY_MAX_CHARS,correctWeekdays,isPaymentMessagesQuestion,looksLikePastedTransfer,summarizeDetectedTransfers,DEFAULT_BOODY_SOUL,localDate,isSameBoodyRequest,classifyBoodyConfirm,isMutationRequest,isQuestionOnlyRequest,isNavigateRequest,scrubPhones,scrubPortalUrls,normalizeEgyptianText,sanitizeAssistantText,summarizeGrainFetch,normalizeBoodyTasks,parseBoodyTaskRequest,isBoodyTaskListRequest,parseBoodyTaskCancel,addBoodyTask,cancelBoodyTask,completeBoodyTask,formatBoodyTasks,boodyBackgroundCheck,shouldRunBoodyBackgroundCheck,isBoodyQuietTime,BOODY_TASKS_KEY,BOODY_BG_STATE_KEY,ALL_ACTION_TYPES,addGroupMissingPricing,addGroupPricingPending,ADD_GROUP_PRICING_QUESTION,type BoodyTask,type PendingCommand,type AssistantAction,type MemoryEntry,type ActionLogEntry} from '../utils/aiAssistantCore';
import { executeParityAction,isDangerousBoodyAction,boodyDeleteBlocker,boodySplitHeldNavigation } from '../utils/boodyParity';
import {toEnglishGroupName} from '../utils/nameUtils';
import {selectGroupArchiveRestoreBatch,normalizeStudentNameForGuard,isDeletedRecord,isArchivedRecord} from '../utils/studentGroupGuards'; // round-34 variant spellings
import {capacitorSmsReader,localDetectionStore,scanTransferMessages,parsePastedSmsTextWithAi,ingestParsedTransfers,learnSenderMapping,markDetectedConfirmed,markDetectedDismissed,recordTransferAllocation,remainingTransferAllocations,confirmRemainderBlock,splitAmountAcrossCycles,suggestTransferAccountId,familyStudentsFor,transferChannelLabel,type DetectedTransfer} from '../services/autoPaymentDetectionService';
import {calculateDuePaymentCycles,freshShareBundleSize,getStudentCyclePricing} from '../utils/paymentUtils';
import {isStudentMatchingLessonWeek,getProjectedLessonsForRange} from '../utils/scheduleUtils';
import {goToTabWhenPagesClosed} from '../shared/deferredTabSwitch';
import {auth,getVercelPublicDomain} from '../shared/firebaseCloudSync';
import {listParentPortalTokens,createParentPortalToken,regenerateParentPortalToken,revokeParentPortalToken,revokePortalAccessForArchivedStudent,mergeParentPortalTokensIntoFamily,isParentPortalPartialError} from '../shared/parentPortalService';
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
// Bundle split 2026-12-23: the local command parser / instant-answer
// dictionaries (~1.37 MB) load on demand as a hashed lazy chunk when
// the chat opens or a message is sent — never on app boot. ask() and
// execute() await it before any local parsing/revalidation, so
// behaviour is identical once loaded; a failed chunk load fails
// closed with an honest message instead of degraded parsing.
type AiLocalModule=typeof import('../utils/aiAssistantLocal');
let aiLocalMod:AiLocalModule|null=null;
let aiLocalPromise:Promise<AiLocalModule>|null=null;
const loadAiLocal=():Promise<AiLocalModule>=>{
 if(aiLocalMod)return Promise.resolve(aiLocalMod);
 if(!aiLocalPromise)aiLocalPromise=import('../utils/aiAssistantLocal')
  .then(m=>{aiLocalMod=m;return m;})
  .catch(e=>{aiLocalPromise=null;throw e;});
 return aiLocalPromise;
};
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
const Character:React.FC<{busy?:boolean;peek?:boolean;float?:boolean;mood?:BoodyMood;nonce?:number}>=({busy,peek,float,mood='idle',nonce=0})=>{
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
 </span>);};
export const AiAssistantView:React.FC=()=>{
 const app:any=useApp();const [open,setOpen]=useState(false);
 const [msgs,setMsgs]=useState<any[]>(()=>{const h=load(HIST,[]);return (Array.isArray(h)?h:[]).filter((m:any)=>m&&typeof m==='object').map((m:any)=>({...m,text:scrubMsgText(m.text||'')}));});const [input,setInput]=useState('');const [busy,setBusy]=useState(false);const [pending,setPending]=useState<AssistantAction[]|null>(null);const [pendingCmd,setPendingCmd]=useState<PendingCommand|null>(()=>{const v=load(PEND,null);return v&&Date.now()-(v.at||0)<10*60*1000?v:null});const savePendingCmd=(v:PendingCommand|null)=>{const stamped=v?{...v,at:Date.now()}:null;setPendingCmd(stamped);try{if(stamped){const {parentPhone,...slots}=stamped.slots||{};if(slots.originalQuestion)slots.originalQuestion=scrubMsgText(String(slots.originalQuestion));localStorage.setItem(PEND,JSON.stringify({...stamped,slots}));}else localStorage.removeItem(PEND)}catch{}};
 const [portalNotes,setPortalNotes]=useState<Record<number,string>>({});const pendingAtRef=useRef(0);const lastQuestionRef=useRef('');
 // Full original batch behind the waiting card (safe parts already
 // executed + dangerous parts on the card): repeating a MIXED request
 // must match this, or its safe parts re-execute (round-2).
 const pendingBatchRef=useRef<any[]|null>(null);
 const setPendingBoth=(v:AssistantAction[]|null)=>{pendingAtRef.current=v?Date.now():0;if(!v)pendingBatchRef.current=null;setPending(v);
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
 // Team 18: one memory writer. The ref keeps batch actions
 // (remember+remember, remember+forget) from overwriting each other
 // through the stale `memory` closure, and state only moves after
 // the write actually persisted on his full localStorage.
 const memoryRef=useRef<MemoryEntry[]>(memory);
 const saveMemory=(m:MemoryEntry[]):boolean=>{try{localStorage.setItem(MEM,JSON.stringify(m))}catch{return false}memoryRef.current=m;setMemory(m);return true;};
 const busyRef=useRef(false);const setBusyBoth=(v:boolean)=>{busyRef.current=v;setBusy(v);};
 const scrollRef=useRef<HTMLDivElement>(null);const fileRef=useRef<HTMLInputElement>(null);const cameraRef=useRef<HTMLInputElement>(null);const [attachOpen,setAttachOpen]=useState(false);
 const videoRef=useRef<HTMLVideoElement>(null);const streamRef=useRef<MediaStream|null>(null);const [camOpen,setCamOpen]=useState(false);const [camError,setCamError]=useState('');
 const [recording,setRecording]=useState(false);const [transcribing,setTranscribing]=useState(false);const [voiceReply,setVoiceReply]=useState(()=>{try{return localStorage.getItem('gluck_assistant_voice_reply')==='1'}catch{return false}});const recRef=useRef<any>(null);const recStartingRef=useRef(false);const recDiscardRef=useRef(false);const recGenRef=useRef(0);const camStartingRef=useRef(false);const tapTimerRef=useRef<any>(null);const msgsRef=useRef<any[]>(msgs);const micStreamRef=useRef<MediaStream|null>(null);const recTimerRef=useRef<any>(null);const speakNextRef=useRef(false);
 const [images,setImages]=useState<any[]>([]);const [pendingSet,setPendingSet]=useState<any>(null);const [transfers,setTransfers]=useState<DetectedTransfer[]>([]);const [soul,setSoul]=useState<string>(()=>{try{return normalizeBoodySoul(localStorage.getItem(SOUL))}catch{return DEFAULT_BOODY_SOUL}});const [briefOpen,setBriefOpen]=useState(()=>{const h=load(HIST,[]);return !Array.isArray(h)||h.length===0;});const [briefKept,setBriefKept]=useState(false);const [briefDay,setBriefDay]=useState<string>(()=>{try{return localStorage.getItem('gluck_assistant_brief_day')||''}catch{return ''}});const [clearAsk,setClearAsk]=useState(false);const [dayTick,setDayTick]=useState(0);const [soulOpen,setSoulOpen]=useState(false);const [sem,setSem]=useState<SemanticState>(()=>semanticState());const [semDeleteAsk,setSemDeleteAsk]=useState(false);useEffect(()=>onSemanticState(setSem),[]);const [soulDraft,setSoulDraft]=useState('');const [memDraft,setMemDraft]=useState('');
 const dueCycles=useMemo(()=>{try{return calculateDuePaymentCycles(app.students||[],app.groups||[],app.lessons||[],app.payments||[])}catch{return[]}},[app.students,app.groups,app.lessons,app.payments]);
 const reloadTransfers=async()=>{try{const list=await localDetectionStore.loadDetected();const pend=list.filter((d:any)=>d.status==='pending');setTransfers(pend);return pend;}catch{return[];}};
 useEffect(()=>{reloadTransfers();if(open){setDayTick(t=>t+1);loadAiLocal().catch(()=>{});}},[open]);
 // Live sandbox 2026-12-22: Boody read only stored lesson rows
 // while home/calendar project standing group schedules — today
 // counted 0 and delete found no lesson. Every snapshot build now
 // carries the SAME projection (today..+21d, full-history basis),
 // and a build failure retries with core collections instead of
 // silently answering from an empty snapshot.
 const projectedRef=useRef<any[]>([]);
 const buildSnap=(extra:any={})=>{
  const todayStr=localDate(new Date());
  const endD=new Date();endD.setDate(endD.getDate()+21);
  let projectedLessons:any[]=[];
  try{const full=app.getFullLessonsSnapshot?app.getFullLessonsSnapshot():(app.lessons||[]);
   projectedLessons=getProjectedLessonsForRange(todayStr,localDate(endD),app.groups||[],full,app.profile?.defaultZoomLink,app.groupWeeklySessions,full)||[];
   projectedRef.current=projectedLessons;}catch(e){console.error('[boody projected lessons]',e);}
  const base={...app,dueCycles,activeTab:app.activeTab,homeworkAssignments:getLocalAssignments(),matchingWeek:isStudentMatchingLessonWeek,feeForStudent:(st:any,grp:any)=>getStudentCyclePricing(st,grp).pricePerSession,projectedLessons,...extra};
  try{return buildAssistantSnapshot(base);}catch(e){console.error('[boody snapshot]',e);
   try{return buildAssistantSnapshot({students:app.students,groups:app.groups,lessons:app.lessons,payments:app.payments,todos:app.todos,dueCycles,projectedLessons,...extra});}
   catch{try{return buildAssistantSnapshot({});}catch{return {today:todayStr};}}}};
 const buildSnapRef=useRef(buildSnap);buildSnapRef.current=buildSnap;
 // Hang hunt 2026-12-24 (team 3): the snapshot used to rebuild
 // synchronously on EVERY change to ~30 collections even with the
 // chat closed — on resume, sync lands several array replacements
 // in a burst and each one paid a full build (projection + dues +
 // snapshot) on the tap path. Closed, only the badge/brief/bg-check
 // read it, so rebuilds coalesce into one idle rebuild (800ms
 // debounce + requestIdleCallback, 2s cap). Open, behaviour is
 // unchanged: rebuild immediately on open and on every change.
 // ask()/runBgCheck force a fresh build if one is still pending, so
 // no command or alert ever acts on the stale snapshot.
 const [snapshot,setSnapshot]=useState(()=>buildSnapRef.current());
 const snapshotStaleRef=useRef(false);
 const openRef=useRef(open);openRef.current=open;
 const snapshotInitRef=useRef(true);
 useEffect(()=>{
  if(snapshotInitRef.current){snapshotInitRef.current=false;if(!open)return;}
  if(open){snapshotStaleRef.current=false;setSnapshot(buildSnapRef.current());return;}
  snapshotStaleRef.current=true;
  let cancelled=false;let idleId:any=null;
  const rebuild=()=>{if(!cancelled&&!openRef.current){snapshotStaleRef.current=false;setSnapshot(buildSnapRef.current());}};
  const timer=setTimeout(()=>{const ric=(globalThis as any).requestIdleCallback;
   if(typeof ric==='function')idleId=ric(rebuild,{timeout:2000});else rebuild();},800);
  return ()=>{cancelled=true;clearTimeout(timer);
   const cic=(globalThis as any).cancelIdleCallback;
   if(idleId!==null&&typeof cic==='function')cic(idleId);};
 },[open,dueCycles,app.students,app.groups,app.lessons,app.payments,app.todos,app.homeworkAssignments,app.financeAccounts,app.financeTransactions,app.lernstudioSets,app.certificates,app.notifications,app.recentlyDeleted,app.financeRecurring,app.financeInstallments,app.schoolNotes,app.theme,app.language,app.accentColor,app.profile,app.hodStudents,app.hodComplaints,app.hodActionPlans,app.hodVisits,app.autoSyncEnabled,app.isSyncReady,app.lastBackupTime,app.groupWeeklySessions,dayTick]);
 // Background tasks + proactive thinking (2026-12-20): persistent task
 // queue in localStorage, periodic LOCAL check (zero Gemini quota)
 // while the app is open and on return/visibility. Fresh alerts join
 // the briefing/badge; nothing ever executes without Abdo's tap.
 const [bgTasks,setBgTasks]=useState<BoodyTask[]>(()=>normalizeBoodyTasks(load(BOODY_TASKS_KEY,[])));
 const [bgAlerts,setBgAlerts]=useState<string[]>([]);
 // Read ≠ erased (team 19): opening Boody used to clear bgAlerts
 // before he could read them, so a task-finding alert that lit the
 // badge vanished from the brief on open. Badge counts unread only;
 // the brief keeps the text until he dismisses it with X.
 const [bgAlertsRead,setBgAlertsRead]=useState(false);
 const bgSeenRef=useRef<string[]>([]);const bgLastRunRef=useRef(0);
 const bgTasksRef=useRef(bgTasks);bgTasksRef.current=bgTasks;
 const snapshotRef=useRef(snapshot);snapshotRef.current=snapshot;
 const transfersRef=useRef(transfers);transfersRef.current=transfers;
 const saveBgTasks=(t:BoodyTask[]):boolean=>{setBgTasks(t);bgTasksRef.current=t;try{localStorage.setItem(BOODY_TASKS_KEY,JSON.stringify(t));return true}catch{return false}};
 const runBgCheck=(force=false)=>{
  try{
  // visibility+focus+online fire together on return: one check per
  // minute max, not three full localStorage writes (team 19).
  if(force&&Date.now()-bgLastRunRef.current<60000)return;
  const st=load(BOODY_BG_STATE_KEY,{at:0,keys:[]});
  if(!force&&!shouldRunBoodyBackgroundCheck(Number(st.at||0)))return;
  bgLastRunRef.current=Date.now();
  // Hang hunt 2026-12-24: closed-chat snapshot rebuilds are idle-
  // coalesced; a due bg check (already 60s/15min gated above, so the
  // visibility+focus+online resume trio pays this at most once)
  // forces the pending rebuild instead of alerting from stale data.
  if(snapshotStaleRef.current){snapshotStaleRef.current=false;const fresh=buildSnapRef.current();snapshotRef.current=fresh;setSnapshot(fresh);}
  // In-memory seen keys merged in: on his full localStorage the
  // state write fails silently and the same alert re-lit the badge
  // on every focus, forever (team 19).
  const seenKeys=[...new Set([...(Array.isArray(st.keys)?st.keys:[]),...bgSeenRef.current])];
  const r=boodyBackgroundCheck(snapshotRef.current,bgTasksRef.current,{seenKeys,pendingConfirmations:transfersRef.current.length});
  bgSeenRef.current=r.seenKeys;
  if(JSON.stringify(r.tasks)!==JSON.stringify(bgTasksRef.current))saveBgTasks(r.tasks);
  if(r.fresh.length){setBgAlertsRead(false);setBgAlerts(prev=>[...new Set([...r.fresh.map(a=>a.text),...prev])].slice(0,6));}
  try{localStorage.setItem(BOODY_BG_STATE_KEY,JSON.stringify({at:Date.now(),keys:r.seenKeys}))}catch{}
  }catch(e){console.error('[boody bg check]',e);}};
 const runBgCheckRef=useRef(runBgCheck);runBgCheckRef.current=runBgCheck;
 useEffect(()=>{runBgCheckRef.current(true);
  const iv=setInterval(()=>{if(!document.hidden)runBgCheckRef.current();},5*60*1000);
  const vis=()=>{if(!document.hidden)runBgCheckRef.current(true);};
  document.addEventListener('visibilitychange',vis);window.addEventListener('focus',vis);window.addEventListener('online',vis);
  return ()=>{clearInterval(iv);document.removeEventListener('visibilitychange',vis);window.removeEventListener('focus',vis);window.removeEventListener('online',vis);};},[]);
 const dueBgTasks=isBoodyQuietTime()?[]:bgTasks.filter(t=>t.dueAt&&t.dueAt<=Date.now());
 const brief=useMemo(()=>{let b:string[]=[];try{b=proactiveBriefing(snapshot);}catch{/* briefing is decoration on mount */}
  const head=[...(transfers.length?[`عندك ${transfers.length} تحويل دفع مستني تأكيدك — اسألني «مين دفع؟».`]:[]),...bgAlerts,
   ...(bgTasks.length?[`عندي ${bgTasks.length} مهمة بتابعها في الخلفية — اسألني «إيه مهامك؟».`]:[])];
  return [...new Set([...head,...b])].slice(0,6);},[snapshot,transfers.length,bgAlerts,bgTasks.length]);
 // Fresh background alerts re-light the badge even after today's
 // briefing was dismissed — something changed since he last looked.
 const markBriefRead=()=>{setBgAlertsRead(true);setBriefDay(snapshot.today);try{localStorage.setItem('gluck_assistant_brief_day',snapshot.today);}catch{}};
 // Badge is a proactive surface: quiet hours (06:30–21:30 Cairo
 // rule) suppress it too, not just fresh alerts (team 19). The
 // brief itself still shows when he opens Boody himself.
 const badgeCount=isBoodyQuietTime()?0:briefDay===snapshot.today?(bgAlertsRead?0:bgAlerts.length)+transfers.length:boodyBadgeCount(brief.length,briefDay,snapshot.today);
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
  try{const s=getWorshipSettings();const np=getNextPrayer(now,{cityId:s.cityId,asrMethod:s.asrMethod,includeSunrise:false});
   minutesToPrayer=np?Math.round(np.msUntil/60000):null;}catch{}
  const hijri=getHijriDate(now);
  const lessonSoon=(app.lessons||[]).some((l:any)=>l.date===snapshot.today&&!['completed','cancelled'].includes(l.status)
   &&(()=>{const [h,m]=String(l.time||'').split(':').map(Number);const start=(h||0)*60+(m||0);return start-mins>=0&&start-mins<=15;})());
  const unread=(app.notifications||[]).filter((n:any)=>n&&!n.read&&!isDeletedRecord(n)).length;
  const idleMs=Date.now()-lastActRef.current;
  if(idleMs>=5*60*1000)wasSleepRef.current=true;
  return boodyAmbientMood({hour:Math.floor(mins/60),weekday:new Date(snapshot.today+'T12:00:00Z').getUTCDay(),
   hijriMonth:hijri.month,hijriDay:hijri.day,minutesToPrayer,lessonSoon,
   unread,online,idleMs,busy,updateReady});
 },[eventMood,ambientTick,app.lessons,app.notifications,snapshot.today,online,busy,updateReady]);
 const save=(m:any[])=>{const capped=m.slice(-40).map((x:any)=>({...x,text:scrubMsgText(x.text||'')}));msgsRef.current=capped;setMsgs(capped);try{localStorage.setItem(HIST,JSON.stringify(capped))}catch{} const last=capped[capped.length-1];if(speakNextRef.current&&last?.role==='assistant'&&last.text){speakNextRef.current=false;speakBoodyText(last.text);}};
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
  // Team20: generation token — closing/unmounting during the
  // getUserMedia await (or during transcription) must cancel this
  // recording instead of starting/running it behind a closed chat.
  const recGen=recGenRef.current;
  stopBoodySpeech();speakNextRef.current=false;
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){recStartingRef.current=false;
   save([...msgsRef.current,{role:'assistant',text:'المايك مش متاح هنا — اكتبلي بدل الصوت.'}]);return;}
  let stream:MediaStream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});}
  catch{recStartingRef.current=false;save([...msgsRef.current,{role:'assistant',text:'معرفتش أوصل للمايك — اتأكد إن إذن المايك مفعّل للبرنامج وجرب تاني.'}]);return;}
  if(recGen!==recGenRef.current){stream.getTracks().forEach(t=>t.stop());recStartingRef.current=false;return;}
  micStreamRef.current=stream;
  const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus'].find(m=>{try{return MediaRecorder.isTypeSupported(m)}catch{return false}});
  // Team20: 32kbps is plenty for speech and keeps even the full 60s
  // (~240KB) far under the proxy's ~1.1MB cap — a default-bitrate
  // mp4 could exceed it and 413 after a minute of talking. A
  // constructor/start throw (mic revoked mid-start) must release
  // the stream and the starting flag, not wedge the mic button.
  let rec:MediaRecorder;
  try{try{rec=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),audioBitsPerSecond:32000});}
   catch{rec=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);}}
  catch{stream.getTracks().forEach(t=>t.stop());micStreamRef.current=null;recStartingRef.current=false;
   save([...msgsRef.current,{role:'assistant',text:'معرفتش أبدأ التسجيل — جرب تاني أو اكتبلي.'}]);return;}
  const chunks:Blob[]=[];
  rec.ondataavailable=(e:any)=>{if(e.data?.size)chunks.push(e.data);};
  rec.onerror=()=>{if(recDiscardRef.current)return;recDiscardRef.current=true;
   save([...msgsRef.current,{role:'assistant',text:'التسجيل وقف بخطأ — جرب تاني أو اكتبلي.'}]);
   try{rec.stop()}catch{micStreamRef.current?.getTracks().forEach(t=>t.stop());micStreamRef.current=null;recRef.current=null;setRecording(false);}};
  rec.onstop=async()=>{
   if(recTimerRef.current)clearTimeout(recTimerRef.current);
   if(recDiscardRef.current){recDiscardRef.current=false;micStreamRef.current?.getTracks().forEach(t=>t.stop());micStreamRef.current=null;recRef.current=null;setRecording(false);return;}
   micStreamRef.current?.getTracks().forEach(t=>t.stop());micStreamRef.current=null;recRef.current=null;setRecording(false);
   const blob=new Blob(chunks,{type:rec.mimeType||mime||'audio/webm'});
   if(blob.size<1000){save([...msgsRef.current,{role:'assistant',text:'الصوت كان قصير أوي، دوس المايك واتكلم على طول.'}]);return;}
   setTranscribing(true);
   try{const text=await transcribeBoodyAudio(blob);setTranscribing(false);if(recGen!==recGenRef.current)return;if(busyRef.current){setInput(text);save([...msgsRef.current,{role:'assistant',text:'سمعتك وكتبتها في خانة الكتابة — ابعتها لما أخلص اللي في إيدي.'}]);}else await ask(text,true);}
   catch(e:any){setTranscribing(false);if(recGen!==recGenRef.current)return;save([...msgsRef.current,{role:'assistant',text:e?.message==='transcribe-silence'?'سمعت صمت أو ضوضاء بس، ما نفذتش حاجة — دوس المايك واتكلم على طول.':e?.status===503?'لسه مفتاح Groq ما اتحطش في Vercel، فالصوت مش شغال دلوقتي — اكتبلي لحد ما يتحط.':e?.status===429?'حصة الصوت المجانية خلصت دلوقتي، جرب بعد شوية أو اكتبلي.':'معرفتش أفهم الصوت، اتأكد من النت وجرب تاني أو اكتبلي.'}]);}
  };
  recRef.current=rec;
  try{rec.start();}catch{stream.getTracks().forEach(t=>t.stop());micStreamRef.current=null;recRef.current=null;recStartingRef.current=false;
   save([...msgsRef.current,{role:'assistant',text:'معرفتش أبدأ التسجيل — جرب تاني أو اكتبلي.'}]);return;}
  recStartingRef.current=false;setRecording(true);
  recTimerRef.current=setTimeout(()=>{try{recRef.current?.stop()}catch{}},60000);
 };

 // --- Wake listening «يا بودي» (2026-12-21): EXPLICIT opt-in only,
 // never default, never persisted — every app start begins OFF.
 // While on (app open + visible), VAD segments of speech are sent to
 // the existing Groq Whisper proxy and checked LOCALLY for «يا بودي»;
 // non-wake transcripts are discarded, never saved. Quota/privacy
 // warning is shown on every enable; caps: 30 min + 60 segments.
 const [wakeOn,setWakeOn]=useState(false);const wakeRef=useRef<any>(null);const askRef=useRef<any>(null);const wakeGenRef=useRef(0);const wakeStartingRef=useRef(false);
 const speakBriefingNow=()=>{
  const snap=snapshotRef.current;const live=snap?.live;
  const r=speakMorningBriefing({lines:proactiveBriefing(snap),manual:true,
   nextPrayer:live?.prayer?{labelAr:live.prayer.nextLabelAr,minutesUntil:live.prayer.minutesUntil,isTomorrow:live.prayer.isTomorrow}:null,
   weather:live?.weather?{labelAr:live.weather.labelAr,temperature:live.weather.temperature,todayMax:live.weather.todayMax,todayMin:live.weather.todayMin}:null});
  if(!r.spoken)save([...msgsRef.current,{role:'assistant',text:'معرفتش أنطق الملخص — مفيش صوت عربي متاح على الجهاز دلوقتي. الملخص مكتوب فوق.'}]);
  return r;};
 const stopWake=(note?:string)=>{
  wakeGenRef.current++; // Team20: also cancels a still-starting wake
  const w=wakeRef.current;wakeRef.current=null;setWakeOn(false);
  if(w){clearTimeout(w.capTimer);try{w.proc?.disconnect()}catch{} try{w.source?.disconnect()}catch{}
   try{w.ctx?.close()}catch{} w.stream?.getTracks().forEach((t:any)=>t.stop());}
  if(note)save([...msgsRef.current,{role:'assistant',text:note}]);};
 const encodeWav=(chunks:{at:number,data:Float32Array}[],fromMs:number,toMs:number,rate:number)=>{
  const parts=chunks.filter(c=>c.at+ (c.data.length/rate)*1000>=fromMs && c.at<=toMs);
  const total=parts.reduce((n,c)=>n+c.data.length,0);if(!total)return null;
  // Team20: downsample to 16kHz (Whisper's native rate). At the
  // device rate (44.1/48kHz) a max-length 15s VAD segment encoded
  // to ~1.5MB — over the proxy's ~1.1MB cap — so long wake
  // commands silently 413'd and were dropped. 16kHz: ~0.5MB.
  const outRate=16000;const flat=new Float32Array(total);let fo=0;
  for(const c of parts){flat.set(c.data,fo);fo+=c.data.length;}
  const ratio=rate/outRate;const outLen=Math.max(1,Math.floor(total/ratio));
  const buf=new ArrayBuffer(44+outLen*2);const v=new DataView(buf);
  const wstr=(o:number,t:string)=>{for(let i=0;i<t.length;i++)v.setUint8(o+i,t.charCodeAt(i));};
  wstr(0,'RIFF');v.setUint32(4,36+outLen*2,true);wstr(8,'WAVEfmt ');v.setUint32(16,16,true);
  v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,outRate,true);v.setUint32(28,outRate*2,true);
  v.setUint16(32,2,true);v.setUint16(34,16,true);wstr(36,'data');v.setUint32(40,outLen*2,true);
  let o=44;for(let i=0;i<outLen;i++){const a=Math.floor(i*ratio),b=Math.min(total,Math.max(a+1,Math.floor((i+1)*ratio)));
   let sum=0;for(let j=a;j<b;j++)sum+=flat[j];const x=Math.max(-1,Math.min(1,sum/(b-a)));
   v.setInt16(o,x<0?x*0x8000:x*0x7fff,true);o+=2;}
  return new Blob([buf],{type:'audio/wav'});};
 const startWake=async()=>{
  if(wakeRef.current||wakeStartingRef.current)return;
  wakeStartingRef.current=true;const wakeGen=wakeGenRef.current;
  if(!navigator.mediaDevices?.getUserMedia||typeof AudioContext==='undefined'){wakeStartingRef.current=false;
   save([...msgsRef.current,{role:'assistant',text:'الاستماع لـ«يا بودي» مش متاح هنا — المايك أو الصوت مش مدعوم في المتصفح ده.'}]);return;}
  let stream:MediaStream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});}
  catch{wakeStartingRef.current=false;save([...msgsRef.current,{role:'assistant',text:'معرفتش أوصل للمايك — اتأكد إن إذن المايك مفعّل للبرنامج وجرب تاني.'}]);return;}
  // Team20: toggled off / tab hidden while the mic prompt was open —
  // do not turn the mic on behind the user's back.
  if(wakeGen!==wakeGenRef.current){stream.getTracks().forEach(t=>t.stop());wakeStartingRef.current=false;return;}
  let ctx:AudioContext,source:MediaStreamAudioSourceNode,proc:ScriptProcessorNode;
  try{ctx=new AudioContext();source=ctx.createMediaStreamSource(stream);proc=ctx.createScriptProcessor(4096,1,1);
   if(ctx.state==='suspended')await ctx.resume();}
  catch{stream.getTracks().forEach(t=>t.stop());wakeStartingRef.current=false;
   save([...msgsRef.current,{role:'assistant',text:'الاستماع لـ«يا بودي» مش متاح هنا — المايك أو الصوت مش مدعوم في المتصفح ده.'}]);return;}
  if(wakeGen!==wakeGenRef.current){stream.getTracks().forEach(t=>t.stop());try{ctx.close()}catch{} wakeStartingRef.current=false;return;}
  const w:any={stream,ctx,source,proc,vad:new EnergyVad(),chunks:[] as any[],segStart:0,segments:0,busySeg:false,
   capTimer:setTimeout(()=>stopWake('قفلت الاستماع لـ«يا بودي» لوحده بعد 30 دقيقة. شغّله تاني من زرار الأذن لو عايز.'),30*60*1000)};
  wakeRef.current=w;wakeStartingRef.current=false;setWakeOn(true);
  save([...msgsRef.current,{role:'assistant',text:'شغّلت الاستماع لـ«يا بودي» والبرنامج مفتوح بس. تنبيه مهم: كل مقطع كلام هيتبعت لـ Groq Whisper عشان يتحول لنص ويتفحص هنا على الجهاز — ده بيستهلك من الكوتا المجانية، وكلام أي حد حواليك (طلبة مثلًا) ممكن يتبعت للسحابة. اللي مش بيبدأ بـ«يا بودي» بيترمي ومش بيتحفظ. هيقفل لوحده بعد 30 دقيقة أو 60 مقطع، أو دوس زرار الأذن تقفله دلوقتي.'}]);
  proc.onaudioprocess=(e:any)=>{
   if(wakeRef.current!==w)return;
   const now=Date.now();const data=new Float32Array(e.inputBuffer.getChannelData(0));
   w.chunks.push({at:now,data});
   while(w.chunks.length&&now-w.chunks[0].at>20000)w.chunks.shift();
   // Never listen to Boody's own voice or while a request runs.
   if(busyRef.current||w.busySeg||(typeof speechSynthesis!=='undefined'&&speechSynthesis.speaking)){w.vad.reset();return;}
   for(const ev of w.vad.push(data,now)){
    if(ev.type==='speech-start')w.segStart=ev.atMs;
    else{
     const blob=encodeWav(w.chunks,w.segStart-500,now,ctx.sampleRate);
     w.chunks=[];if(!blob||blob.size<4000)continue;
     if(++w.segments>60){stopWake('قفلت الاستماع لـ«يا بودي» بعد 60 مقطع كلام عشان الكوتا. شغّله تاني من زرار الأذن لو عايز.');return;}
     w.busySeg=true;
     transcribeBoodyAudio(blob).then(async(text:string)=>{
      if(wakeRef.current!==w)return; // Team20: stopped while transcribing — discard
      const m=matchWakePhrase(text||'');
      if(m.matched&&m.command){setOpen(true);await askRef.current?.(m.command,true);}
      else if(m.matched){setOpen(true);save([...msgsRef.current,{role:'assistant',text:'أيوه يا بودي، أنا سامعك. عايز إيه؟'}]);speakBoodyText('أيوه يا بودي، أنا سامعك. عايز إيه؟');}
      // Not addressed to Boody: transcript discarded, nothing saved.
     }).catch(()=>{/* quota/offline segment: stay silent, keep listening */})
      .finally(()=>{w.busySeg=false;});
    }
   }};
  source.connect(proc);proc.connect(ctx.destination);
 };
 const toggleWake=()=>{if(wakeRef.current||wakeStartingRef.current)stopWake('قفلت الاستماع لـ«يا بودي».');else void startWake();};
 useEffect(()=>{const vis=()=>{if(document.hidden&&(wakeRef.current||wakeStartingRef.current))stopWake(wakeRef.current?'قفلت الاستماع لـ«يا بودي» عشان البرنامج مبقاش باين قدامك.':undefined);};
  document.addEventListener('visibilitychange',vis);return ()=>document.removeEventListener('visibilitychange',vis);},[]);
 useEffect(()=>()=>{wakeGenRef.current++;const w=wakeRef.current;if(w){clearTimeout(w.capTimer);try{w.proc?.disconnect()}catch{} try{w.ctx?.close()}catch{} w.stream?.getTracks().forEach((t:any)=>t.stop());}},[]);
 useEffect(()=>()=>{recGenRef.current++;if(recTimerRef.current)clearTimeout(recTimerRef.current);clearTimeout(moodTimer.current);if(tapTimerRef.current)clearTimeout(tapTimerRef.current);recDiscardRef.current=true;try{recRef.current?.stop()}catch{} micStreamRef.current?.getTracks().forEach(t=>t.stop());stopBoodySpeech();},[]);
 const pickImages=async(e:any)=>{const files=Array.from(e.target.files||[]).slice(0,6-images.length);e.target.value='';if(!files.length)return;try{const {inputs,errors}=await preparePageImagesForExtraction(files as File[],images.length+1);setImages([...images,...inputs].slice(0,6));if(errors.length)save([...msgsRef.current,{role:'assistant',text:errors.join(' ')}]);}catch{save([...msgsRef.current,{role:'assistant',text:'تعذرت قراءة الصور.'}]);}};
 // Native capture: Android WebView ignores <input capture> and opens the
 // gallery, so the camera button opens an in-app camera (getUserMedia, same
 // proven path as the QR pairing scanner) and captures frames to the same
 // image pipeline. File-input capture stays only as a no-camera fallback.
 const stopCamera=()=>{streamRef.current?.getTracks().forEach(t=>t.stop());streamRef.current=null;setCamOpen(false);};
 // Closing the chat must not leave the mic recording (transcript
 // would run + speak while closed) or speech playing.
 const closeChat=()=>{stopCamera();speakNextRef.current=false;stopBoodySpeech();recGenRef.current++; // Team20: cancel pending mic start/transcription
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
  const freshSnap=(snapshot.today===localDate(new Date())&&!snapshotStaleRef.current)?snapshot:buildSnap({boodyTasks:bgTasksRef.current});
  if(freshSnap!==snapshot)setSnapshot(freshSnap);
  snapshotStaleRef.current=false;
  const snap={...freshSnap,tasks:bgTasksRef.current};
  const text=q.trim()||'اعمل مجموعة تعليمية من الصور دي';
  // Local parser chunk (bundle split): await before ANY local
  // parsing so behaviour is identical to the old static import.
  // Busy during the load stops a double-send interleaving two asks.
  let aiLocal:AiLocalModule;
  setBusyBoth(true);
  try{aiLocal=await loadAiLocal();}
  catch{setBusyBoth(false);
   const failed=[...msgsRef.current,{role:'user',text:images.length?`${text} (📷 ${images.length})`:text}];
   save([...failed,{role:'assistant',text:'معرفتش أحمّل عقل بودي المحلي دلوقتي — اقفل الشات وافتحه تاني، ولو فضلت كده حدّث البرنامج.'}]);
   setInput('');return;}
  setBusyBoth(false);
  const {parseLocalCommand,localInstantAnswer,localReportDraft,cachedReplyStale,assistantCacheKey}=aiLocal;
  // Keep the ORIGINAL request for card revalidation: overwriting it
  // with «تأكيد الحصة» would un-ground the lesson date/time.
  const prevQuestion=lastQuestionRef.current;
  if(!classifyBoodyConfirm(text)&&!(pending?.length&&isQuestionOnlyRequest(text)))lastQuestionRef.current=q;
  const next=[...msgsRef.current,{role:'user',text:images.length?`${text} (📷 ${images.length})`:text}];save(next);setInput('');
  // A pending confirmation card survives follow-up questions
  // («مظهرتش ليه؟» must not silently destroy the unconfirmed lesson,
  // 2026-12-20). «تأكيد الحصة» executes THAT card once — it never
  // re-runs the request as a new command.
  if(pending?.length&&classifyBoodyConfirm(text)){
   // Weak «تمام/ايوه/ماشي» never executes a destructive card (it
   // may just mean «understood» after a follow-up question, audit
   // P1). classifyBoodyConfirm strips voice punctuation («نفذ.»).
   const destructive=pending.some((a:any)=>isDangerousBoodyAction(a));
   if(destructive&&classifyBoodyConfirm(text)==='weak'){save([...next,{role:'assistant',text:`الكارت ده محتاج تأكيد صريح: ${pending.map((a:any)=>a.label).join('، ')}. لو قصدك أنفذه قولي «نفذ» صراحة، ولو لا قولي «الغي الكارت».`}]);return;}
   await execute(undefined,next);return;}
  // Repeating the SAME request while its card is still waiting must
  // not re-parse/re-execute safe parts or replace the card with a
  // duplicate (named partial) — point at the waiting card instead.
  if(pending?.length&&prevQuestion&&normalizeEgyptianText(text)===normalizeEgyptianText(prevQuestion)){
   save([...next,{role:'assistant',text:`الطلب ده عندي أصلًا وكارت التأكيد مستني تحت: ${pending.map((a:any)=>a.label||a.type).join('، ')}. دوس «نفذ» على الكارت أو قولي «نفذ»، ولو مش عايزه قولي «الغي الكارت».`}]);return;}
  if(pending?.length&&classifyBoodyConfirm(text)==='cancel'){setPendingBoth(null);save([...next,{role:'assistant',text:'تمام، لغيت كارت التأكيد ومش هنفذ حاجة.'}]);return;}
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
  if(cancelTask){const saved=saveBgTasks(cancelBoodyTask(bgTasksRef.current,cancelTask.id));
   save([...next,{role:'assistant',text:saved?`تمام، وقفت متابعة «${cancelTask.text}».`:'مساحة التخزين مليانة فمعرفتش أوقف المتابعة على الجهاز — المهمة لسه شغالة.'}]);return;}
  const taskReq=parseBoodyTaskRequest(q);
  if(taskReq){const r=addBoodyTask(bgTasksRef.current,taskReq);if(!saveBgTasks(r.tasks)){save([...next,{role:'assistant',text:'مساحة التخزين مليانة فمعرفتش أحفظ المهمة على الجهاز — مش هقول خدتها وهي هتضيع لما البرنامج يقفل.'}]);return;}
   save([...next,{role:'assistant',text:r.duplicate?`دي عندي أصلًا وبنتابعها: «${r.task.text}».`
    :`تمام، خدتها مهمة عندي: «${r.task.text}»${r.task.dueAt?` — هفكرك ${new Date(r.task.dueAt).toLocaleString('ar-EG',{weekday:'long',hour:'numeric',minute:'2-digit'})}`:' — هتابعها في الخلفية وأقولك لو حصل جديد'}. اسألني «إيه مهامك؟» في أي وقت.`}]);return;}
  const learn=learnFromUserText(q);
  if(learn){const m=applyMemory(memoryRef.current,learn.kind,scrubMsgText(learn.text));
   // No-change (duplicate remember / forget with no match) must not
   // be claimed as done — «انسى جودي» used to answer «نسيت» while
   // every memory about her stayed (team 18, 2026-12-21).
   if(m===memoryRef.current){save([...next,{role:'assistant',text:learn.kind==='remember'?`دي عندي أصلًا في الذاكرة: ${learn.text}`:`مش لاقي ذكرى زي دي عندي أصلًا فممسحتش حاجة: ${learn.text} — قولي نصها بالظبط أو امسحها من ملف الذاكرة.`}]);return;}
   const persisted=saveMemory(m);if(persisted)dropCache();
   save([...next,{role:'assistant',text:persisted?(learn.kind==='remember'?`حاضر، افتكرت: ${learn.text}`:`تمام، نسيت: ${learn.text}`):'مساحة التخزين مليانة فمعرفتش أحفظ الذاكرة دي على الجهاز — مش هقول افتكرت وهي هتضيع لما البرنامج يقفل.'}]);return;}
  if(isPaymentMessagesQuestion(q)){await scanPayments(next);return;}
  if(looksLikePastedTransfer(q)){setBusyBoth(true);try{const r=await parsePastedSmsTextWithAi(q.trim(),{enabled:true});if(r.ok){await ingestParsedTransfers(localDetectionStore,[r.transfer],app.students||[],dueCycles);const pend=await reloadTransfers();reportTransfers(next,pend,'قريت الرسالة. ');}else save([...next,{role:'assistant',text:'النص ده مش باين إنه رسالة تحويل واردة — انسخ الرسالة كاملة وجرب تاني.'}]);}catch{save([...next,{role:'assistant',text:'تعذرت قراءة رسالة التحويل، جرب تاني.'}]);}setBusyBoth(false);return;}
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
      // Pricing answer («800 و8 حصص») needs its question context or
      // the price-grounding guard drops the resumed add_group.
      const effectiveQ=pendingOriginal?(livePending?.kind==='add_group_pricing'?`${pendingOriginal} سعر الباقة ${q}`:`${pendingOriginal} ${q}`):q;
      lastQuestionRef.current=effectiveQ;
      const parsed=parseAssistantReply(JSON.stringify({reply:localCmd.reply,actions:localCmd.actions}),snap,effectiveQ,{local:true,history:msgsRef.current});
      if(!parsed.actions?.length){save([...next,{role:'assistant',text:'معرفتش أنفذ الطلب ده، قولي البيانات الناقصة وأنا أكمل.'}]);return;}
      // add_group pricing follow-up: ask once, never invent a price.
      if(parsed.actions.length===1&&livePending?.kind!=='add_group_pricing'&&addGroupMissingPricing(parsed.actions[0],effectiveQ).length){
       savePendingCmd(addGroupPricingPending(parsed.actions[0],effectiveQ));
       save([...next,{role:'assistant',text:ADD_GROUP_PRICING_QUESTION}]);return;}
      if(pending?.length&&isSameBoodyRequest(parsed.actions,pendingBatchRef.current||pending)){save([...next,{role:'assistant',text:`الطلب ده عندي أصلًا وكارت التأكيد مستني تحت: ${pending.map((a:any)=>a.label||a.type).join('، ')}. دوس «نفذ» على الكارت أو قولي «نفذ»، ولو مش عايزه قولي «الغي الكارت».`}]);return;}
      // Navigate/open-only local batch: safe + Arabic labels, so it
      // executes immediately without a confirmation card.
      const safeLocal=parsed.actions.filter((a:any)=>!isDangerousBoodyAction(a));
      const dangerLocal=parsed.actions.filter((a:any)=>isDangerousBoodyAction(a));
      const replacedLocal=pending?.length&&dangerLocal.length?` (الكارت القديم «${pending.map((a:any)=>a.label||a.type).join('، ')}» اتشال وحل محله الكارت الجديد تحت.)`:'';
      save([...next,{role:'assistant',text:parsed.reply+replacedLocal}]);
      const [runLocal,heldLocal]=boodySplitHeldNavigation(safeLocal,!!dangerLocal.length);
      if(runLocal.length)await execute(runLocal,next);
      if(dangerLocal.length){pendingBatchRef.current=parsed.actions;setPendingBoth(dangerLocal);
       if(heldLocal.length)save([...msgsRef.current,{role:'assistant',text:'فتح الصفحة اتأجل لحد ما تأكد كارت التأكيد اللي تحت، عشان الكارت ما يضيعش منك.'}]);}
      return;}
    save([...next,{role:'assistant',text:localCmd.reply}]);return;}
  const reportDraft=localReportDraft(q,snap);
  if(reportDraft){save([...next,{role:'assistant',text:reportDraft.reply,draft:reportDraft.draft}]);return;}
  if(isHardQuestion(q))playMood('scratch');
  const instant=localInstantAnswer(q,snap,msgsRef.current,pending||[]);
  if(instant){save([...next,{role:'assistant',text:instant}]);return;}
  const cache=load(CACHE,{});const key=assistantCacheKey(q,snap);const hit=cache[key];
  const followUp=q.trim().split(/\s+/).filter(Boolean).length<=4&&/^(طب|وهي|وهو|وده|ودي|كمل|كام|امتى|الغيها|غيرها)/.test(q.trim());
  if(!followUp&&hit&&Date.now()-hit.at<6*3600*1000&&!cachedReplyStale(hit.reply,snap)){save([...next,{role:'assistant',text:correctWeekdays(hit.reply,snap),followUps:hit.followUps,draft:hit.draft}]);return;}
  if(typeof navigator!=='undefined'&&navigator.onLine===false){save([...next,{role:'assistant',text:'إنت أوفلاين دلوقتي — الأسئلة المحلية شغالة، وجرب تاني لما النت يرجع.'}]);return;}
  setBusyBoth(true);
  try{const semMem=await semanticMemoryTexts(memoryRef.current,q).catch(()=>null);const raw=(await generateAssistantText(buildAssistantPrompt(q,snap,memoryRef.current,next,soul,semMem))).text;const r=parseAssistantReply(raw,snap,q,{history:msgsRef.current});
   if(r.actions?.length===1&&addGroupMissingPricing(r.actions[0],q).length){
    savePendingCmd(addGroupPricingPending(r.actions[0],q));
    save([...next,{role:'assistant',text:ADD_GROUP_PRICING_QUESTION}]);
    setBusyBoth(false);return;}
   const dupCard=!!(pending?.length&&r.actions?.length&&isSameBoodyRequest(r.actions,pendingBatchRef.current||pending));
   const replacedCard=!dupCard&&pending?.length&&r.actions?.some((a:any)=>isDangerousBoodyAction(a))?` (الكارت القديم «${pending.map((a:any)=>a.label||a.type).join('، ')}» اتشال وحل محله الكارت الجديد تحت.)`:'';
   save([...next,{role:'assistant',text:dupCard?`الطلب ده عندي أصلًا وكارت التأكيد مستني تحت: ${pending!.map((a:any)=>a.label||a.type).join('، ')}. دوس «نفذ» على الكارت أو قولي «نفذ»، ولو مش عايزه قولي «الغي الكارت».`:r.reply+replacedCard,followUps:dupCard?undefined:r.followUps,draft:dupCard?undefined:r.draft}]);
   if(r.actions?.length&&!dupCard){const safe=r.actions.filter((a:any)=>!isDangerousBoodyAction(a));
    const danger=r.actions.filter((a:any)=>isDangerousBoodyAction(a));
    const [runSafe,heldNav]=boodySplitHeldNavigation(safe,!!danger.length);
    if(runSafe.length){setBusyBoth(false);await execute(runSafe,next);}
    if(danger.length){pendingBatchRef.current=r.actions;setPendingBoth(danger);
     if(heldNav.length)save([...msgsRef.current,{role:'assistant',text:'فتح الصفحة اتأجل لحد ما تأكد كارت التأكيد اللي تحت، عشان الكارت ما يضيعش منك.'}]);}}
   if(!followUp&&!r.actions?.length&&!isMutationRequest(q)&&!isNavigateRequest(q)){try{cache[key]={at:Date.now(),reply:r.reply,followUps:r.followUps,draft:r.draft};localStorage.setItem(CACHE,JSON.stringify(Object.fromEntries(Object.entries(cache).slice(-30))))}catch{}}
  }catch(e:any){playMood('dizzy');save([...next,{role:'assistant',text:e?.message?.includes('quota')||e?.name?.includes('Quota')?'حصة جيميناي المجانية خلصت دلوقتي — بتتجدد يوميًا، جرب بعدين أو اسألني سؤال محلي زي «عندي إيه النهاردة؟».':'معرفتش أوصل لجيميناي، اتأكد من النت وتسجيل الدخول وجرب تاني.'}]);}
  setBusyBoth(false);};
 askRef.current=ask;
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
  if((student.archived===true||student.status==='archived'||isDeletedRecord(student)===true)&&a.op!=='revoke')
   throw new Error(`${student.nameAr||student.name} مؤرشف — رابط البوابة مش هيتفتح ولا يتبعت ولا يتعمل له جديد`);
  const uid=auth?.currentUser?.uid||'';
  if(!uid)throw new Error('محتاج تسجيل دخول عشان أتعامل مع روابط البوابة');
  const name=student.nameAr||student.name;
  const publish=async(token:string)=>{
   const ok=await publishParentPortalSnapshotForStudentNow(student,(app.groups||[]).find((g:any)=>g.id===student.groupId),
    app.getFullLessonsSnapshot?app.getFullLessonsSnapshot():(app.lessons||[]),app.groups||[],app.groupWeeklySessions||[],uid,app.payments||[],undefined,token,app.certificates||[]);
   if(!ok)requestPortalRepublish();
   return ok;};
  if(a.op==='create'||a.op==='regenerate'){
   let token='';let partial='';
   try{token=a.op==='create'
     ?await createParentPortalToken(student.id,{studentStatus:student.status,studentDeleted:isDeletedRecord(student),studentArchived:isArchivedRecord(student)})
     :await regenerateParentPortalToken(student.id,{studentStatus:student.status,studentDeleted:isDeletedRecord(student),studentArchived:isArchivedRecord(student)});}
   catch(e:any){if(isParentPortalPartialError(e)){token=e.token;partial=e.message;}else throw e;}
   const published=await publish(token);
   // Round-4: a deferred publish must not sit beside a "data
   // published" claim — one honest note covering both facts.
   notes.push([partial,a.op==='create'
     ?(published?`رابط بوابة ${name} جاهز وبياناته اتنشرت`:`رابط بوابة ${name} جاهز، بس نشر البيانات اتأجل وهيتعاد تلقائيًا`)
     :(published?`اتجدد رابط بوابة ${name} والقديم وقف`:`اتجدد رابط بوابة ${name} والقديم وقف، بس نشر البيانات اتأجل وهيتعاد تلقائيًا`)].filter(Boolean).join(' — '));
   return;}
  if(a.op==='revoke'){
   const ok=await revokeParentPortalToken(student.id);
   if(!ok)throw new Error(`تعذر إيقاف رابط ${name} — الرابط لسه شغال`);
   notes.push(`وقف رابط بوابة ${name}`);return;}
  if(a.op==='merge_family'){
   const fam=findSiblingGroups(app.students||[]).find((g:any)=>g.students.some((x:any)=>x.id===student.id));
   if(!fam)throw new Error(`مفيش إخوات لـ ${name} على نفس رقم ولي الأمر عشان أدمجهم`);
   const ids=fam.students.map((x:any)=>x.id);
   // Round-3: the 8-student family cap BEFORE creating tokens for
   // everyone (management page already pre-checks; Boody created/
   // revoked duplicate links first, then died on the cap).
   if(ids.length>8)throw new Error(`رابط العائلة الواحد بيغطي 8 طلاب بالكتير، ودول ${ids.length} طالب على نفس رقم ولي الأمر — لو الرقم غلط عند حد فيهم عدّله الأول، أو قسّمهم على رابطين.`);
   const tokens=new Map<string,string>();const mergeWarnings:string[]=[];
   for(const id of ids){const st=(app.students||[]).find((x:any)=>x.id===id);
    try{tokens.set(id,await createParentPortalToken(id,{studentStatus:st?.status,studentDeleted:isDeletedRecord(st),studentArchived:isArchivedRecord(st)}));}
    catch(e:any){if(isParentPortalPartialError(e)){tokens.set(id,e.token);notes.push(e.message);}else mergeWarnings.push(e?.message||'تعذر إنشاء رابط لأحد الإخوات.');}}
   // Round-5: fall back to ANY sibling's token (management page got
   // this in round-4) — student+ids[0] both failing threw although a
   // later sibling's token could carry the merge.
   const keep=tokens.get(student.id)||ids.map((id:string)=>tokens.get(id)).find(Boolean)||'';
   if(!keep)throw new Error(mergeWarnings[0]||'تعذر إنشاء الرابط العائلي — حاول مرة أخرى.');
   // One landed merge writes the FULL id list onto the kept doc, so
   // a later sibling's failure is a partial (old link still live),
   // never a whole-action failure claiming nothing merged.
   let mergeLanded=ids.every((id:string)=>tokens.get(id)===keep);
   for(const id of ids){const tok=tokens.get(id);if(!tok||tok===keep)continue;
    try{await mergeParentPortalTokensIntoFamily(keep,tok,ids);mergeLanded=true;}
    catch(e:any){if(isParentPortalPartialError(e)){mergeLanded=true;notes.push(e.message);}else mergeWarnings.push(e?.message||'تعذر دمج أحد الإخوات.');}}
   if(!mergeLanded)throw new Error(mergeWarnings[0]||'تعذر دمج الإخوات — حاول مرة أخرى.');
   requestPortalRepublish();
   notes.push(mergeWarnings.length?`الدمج تم جزئياً — ${mergeWarnings.join(' ')}`:`بقوا على رابط عائلة واحد: ${fam.students.map((x:any)=>x.name).join('، ')}`);return;}
  // status/copy/whatsapp/open: verify against the server first.
  const docs=await listParentPortalTokens(uid,{activeOnly:true});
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
  const batchAt=pendingBatchRef.current;
  setBusyBoth(true);const labels:string[]=[];const notes:string[]=[];
  // Revalidation below (parseAssistantReply) needs the local parser
  // registered; load it first and fail closed — card stays waiting.
  try{await loadAiLocal();}
  catch{save([...(baseMsgs||msgsRef.current),{role:'assistant',text:'معرفتش أحمّل عقل بودي المحلي للمراجعة — مش هنفذ حاجة من غير مراجعة. اقفل الشات وافتحه تاني.'}]);
   setBusyBoth(false);return;}
  // Only executing the CARD clears it. Executing a safe subset of a
  // new request must not silently destroy a waiting danger card
  // (round-2: any safe action wiped the unconfirmed card).
  if(!todoArg)setPendingBoth(null);
  // Confirmation expiry + revalidation against FRESH data, fail-CLOSED:
  // a stale card never executes on old targets/consequences. Expired
  // (>10min) or materially changed labels -> show the fresh card and
  // re-ask; a revalidation error aborts honestly.
  let todo:any[]=initial as any[];
  if(!todoArg){
   const expired=!!cardAt&&Date.now()-cardAt>10*60*1000;
   let re:any;
   try{
    const fresh={...buildSnap({boodyTasks:bgTasksRef.current}),tasks:bgTasksRef.current};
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
     setPendingBoth(freshActions);pendingBatchRef.current=batchAt||freshActions;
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
  // Batch-internal stale closures (team-17 partial): app.* is the
  // pre-batch snapshot for every step, so delete-then-archive the
  // same student (or cancel-then-delete the same lesson, or paying
  // one due twice past its remainder) claimed the second step.
  // Track what THIS batch already removed/paid and refuse honestly.
  const batchGone=new Set<string>();const batchPaid=new Map<string,number>();
  for(const a of todo as any[]){try{
   if(!KNOWN_ACTIONS.has(a.type))throw new Error('خطوة مش معروفة في النسخة دي — حدّث البرنامج');
   // Round-6: portal revoke after archive/delete in the same batch
   // must run — it is the step that kills the archived link.
   if(!['restore_item','unarchive_student','unarchive_group','save_lesson_report','exempt_lesson'].includes(a.type)&&!(a.type==='portal_link'&&a.op==='revoke')){
    const targets=[a.studentId,a.groupId,a.lessonId,a.setId,a.todoId,a.certificateId,a.noteId,a.transactionId,a.recurringId,a.installmentId,a.notificationId,...(Array.isArray(a.studentIds)?a.studentIds:[])].filter(Boolean);
    if(targets.some((id:string)=>batchGone.has(id)))
     throw new Error('الخطوة دي بتستهدف حاجة اتحذفت/اتأرشفت/اتلغت في نفس الطلب — ما اتنفذتش');
   }
   let undo:ActionLogEntry['undo'];
   if(a.type==='navigate'){
    // Re-stamp the pending sub when the tab actually lands: a deferred
    // tab switch (drill-in page open) can outlive the 30s intent.
    const land=(tab:string)=>{if(a.sub){try{sessionStorage.setItem('gluck_pending_sub',JSON.stringify({tab:a.tab,sub:a.sub,at:Date.now()}))}catch{} if(a.tab==='settings')(window as any).__glueckPendingSettingsCategory=a.sub; if(a.tab==='worship')requestWorshipSection(a.sub); window.dispatchEvent(new CustomEvent('gluck-pending-sub',{detail:{tab:a.tab,sub:a.sub}}));} app.setActiveTab(tab);};
    goToTabWhenPagesClosed(a.tab,land);closeChat();}
   if(a.type==='open_student'){const st=(app.students||[]).find((x:any)=>x.id===a.studentId&&!isDeletedRecord(x));if(!st)throw new Error('الطالب ده مش موجود دلوقتي — ما فتحتش ملفه');goToTabWhenPagesClosed('students',app.setActiveTab);app.setGlobalSearchTarget?.({kind:'student',id:a.studentId,nonce:Date.now()});closeChat();}
   if(a.type==='open_group'){const g=(app.groups||[]).find((x:any)=>x.id===a.groupId&&!isDeletedRecord(x));if(!g)throw new Error('المجموعة دي مش موجودة دلوقتي — ما فتحتهاش');goToTabWhenPagesClosed('students',app.setActiveTab);app.setGlobalSearchTarget?.({kind:'group',id:a.groupId,nonce:Date.now()});closeChat();}
   if(a.type==='open_modal'){const m:any={add_student:()=>app.setIsAddStudentModalOpen(true),add_group:()=>app.setIsAddGroupModalOpen(true),add_lesson:()=>app.setIsAddLessonModalOpen(true),add_quick_lesson:()=>app.setIsAddQuickLessonModalOpen(true),start_lesson:()=>app.setIsStartLessonNowModalOpen(true),backup:()=>app.setIsBackupModalOpen(true),search:()=>app.setIsGlobalSearchOpen(true),trash:()=>app.setIsRecentlyDeletedModalOpen(true),notifications:()=>window.dispatchEvent(new CustomEvent('gluck-open-notifications')),sync:()=>{try{sessionStorage.setItem('gluck_pending_sub',JSON.stringify({tab:'settings',sub:'sync',at:Date.now()}))}catch{} (window as any).__glueckPendingSettingsCategory='sync';window.dispatchEvent(new CustomEvent('gluck-pending-sub',{detail:{tab:'settings',sub:'sync'}}));goToTabWhenPagesClosed('settings',app.setActiveTab);},reorder_nav:()=>app.setIsReorderBottomNavOpen(true)}; if(!m[a.modal])throw new Error('modal'); m[a.modal](); closeChat();}
   if(a.type==='open_dictation_practice'){const set=(app.lernstudioSets||[]).find((x:any)=>x.id===a.setId);if(!set)throw new Error('المجموعة التعليمية دي مش موجودة دلوقتي');
    try{sessionStorage.setItem('gluck_pending_dictation',JSON.stringify({setId:a.setId,at:Date.now()}))}catch{}
    goToTabWhenPagesClosed('lernstudio',app.setActiveTab);
    setTimeout(()=>window.dispatchEvent(new CustomEvent('gluck-open-dictation')),350);closeChat();}
   if(a.type==='speak_briefing'){const r=speakBriefingNow();if(!r.spoken)throw new Error('معرفتش أنطق الملخص بصوت الجهاز دلوقتي');notes.push('سمعتك ملخص النهاردة');}
   if(a.type==='unarchive_student'){const st=(app.students||[]).find((x:any)=>x.id===a.studentId);
    if(!st||isDeletedRecord(st))throw new Error('الطالب ده مش موجود دلوقتي — ما اتفكش أرشفته');
    if(st.status!=='archived'&&st.archived!==true)throw new Error('الطالب ده مش مؤرشف أصلًا — ما اتغيرش حاجة');
    const formerId=st.archivedGroupId||st.groupId||'';const former=formerId&&(app.groups||[]).find((x:any)=>x.id===formerId&&!isDeletedRecord(x)&&x.status!=='archived'&&x.archived!==true);
    mustOk(app.updateStudent(a.studentId,{status:'active',archived:false,groupId:former?formerId:''}));
    void revokePortalAccessForArchivedStudent(a.studentId).then(()=>requestPortalRepublish());
    notes.push('رابط البوابة القديم مش هيرجع يشتغل — اعمل رابط جديد لو محتاجه');}
   if(a.type==='unarchive_group'){const g=(app.groups||[]).find((x:any)=>x.id===a.groupId);
    if(!g||isDeletedRecord(g))throw new Error('المجموعة دي مش موجودة دلوقتي — ما اتفكش أرشفتها');
    if(g.status!=='archived'&&g.archived!==true)throw new Error('المجموعة دي مش مؤرشفة أصلًا — ما اتغيرش حاجة');
    mustOk(app.updateGroup(a.groupId,{status:'active',archived:false,archivedBatchAt:undefined}));
    const batch=selectGroupArchiveRestoreBatch(app.students||[],g);const batchNames=new Set<string>();
    for(const s of batch){const key=normalizeStudentNameForGuard(s.name);
     const collides=key&&(batchNames.has(key)||(app.students||[]).some((o:any)=>o.id!==s.id&&!isDeletedRecord(o)&&o.status!=='archived'&&o.archived!==true&&o.groupId===g.id&&normalizeStudentNameForGuard(o.name)===key));
     if(collides)continue;if(key)batchNames.add(key);
     if(app.updateStudent(s.id,{status:'active',archived:false,groupId:g.id,archivedGroupId:''}))void revokePortalAccessForArchivedStudent(s.id).then(()=>requestPortalRepublish());}}
   if(a.type==='add_todo'){const t=app.addTodo(a.text,{dueDate:a.dueDate});if(!t?.id)throw new Error('المهمة ما اتسجلتش');undo={kind:'delete_todo',id:t.id};}
   if(a.type==='cancel_lesson'){const les=(app.lessons||[]).find((l:any)=>l.id===a.lessonId)
     ||projectedRef.current.find((l:any)=>l.id===a.lessonId);
    if(!les||isDeletedRecord(les))throw new Error('الحصة دي مش موجودة دلوقتي — ما اتلغتش');
    if(les.status==='cancelled')throw new Error('الحصة دي ملغية أصلًا — ما اتلغتش تاني');
    if(les.status==='completed')throw new Error('الحصة دي مكتملة فما اتلغتش — إلغاؤها كان هيمسح تقريرها ويعكس دفعها');
    // Projected standing lesson: pass its snapshot so cancel
    // materializes the cancelled slot instead of no-opping.
    mustOk(app.cancelLesson(a.lessonId,undefined,les));}
   if(a.type==='reschedule_lesson'){const before=(app.lessons||[]).find((l:any)=>l.id===a.lessonId&&!isDeletedRecord(l));if(!before)throw new Error('الحصة دي مش موجودة دلوقتي — ما اتنقلتش');if(['completed','cancelled'].includes(before.status))throw new Error('الحصة دي مكتملة/ملغية — ما اتنقلتش');mustOk(await app.updateLesson(a.lessonId,{date:a.date,time:a.time,...(a.durationMinutes?{durationMinutes:a.durationMinutes}:{})},before)); // round-17: duration change writes through
    const g=before&&app.groups.find((x:any)=>x.id===before.groupId);
    if(before&&g&&isEffectivelyOnlineLesson(before,g)&&!isMeetGroup(g)){
     const session=resolveActiveWeeklySessionForLesson({group:g,lesson:before,groupWeeklySessions:app.groupWeeklySessions||[]});
     if(session){const z=await patchZoomMeetingForLessonReschedule({session,newDate:a.date,newTime:a.time,durationMinutes:a.durationMinutes||before.durationMinutes||g.lessonDurationMinutes||60,timezone:session.timezone,originalDate:before.date,originalTime:before.time});
      if(!z.ok&&!z.skipped)notes.push('تعذّر نقل اجتماع Zoom — الرابط لسه على الميعاد القديم');}else notes.push('معرفتش أتأكد إن اجتماع Zoom اتنقل — راجع الرابط');}
    app.refreshCalendarAndDashboard?.();}
   if(a.type==='change_group_time'){const g=(app.groups||[]).find((x:any)=>x.id===a.groupId&&!isDeletedRecord(x));if(!g||g.status==='archived'||g.archived===true)throw new Error('المجموعة دي مش نشطة دلوقتي — الميعاد ما اتغيرش');
    undo={kind:'restore_group_slots',id:g.id,prev:{scheduleDays:g.scheduleDays,scheduleTime:g.scheduleTime,scheduleDayTimes:g.scheduleDayTimes,schedules:g.schedules,scheduleRecurrence:g.scheduleRecurrence}};
    mustOk(app.updateGroup(g.id,buildGroupTimeChangeSlots(g,a.weekday,a.time,a.moveFromWeekday??null)));app.refreshCalendarAndDashboard?.();}
   if(a.type==='add_student'){const before=new Set((app.students||[]).map((x:any)=>x.id));const st=app.addStudent({name:a.name,certificateName:a.name,groupId:a.groupId||'',grade:a.grade,schoolGrade:a.grade,notes:a.notes,parentPhone:a.parentPhone?('+20'+String(a.parentPhone).replace(/\D/g,'').replace(/^20/,'').replace(/^0/,'')):undefined});if(!st?.id||before.has(st.id))throw new Error('student not created');if(a.groupId&&st.groupId!==a.groupId)notes.push('الطالب اتسجل بس مش باين في الجروب المطلوب — راجع ملفه');undo={kind:'delete_student',id:st.id};}
   if(a.type==='add_group'){const EN=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];const days=a.days.map((d:number)=>EN[d]);const per=a.sessionCount===1;const g=app.addGroup({name:a.name,grade:a.grade||'',type:a.groupType||'online',color:'#b91c1c',sessionCount:a.sessionCount||4,monthlyPackagePrice:a.price||0,pricePerSession:per?(a.price||0):undefined,paymentCycle:per?'per_lesson':'monthly',lessonDurationMinutes:60,scheduleDays:days,scheduleTime:a.time,scheduleDayTimes:Object.fromEntries(days.map((d:string)=>[d,a.time])),schedules:days.map((d:string)=>({day:d,time:a.time}))});if(!g?.id)throw new Error('group not created');undo={kind:'delete_group',id:g.id};try{const gen=app.generateGroupScheduleLessons?.(g.id,days,a.time,52,Object.fromEntries(days.map((d:string)=>[d,a.time])),g);if(gen===false)notes.push('الجروب اتعمل بس حصصه ما اتولدتش — ولدها من صفحة الجروب');}catch{notes.push('الجروب اتعمل بس حصصه ما اتولدتش — ولدها من صفحة الجروب');}}
   if(a.type==='add_lesson'){const g=app.groups.find((x:any)=>x.id===a.groupId);if(!g)throw new Error('group gone');
    // «حصة سريعة بسعر 100»: the said price is THIS lesson's due,
    // never the group standing fee (live Team A 2026-12-22).
    const fee=a.price!==undefined?a.price:(g.pricePerSession||(g.monthlyPackagePrice&&g.sessionCount?Math.round(g.monthlyPackagePrice/g.sessionCount):0));
    const beforeIds=new Set((app.lessons||[]).map((x:any)=>x.id));
    const created=app.addLesson({groupId:g.id,groupName:g.name,title:g.name,date:a.date,time:a.time,durationMinutes:a.durationMinutes||g.durationMinutes||60,type:g.type,grade:g.grade,status:'scheduled',paymentStatus:'pending',amountDue:fee,amountPaid:0});const id=Array.isArray(created)?created[0]?.id:created?.id;
    // Verify the effect before claiming success: no created lesson =
    // honest failure; a pre-existing id = duplicate, said out loud.
    if(!id)throw new Error('الحصة ما اتسجلتش في الكالندر — راجع الجروب والميعاد');
    if(beforeIds.has(id))notes.push(`حصة ${g.name} ${a.date} ${a.time} موجودة أصلًا في الكالندر، فما سجلتهاش تاني`);
    else{undo={kind:'delete_lesson',id};app.refreshCalendarAndDashboard?.();notes.push(`بانت في الكالندر${a.date===localDate(new Date())?' وفي حصص النهاردة في الهومسكرين':''}: ${g.name} ${a.date} الساعة ${a.time}`);}}
   if(a.type==='record_payment'){const pay=(app.payments||[]).find((x:any)=>x&&x.id===a.paymentId&&!isDeletedRecord(x)&&!isDeletedRecord(x));if(!pay)throw new Error('الدفعة دي مش موجودة دلوقتي — ما اتسجلش دفع');const rem=Math.max(0,(pay.amountDue||0)-(pay.amountPaid||0)-(batchPaid.get(a.paymentId)||0));if(!(a.amount>0)||a.amount>rem)throw new Error(`المبلغ ${a.amount} أكبر من الباقي على الدفعة دي وهو ${rem} جنيه — ما اتسجلش دفع`);mustOk(app.recordPayment(a.paymentId,a.amount,a.method||'cash'));}
   if(a.type==='update_student')mustOk(app.updateStudent(a.studentId,{...(a.name?{name:a.name}:{}) ,...(a.grade?{grade:a.grade,schoolGrade:a.grade}:{}) ,...(a.notes!==undefined?{notes:a.notes}:{}) ,...(a.level?{level:a.level}:{}) ,...(a.certificateName?{certificateName:a.certificateName}:{}) ,...(a.parentPhone!==undefined?{parentPhone:a.parentPhone}:{}),...(a.scheduleRecurrence?{scheduleRecurrence:a.scheduleRecurrence}:{}),...(a.extraGroupIds!==undefined?{extraGroupIds:a.extraGroupIds}:{})})); // round-24/25 '' clears; round-30 recurrence; two-groups extras
   if(a.type==='move_student')mustOk(app.moveStudent(a.studentId,a.groupId));
   if(a.type==='archive_student'){const st=(app.students||[]).find((x:any)=>x.id===a.studentId);
    if(!st||isDeletedRecord(st))throw new Error('الطالب ده مش موجود دلوقتي — ما اتأرشفش');
    if(st.status==='archived'||st.archived===true)throw new Error('الطالب ده مؤرشف أصلًا — ما اتأرشفش تاني');
    mustOk(app.archiveStudent(a.studentId));undo={kind:'unarchive_student',id:a.studentId};}
   if(a.type==='delete_student'){const blocker=boodyDeleteBlocker('student',(app.students||[]).find((x:any)=>x.id===a.studentId));
    if(blocker)throw new Error(blocker);
    mustOk(app.deleteStudent(a.studentId));undo={kind:'restore_student',id:a.studentId};}
   if(a.type==='update_group'){const g=(app.groups||[]).find((x:any)=>x.id===a.groupId&&!isDeletedRecord(x));if(!g||g.status==='archived'||g.archived===true)throw new Error('المجموعة دي مش نشطة دلوقتي — ما اتعدلتش');
    // Round-29: recurrence / remove standing day (dangerous card
    // already confirmed); undo restores slots + recurrence.
    let slots29:any=null;
    if(a.removeWeekday!==undefined){
     const WD29:Record<string,number>={sunday:0,sun:0,monday:1,mon:1,tuesday:2,tue:2,wednesday:3,wed:3,thursday:4,thu:4,friday:5,fri:5,saturday:6,sat:6,'الأحد':0,'الاحد':0,'الاثنين':1,'الإثنين':1,'الثلاثاء':2,'الأربعاء':3,'الاربعاء':3,'الخميس':4,'الجمعة':5,'السبت':6};
     const wdOf29=(day:any)=>WD29[String(day||'').trim().toLowerCase()]??-1;
     const cur29=(Array.isArray(g.schedules)&&g.schedules.length?g.schedules.filter((x:any)=>x&&typeof x==='object'):(Array.isArray(g.scheduleDays)?g.scheduleDays:[]).map((day:string)=>({day,time:g.scheduleDayTimes?.[day]||g.scheduleTime}))).filter((x:any)=>wdOf29(x.day)>=0);
     const next29=cur29.filter((x:any)=>wdOf29(x.day)!==a.removeWeekday);
     if(!next29.length)throw new Error('مش هشيل آخر يوم في مواعيد المجموعة واسيبها من غير ميعاد — ما اتعدلتش');
     if(next29.length===cur29.length)throw new Error('اليوم ده مش في مواعيد المجموعة أصلًا — ما اتعدلتش');
     slots29={schedules:next29,scheduleDays:next29.map((x:any)=>x.day),scheduleDayTimes:Object.fromEntries(next29.map((x:any)=>[x.day,x.time])),...(next29.length===1?{scheduleTime:next29[0].time}:{})};
     undo={kind:'restore_group_slots',id:g.id,prev:{scheduleDays:g.scheduleDays,scheduleTime:g.scheduleTime,scheduleDayTimes:g.scheduleDayTimes,schedules:g.schedules,scheduleRecurrence:g.scheduleRecurrence}};}
    else if(a.scheduleRecurrence)undo={kind:'restore_group_slots',id:g.id,prev:{scheduleDays:g.scheduleDays,scheduleTime:g.scheduleTime,scheduleDayTimes:g.scheduleDayTimes,schedules:g.schedules,scheduleRecurrence:g.scheduleRecurrence}};
    mustOk(app.updateGroup(a.groupId,{...(a.name?{name:a.name}:{}) ,...(a.price!==undefined?{monthlyPackagePrice:a.price}:{}) ,...(a.pricePerSession!==undefined?{pricePerSession:a.pricePerSession,monthlyPackagePrice:a.pricePerSession*((app.groups.find((g:any)=>g.id===a.groupId)?.sessionCount)||1)}:{}) ,...(a.sessionCount?{sessionCount:a.sessionCount}:{}) ,...(a.grade?{grade:a.grade}:{}) ,...(a.groupType?{type:a.groupType}:{}) ,...(a.durationMinutes?{lessonDurationMinutes:a.durationMinutes}:{}) ,...(a.color?{color:a.color}:{}) ,...(a.scheduleRecurrence?{scheduleRecurrence:a.scheduleRecurrence}:{}) ,...(slots29||{})}));
    if(a.scheduleRecurrence||slots29)app.refreshCalendarAndDashboard?.();}
   if(a.type==='archive_group'){const g=(app.groups||[]).find((x:any)=>x.id===a.groupId);
    if(!g||isDeletedRecord(g))throw new Error('المجموعة دي مش موجودة دلوقتي — ما اتأرشفتش');
    if(g.status==='archived'||g.archived===true)throw new Error('المجموعة دي مؤرشفة أصلًا — ما اتأرشفتش تاني');
    mustOk(app.archiveGroup(a.groupId));undo={kind:'unarchive_group',id:a.groupId};}
   if(a.type==='delete_group'){const blocker=boodyDeleteBlocker('group',(app.groups||[]).find((x:any)=>x.id===a.groupId));
    if(blocker)throw new Error(blocker);
    mustOk(await app.deleteGroup(a.groupId));undo={kind:'restore_group',id:a.groupId};}
   if(a.type==='delete_lesson'){const les=(app.lessons||[]).find((l:any)=>l.id===a.lessonId)
     ||projectedRef.current.find((l:any)=>l.id===a.lessonId);
    const blocker=boodyDeleteBlocker('lesson',les);
    if(blocker)throw new Error(blocker);
    const dl=await app.deleteLesson(a.lessonId,les);if(dl===false)throw new Error('الحصة دي ما اتمسحتش');undo={kind:'restore_lesson',id:a.lessonId};}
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
     if(ids.length&&await hasAnyRecordingMirror(ids))requestPortalRepublish();}catch{}})();}
   if(a.type==='toggle_todo'){if(!(app.todos||[]).some((x:any)=>x.id===a.todoId&&!isDeletedRecord(x)))throw new Error('المهمة دي مش موجودة دلوقتي — ما اتغيرتش');mustOk(app.toggleTodo(a.todoId));}
   if(a.type==='delete_todo'){if(!(app.todos||[]).some((x:any)=>x.id===a.todoId&&!isDeletedRecord(x)))throw new Error('المهمة دي مش موجودة دلوقتي — ما اتمسحتش');mustOk(app.deleteTodo(a.todoId));}
   if(a.type==='add_finance'){const accountId=(app.financeAccounts||[]).find((x:any)=>!isDeletedRecord(x)&&(x.currency||'EGP')==='EGP'&&x.type!=='credit')?.id;if(!accountId)throw new Error('مفيش حساب مالي مصري متاح أسجل عليه — اعمل حساب الأول');const tx=app.addFinanceTransaction({type:a.kind,amount:a.amount,accountId,date:localDate(new Date()),note:a.note||'بودي'});if(!tx?.id)throw new Error('الحركة المالية ما اتسجلتش');}
   if(a.type==='set_appearance'){if(a.theme)app.setTheme(a.theme);if(a.language)app.setLanguage(a.language);if(a.accent)app.setAccentColor(a.accent);if(a.reportLanguage)app.setReportLanguage(a.reportLanguage);if(a.showAbsentNames!==undefined)app.setShowAbsentNamesInGroupReport(a.showAbsentNames);}
   if(a.type==='refresh_data')app.refreshCalendarAndDashboard?.();
   if(a.type==='sync_now'){const r=await app.syncAllPeers?.();if(!r?.syncedCount)throw new Error('المزامنة ما وصلتش لأي جهاز — اتأكد إن الجهاز التاني مفتوح ومقترن');}
   if(a.type==='backup_now'){const r=await app.performBackup?.();if(r===false||r==null)throw new Error('النسخة الاحتياطية ما اتعملتش');}
   if(a.type==='export_backup'){if(!app.exportBackupFile)throw new Error('تصدير النسخة مش متاح');await app.exportBackupFile();}
   if(a.type==='mark_notifications_read'){if(!(app.notifications||[]).some((x:any)=>x&&!x.read))throw new Error('مفيش إشعارات غير مقروءة أصلًا — ما اتغيرش حاجة');if(!app.markAllNotificationsRead)throw new Error('تعليم الإشعارات مش متاح دلوقتي');app.markAllNotificationsRead();}
   if(a.type==='restore_item'){const trash=app.recentlyDeleted||{};
    const bucket={student:trash.students,group:trash.groups,lesson:trash.lessons,payment:trash.payments,set:trash.sets}[a.itemType as string]||[];
    if(!bucket.some((x:any)=>(x?.item?.id||x?.id)===a.itemId))throw new Error('العنصر ده مش في السلة دلوقتي — ما اتسترجعش');
    mustOk(app.restoreItem(a.itemType,a.itemId));}
   if(a.type==='delete_set'){const blocker=boodyDeleteBlocker('set',(app.lernstudioSets||[]).find((x:any)=>x.id===a.setId));
    if(blocker)throw new Error(blocker);
    mustOk(app.deleteLernstudioSet(a.setId));undo={kind:'restore_set_item',id:a.setId};}
   if(a.type==='duplicate_group'){const g=app.groups.find((x:any)=>x.id===a.groupId);if(!g)throw new Error('group gone');
    // Allowlist only — never copy links/ids/students into the duplicate.
    const ng=app.addGroup({name:toEnglishGroupName(g.name,(app.students||[]).filter((x:any)=>x.groupId===g.id))+' (Copy)',grade:g.grade,type:g.type,color:g.color,sessionCount:g.sessionCount,
     monthlyPackagePrice:g.monthlyPackagePrice,pricePerSession:g.pricePerSession,paymentCycle:g.paymentCycle,
     lessonDurationMinutes:g.lessonDurationMinutes,scheduleDays:g.scheduleDays,scheduleTime:g.scheduleTime,
     scheduleDayTimes:g.scheduleDayTimes,schedules:g.schedules,students:[],archived:false});
    if(!ng?.id)throw new Error('group not created');undo={kind:'delete_group',id:ng.id};
    notes.push('النسخة من غير طلاب ولا روابط زوم/واتساب — ضيف الطلاب واعمل رابط جديد');}
   if(a.type==='add_certificate'){const st=(app.students||[]).find((x:any)=>x.id===a.studentId&&!isDeletedRecord(x));if(!st||st.status==='archived'||st.archived===true)throw new Error('الطالب ده مش نشط دلوقتي — الشهادة ما اتعملتش');const cert=app.addCertificate({studentId:st.id,studentName:st.name,recipientName:st.certificateName||st.nameEn||st.name,groupId:st.groupId,certificateType:'achievement',language:'ar',template:'classic',title:a.title,description:a.title,issueDate:localDate(new Date())});if(!cert?.id)throw new Error('الشهادة ما اتسجلتش');}
   if(a.type==='add_school_note'){const note=app.addSchoolNote({text:a.text,title:a.text.slice(0,60)});if(!note?.id)throw new Error('ملاحظة المدرسة ما اتسجلتش');}
   if(a.type==='advance_payment'){const st=(app.students||[]).find((x:any)=>x.id===a.studentId&&!isDeletedRecord(x));const g=st&&(app.groups||[]).find((x:any)=>x.id===st.groupId);if(!st||st.status==='archived'||st.archived===true)throw new Error('الطالب ده مش نشط دلوقتي — الدفع المقدم ما اتسجلش');const advAccountId=(app.financeAccounts||[]).find((x:any)=>!isDeletedRecord(x)&&(x.currency||'EGP')==='EGP')?.id;if(!advAccountId)throw new Error('مفيش حساب مالي مصري متاح أسجل عليه الدفع المقدم');mustOk(app.recordAdvancePayment({studentId:st.id,studentName:st.name,groupId:st.groupId||'',groupName:g?.name||'',numberOfLessons:a.lessons,amount:a.amount,accountId:advAccountId}));}
   if(a.type==='exempt_lesson'){const les=(app.lessons||[]).find((l:any)=>l.id===a.lessonId&&!isDeletedRecord(l));
    if(!les)throw new Error('الحصة دي مش موجودة دلوقتي — ما اتعفتش');
    mustOk(app.exemptSingleLesson(a.lessonId));}
   if(a.type==='update_payment_plan'){const st=(app.students||[]).find((x:any)=>x.id===a.studentId&&!isDeletedRecord(x));if(!st||st.status==='archived'||st.archived===true)throw new Error('الطالب ده مش نشط دلوقتي — خطة الدفع ما اتغيرتش');mustOk(app.updateStudentPaymentPlan(a.studentId,a.plan,a.price,a.bundleSize,a.price));}
   if(a.type==='open_lesson'){const l=app.lessons.find((x:any)=>x.id===a.lessonId);if(!l)throw new Error('lesson gone');app.openLessonControl(l);closeChat();}
   if(a.type==='add_finance_account'){const acc=app.addFinanceAccount({name:a.name,initialBalance:0,currentBalance:0,currency:'EGP'});if(!acc?.id)throw new Error('الحساب المالي ما اتعملش');}
   if(a.type==='update_todo'){if(!(app.todos||[]).some((x:any)=>x.id===a.todoId&&!isDeletedRecord(x)))throw new Error('المهمة دي مش موجودة دلوقتي — ما اتعدلتش');mustOk(app.updateTodo(a.todoId,{...(a.text?{text:a.text}:{}),...(a.dueDate?{dueDate:a.dueDate}:{})}));}
   if(a.type==='add_finance_category'){const cat=app.addFinanceCategory({name:a.name,type:a.kind,isActive:true});if(!cat?.id)throw new Error('التصنيف المالي ما اتعملش');}
   if(a.type==='add_finance_recurring'||a.type==='add_finance_installment'){
    const accountId=a.accountId||(app.financeAccounts||[]).find((x:any)=>!isDeletedRecord(x)&&!isDeletedRecord(x)&&(x.currency||'EGP')==='EGP'&&x.type!=='credit')?.id||app.financeAccounts?.[0]?.id||'';
    const categoryId=a.categoryId||(app.financeCategories||[]).find((c:any)=>!isDeletedRecord(c)&&c.isActive!==false&&c.type===(a.type==='add_finance_recurring'?a.kind:'expense'))?.id||'';
    if(a.type==='add_finance_recurring'){
     const todayD=new Date();const next=new Date(todayD);
     if(a.frequency==='daily')next.setDate(next.getDate()+1);
     else if(a.frequency==='weekly')next.setDate(next.getDate()+7);
     else if(a.frequency==='yearly')next.setFullYear(next.getFullYear()+1);
     else{const day=Math.min(a.dueDayOfMonth||todayD.getDate(),28);next.setDate(day);if(next<=todayD)next.setMonth(next.getMonth()+1);}
     app.addFinanceRecurring({name:a.name,type:a.kind,amount:a.amount,categoryId,accountId,frequency:a.frequency,
      dueDayOfMonth:a.frequency==='monthly'?(a.dueDayOfMonth||todayD.getDate()):undefined,
      startDate:localDate(todayD),nextDueDate:localDate(next),autoGenerateTransaction:false,notificationsEnabled:true,isActive:true});
     notes.push('المتكرر هيظهر في ميعاده للتأكيد، ومش هيتسجل لوحده في الحساب');}
    else{
     const down=Number(a.downPayment||0);const remaining=Math.max(0,a.originalAmount-down);
     const created=app.addFinanceInstallment({name:a.name,categoryId,accountId,originalAmount:a.originalAmount,downPayment:down,
      installmentAmount:a.installmentAmount,totalInstallments:a.totalInstallments,paidInstallments:0,remainingAmount:remaining,
      frequency:'monthly',firstDueDate:a.firstDueDate,nextDueDate:a.firstDueDate,
      status:remaining<=0?'completed':'active',notificationsEnabled:true});
     if(down>0)app.addFinanceTransaction({type:'expense',amount:down,accountId,categoryId,date:localDate(new Date()),
      relatedInstallmentId:created?.id,note:`${a.name} - مقدم قسط`});}}
   if(a.type==='delete_finance_recurring'){if(!(app.financeRecurring||[]).some((x:any)=>x.id===a.recurringId&&!isDeletedRecord(x)))throw new Error('المعاملة المتكررة دي مش موجودة دلوقتي — ما اتمسحتش');mustOk(app.deleteFinanceRecurring(a.recurringId));}
   if(a.type==='delete_finance_installment'){if(!(app.financeInstallments||[]).some((x:any)=>x.id===a.installmentId&&!isDeletedRecord(x)))throw new Error('القسط ده مش موجود دلوقتي — ما اتمسحش');mustOk(app.deleteFinanceInstallment(a.installmentId));}
   if(a.type==='delete_finance_transaction'){if(!(app.financeTransactions||[]).some((x:any)=>x.id===a.transactionId&&!isDeletedRecord(x)))throw new Error('المعاملة المالية دي مش موجودة دلوقتي — ما اتمسحتش');mustOk(app.deleteFinanceTransaction(a.transactionId));}
   if(a.type==='update_finance_account'){if(!(app.financeAccounts||[]).some((x:any)=>x.id===a.accountId&&!isDeletedRecord(x)&&!isDeletedRecord(x)))throw new Error('الحساب المالي ده مش موجود دلوقتي — ما اتعدلش');mustOk(app.updateFinanceAccount(a.accountId,{name:a.name}));}
   if(a.type==='delete_certificate'){if(!(app.certificates||[]).some((x:any)=>x.id===a.certificateId&&!isDeletedRecord(x)))throw new Error('الشهادة دي مش موجودة دلوقتي — ما اتمسحتش');mustOk(app.deleteCertificate(a.certificateId));}
   if(a.type==='update_school_note'){if(!(app.schoolNotes||[]).some((x:any)=>x.id===a.noteId&&!isDeletedRecord(x)))throw new Error('ملاحظة المدرسة دي مش موجودة دلوقتي — ما اتعدلتش');mustOk(app.updateSchoolNote(a.noteId,{text:a.text}));}
   if(a.type==='delete_school_note'){if(!(app.schoolNotes||[]).some((x:any)=>x.id===a.noteId&&!isDeletedRecord(x)))throw new Error('ملاحظة المدرسة دي مش موجودة دلوقتي — ما اتمسحتش');mustOk(app.deleteSchoolNote(a.noteId));}
   if(a.type==='mark_notification_read'){const n=(app.notifications||[]).find((x:any)=>x.id===a.notificationId);if(!n)throw new Error('الإشعار ده مش موجود دلوقتي — ما اتعلمش');if(n.read)throw new Error('الإشعار ده مقروء أصلًا — ما اتغيرش حاجة');mustOk(app.markNotificationRead(a.notificationId));}
   if(a.type==='clear_notifications'){if(!(app.notifications||[]).length)throw new Error('مفيش إشعارات أصلًا — ما اتمسحش حاجة');mustOk(app.clearAllNotifications());}
   if(a.type==='rebuild_notifications'){const r=await app.rebuildNotificationSchedules?.();
    notes.push(r?`اتجدولت تنبيهات ${r.count} حصة${r.nextScheduledTime?'، وأقرب تنبيه '+new Date(r.nextScheduledTime).toLocaleString('ar-EG',{weekday:'long',hour:'numeric',minute:'2-digit'}):''}`:'معرفتش أعيد جدولة التنبيهات');}
   if(a.type==='verify_backup'){const r=app.verifyBackupIntegrity?.();
    notes.push(r?(r.isValid?`البيانات سليمة: ${r.totalRecords} سجل (طلاب ${r.details?.studentsCount??0}، مجموعات ${r.details?.groupsCount??0}، حصص ${r.details?.lessonsCount??0}، دفعات ${r.details?.paymentsCount??0})`:`فيه مشاكل في البيانات: ${(r.messages||[]).slice(0,3).join('، ')||'راجع مركز النسخ الاحتياطي'}`):'معرفتش أتحقق من سلامة البيانات');}
   if(a.type==='start_lesson_timer'){const l=app.lessons.find((x:any)=>x.id===a.lessonId);if(!l)throw new Error('lesson gone');
    if(app.startActiveLessonTimer(l)===false)throw new Error('فيه مؤقت حصة تانية شغال أصلًا — انهيه الأول');}
   if(a.type==='lesson_timer'){if(!app.activeLessonSession)throw new Error('مفيش مؤقت حصة شغال دلوقتي');
    if(a.op==='pause')app.pauseActiveLessonTimer();else if(a.op==='resume')app.resumeActiveLessonTimer();
    else if(a.op==='end')app.endActiveLessonTimer();else app.cancelActiveLessonTimer();}
   if(a.type==='add_inspiration'){const msg=app.addInspirationMessage(a.text);if(!msg?.id)throw new Error('رسالة الإلهام ما اتسجلتش');}
   if(a.type==='set_auto_sync')app.setAutoSyncEnabled(a.enabled);
   if(a.type==='add_task'){const dueAt=a.dueDate?new Date(`${a.dueDate}T09:00:00`).getTime():undefined;
    const r=addBoodyTask(bgTasksRef.current,{text:a.text,kind:a.kind,...(dueAt?{dueAt}:{})});if(!saveBgTasks(r.tasks))throw new Error('مساحة التخزين مليانة، المهمة ما اتحفظتش على الجهاز');
    if(r.duplicate)notes.push('المهمة دي عندي أصلًا وبنتابعها');else undo={kind:'cancel_task',id:r.task.id};}
   if(a.type==='cancel_task'||a.type==='complete_task'){
    if(!bgTasksRef.current.some((t:any)=>t.id===a.taskId))throw new Error('المهمة دي مش موجودة دلوقتي');
    if(!saveBgTasks(a.type==='cancel_task'?cancelBoodyTask(bgTasksRef.current,a.taskId):completeBoodyTask(bgTasksRef.current,a.taskId)))
     throw new Error('مساحة التخزين مليانة، حالة المهمة ما اتحفظتش على الجهاز');}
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
     delete copy.isArchived;delete copy.deleted;delete copy.isDeleted;delete copy.deletedAt;delete copy.archivedAt;delete copy.archived;if(copy.status==='archived'||copy.status==='deleted')delete copy.status;delete copy.originDeviceId;delete copy.originRevision; // round-34 variant gone markersdelete copy.lastSyncedAt;
     copy.contentOrigin='teacher_created';copy.createdAt=new Date().toISOString();copy.updatedAt=stamp;copy.version=1;
     app.saveLernstudioSet(copy,{silent:true});undo={kind:'delete_set',id:copy.id};}}
   if(a.type==='create_homework'){const {label:_lh,type:_th,...payload}=a;
    const r=await teacherCmd('create_homework',{...payload,inApp:true});
    if(r.message)notes.push(sanitizeAssistantText(r.message));}
   if(a.type==='app_command')await executeParityAction(a,app,teacherCmd,notes,localDate(new Date()));
   if(a.type==='remember'||a.type==='forget'){const m=applyMemory(memoryRef.current,a.type,scrubMsgText(a.text));
    if(m===memoryRef.current)throw new Error(a.type==='remember'?'الذكرى دي موجودة أصلًا أو فاضية، ما ضفتش حاجة':'مش لاقي ذكرى زي دي في الذاكرة، ما مسحتش حاجة');
    if(!saveMemory(m))throw new Error('مساحة التخزين مليانة، الذاكرة ما اتحفظتش على الجهاز');dropCache();}
   if(['delete_student','archive_student'].includes(a.type)&&a.studentId)batchGone.add(a.studentId);
   if(['delete_group','archive_group'].includes(a.type)&&a.groupId)batchGone.add(a.groupId);
   if(['delete_lesson','cancel_lesson','complete_lesson'].includes(a.type)&&a.lessonId)batchGone.add(a.lessonId);
   if(['delete_set','archive_set'].includes(a.type)&&a.setId)batchGone.add(a.setId);
   if(a.type==='delete_todo'&&a.todoId)batchGone.add(a.todoId);
   if(a.type==='delete_certificate'&&a.certificateId)batchGone.add(a.certificateId);
   if(a.type==='delete_school_note'&&a.noteId)batchGone.add(a.noteId);
   if(a.type==='delete_finance_transaction'&&a.transactionId)batchGone.add(a.transactionId);
   if(a.type==='delete_finance_recurring'&&a.recurringId)batchGone.add(a.recurringId);
   if(a.type==='delete_finance_installment'&&a.installmentId)batchGone.add(a.installmentId);
   if(a.type==='app_command'&&['cascade_delete_group','delete_future_group_lessons'].includes(a.op)&&a.groupId)batchGone.add(a.groupId);
   if(a.type==='app_command'&&a.op==='bulk_delete_students')(a.studentIds||[]).forEach((id:string)=>batchGone.add(id));
   if(a.type==='record_payment'&&a.paymentId)batchPaid.set(a.paymentId,(batchPaid.get(a.paymentId)||0)+(a.amount||0));
   labels.push((a.label||a.type).split('\n')[0]);pushLog({at:Date.now(),label:(a.label||a.type).split('\n')[0],type:a.type,undo});}
  catch(e:any){notes.push('تعذر تنفيذ: '+((a.label||a.type).split('\n')[0])+(e?.message&&!/^(student|group|lesson) gone$|^modal$|^rejected$|^grain fetch failed$/.test(e.message)?' — '+sanitizeAssistantText(e.message):''));}
  }
  if(labels.length)playMood('wink');else playMood('dizzy');
  // Round-5: navigation held behind the danger card («اتأجل لحد ما
  // تأكد») was never executed after confirming — the card holds only
  // the danger subset, so the held open/navigate silently vanished.
  // Run it now, only when every card step succeeded; on failure say
  // it did not run instead of burying the failure behind a page open.
  const heldNav=!todoArg&&batchAt?batchAt.filter((a:any)=>['navigate','open_modal','open_student','open_group','open_lesson','open_dictation_practice'].includes(a.type)):[];
  if(heldNav.length&&labels.length<todo.length)notes.push('فتح الصفحة اللي كان متأجل ما اتنفذش عشان خطوة في الكارت فشلت');
  const summary=labels.length?`تمام، نفذت: ${labels.join('، ')}${notes.length?' — '+notes.join('، '):''}`:(notes.join('، ')||'معرفتش أنفذ.');
  // Navigation closes the chat — the summary must still be visible.
  if(todo.some((a:any)=>['navigate','open_modal','open_student','open_group','open_lesson'].includes(a.type)))
   try{app.triggerToast?.(summary.slice(0,180));}catch{}
  save([...(baseMsgs||msgsRef.current),{role:'assistant',text:summary}]);setBusyBoth(false);
  if(heldNav.length&&labels.length===todo.length)await execute(heldNav);};
 const undoLast=async()=>{if(busyRef.current)return;const e=log[0];if(!e?.undo){save([...msgsRef.current,{role:'assistant',text:'آخر تنفيذ مفيهوش تراجع مباشر — استخدم سلة المحذوفات لو كان حذف.'}]);return;}
  // Team17: undo used to claim «رجعت في» unconditionally — async
  // deletes were not awaited, silent no-ops (paid lesson, purged
  // trash item, stripped prev payload) still removed the log entry.
  // Now: busy-guarded (no double-tap), awaited, pre-checked, and the
  // entry survives a failed undo so it can be retried honestly.
  setBusyBoth(true);
  const fail=(msg:string)=>{setBusyBoth(false);save([...msgsRef.current,{role:'assistant',text:msg}]);};
  try{
   const mustOk=(v:any)=>{if(v===false)throw new Error('rejected');};
   const u=e.undo;
   if((u.kind==='restore_set'||u.kind==='restore_group_slots')&&!u.prev){
    const n=log.filter(x=>x!==e);setLog(n);try{localStorage.setItem(LOG,JSON.stringify(n))}catch{}
    fail(`التراجع المباشر عن «${e.label}» مش متاح دلوقتي (بيانات الاسترجاع مش محفوظة) — ما رجعتش في حاجة، عدّلها يدويًا لو محتاج.`);return;}
   if(u.kind==='delete_todo')mustOk(app.deleteTodo(u.id));
   else if(u.kind==='delete_set')mustOk(app.deleteLernstudioSet(u.id));
   else if(u.kind==='cancel_task'){if(!saveBgTasks(cancelBoodyTask(bgTasksRef.current,u.id)))throw new Error('مساحة التخزين مليانة، إلغاء المهمة ما اتحفظش');}
   else if(u.kind==='delete_lesson'){const blocker=boodyDeleteBlocker('lesson',(app.lessons||[]).find((l:any)=>l.id===u.id));
    if(blocker)throw new Error(blocker);mustOk(await app.deleteLesson(u.id));}
   else if(u.kind==='delete_student'){const blocker=boodyDeleteBlocker('student',(app.students||[]).find((x:any)=>x.id===u.id));
    if(blocker)throw new Error(blocker);mustOk(app.deleteStudent(u.id));}
   else if(u.kind==='delete_group'){const blocker=boodyDeleteBlocker('group',(app.groups||[]).find((x:any)=>x.id===u.id));
    if(blocker)throw new Error(blocker);mustOk(await app.deleteGroup(u.id));}
   else if(u.kind==='restore_lesson'||u.kind==='restore_student'||u.kind==='restore_group'||u.kind==='restore_set_item'){
    const itemType=u.kind==='restore_lesson'?'lesson':u.kind==='restore_student'?'student':u.kind==='restore_group'?'group':'set';
    const trash=app.recentlyDeleted||{};
    const bucket={student:trash.students,group:trash.groups,lesson:trash.lessons,set:trash.sets}[itemType]||[];
    if(!bucket.some((x:any)=>(x?.item?.id||x?.id)===u.id))
     throw new Error('العنصر ده مش في السلة دلوقتي (ممكن يكون اتحذف نهائيًا أو اتسترجع قبل كدة) — ما رجعتش في حاجة');
    mustOk(app.restoreItem(itemType,u.id));}
   else if(u.kind==='restore_set'&&u.prev){
    const cur=(app.lernstudioSets||[]).find((x:any)=>x.id===u.id);
    const post=(u as any).post;
    const freshOk=!post||(cur&&cur.title===post.title&&(cur.topic||'')===(post.topic||'')
      &&(cur.items||[]).length===post.count
      &&post.ids.every((id:string)=>(cur.items||[]).some((it:any)=>it.id===id))
      &&(!post.word||(()=>{const it=(cur.items||[]).find((x:any)=>x.id===post.word.id);
         return it&&it.german===post.word.german&&(post.word.arabic===undefined||it.arabic===post.word.arabic);})()));
    if(!cur||!freshOk){fail('المجموعة اتغيرت بعد تنفيذي، فالتراجع المباشر ممكن يمسح تعديلات أحدث — مش هرجعها، عدّلها يدويًا من مجموعات التعلم.');return;}
    mustOk(app.saveLernstudioSet(u.prev as any,{silent:true}));}
   else if(u.kind==='unarchive_student'){const st=(app.students||[]).find((x:any)=>x.id===u.id);
    if(!st||isDeletedRecord(st))throw new Error('الطالب ده مش موجود دلوقتي — ما رجعتش في حاجة');
    if(st.status!=='archived'&&st.archived!==true)throw new Error('الطالب ده مش مؤرشف أصلًا — ما رجعتش في حاجة');
    const formerId=st.archivedGroupId||st.groupId||'';const former=formerId&&(app.groups||[]).find((x:any)=>x.id===formerId&&!isDeletedRecord(x)&&x.status!=='archived'&&x.archived!==true);
    mustOk(app.updateStudent(u.id,{status:'active',archived:false,groupId:former?formerId:''}));
    void revokePortalAccessForArchivedStudent(u.id).then(()=>requestPortalRepublish());}
   else if(u.kind==='unarchive_group'){const g=(app.groups||[]).find((x:any)=>x.id===u.id);
    if(!g||isDeletedRecord(g))throw new Error('المجموعة دي مش موجودة دلوقتي — ما رجعتش في حاجة');
    if(g.status!=='archived'&&g.archived!==true)throw new Error('المجموعة دي مش مؤرشفة أصلًا — ما رجعتش في حاجة');
    mustOk(app.updateGroup(u.id,{status:'active',archived:false,archivedBatchAt:undefined}));
    const batch=selectGroupArchiveRestoreBatch(app.students||[],g);const batchNames=new Set<string>();
    for(const s of batch){const key=normalizeStudentNameForGuard(s.name);
     const collides=key&&(batchNames.has(key)||(app.students||[]).some((o:any)=>o.id!==s.id&&!isDeletedRecord(o)&&o.status!=='archived'&&o.archived!==true&&o.groupId===g.id&&normalizeStudentNameForGuard(o.name)===key));
     if(collides)continue;if(key)batchNames.add(key);
     if(app.updateStudent(s.id,{status:'active',archived:false,groupId:g.id,archivedGroupId:''}))void revokePortalAccessForArchivedStudent(s.id).then(()=>requestPortalRepublish());}}
   else if(u.kind==='restore_group_slots'&&u.prev){const g=(app.groups||[]).find((x:any)=>x.id===u.id);
    if(!g||isDeletedRecord(g))throw new Error('المجموعة دي مش موجودة دلوقتي — ما رجعتش في حاجة');
    mustOk(app.updateGroup(u.id,u.prev));app.refreshCalendarAndDashboard?.();}
   else throw new Error('نوع التراجع ده مش معروف في النسخة دي — ما رجعتش في حاجة');
  }catch(err:any){fail(`معرفتش أرجع في «${e.label}»${err?.message&&err.message!=='rejected'?' — '+sanitizeAssistantText(err.message):''}. التنفيذ لسه زي ما هو، وكارت التراجع لسه موجود لو عايز تجرب تاني.`);return;}
  const n=log.filter(x=>x!==e);setLog(n);try{localStorage.setItem(LOG,JSON.stringify(n))}catch{}
  setBusyBoth(false);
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
  <button onClick={()=>{playMood('tap');if(tapTimerRef.current)clearTimeout(tapTimerRef.current);tapTimerRef.current=setTimeout(()=>{setBriefOpen(true);setBriefKept(true);markBriefRead();setOpen(true);},260);}} aria-label={badgeCount>0?`بودي، ${badgeCount} تنبيه`:'بودي'} title="بودي"
    className="fixed z-[35] bottom-[calc(62px+env(safe-area-inset-bottom,0px))] w-[52px] h-[76px] md:bottom-6 md:w-16 md:h-16 bg-transparent border-0 shadow-none flex items-center justify-center [inset-inline-end:max(calc(4%_+_26px),calc(50%_-_218px))] md:[inset-inline-end:1.5rem]"
    style={{transform:'translate(var(--gluck-dock-edge-x,0px), var(--gluck-dock-top-offset,0px))'}}>
    <Character busy={busy} peek float mood={mood} nonce={moodNonce}/>
    <Character busy={busy} float mood={mood} nonce={moodNonce}/>
    {wakeOn&&<span aria-hidden="true" className="absolute top-3 -end-1 md:-top-0.5 w-3.5 h-3.5 rounded-full bg-red-500 border-2 border-surface animate-pulse"/>}
    {badgeCount>0&&<span className="boody-badge-pulse absolute top-3 -start-1 md:-top-0.5 min-w-5 h-5 px-1 rounded-full bg-primary text-[var(--primary-fg,#fff)] text-[11px] font-black flex items-center justify-center">{badgeCount>9?'9+':badgeCount}</span>}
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
     <div className="flex gap-1"><button onClick={()=>{const v=normalizeBoodySoul(soulDraft);let ok=true;try{localStorage.setItem(SOUL,v)}catch{ok=false}if(ok){setSoul(v);dropCache();}save([...msgsRef.current,{role:'assistant',text:ok?'تمام، حفظت ملف روحي الجديد وهشتغل بيه من دلوقتي.':'معرفتش أحفظ ملف الروح — مساحة التخزين مليانة، ولسه شغال بالروح القديمة.'}]);}} className="flex-1 min-h-11 rounded-xl bg-primary text-[var(--primary-fg,#fff)] text-sm font-bold">احفظ الروح</button><button onClick={()=>setSoulDraft(DEFAULT_BOODY_SOUL)} className="flex-1 min-h-11 rounded-xl border border-surface-border text-sm font-bold">رجع الافتراضي</button></div>
     <p className="text-xs font-black">ملف ذاكرة بودي ({memory.length})</p>
     {memory.length===0&&<p className="text-[12px] text-text-muted">لسه مفيش ذكريات — قولي «افتكر إن…» أو ضيف من هنا.</p>}
     {memory.map((m,i)=><div key={i} className="flex items-center gap-1 text-[13px]"><span className="flex-1 min-w-0">{scrubMsgText(m.text)}</span><button aria-label="امسح الذكرى" onClick={()=>{const n=memoryRef.current.filter((_,j)=>j!==i);if(saveMemory(n))dropCache();else save([...msgsRef.current,{role:'assistant',text:'معرفتش أمسح الذكرى من الجهاز — مساحة التخزين مليانة، وهي لسه موجودة.'}]);}} className="w-11 h-11 shrink-0 rounded-full border border-surface-border flex items-center justify-center"><X className="w-4 h-4"/></button></div>)}
     <p className="text-xs font-black">ذاكرة بودي الذكية — يفتكر بالمعنى مش بالكلمة</p>
     {sem.status==='ready'?<div className="flex items-center gap-1 text-[13px]"><span className="flex-1">شغالة على الجهاز ({SEMANTIC_MODELS.find(m=>m.id===sem.model)?.label||''})، من غير كوتا.{sem.error==='flag-not-saved'?' بس معرفتش أحفظ اختيار النموذج على الجهاز — لو قفلت البرنامج ممكن تحتاج تدوس تنزيل تاني (الملفات نفسها موجودة).':''}</span><button onClick={()=>{if(!semDeleteAsk){setSemDeleteAsk(true);return;}setSemDeleteAsk(false);void removeSemanticModel();}} className={`min-h-11 px-3 rounded-xl border text-sm font-bold shrink-0 ${semDeleteAsk?'border-red-500 text-red-500':'border-surface-border'}`}>{semDeleteAsk?'متأكد؟ امسح':'امسح النموذج'}</button></div>
     :sem.status==='downloading'?<div className="space-y-1"><p className="text-[13px]">بينزّل النموذج على التليفون… {Math.min(100,Math.max(0,Math.round(sem.progress)))}%</p><div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.max(0,Math.round(sem.progress)))} aria-label="تقدم تنزيل النموذج" className="h-2 rounded-full bg-background overflow-hidden"><div className="h-full bg-primary transition-all" style={{width:`${Math.min(100,Math.max(0,sem.progress))}%`}}/></div></div>
     :<><p className="text-[12px] text-text-muted">النموذج بيتنزّل مرة واحدة من جوه البرنامج ويتحفظ على التليفون، ومش بيزوّد حجم البرنامج. نزّله على الواي فاي.</p>{sem.status==='error'&&<p className="text-[12px] text-red-500">{sem.error==='model-cache-missing'?'ملفات النموذج اتمسحت من الجهاز (غالبًا عشان المساحة) فمش هنزّل حاجة لوحدي — دوس تنزيل على الواي فاي لما تحب.':'التنزيل مكملش — اتأكد من النت وحاول تاني.'}</p>}<div className="flex gap-1">{SEMANTIC_MODELS.map(m=><button key={m.id} onClick={()=>{void downloadSemanticModel(m.id);}} className="flex-1 min-w-0 min-h-11 px-2 rounded-xl bg-primary text-[var(--primary-fg,#fff)] text-sm font-bold leading-tight">نزّل {m.label} ({m.sizeMb} ميجا)</button>)}</div></>}
     <p className="text-xs font-black">عقل بودي التقيل — Groq</p><p className="text-[12px] text-text-muted">بودي بيفكر بـ Groq الأول عن طريق السيرفر، ولو الكوتا خلصت أو السيرفر مش جاهز يرجع Gemini لوحده. مفيش مفتاح على التليفون.</p>
     <div className="flex gap-1"><input value={memDraft} maxLength={BOODY_MEMORY_MAX_CHARS} onChange={e=>setMemDraft(e.target.value)} placeholder="ضيف ذكرى…" className="flex-1 min-w-0 h-11 rounded-xl bg-background border border-surface-border px-2 text-sm outline-none"/><button onClick={()=>{if(!memDraft.trim())return;const n=applyMemory(memoryRef.current,'remember',scrubMsgText(memDraft.trim()));if(n===memoryRef.current){save([...msgsRef.current,{role:'assistant',text:'الذكرى دي موجودة أصلًا في ذاكرتي.'}]);return;}if(!saveMemory(n)){save([...msgsRef.current,{role:'assistant',text:'معرفتش أحفظ الذكرى على الجهاز — مساحة التخزين مليانة.'}]);return;}dropCache();setMemDraft('');}} className="min-h-11 px-3 rounded-xl bg-primary text-[var(--primary-fg,#fff)] text-sm font-bold">ضيف</button></div>
    </div>}
    <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-3 py-2 space-y-2">
     {brief.length>0&&(briefDay!==snapshot.today||bgAlerts.length>0||transfers.length>0||briefKept)&&<div className="rounded-2xl bg-primary/10 px-2.5 py-1.5">
      <div className="flex items-center gap-1">
       <button onClick={()=>{const next=!briefOpen;setBriefOpen(next);if(next){setBriefKept(true);markBriefRead();}}} aria-expanded={briefOpen} className="flex-1 min-w-0 min-h-11 flex items-center gap-1 text-[13px] font-bold text-start"><Lightbulb className="w-4 h-4 shrink-0 text-primary"/><span className="truncate">ملخص النهاردة ({brief.length})</span><ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${briefOpen?'rotate-180':''}`}/></button>
       <button onClick={speakBriefingNow} aria-label="اسمع ملخص النهاردة" title="اسمع ملخص النهاردة بصوت بودي" className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-primary"><Volume2 className="w-4 h-4"/></button>
       <button onClick={()=>{setBriefKept(false);setBriefOpen(false);markBriefRead();setBgAlerts([]);}} aria-label="اخفي الملخص النهاردة" className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center"><X className="w-4 h-4"/></button>
      </div>
      {briefOpen&&<div className="space-y-1 pb-1">{brief.map((b,i)=><p key={i} className="text-[13px] flex gap-1"><Lightbulb className="w-4 h-4 shrink-0 text-primary"/>{b}</p>)}</div>}
     </div>}
     {log.length>0&&<div className="flex items-center gap-2 text-[11px] text-text-muted"><span>آخر تنفيذ: {log[0].label}</span>{log[0]?.undo&&<button onClick={undoLast} className="inline-flex min-h-11 px-2 items-center gap-1 text-primary font-bold"><Undo2 className="w-3.5 h-3.5"/>تراجع</button>}</div>}
     {msgs.length<3&&<div className="flex flex-wrap gap-1">{chips.map(c=><button key={c} onClick={()=>ask(c)} className="min-h-11 text-xs px-3 py-1 rounded-full bg-surface border border-surface-border">{c}</button>)}</div>}
     {msgs.map((m,i)=><div dir="auto" key={i} className={m.role==='user'?'flex justify-start':'flex justify-end'}><div className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm leading-7 break-words whitespace-pre-wrap [unicode-bidi:plaintext] ${m.role==='user'?'bg-primary text-[var(--primary-fg,#fff)]':'bg-surface border border-surface-border'}`}>{m.text}{m.draft&&<span className="block mt-2 rounded-xl bg-background border border-surface-border p-2"><b className="block text-xs mb-1">{m.draft.title}</b><span className="whitespace-pre-wrap text-[13px]">{m.draft.text}</span><button onClick={()=>navigator.clipboard?.writeText(m.draft.text)} className="mt-2 min-h-11 px-3 rounded-lg bg-primary text-[var(--primary-fg,#fff)] text-xs font-bold inline-flex items-center gap-1"><Copy className="w-3.5 h-3.5"/>انسخ المسودة</button></span>}{m.followUps?.map((f:string)=><button key={f} onClick={()=>ask(f)} className="flex min-h-11 items-center mt-1 text-xs text-primary underline text-start">{f}</button>)}</div></div>)}
     {busy&&<p className="text-sm text-text-muted animate-pulse">بيفكر…</p>}
     {transfers.length>0&&<div className="space-y-1">{summarizeDetectedTransfers(transfers,app.students||[]).map((l,i)=>{const t=transfers[i];return <div key={l.id} className="rounded-2xl border-2 border-primary p-3 bg-surface"><p className="text-sm">{l.text}</p><div className="flex gap-1 mt-2">{l.canConfirm&&<button disabled={busy} onClick={()=>confirmTransfer(t)} className="flex-1 min-h-11 rounded-xl bg-primary text-[var(--primary-fg,#fff)] font-bold flex items-center justify-center gap-1 disabled:opacity-50"><Check className="w-4 h-4"/>سجل الدفع</button>}<button disabled={busy} onClick={()=>dismissTransfer(t)} className="flex-1 min-h-11 rounded-xl border border-surface-border font-bold flex items-center justify-center gap-1 disabled:opacity-50"><X className="w-4 h-4"/>تجاهل</button></div>{!l.canConfirm&&<p className="text-[11px] text-text-muted mt-1">اختيار الطالب أو مراجعة الباقي من كارت كشف الدفع في المالية.</p>}</div>;})}</div>}
     {pendingSet&&<div className="rounded-2xl border-2 border-primary p-3 bg-surface"><p className="font-bold text-sm">أحفظ مجموعة «{pendingSet.title||'من الصور'}»؟</p><div className="flex gap-1 mt-2"><button disabled={busy} onClick={()=>{if(busyRef.current)return;setBusyBoth(true);app.saveLernstudioSet(pendingSet);setBusyBoth(false);save([...msgsRef.current,{role:'assistant',text:`تمام، حفظت مجموعة «${pendingSet.title||''}» في مجموعاتك.`}]);setPendingSet(null);}} className="flex-1 min-h-11 rounded-xl bg-primary text-[var(--primary-fg,#fff)] font-bold flex items-center justify-center gap-1"><Check className="w-4 h-4"/>احفظ</button><button onClick={()=>setPendingSet(null)} className="flex-1 min-h-11 rounded-xl border border-surface-border font-bold flex items-center justify-center gap-1"><X className="w-4 h-4"/>لأ</button></div></div>}
     {dueBgTasks.map(t=><div key={t.id} className="rounded-2xl border-2 border-primary p-3 bg-surface"><p className="font-bold text-sm break-words">{t.kind==='remind'?'تذكيرك جه':'جه ميعاد مهمة'}: {t.text}</p><div className="flex gap-1 mt-2">{t.kind!=='remind'&&<button disabled={busy} onClick={()=>{saveBgTasks(completeBoodyTask(bgTasksRef.current,t.id));ask(t.text);}} className="flex-1 min-h-11 rounded-xl bg-primary text-[var(--primary-fg,#fff)] font-bold flex items-center justify-center gap-1 disabled:opacity-50"><Check className="w-4 h-4"/>اشتغل عليها</button>}<button disabled={busy} onClick={()=>saveBgTasks(completeBoodyTask(bgTasksRef.current,t.id))} className="flex-1 min-h-11 rounded-xl border border-surface-border font-bold flex items-center justify-center gap-1 disabled:opacity-50"><X className="w-4 h-4"/>{t.kind==='remind'?'تمام':'خلاص، شيلها'}</button></div></div>)}
     {pending&&<div className="rounded-2xl border-2 border-red-500 p-3 bg-red-500/10"><p className="font-bold text-sm text-red-600 dark:text-red-400">⚠ كارت تأكيد — خطوات خطرة/فلوس/حذف، مش هتتنفذ غير بتأكيدك:</p>{pending.map((a:any,i:number)=><div key={i}><p className="text-sm whitespace-pre-wrap break-words">{i+1}. {a.label||a.type}</p>{portalNotes[i]&&<p className="text-xs text-text-muted whitespace-pre-wrap">{portalNotes[i]}</p>}</div>)}<div className="flex gap-1 mt-2"><button disabled={busy} onClick={()=>execute()} className="flex-1 min-h-11 rounded-xl bg-red-600 text-white font-bold flex items-center justify-center gap-1 disabled:opacity-50"><Check className="w-4 h-4"/>نفذ</button><button disabled={busy} onClick={()=>setPendingBoth(null)} className="flex-1 min-h-11 rounded-xl border border-surface-border font-bold flex items-center justify-center gap-1 disabled:opacity-50"><X className="w-4 h-4"/>لأ</button></div></div>}
    </div>
    {images.length>0&&<div className="shrink-0 flex gap-1 px-3 pt-3 pb-1 bg-surface overflow-x-auto">{images.map((im:any,i:number)=><span key={i} className="relative shrink-0"><img src={im.dataUrl} alt="" className="w-12 h-12 rounded-lg object-cover border border-surface-border"/><button onClick={()=>setImages(images.filter((_:any,j:number)=>j!==i))} aria-label="شيل الصورة" className="absolute -top-3 -start-3 w-11 h-11 flex items-center justify-center"><span className="w-6 h-6 rounded-full bg-primary text-[var(--primary-fg,#fff)] flex items-center justify-center shadow"><X className="w-3.5 h-3.5"/></span></button></span>)}</div>}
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
     <button onClick={toggleWake} aria-label={wakeOn?'اقفل الاستماع ليا بودي':'شغل الاستماع ليا بودي والبرنامج مفتوح'} aria-pressed={wakeOn} title={wakeOn?'بيسمع «يا بودي» دلوقتي — دوس تقفله':'اسمع «يا بودي» وأنا فاتح البرنامج (اختياري، بيستهلك كوتا صوت)'} className={`w-11 h-11 shrink-0 rounded-2xl border flex items-center justify-center ${wakeOn?'bg-red-500 text-white border-red-500 animate-pulse':'border-surface-border'}`}><Ear className="w-5 h-5"/></button>
     <button onClick={toggleRecord} disabled={(busy||transcribing)&&!recording} aria-label={recording?'وقف التسجيل وابعت':'اتكلم مع بودي'} aria-pressed={recording} title={recording?'بيسمعك — دوس تاني لما تخلص':'دوس واتكلم مصري، بودي هيفهم ويرد بصوت'} className={`w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center disabled:opacity-50 ${recording?'bg-red-500 text-white animate-pulse':'border border-surface-border'}`}>{recording?<Square className="w-5 h-5"/>:<Mic className="w-5 h-5"/>}</button>
     <button onClick={()=>ask(input)} disabled={busy} aria-label="إرسال" className="w-11 h-11 shrink-0 rounded-2xl bg-primary text-[var(--primary-fg,#fff)] flex items-center justify-center disabled:opacity-50"><Send className="w-5 h-5 -scale-x-100"/></button>
    </div>
   </div>
  </div>}
 </>;};
