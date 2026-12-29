import {save} from './事件.mjs'
import {instruction} from './单窗口.mjs'
let result={}
try{
  let body=''
  process.stdin.setEncoding('utf8')
  for await(const piece of process.stdin)body+=piece
  const input=JSON.parse(body)
  save(input)
  if(input.hook_event_name==='UserPromptSubmit')result=instruction(input)
}catch{}
console.log(JSON.stringify(result))
