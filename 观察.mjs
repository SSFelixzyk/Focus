import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import path from 'node:path'
import {base,binding,read,write,latest,reportFile,valid} from './单窗口.mjs'
import {totals,track,reportDays} from './工时.mjs'
import fs from 'node:fs'
import {initial,update,decide,resume} from './节奏.mjs'
import {guard,restore} from './停表.mjs'
let state,key,sample=null
const check=guard()
const file=path.join(base,'工时.json')
const saved=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{days:{}}
let reason=restore(saved,Date.now())
const book={days:saved.days,ended:!!reason,since:null}
let checkpoint=0,limit=saved.limit||50,saveFailed=false
function save(now){
  try{
    write(file,{days:totals(book,now),ended:book.ended,reason,limit,updated:now})
    checkpoint=now
    saveFailed=false
  }catch{saveFailed=true}
}
const script=path.join(import.meta.dirname,'空闲.ps1')
const monitor=spawn(process.env.CODEX_POWERSHELL_PATH||'pwsh.exe',['-NoProfile','-NonInteractive','-File',script,'-Owner',String(process.pid)],{windowsHide:true,stdio:['ignore','pipe','ignore']})
monitor.on('error',()=>{sample=null})
process.on('exit',()=>monitor.kill())
createInterface({input:monitor.stdout}).on('line',line=>{
  try{
    const data=JSON.parse(line)
    if(Number.isFinite(data.at)&&Number.isFinite(data.idle))sample=data
  }catch{}
})
function tick(action){
  const now=Date.now(),{id,at}=read(binding,{})
  const stop=check(now,sample)
  if(stop&&!book.ended&&state){
    book.ended=true
    reason=stop.reason
    track(book,state,stop.at)
    save(now)
  }
  if(!valid(id)){
    if(state){track(book,{rest:now},now);save(now)}
    state=null
    return {bound:false,now}
  }
  if(!state||key!==id+at){
    if(state)track(book,{rest:now},now)
    key=id+at
    state={...initial(now),limit}
  }
  const fresh=sample&&Math.abs(now-sample.at)<6500
  const age=fresh?sample.idle:null
  const prior=book.since
  if(action==='结束'){book.ended=true;reason='手动结束'}
  if(action==='开始'&&book.ended){
    state={...initial(now),limit,seen:state.seen}
    book.ended=false
    reason=''
  }
  if([25,50,75].includes(action))state.limit=limit=action
  if(!book.ended)update(state,now,age,action)
  track(book,state,now)
  if(action||prior!==book.since||(!checkpoint&&book.ended&&!saved.ended)||
    ((book.since!=null||saveFailed)&&now-checkpoint>=15000))save(now)
  return {now,id,sensor:age!=null,windowOpen:fresh?sample.window:null,reason,saveFailed}
}
setInterval(()=>tick(),2000).unref()
export function single(action){
  const info=tick(action)
  info.hours=reportDays(totals(book,info.now),info.now)
  if(!info.id)return info
  const rows=read(reportFile(info.id),[]).filter(x=>info.now-x.at<86400000)
  const turn=latest(info.id)
  if(!book.ended)resume(state,turn,rows,info.now)
  const view=decide(state,rows,turn,info.now)
  if(book.ended)Object.assign(view,{mode:'结束',elapsed:info.hours.day,needs:false,safe:false,due:false})
  return {bound:true,...info,...view}
}
