import assert from 'node:assert';
import {buildAssistantSnapshot,parseAssistantReply,proactiveBriefing} from '../utils/aiAssistant';
const s=buildAssistantSnapshot({students:[{id:'s1',name:'جودي',groupId:'g1'}],groups:[{id:'g1',name:'Judy'}],lessons:[{id:'l1',groupName:'Judy',date:'2099-01-01',time:'22:00',status:'scheduled'}],payments:[{id:'p1',studentName:'جودي',amountDue:200,amountPaid:0,status:'pending'}],todos:[{text:'x'}]},new Date('2099-01-01T10:00:00Z'));
assert.equal(s.counts.students,1);assert.ok(proactiveBriefing(s).length>=2);
assert.equal(parseAssistantReply('{"reply":"تمام","action":{"type":"cancel_lesson","lessonId":"fake","label":"x"}}',s).action,null);
assert.equal(parseAssistantReply('{"reply":"تمام","action":{"type":"cancel_lesson","lessonId":"l1","label":"إلغاء"}}',s).action?.type,'cancel_lesson');
console.log('aiAssistant ok');
