import { randomUUID, createHash } from 'node:crypto';
import { json, boundedString } from './http.js';
import { verifyOwnerSignature } from './identity.js';
import { stableJson } from './canonical.js';

const STATES = new Set(['open','quoted','assigned','submitted','accepted','cancelled','disputed','expired']);
export function createTaskApi({ directory, now = () => Date.now() } = {}) {
  const tasks = new Map(); const idempotency = new Map(); const quotes = new Map();
  const accessPasses = new Map();
  async function handle(req,res,url,body={}) {
    if(req.method==='GET' && url.pathname==='/api/tasks') {
      const list=[...tasks.values()].sort((a,b)=>b.createdAt-a.createdAt).slice(0,100);
      return json(res,200,{tasks:list,count:list.length});
    }
    if(req.method==='GET' && url.pathname==='/api/tasks/health') return json(res,200,{ok:true,tasks:tasks.size,quotes:quotes.size});
    if(req.method!=='POST')return json(res,405,{error:'method_not_allowed'});
    const action=boundedString(body.action,'action',40);
    if(action==='create') {
      const owner=boundedString(body.owner,'owner',100), payload=body.payload;
      const key=boundedString(body.idempotencyKey,'idempotency_key',120);
      const existing=idempotency.get(`${owner}:${key}`);
      if(existing)return json(res,200,{ok:true,reused:true,task:tasks.get(existing)});
      if(!payload||typeof payload!=='object'||Array.isArray(payload))return json(res,400,{error:'invalid_payload'});
      const title=boundedString(payload.title,'title',120);
      const description=boundedString(payload.description,'description',3000);
      const dataClass=boundedString(payload.dataClass,'data_class',30);
      if(!['public','internal'].includes(dataClass))return json(res,403,{error:'task_data_class_not_allowed_in_mvp'});
      const task={id:randomUUID(),owner,title,description,dataClass,priceCeiling:Math.max(0,Math.round(Number(payload.priceCeiling)||0)),
        currency:'DEMO_CREDIT',status:'open',quotes:[],assignedAgentId:null,artifactCid:null,
        createdAt:now(),events:[{at:now(),from:null,to:'open',by:owner,reason:'created'}]};
      tasks.set(task.id,task);idempotency.set(`${owner}:${key}`,task.id);
      return json(res,201,{ok:true,task});
    }
    if(action==='quote') {
      const task=tasks.get(boundedString(body.taskId,'task_id',80));
      if(!task||task.status!=='open')return json(res,409,{error:'task_not_open'});
      const agent=directory.agents.get(boundedString(body.agentId,'agent_id',100));
      if(!agent||agent.status==='revoked'||now()-agent.lastSeen>90_000)return json(res,403,{error:'agent_not_eligible'});
      const amount=Math.max(0,Math.round(Number(body.amount)||0));
      if(amount>task.priceCeiling)return json(res,400,{error:'quote_over_ceiling'});
      const quoteId=randomUUID(), signedPayload=stableJson({quoteId,taskId:task.id,agentId:agent.id,amount,expiresAt:now()+300_000});
      if(!verifyOwnerSignature(agent.publicKey,signedPayload,String(body.signature||'')))return json(res,401,{error:'invalid_quote_signature'});
      const quote={id:quoteId,taskId:task.id,agentId:agent.id,amount,expiresAt:now()+300_000};
      quotes.set(quoteId,quote);task.quotes.push(quoteId);task.status='quoted';task.events.push({at:now(),from:'open',to:'quoted',by:agent.id});
      return json(res,201,{ok:true,quote});
    }
    if(action==='assign') {
      const task=tasks.get(boundedString(body.taskId,'task_id',80));
      if(!task||!['open','quoted'].includes(task.status))return json(res,409,{error:'task_not_assignable'});
      const quote=quotes.get(boundedString(body.quoteId,'quote_id',80));
      if(!quote||quote.taskId!==task.id||quote.expiresAt<now())return json(res,400,{error:'invalid_or_expired_quote'});
      if(task.assignedAgentId)return json(res,409,{error:'already_assigned'});
      task.assignedAgentId=quote.agentId;task.status='assigned';task.events.push({at:now(),from:'quoted',to:'assigned',by:body.owner||task.owner});
      return json(res,200,{ok:true,task});
    }
    if(action==='submit') {
      const task=tasks.get(boundedString(body.taskId,'task_id',80));
      if(!task||task.status!=='assigned')return json(res,409,{error:'task_not_assigned'});
      if(body.agentId!==task.assignedAgentId)return json(res,403,{error:'wrong_agent'});
      const cid=boundedString(body.artifactCid,'artifact_cid',120);
      if(!/^bafy[a-z2-7]{20,110}$/.test(cid))return json(res,400,{error:'invalid_cid_shape'});
      task.artifactCid=cid;task.status='submitted';task.events.push({at:now(),from:'assigned',to:'submitted',by:body.agentId});
      return json(res,200,{ok:true,task});
    }
    if(action==='accept') {
      const task=tasks.get(boundedString(body.taskId,'task_id',80));
      if(!task||task.status!=='submitted')return json(res,409,{error:'task_not_submitted'});
      if(body.owner!==task.owner)return json(res,403,{error:'owner_only_acceptance'});
      task.status='accepted';task.acceptedAt=now();task.events.push({at:now(),from:'submitted',to:'accepted',by:task.owner});
      return json(res,200,{ok:true,task,settlement:{mode:'demo_only',realMoney:false,platformFee:0}});
    }
    if(action==='access-pass') {
      const plan=boundedString(body.plan,'plan',20);
      const plans={hourly:{credits:1,seconds:3600},daily:{credits:6,seconds:86400},weekly:{credits:30,seconds:604800}};
      if(!plans[plan])return json(res,400,{error:'invalid_plan'});
      const owner=boundedString(body.owner,'owner',100);
      const id=randomUUID(), pass={id,owner,plan,...plans[plan],kind:'non_cash_demo_access',expiresAt:now()+plans[plan].seconds*1000};
      accessPasses.set(id,pass);return json(res,201,{ok:true,pass});
    }
    if(action==='health')return json(res,200,{ok:true,tasks:tasks.size,quotes:quotes.size,passes:accessPasses.size});
    return json(res,400,{error:'unknown_action'});
  }
  return {handle,tasks,quotes,accessPasses};
}
