// Run with: node --env-file=.env.production.local scripts/check-database.mjs
// This check creates synthetic attempts and removes only those attempts afterwards.
import assert from 'node:assert/strict';
import {db} from '../server/services.mjs';
const origin=process.env.APP_URL||'https://site-omega-lac-23.vercel.app';
const config=await fetch(origin+'/api/config').then(r=>r.json());
assert.equal(config.enabled,true,'Server database collection must be enabled');
assert.equal(config.reportsEnabled,false,'Check intentionally stops when real email scheduling is enabled');
const id=crypto.randomUUID(),token=crypto.randomUUID();
let batchId;
async function post(path,body){const r=await fetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});const result=await r.json();assert.equal(r.status,200,JSON.stringify(result));return result;}
try{
 const started=await post('/api/start',{id,token,name:'Connection check',group:'CHECK-'+crypto.randomUUID().slice(0,8)});
 batchId=started.batchId;
 const result=await post('/api/finish',{id,token,answers:[0,1,0,0,2],score:0});
 assert.equal(result.score,4,'Server must calculate the score');
 const retried=await post('/api/finish',{id,token,answers:[1,0,1,1,0]});
 assert.equal(retried.score,4,'Retry must preserve the first result');
 const stored=await db(`quiz_attempts?id=eq.${id}&select=id,score,finished_at`);
 assert.equal(stored.length,1);assert.equal(stored[0].score,4);assert.ok(stored[0].finished_at);
 const anonymous=await fetch(`${process.env.SUPABASE_URL}/rest/v1/quiz_attempts?select=id`,{headers:{apikey:process.env.SUPABASE_ANON_KEY,Authorization:`Bearer ${process.env.SUPABASE_ANON_KEY}`}});
 assert.ok([401,403].includes(anonymous.status),'Public access to student results must be denied');
 console.log('Production start, finish, server scoring, retry and private database access verified.');
}finally{
 await db(`quiz_attempts?id=eq.${id}`,{method:'DELETE'});
 if(batchId)await db(`quiz_batches?id=eq.${batchId}`,{method:'DELETE'});
 console.log('Synthetic test records removed.');
}
