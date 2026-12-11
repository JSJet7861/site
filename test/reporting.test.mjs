import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {normalizeClass,validateAnswers,reportText} from '../server/core.mjs';

test('class normalization and strict server scoring',()=>{
  assert.equal(normalizeClass(' 6 а '),'6А');assert.equal(normalizeClass('6a'),'6А');
  assert.throws(()=>normalizeClass(''));assert.throws(()=>validateAnswers([0,1,0,0,null]));
  assert.equal(validateAnswers([0,1,0,0,2]),4);assert.equal(validateAnswers([1,0,1,1,0]),0);
});

test('individual report shows scores, mistakes and reflection without exposing late results',()=>{
 const text=reportText({class_name:'6А',started_at:'2026-12-11T09:00:00Z',due_at:'2026-12-11T09:10:00Z',attempts:[
  {id:'one',name:'Анна',score:3,answers:[0,0,0,0,1],finished_at:'2026-12-11T09:05:00Z'},
  {id:'two',name:'Борис',score:4,answers:[0,1,0,0,0],finished_at:'2026-12-11T09:12:00Z'},
  {id:'three',name:'Вера',score:null,answers:null,finished_at:null}
 ]});
 assert.match(text,/1\. Анна · класс 6А\nРезультат: 3 из 4 \(75%\)/);
 assert.match(text,/Вопрос 1: верно — выбран А/);
 assert.match(text,/Вопрос 2: неверно — выбран А; правильный ответ Б/);
 assert.match(text,/Самооценка: Исследователь-проектировщик/);
 assert.match(text,/Завершено: 11\.12\.2026, 12:05:00 \(Москва\)/);
 assert.match(text,/2\. Борис · класс 6А\nСтатус: не завершил к моменту среза\./);
 assert.match(text,/3\. Вера · класс 6А\nСтатус: не завершил к моменту среза\./);
 assert.doesNotMatch(text,/Результат: 4 из 4/);
});

test('free reflection is required, length limited, stored verbatim and never graded',()=>{
 const reflection='Я стал внимательнее к своему городу.\nХочу узнать больше о памятниках.';
 assert.equal(validateAnswers([0,1,0,0,reflection]),4);
 assert.equal(validateAnswers([1,0,1,1,reflection]),0);
 for(const value of ['', ' \n ', 'я'.repeat(3001), {}, null])assert.throws(()=>validateAnswers([0,1,0,0,value]));
 assert.equal(validateAnswers([0,1,0,0,'я'.repeat(3000)]),4);
 const text=reportText({class_name:'6А',started_at:'2026-12-11T09:00:00Z',due_at:'2026-12-11T09:10:00Z',attempts:[{id:'one',name:'Анна',score:4,answers:[0,1,0,0,reflection],finished_at:'2026-12-11T09:05:00Z'}]});
 assert.ok(text.includes('Самооценка: '+reflection));
 assert.match(text,/Результат: 4 из 4 \(100%\)/);
 assert.doesNotMatch(text,/Хранитель и соавтор города: 0/);
});

test('real PostgreSQL migration, batch isolation, retries, deadlines, permissions and immutable snapshot',async()=>{
  const db=new PGlite();
  try{
    await db.exec('create role anon; create role authenticated; create role service_role;');
    await db.exec(await readFile(new URL('../supabase/migrations/001_quiz.sql',import.meta.url),'utf8'));
    const start=async(id,group='6А',token='secret')=>(await db.query('select quiz_start($1,$2,$3,$4) as b',[id,token,'Ученик',group])).rows[0].b;
    const id1=crypto.randomUUID(),id2=crypto.randomUUID(),id3=crypto.randomUUID();
    const b1=await start(id1),b2=await start(id2),b3=await start(id3,'7Б');
    assert.equal(b1.id,b2.id);assert.notEqual(b1.id,b3.id);
    assert.equal(Date.parse(b1.due_at)-Date.parse(b1.started_at),600000);
    assert.equal((await start(id1)).id,b1.id);
    assert.equal((await db.query('select count(*)::int as n from quiz_attempts')).rows[0].n,3);
    await assert.rejects(start(id1,'6А','wrong'));
    await assert.rejects(db.query('select quiz_snapshot($1)',[b1.id]));
    const finish=async(id,answers=[0,1,0,0,2],token='secret')=>(await db.query('select quiz_finish($1,$2,$3,$4) as a',[id,token,JSON.stringify(answers),validateAnswers(answers)])).rows[0].a;
    await assert.rejects(finish(id1,[0,1,0,0,2],'wrong'));
    assert.equal((await finish(id1,[0,1,0,0,'Я научился замечать историю вокруг себя.'])).score,4);
    assert.equal((await finish(id1,[1,0,1,1,0])).score,4);
    await db.query("update quiz_batches set due_at=now()-interval '1 second' where id=$1",[b1.id]);
    await db.query("update quiz_attempts set finished_at=now()-interval '2 seconds' where id=$1",[id1]);
    const snap=async()=>(await db.query('select quiz_snapshot($1) as b',[b1.id])).rows[0].b;
    const frozen=await snap();
    assert.equal(frozen.snapshot.attempts.length,2);
    assert.equal(frozen.snapshot.attempts.find(a=>a.id===id1).answers[4],'Я научился замечать историю вокруг себя.');
    assert.equal((await finish(id2)).includedInReport,false);
    assert.deepEqual((await snap()).snapshot,frozen.snapshot);
    assert.notEqual((await start(crypto.randomUUID())).id,b1.id);
    const text=reportText(frozen.snapshot);
    assert.match(text,/Начали: 2/);assert.match(text,/Завершили за 10 минут: 1/);
    assert.match(text,/Средний балл: 4.00/);assert.doesNotMatch(text,/secret/);
    await db.exec('set role anon');
    await assert.rejects(db.query('select * from quiz_attempts'));
    await assert.rejects(db.query('select quiz_snapshot($1)',[b1.id]));
  }finally{await db.close();}
});
