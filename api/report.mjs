import {Receiver} from '@upstash/qstash';
import {uuid,reportText} from '../server/core.mjs';
import {rpc,db,json,configured,mailProvider} from '../server/services.mjs';
import {sendSmtpReport,safeSmtpRetry,sendBrevoReport} from '../server/mail.mjs';
export const config={api:{bodyParser:false}};
export default async function handler(req,res) {
  if (req.method!=='POST') return json(res,405,{error:'Method not allowed'});
  if (!configured()) return json(res,503,{error:'Not configured'});
  let raw='';
  for await (const chunk of req) {raw+=chunk;if(Buffer.byteLength(raw)>4096)return json(res,413,{error:'Too large'});}
  try {
    const receiver=new Receiver({currentSigningKey:process.env.QSTASH_CURRENT_SIGNING_KEY,nextSigningKey:process.env.QSTASH_NEXT_SIGNING_KEY});
    if (!await receiver.verify({signature:req.headers['upstash-signature']||'',body:raw,url:`${process.env.APP_URL.replace(/\/$/,'')}/api/report`})) throw new Error();
  } catch {return json(res,401,{error:'Invalid signature'});}
  try {
    const {batchId}=JSON.parse(raw);
    if (!uuid(batchId)) return json(res,400,{error:'Invalid batch'});
    const batch=await rpc('quiz_snapshot',{p_batch:batchId});
    if (batch.sent_at) return json(res,200,{sent:true});
    if(['smtp','brevo'].includes(mailProvider())){
      const provider=mailProvider();
      const claim=`${provider}:claimed:${batch.id}`;
      const claimed=await db(`quiz_batches?id=eq.${batch.id}&email_id=is.null&sent_at=is.null`,{method:'PATCH',body:{email_id:claim}});
      if(!claimed.length)return json(res,409,{error:'Delivery already claimed; check provider before retrying'});
      let emailId;
      try{emailId=await (provider==='brevo'?sendBrevoReport(batch):sendSmtpReport(batch));}
      catch(error){
        const retry=provider==='brevo'?error.safeToRetry===true:safeSmtpRetry(error);
        if(retry)await db(`quiz_batches?id=eq.${batch.id}&email_id=eq.${encodeURIComponent(claim)}`,{method:'PATCH',body:{email_id:null}});
        console.error('Report delivery failed',{provider,code:error.code||'unknown',safeToRetry:retry});
        return json(res,503,{error:'Delivery failed; retry or review required'});
      }
      await db(`quiz_batches?id=eq.${batch.id}`,{method:'PATCH',body:{sent_at:new Date().toISOString(),email_id:emailId}});
      return json(res,200,{sent:true});
    }
    // Resend retains idempotency keys for 24 hours. Never retry beyond this window automatically.
    if (Date.now()-new Date(batch.snapshot_at).getTime()>23*60*60*1000) return json(res,409,{error:'Manual delivery review required'});
    const response=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(15000),headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':`quiz-report/${batch.id}`},body:JSON.stringify({from:process.env.REPORT_FROM,to:[process.env.REPORT_TO],subject:`Маршрут памяти — класс ${batch.class_name}`,text:reportText(batch.snapshot)})});
    if (!response.ok) throw new Error('Email failed');
    const email=await response.json();
    await db(`quiz_batches?id=eq.${batch.id}`,{method:'PATCH',body:{sent_at:new Date().toISOString(),email_id:email.id}});
    return json(res,200,{sent:true});
  } catch {return json(res,503,{error:'Report not sent; retry required'});}
}
