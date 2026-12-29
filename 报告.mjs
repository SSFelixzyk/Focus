import {binding,valid,read,write,latest,reportFile,stages} from './单窗口.mjs'
import fs from 'node:fs'
const id=process.env.CODEX_THREAD_ID
const [stage,task,progress,next]=process.argv.slice(2)
if(!valid(id))throw Error('请在 Codex 当前工作线程内运行')
if(stage==='启用'){
  write(binding,{id,at:Date.now()})
  console.log('已绑定当前对话')
}else if(read(binding,{}).id!==id){
  console.log('未绑定此对话，未写入')
}else if(stage==='关闭'){
  write(binding,{})
  fs.rmSync(reportFile(id),{force:true})
  console.log('已关闭并清除本对话摘要')
}else{
  if(!stages.includes(stage)||![task,progress,next].every(v=>v?.trim()&&v.length<=160))
    throw Error('用法：node 报告.mjs 阶段 任务 进展 下一步，每段 1 至 160 字')
  const file=reportFile(id),at=Date.now()
  const report={stage,task,progress,next,at,turn:latest(id)?.id}
  const rows=read(file,[]).filter(x=>at-x.at<86400000)
  write(file,[...rows,report].slice(-12))
  console.log('focus · '+stage)
}
