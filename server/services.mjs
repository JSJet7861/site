export const required = ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','QSTASH_TOKEN','QSTASH_CURRENT_SIGNING_KEY','QSTASH_NEXT_SIGNING_KEY','REPORT_TO','APP_URL'];
export const mailProvider = () => process.env.MAIL_PROVIDER || 'resend';
export const configured = () => {
 const ready=required.every(key=>Boolean(process.env[key]));
 const provider=mailProvider();
 if(provider==='brevo')return ready&&Boolean(process.env.BREVO_API_KEY&&process.env.REPORT_FROM);
 if(provider==='smtp')return ready&&Boolean(process.env.SMTP_USER&&process.env.SMTP_PASSWORD);
 return provider==='resend'&&ready&&Boolean(process.env.RESEND_API_KEY&&process.env.REPORT_FROM);
};
export const databaseConfigured = () => ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','APP_URL'].every(key=>Boolean(process.env[key]));
export async function db(path, {method='GET', body}={}) {
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {method, signal:AbortSignal.timeout(15000), headers:{apikey:process.env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});
  if (!r.ok) throw new Error('Database request failed');
  return r.status === 204 ? null : r.json();
}
export const rpc = (name, body) => db(`rpc/${name}`,{method:'POST',body});
export async function enqueue(batch) {
  if (batch.queued_at) return;
  const url = `${process.env.APP_URL.replace(/\/$/,'')}/api/report`;
  const result = await fetch(`${process.env.QSTASH_URL || 'https://qstash.upstash.io'}/v2/publish/${url}`,{method:'POST',signal:AbortSignal.timeout(15000),headers:{Authorization:`Bearer ${process.env.QSTASH_TOKEN}`,'Content-Type':'application/json','Upstash-Not-Before':String(Math.ceil(new Date(batch.due_at).getTime()/1000)),'Upstash-Deduplication-Id':batch.id,'Upstash-Retries':'5'},body:JSON.stringify({batchId:batch.id})});
  if (!result.ok) throw new Error('Queue request failed');
  await db(`quiz_batches?id=eq.${batch.id}`,{method:'PATCH',body:{queued_at:new Date().toISOString()}});
}
export function json(res,status,body) {res.setHeader('Cache-Control','no-store');return res.status(status).json(body);}
export function postOnly(req,res) {
  if (req.method !== 'POST') {res.setHeader('Allow','POST');json(res,405,{error:'Метод не поддерживается.'});return false;}
  if (!databaseConfigured()) {json(res,503,{error:'Сбор результатов пока не подключён.'});return false;}
  if (req.headers.origin && new URL(req.headers.origin).origin !== new URL(process.env.APP_URL).origin) {json(res,403,{error:'Запрос отклонён.'});return false;}
  return true;
}
