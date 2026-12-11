import nodemailer from 'nodemailer';
import {reportText} from './core.mjs';
export async function sendBrevoReport(batch,request=fetch){
 const response=await request('https://api.brevo.com/v3/smtp/email',{
  method:'POST',signal:AbortSignal.timeout(15000),
  headers:{'api-key':process.env.BREVO_API_KEY,'Content-Type':'application/json',Accept:'application/json'},
  body:JSON.stringify({sender:{name:'Маршрут памяти',email:process.env.REPORT_FROM},to:[{email:process.env.REPORT_TO}],subject:`Маршрут памяти — класс ${batch.class_name}`,textContent:reportText(batch.snapshot),headers:{idempotencyKey:batch.id}})
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok||!result.messageId){
  const error=Error('Brevo did not confirm delivery acceptance');
  error.code=result.code||`HTTP_${response.status}`;
  // An explicit rejection can be retried. Timeouts, server errors and duplicate keys need review.
  error.safeToRetry=response.status>=400&&response.status<500&&response.status!==408&&result.code!=='duplicate_parameter';
  throw error;
 }
 return result.messageId;
}
export function smtpOptions(){
 const port=Number(process.env.SMTP_PORT||465);
 return {host:process.env.SMTP_HOST||'smtp.yandex.ru',port,secure:port===465,requireTLS:port!==465,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASSWORD},connectionTimeout:15000,greetingTimeout:15000,socketTimeout:20000,disableFileAccess:true,disableUrlAccess:true};
}
// An SMTP timeout after DATA may mean the server accepted the message. Do not retry blindly.
export function safeSmtpRetry(error){return ['EAUTH','EDNS','ECONNECTION','ETLS','EENVELOPE'].includes(error?.code)||error?.command==='CONN'||(error?.command==='DATA'&&Number(error.responseCode)>=400);}
export async function sendSmtpReport(batch,createTransport=nodemailer.createTransport){
 const transport=createTransport(smtpOptions());
 try{
  const info=await transport.sendMail({from:process.env.REPORT_FROM||process.env.SMTP_USER,to:process.env.REPORT_TO,subject:`Маршрут памяти — класс ${batch.class_name}`,text:reportText(batch.snapshot),messageId:`<quiz-report-${batch.id}@${process.env.SMTP_USER.split('@')[1]}>`});
  if(!info.accepted?.length){const error=Error('No accepted recipients');error.code='EENVELOPE';throw error;}
  return info.messageId;
 }finally{transport.close();}
}
