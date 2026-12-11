import test from 'node:test';
import assert from 'node:assert/strict';
import {sendBrevoReport} from '../server/mail.mjs';
const batch={id:'97f614d7-ff2d-49d5-ad1c-51f1319a27cf',class_name:'6А',snapshot:{class_name:'6А',started_at:'2026-12-11T09:00:00Z',due_at:'2026-12-11T09:10:00Z',attempts:[]}};
test('Brevo accepts a stable report key and sends only to the configured teacher',async()=>{
 const old={BREVO_API_KEY:process.env.BREVO_API_KEY,REPORT_FROM:process.env.REPORT_FROM,REPORT_TO:process.env.REPORT_TO};
 Object.assign(process.env,{BREVO_API_KEY:'test-secret',REPORT_FROM:'teacher@yandex.ru',REPORT_TO:'teacher@yandex.ru'});
 try{
 const messageId=await sendBrevoReport(batch,async(url,options)=>{
  assert.equal(url,'https://api.brevo.com/v3/smtp/email');assert.equal(options.headers['api-key'],'test-secret');
  const body=JSON.parse(options.body);assert.deepEqual(body.to,[{email:'teacher@yandex.ru'}]);assert.equal(body.sender.email,'teacher@yandex.ru');assert.equal(body.headers.idempotencyKey,batch.id);assert.match(body.textContent,/Начали: 0/);assert.doesNotMatch(body.textContent,/test-secret/);
  return new Response(JSON.stringify({messageId:'provider-id'}),{status:201});
 });assert.equal(messageId,'provider-id');
 }finally{for(const key of Object.keys(old)){if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}}
});
test('Brevo rejection is retryable; ambiguous acceptance remains blocked',async()=>{
 await assert.rejects(sendBrevoReport(batch,async()=>new Response(JSON.stringify({code:'unauthorized'}),{status:401})),e=>e.safeToRetry===true);
 await assert.rejects(sendBrevoReport(batch,async()=>new Response(JSON.stringify({code:'duplicate_parameter'}),{status:400})),e=>e.safeToRetry===false);
 await assert.rejects(sendBrevoReport(batch,async()=>new Response('{}',{status:502})),e=>e.safeToRetry===false);
 await assert.rejects(sendBrevoReport(batch,async()=>new Response('{}',{status:201})),e=>e.safeToRetry===false);
});
