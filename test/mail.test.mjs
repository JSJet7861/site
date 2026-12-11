import test from 'node:test';
import assert from 'node:assert/strict';
import {sendSmtpReport,safeSmtpRetry,smtpOptions} from '../server/mail.mjs';
import {configured} from '../server/services.mjs';
test('SMTP sends a report to the configured teacher and always closes transport',async()=>{
 const keys=['SMTP_USER','SMTP_PASSWORD','REPORT_TO','REPORT_FROM'];const old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 Object.assign(process.env,{SMTP_USER:'teacher@yandex.ru',SMTP_PASSWORD:'test-only-password',REPORT_TO:'teacher@yandex.ru'});delete process.env.REPORT_FROM;
 try{
  let closed=false,payload;
  const batch={id:'test-batch',class_name:'6А',snapshot:{class_name:'6А',started_at:'2026-12-11T09:00:00Z',due_at:'2026-12-11T09:10:00Z',attempts:[]}};
  const id=await sendSmtpReport(batch,options=>{assert.equal(options.secure,true);assert.equal(options.port,465);assert.equal(options.auth.pass,'test-only-password');return {sendMail:async message=>{payload=message;return {accepted:['teacher@yandex.ru'],messageId:message.messageId};},close:()=>{closed=true;}};});
  assert.equal(closed,true);assert.equal(payload.from,'teacher@yandex.ru');assert.equal(payload.to,'teacher@yandex.ru');assert.match(payload.text,/Начали: 0/);assert.doesNotMatch(payload.text,/test-only-password/);assert.equal(id,'<quiz-report-test-batch@yandex.ru>');
  closed=false;
  await assert.rejects(sendSmtpReport(batch,()=>({sendMail:async()=>{throw Error('Connection interrupted');},close:()=>{closed=true;}})));
  assert.equal(closed,true);
 }finally{for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}}
});
test('ambiguous SMTP failures are never retried automatically',()=>{
 assert.equal(safeSmtpRetry({code:'EAUTH'}),true);
 assert.equal(safeSmtpRetry({code:'ETIMEDOUT',command:'CONN'}),true);
 assert.equal(safeSmtpRetry({code:'ETIMEDOUT',command:'DATA'}),false);
 assert.equal(safeSmtpRetry({command:'DATA',responseCode:451}),true);
 assert.equal(safeSmtpRetry({}),false);
 assert.equal(smtpOptions().disableFileAccess,true);
});
test('email configuration cannot enable reporting without credentials',()=>{assert.equal(configured(),false);});
