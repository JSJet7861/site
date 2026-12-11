// Sends one synthetic report to the configured teacher, using an accelerated test window.
// No SMTP password is loaded locally. Actual sending happens inside Vercel.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {rpc,db} from '../server/services.mjs';
import {normalizeClass,reportText} from '../server/core.mjs';
const origin='https://site-omega-lac-23.vercel.app';
process.env.APP_URL=origin;
const config=await fetch(origin+'/api/config').then(r=>r.json());
assert.equal(config.reportsEnabled,true,'Report delivery must be configured');
const students=[
 {id:crypto.randomUUID(),token:crypto.randomUUID(),name:'Тестовый ученик — все верно',answers:[0,1,0,0,'Теперь я внимательнее смотрю на свой город.\nХочу беречь его памятники.'],score:4},
 {id:crypto.randomUUID(),token:crypto.randomUUID(),name:'Тестовый ученик — одна ошибка',answers:[0,0,0,0,'Я сделал первые открытия и хочу узнать больше об истории Новгорода.'],score:3},
 {id:crypto.randomUUID(),token:crypto.randomUUID(),name:'Тестовый ученик — не завершил'}
];
const group=normalizeClass('ТЕСТПОЧТЫ-'+crypto.randomUUID().slice(0,8));
async function post(path,body){const r=await fetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});const result=await r.json();assert.equal(r.status,200,JSON.stringify(result));return result;}
let batch;
try{
 const first=students[0];
 batch=await rpc('quiz_start',{p_id:first.id,p_token_hash:createHash('sha256').update(first.token).digest('hex'),p_name:first.name,p_class:group});
 assert.equal(Date.parse(batch.due_at)-Date.parse(batch.started_at),600000,'Real class window must be ten minutes');
 await db(`quiz_batches?id=eq.${batch.id}`,{method:'PATCH',body:{due_at:new Date(Date.now()+35000).toISOString()}});
 for(const student of students){
  const started=await post('/api/start',{id:student.id,token:student.token,name:student.name,group});
  assert.equal(started.batchId,batch.id,'All students must share one class report');
  if(student.answers){const finished=await post('/api/finish',{id:student.id,token:student.token,answers:student.answers,score:99});assert.equal(finished.score,student.score,'Server must ignore supplied score');}
 }
 const repeated=await post('/api/finish',{id:first.id,token:first.token,answers:[1,0,1,1,2]});
 assert.equal(repeated.score,4,'Retry must not overwrite submitted answers');
 console.log('Public start/finish API verified: scores 4/4 and 3/4, one unfinished attempt, retries preserve results.');
 console.log('Production ten-minute window verified. Synthetic class window shortened to 35 seconds.');
 for(let i=0;i<24;i++){
  await new Promise(resolve=>setTimeout(resolve,5000));
  const [stored]=await db(`quiz_batches?id=eq.${batch.id}&select=id,sent_at,email_id`);
  if(stored?.sent_at){
   console.log('Vercel confirmed SMTP acceptance and saved delivery timestamp.');
   const [report]=await db(`quiz_batches?id=eq.${batch.id}&select=snapshot`);
   const text=reportText(report.snapshot);
   assert.equal(report.snapshot.attempts.length,3);
   assert.match(text,/Результат: 4 из 4 \(100%\)/);
   assert.match(text,/Результат: 3 из 4 \(75%\)/);
   assert.match(text,/Вопрос 2: неверно — выбран А; правильный ответ Б/);
   for(const student of students.filter(s=>s.answers))assert.ok(text.includes('Самооценка: '+student.answers[4]));
   assert.match(text,/Статус: не завершил к моменту среза/);
   console.log('Individual report details verified for both completed students and the unfinished attempt.');
   for(const student of students)await db(`quiz_attempts?id=eq.${student.id}`,{method:'DELETE'});
   await db(`quiz_batches?id=eq.${batch.id}`,{method:'DELETE'});
   console.log('Synthetic student records removed.');
   process.exit(0);
  }
 }
 console.log('Delivery not confirmed. Retaining synthetic batch for diagnosis:',batch.id);
 process.exitCode=1;
}catch(error){console.error('Delivery check failed:',error.code||error.message);if(batch)console.log('Synthetic batch for diagnosis:',batch.id);process.exitCode=1;}
