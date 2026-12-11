import {createHash} from 'node:crypto';
import {normalizeClass,uuid} from '../server/core.mjs';
import {rpc,enqueue,json,postOnly,configured} from '../server/services.mjs';
export default async function handler(req,res) {
  if (!postOnly(req,res)) return;
  let input;
  try {
    input=typeof req.body==='string'?JSON.parse(req.body):req.body;
    if (!uuid(input?.id) || !uuid(input?.token) || typeof input.name!=='string' || !input.name.trim() || input.name.trim().length>80) throw new Error('Укажи имя (до 80 символов).');
    input.group=normalizeClass(input.group);
  } catch(e) {return json(res,400,{error:e.message});}
  try {
    const batch=await rpc('quiz_start',{p_id:input.id,p_token_hash:createHash('sha256').update(input.token).digest('hex'),p_name:input.name.trim(),p_class:input.group});
    const reportsEnabled=configured();
    if(reportsEnabled)await enqueue(batch);
    return json(res,200,{batchId:batch.id,dueAt:reportsEnabled?batch.due_at:undefined,reportsEnabled});
  } catch {return json(res,503,{error:'Не удалось зарегистрировать начало теста. Попробуй ещё раз.'});}
}
