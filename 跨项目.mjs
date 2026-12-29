import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {dir} from './事件.mjs'

const home=process.env.CODEX_HOME||path.join(os.homedir(),'.codex')
const database=file=>new DatabaseSync(path.join(home,file),{readOnly:true,timeout:200})
const statusText={inProgress:'进行中',completed:'本轮完成',interrupted:'已中断',failed:'本轮失败'}
const sampleText={active:'运行中',idle:'空闲',notLoaded:'未加载',systemError:'系统错误'}
export function classify(row,shot,now,hook){
  const {local,turn,turnId,last}=row
  const fresh=shot&&now>=shot.at&&now-shot.at<=30000
  const changed=local&&shot&&last>shot.at&&turn!=='inProgress'
  const flags=shot?.flags||[]
  const pending=shot?.status==='active'&&flags.length>0
  const approval=flags.includes('waitingOnApproval')
  const question=flags.includes('waitingOnUserInput')
  const waiting=[approval?'审批':'',question?'回答':''].filter(Boolean).join('、')
  const hint=hook?.attention&&hook.tracks?.Hook
  let attention=null
  if(fresh&&!changed&&pending&&waiting)attention='采样时等待'+waiting
  else if(hint&&(!turnId||hint.turn===turnId)&&(!turn||turn==='inProgress')&&
    (!fresh||hint.at>shot.at||shot.status==='notLoaded'))attention=hook.attention
  const stale=turn==='inProgress'&&now-last>300000
  const state=!local?'仅快照':stale?'轮次未结束 · 待核对':statusText[turn]||'无轮次数据'
  return {...row,state,attention,unread:shot?.unread||false,
    sampled:shot?(waiting&&pending?'等待'+waiting:sampleText[shot.status]||'未知'):'无快照',
    running:local&&turn==='inProgress'&&!stale,stale,oldRequest:!!(pending&&waiting&&!fresh&&!changed)}
}

function readLocal(){
  let s,h
  try{
    s=database('state_5.sqlite')
    h=database('thread_history_1.sqlite')
    const threads=s.prepare("SELECT id,cwd,substr(name,1,48) as name,rollout_path,updated_at,thread_source FROM threads WHERE archived=0 AND (source='vscode' OR thread_source='subagent')").all()
    const edges=new Map(s.prepare('SELECT child_thread_id,parent_thread_id FROM thread_spawn_edges').all().map(x=>[x.child_thread_id,x.parent_thread_id]))
    const latest=h.prepare('SELECT status,turn_id,started_at,completed_at FROM thread_turns WHERE thread_id=? ORDER BY rollout_ordinal DESC LIMIT 1')
    const activity=h.prepare('SELECT max(created_at_ms) t FROM thread_items WHERE thread_id=? AND turn_id=?')
    return threads.map(t=>{
      const alias=t.rollout_path?.match(/_([\da-f-]{36})\.jsonl$/i)?.[1]
      const first=latest.get(t.id),other=alias&&latest.get(alias)
      const useOther=!!other&&(!first||(other.started_at||0)>(first.started_at||0))
      const turn=useOther?other:first
      const recent=turn?.status==='inProgress'?activity.get(useOther?alias:t.id,turn.turn_id).t:0
      return {id:t.id,local:true,child:t.thread_source==='subagent',parent:edges.get(t.id),
        project:path.basename(t.cwd||'')||'无项目',name:t.name||'',turn:turn?.status,turnId:turn?.turn_id,
        last:Math.max(recent||0,(turn?.completed_at||turn?.started_at||t.updated_at||0)*1000)}
    })
  }finally{s?.close();h?.close()}
}
export function overview(groups=[],now=Date.now()){
  let shot={at:0,rows:[]},local=[],error=false
  try{shot=JSON.parse(fs.readFileSync(path.join(dir,'桌面快照.json'),'utf8'))}catch{}
  try{local=readLocal()}catch{error=true}
  const byId=new Map(shot.rows.map(x=>[x.host+'/'+x.id,{...x,at:shot.at}]))
  const hooks=new Map(groups.map(g=>[g.agent||g.session,g]))
  const live=local.map(x=>classify(x,byId.get('local/'+x.id),now,hooks.get(x.id)))
  const ids=new Set(local.map(x=>x.id))
  for(const x of shot.rows){
    if(x.host==='local'&&ids.has(x.id))continue
    live.push(classify({id:x.id,local:x.host==='local',project:x.project||'未匹配',name:'',last:x.updatedAt*1000},{...x,at:shot.at},now))
  }
  const rank=x=>x.attention?5:x.running?4:x.oldRequest?3:x.stale?2:0
  live.sort((a,b)=>rank(b)-rank(a)||b.last-a.last)
  return {at:shot.at,error,rows:live}
}
