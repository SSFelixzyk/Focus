import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import path from 'node:path'
import {projectRoot} from './项目路径.mjs'
const cwd=projectRoot(process.argv[2])
const proc=spawn('codex.exe',['app-server'],{cwd,windowsHide:true,stdio:['pipe','pipe','ignore']})
const send=(id,method,params)=>proc.stdin.write(JSON.stringify({id,method,params})+'\n')
send(1,'initialize',{clientInfo:{name:'focus',version:'0.1'},capabilities:{experimentalApi:true}})
const timer=setTimeout(()=>proc.kill(),15000)
for await(const line of createInterface({input:proc.stdout})){
  const msg=JSON.parse(line)
  if(msg.error){console.error(msg.error);break}
  if(msg.id===1){send(undefined,'initialized',{});send(2,'hooks/list',{cwds:[cwd]})}
  if(msg.id===2){
    for(const entry of msg.result.data){
      console.log(entry.errors,entry.warnings)
      for(const h of entry.hooks)console.log(h.command?.includes('记录.mjs')?'focus':'其他',h.eventName,h.enabled,h.trustStatus)
    }
    break
  }
}
clearTimeout(timer)
proc.kill()
