import postgres from 'postgres';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const migration=await readFile(new URL('../supabase/migrations/001_quiz.sql',import.meta.url),'utf8');
const databaseUrl=new URL(process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL);
databaseUrl.searchParams.delete('sslmode');
const ca=await readFile(new URL('./supabase-root.crt',import.meta.url),'utf8');
const sql=postgres(databaseUrl.toString(),{ssl:{ca,rejectUnauthorized:true},max:1,prepare:false,connect_timeout:15,idle_timeout:5,onnotice:()=>{}});
const name='001_quiz.sql',hash=createHash('sha256').update(migration).digest('hex');
try {
 await sql.begin(async transaction=>{
  await transaction`set local statement_timeout='20s'`;
  await transaction`select pg_advisory_xact_lock(hashtext('nevsky-quiz-migrations'))`;
  await transaction`create schema if not exists quiz_private`;
  await transaction`revoke all on schema quiz_private from public,anon,authenticated`;
  await transaction`create table if not exists quiz_private.migrations(name text primary key,hash text not null,applied_at timestamptz not null default now())`;
  const previous=await transaction`select hash from quiz_private.migrations where name=${name}`;
  if(previous.length){if(previous[0].hash!==hash)throw Error('Migration changed after application');console.log('Migration already applied.');}
  else{await transaction.unsafe(migration);await transaction`insert into quiz_private.migrations(name,hash) values(${name},${hash})`;console.log('Quiz tables and functions created.');}
 });
 const rollback=Error('Verification rollback');
 try{
  await sql.begin(async transaction=>{
   const id=crypto.randomUUID(),token=crypto.randomUUID();
   const [{batch}]=await transaction`select public.quiz_start(${id},${token},'Проверка подключения',${'ПРОВЕРКА-'+crypto.randomUUID().slice(0,8)}) as batch`;
   const [{result}]=await transaction`select public.quiz_finish(${id},${token},'[0,1,0,0,0]'::jsonb,4) as result`;
   if(!batch.id||result.score!==4)throw Error('Database verification failed');
   throw rollback;
  });
 }catch(e){if(e!==rollback)throw e;}
 console.log('Database start/finish verified; test records rolled back.');
}catch(e){console.error('Database setup failed:',e.code||e.name);process.exitCode=1;}
finally{await sql.end({timeout:5});}
