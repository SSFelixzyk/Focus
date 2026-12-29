import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createServer} from 'node:http'
import {dir} from './事件.mjs'
import {summarize} from './状态.mjs'
import {overview} from './跨项目.mjs'
import {single} from './观察.mjs'

const host='127.0.0.1',port=43127
const page=fs.readFileSync(path.join(import.meta.dirname,'面板.html'))
const homePage=fs.readFileSync(path.join(import.meta.dirname,'专注.html'))
const sample=JSON.parse(fs.readFileSync(path.join(import.meta.dirname,'并发样本.json'),'utf8'))
const trials=JSON.parse(fs.readFileSync(path.join(import.meta.dirname,'介入样本.json'),'utf8'))
const replay=[...[6000,15000,34000].map(t=>summarize(sample.filter(r=>r.at<=t),t)),
  ...[2500,3500,3200,6100].map((t,i)=>summarize(trials.filter(r=>r.at<=t&&(r.session==='父任务')===(i>=2)),t))]
const read=name=>{try{return fs.readFileSync(name,'utf8')}catch{return ''}}
const watched=new Map(),cache=new Map()
function transcripts(){
  const ids=read(path.join(dir,'对照.txt')).trim().split(/\s+/).filter(x=>/^[\da-f-]{36}$/.test(x))
  const home=path.join(process.env.CODEX_HOME||path.join(os.homedir(),'.codex'),'sessions')
  for(const id of ids){
    let file=watched.get(id)
    if(!file && fs.existsSync(home)){
      const rel=fs.readdirSync(home,{recursive:true}).find(x=>x.endsWith('-'+id+'.jsonl'))
      if(!rel)continue
      watched.set(id,file=path.join(home,rel))
    }
    if(!file)continue
    const size=fs.statSync(file).size
    if(cache.get(file)?.size===size)continue
    const rows=[]
    for(const line of read(file).split('\n')){
      if(!line.includes('"event_msg"'))continue
      try{
        const {timestamp,type,payload:p}=JSON.parse(line)
        if(type!=='event_msg')continue
        const event=p.type==='item_completed'?p.item?.type:p.type
        if(event==='SubAgentActivity'&&p.item.agent_thread_id&&['started','completed'].includes(p.item.kind)){
          rows.push({log:true,session:id,agent:p.item.agent_thread_id,turn:p.turn_id,event:p.item.kind==='started'?'SubagentStart':'SubagentStop',at:Date.parse(timestamp)})
          continue
        }
        if(!['task_started','task_complete','turn_aborted','UserMessage','AgentMessage','CommandExecution','McpToolCall'].includes(event))continue
        rows.push({log:true,session:id,turn:p.turn_id,event,at:Date.parse(timestamp)})
      }catch{}
    }
    cache.set(file,{size,rows})
  }
  return ids.flatMap(id=>cache.get(watched.get(id))?.rows||[])
}
function snapshot(){
  const rows=[]
  const excluded=new Set(read(path.join(dir,'隔离.txt')).trim().split(/\s+/))
  for(const name of fs.existsSync(dir)?fs.readdirSync(dir):[]){
    if(!/^\d+-[\da-f-]+\.json$/.test(name))continue
    const file=path.join(dir,name)
    try{
      if(!cache.has(file))cache.set(file,JSON.parse(read(file)))
      if(!excluded.has(cache.get(file).session))rows.push(cache.get(file))
    }catch{}
  }
  const result=summarize([...rows,...transcripts()])
  result.overview=overview(result.list,result.now)
  return result
}
createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'")
  if(req.headers.host!==host+':'+port){
    res.writeHead(404).end();return
  }
  try{
    let action
    if(req.method==='POST'&&req.url==='/focus'){
      if(req.headers.origin!=='http://'+host+':'+port||req.headers['content-type']!=='application/json'){
        res.writeHead(403).end();return
      }
      let data=''
      for await(const chunk of req){data+=chunk;if(data.length>256){res.writeHead(413).end();return}}
      const input=JSON.parse(data)
      if(!input.id||input.id!==single().id||!['开始','结束','休息','回来','稍后','继续','回顾','重置',25,50,75].includes(input.action)){
        res.writeHead(409).end();return
      }
      action=input.action
    }else if(req.method!=='GET'||!['/','/debug','/focus','/state','/sample'].includes(req.url)){
      res.writeHead(404).end();return
    }
    const html=req.url==='/'||req.url==='/debug'
    const body=html?(req.url==='/'?homePage:page):JSON.stringify(req.url==='/focus'?single(action):req.url==='/sample'?replay:snapshot())
    res.writeHead(200,{'Content-Type':(html?'text/html':'application/json')+'; charset=utf-8'}).end(body)
  }catch{res.writeHead(503).end()}
}).listen(port,host,()=>console.log('本地面板 http://'+host+':'+port))
