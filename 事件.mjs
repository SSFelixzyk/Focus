import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'

export const events='SessionStart UserPromptSubmit PreToolUse PostToolUse PermissionRequest SubagentStart SubagentStop Stop Interrupt SessionEnd'.split(' ')
export const dir=path.join(process.env.LOCALAPPDATA||tmpdir(),'focus','事件')
export function select(data,at=Date.now()){
  const id=s=>typeof s==='string' && /^[\w.-]{1,100}$/.test(s)?s:null
  if(!events.includes(data.hook_event_name)||!id(data.session_id)) return
  return {at,event:data.hook_event_name,session:data.session_id,turn:id(data.turn_id),
    agent:id(data.agent_id),tool:id(data.tool_name),fields:Object.keys(data).filter(id).sort()}
}
export function save(data){
  const row=select(data)
  if(!row)return
  fs.mkdirSync(dir,{recursive:true})
  const name=path.join(dir,row.at+'-'+randomUUID())
  fs.writeFileSync(name+'.tmp',JSON.stringify(row))
  fs.renameSync(name+'.tmp',name+'.json')
}
