import {createHash} from 'node:crypto';
import {uuid,validateAnswers} from '../server/core.mjs';
import {rpc,json,postOnly} from '../server/services.mjs';
export default async function handler(req,res) {
  if (!postOnly(req,res)) return;
  let input,score;
  try {
    input=typeof req.body==='string'?JSON.parse(req.body):req.body;
    if (!uuid(input?.id)||!uuid(input?.token)) throw new Error('Начни тест заново, чтобы зарегистрировать результат.');
    score=validateAnswers(input.answers);
  } catch(e) {return json(res,400,{error:e.message});}
  try {
    const result=await rpc('quiz_finish',{p_id:input.id,p_token_hash:createHash('sha256').update(input.token).digest('hex'),p_answers:input.answers,p_score:score});
    return json(res,200,result);
  } catch {return json(res,503,{error:'Не удалось сохранить результат. Проверь соединение и повтори отправку.'});}
}
