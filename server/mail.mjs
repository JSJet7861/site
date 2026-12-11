import nodemailer from 'nodemailer';
import {reportText} from './core.mjs';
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
