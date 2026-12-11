export const answerKey = [0, 1, 0, 0];
export const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export function normalizeClass(value) {
  if (typeof value !== 'string') throw new Error('Укажи класс.');
  const result = value.normalize('NFKC').trim().toUpperCase().replace(/\s+/g, '').replace(/[ABCEHKMOPTXY]/g, c => ({A:'А',B:'В',C:'С',E:'Е',H:'Н',K:'К',M:'М',O:'О',P:'Р',T:'Т',X:'Х',Y:'У'}[c]));
  if (!/^[\p{L}\p{N}-]{1,30}$/u.test(result)) throw new Error('Укажи класс, например 6 А.');
  return result;
}
export function validateAnswers(answers) {
  if (!Array.isArray(answers) || answers.length !== 5 || !answers.slice(0,4).every(v => Number.isInteger(v) && v >= 0 && v < 2)) throw new Error('Ответь на все пять вопросов.');
  const reflection=answers[4];
  // Keep accepting numeric reflections from already-open older clients.
  if (!(typeof reflection==='string' && reflection.trim().length>0 && reflection.length<=3000) && !(Number.isInteger(reflection)&&reflection>=0&&reflection<3)) throw new Error('Напиши ответ на пятый вопрос (до 3000 символов).');
  return answerKey.reduce((n, correct, i) => n + (answers[i] === correct ? 1 : 0), 0);
}
export function reportText(snapshot) {
  const completed = snapshot.attempts.filter(a => a.finished_at && new Date(a.finished_at) <= new Date(snapshot.due_at));
  const average = completed.length ? (completed.reduce((n,a)=>n+a.score,0)/completed.length).toFixed(2) : 'нет завершённых работ';
  const format = date => new Date(date).toLocaleString('ru-RU', {timeZone:'Europe/Moscow'});
  const roles=['Хранитель и соавтор города','Исследователь-проектировщик','Начинающий путешественник'];
  const letter=index=>['А','Б'][index];
  const finishedIds=new Set(completed.map(a=>a.id));
  const students=snapshot.attempts.flatMap((a,index)=>{
    const heading=`${index+1}. ${a.name} · класс ${snapshot.class_name}`;
    if(!finishedIds.has(a.id))return [heading,'Статус: не завершил к моменту среза.',''];
    return [heading,`Результат: ${a.score} из 4 (${Math.round(a.score/4*100)}%)`,
      ...answerKey.map((correct,i)=>`Вопрос ${i+1}: ${a.answers[i]===correct?'верно':'неверно'} — выбран ${letter(a.answers[i])}${a.answers[i]===correct?'':`; правильный ответ ${letter(correct)}`}`),
      `Самооценка: ${typeof a.answers[4]==='string'?a.answers[4]:roles[a.answers[4]]}`,`Завершено: ${format(a.finished_at)} (Москва)`,''];
  });
  return [`Маршрут памяти — класс ${snapshot.class_name}`, `Начало: ${format(snapshot.started_at)} (Москва)`, `Срез результатов: ${format(snapshot.due_at)} (Москва)`, `Начали: ${snapshot.attempts.length}`, `Завершили за 10 минут: ${completed.length}`, `Не завершили к моменту среза: ${snapshot.attempts.length-completed.length}`, `Средний балл: ${average}${completed.length ? ' из 4' : ''}`, '', 'Ошибки по вопросам (среди завершённых работ):', ...answerKey.map((key,i)=>`${i+1}. Ошиблись: ${completed.filter(a=>a.answers[i]!==key).length} из ${completed.length}`), '', 'Самооценка:', ...roles.map((role,i)=>`${role}: ${completed.filter(a=>a.answers[4]===i).length}`), '', 'Результаты учеников:', ...students, 'Ответы после времени среза сохраняются в базе, но не изменяют этот отчёт.'].join('\n');
}
