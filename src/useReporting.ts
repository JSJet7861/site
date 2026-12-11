import {useEffect,useState} from 'react';
export type Remote={id:string;token:string;dueAt?:string};
type Attempt={name:string;group:string;answers:(number|string|null)[];remote?:Remote};
type Patch=Partial<Attempt>&{step?:number;finished?:boolean;date?:string};
export function useReporting(a:Attempt, update:(patch:Patch)=>void) {
 const [enabled,setEnabled]=useState<boolean|null>(null);
 const [reportsEnabled,setReportsEnabled]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{fetch('/api/config').then(r=>{if(!r.ok)throw Error();return r.json();}).then(c=>{setEnabled(c.enabled===true);setReportsEnabled(c.reportsEnabled===true);}).catch(()=>setError('Не удалось проверить подключение. Обнови страницу перед началом теста.'));},[]);
 async function request(path:string,body:unknown){const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});const result=await r.json();if(!r.ok)throw Error(result.error||'Не удалось связаться с сервером.');return result;}
 async function begin(){
  if(busy||enabled===null)return;
  setError('');setBusy(true);
  try{
   if(enabled){
    const remote=a.remote||{id:crypto.randomUUID(),token:crypto.randomUUID()};update({remote});
    const r=await request('/api/start',{...remote,name:a.name,group:a.group});update({remote:{...remote,dueAt:r.dueAt}});
   }
   update({step:0,name:a.name.trim(),group:a.group.trim()});
  }catch(e){setError(e instanceof Error?e.message:'Ошибка подключения.');}finally{setBusy(false);}
 }
 async function finish(){
  if(busy)return;
  setError('');setBusy(true);
  try{
   if(a.remote)await request('/api/finish',{...a.remote,answers:a.answers});
   update({finished:true,date:new Date().toLocaleString('ru-RU')});window.scrollTo(0,0);
  }catch(e){setError(e instanceof Error?e.message:'Ошибка подключения.');}finally{setBusy(false);}
 }
 return {enabled,reportsEnabled,busy,error,begin,finish};
}
