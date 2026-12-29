import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {dir} from './事件.mjs'

export const base=path.join(dir,'..','单窗口')
export const binding=path.join(base,'当前.json')
export const valid=id=>typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)
export const stages=['专注','可休息','等你决定','可验收','已完成']
export function read(file,fallback){
  try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{return fallback}
}
export function write(file,data){
  fs.mkdirSync(base,{recursive:true})
  const tmp=file+'.'+process.pid+'.tmp'
  fs.writeFileSync(tmp,JSON.stringify(data))
  fs.renameSync(tmp,file)
}
export function latest(id){
  if(!valid(id))return null
  let db
  try{
    db=new DatabaseSync(path.join(process.env.CODEX_HOME||path.join(os.homedir(),'.codex'),'thread_history_1.sqlite'),{readOnly:true,timeout:150})
    const [turn,previous]=db.prepare('select turn_id id,status,started_at started,completed_at ended from thread_turns where thread_id=? order by rollout_ordinal desc limit 2').all(id)
    if(!turn)return null
    return {...turn,previousEnd:previous?.ended*1000||0}
  }catch{return null}finally{db?.close()}
}
export function reportFile(id){
  if(!valid(id))throw Error('线程编号不正确')
  return path.join(base,id+'.json')
}
export function instruction(input,chosen=read(binding,{})){
  if(input.hook_event_name!=='UserPromptSubmit'||!valid(input.session_id)||input.session_id!==chosen.id)return {}
  return {hookSpecificOutput:{hookEventName:'UserPromptSubmit',additionalContext:
    '用户为本对话开启了 focus。需要分步工作时，在自然节点用本地命令 node "'+path.join(import.meta.dirname,'报告.mjs').replaceAll('\\','/')+'" "阶段" "任务" "最新进展和原因" "回来后下一步" 更新侧栏。阶段仅选：专注、可休息、等你决定、可验收、已完成。只在预计还有较长独立工作且暂时无需用户时报告可休息。只有缺少用户决定就无法继续才用等你决定，仍须在聊天中提问。收尾时简短报告结果和下一步。简单问答不必调用。用短中文，不写隐私、原文、密钥或推理过程。不额外调用模型，不反复轮询。'}}
}
