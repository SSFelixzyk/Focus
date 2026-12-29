const labels={SessionStart:'会话启动',UserPromptSubmit:'开始处理',PreToolUse:'调用工具',PostToolUse:'工具返回',PermissionRequest:'请求审批',SubagentStart:'子任务开始',SubagentStop:'子任务结束',Stop:'本轮停止',Interrupt:'已中断',SessionEnd:'会话结束',task_started:'轮次开始',task_complete:'轮次结束',turn_aborted:'已中断',CommandExecution:'命令返回',McpToolCall:'工具返回',AgentMessage:'助手消息',UserMessage:'用户消息'}
const states={SessionStart:'已加载',UserPromptSubmit:'处理中',PreToolUse:'调用工具',PostToolUse:'处理中',PermissionRequest:'请求审批？',SubagentStart:'处理中',SubagentStop:'子任务停止',Stop:'本轮停止',Interrupt:'已中断',SessionEnd:'已关闭',task_started:'处理中',task_complete:'本轮结束',turn_aborted:'已中断',CommandExecution:'处理中',McpToolCall:'处理中',AgentMessage:'处理中',UserMessage:'处理中'}
const signals={active:'执行中',idle:'空闲',waitingOnApproval:'等待审批',waitingOnUserInput:'等待回答','item/tool/requestUserInput':'提出问题','item/commandExecution/requestApproval':'向用户请求审批'}
Object.assign(labels,signals)
Object.assign(states,signals)
function attention(g,now){
  const r=g.tracks.运行时
  const h=g.tracks.Hook
  const l=g.tracks.记录
  if(r){
    if(now-r.at>300000)return null
    if(['waitingOnApproval','item/commandExecution/requestApproval'].includes(r.event))return '等待审批'
    if(r.event==='item/tool/requestUserInput')return r.blocking===true?'需要回答才能继续':r.blocking===false?'有问题可答 · 非阻塞':'有问题待查看'
    return r.event==='waitingOnUserInput'?'有问题待查看':null
  }
  if(!h||h.end||now-h.at>300000)return null
  if(l&&l.at>=h.at&&(l.end||l.event==='UserMessage'||l.turn&&h.turn&&l.turn!==h.turn))return null
  if(h.event==='PermissionRequest')return '可能需要审批 · 请核对'
  if(h.event==='PreToolUse'&&['request_user_input','request_user_input_async'].includes(h.tool))return '可能有提问 · 请核对'
  return null
}
export function summarize(rows,now=Date.now()){
  const groups=new Map()
  const seen=new Map()
  const history=[]
  for(const r of [...rows].sort((a,b)=>a.at-b.at)){
    const {session,agent,turn,event,at}=r
    if(!states[event])continue
    const source=r.runtime?'运行时':r.log?'记录':'Hook'
    const key=session+'/'+(agent||'')
    const g=groups.get(key)||{session,agent,at:0,tracks:{},count:0}
    groups.set(key,g)
    g.at=at
    g.count++
    history.push({...r,source,label:labels[event]})
    const last=g.tracks[source]
    const track=key+'/'+source
    if(!seen.has(track))seen.set(track,new Set())
    const turns=seen.get(track)
    if(turn && turns.has(turn) && last?.turn!==turn)continue
    const start=turn&&!turns.has(turn)||event==='SessionStart'||event==='SubagentStart'||event==='active'
    if(turn)turns.add(turn)
    if(last?.end && !start && event!=='SessionEnd')continue
    const end=['Stop','SubagentStop','SessionEnd','Interrupt','task_complete','turn_aborted','idle'].includes(event)
    g.tracks[source]={at,turn:turn||last?.turn,state:states[event],end,tool:r.tool,event,blocking:r.blocking}
  }
  const list=[...groups.values()].sort((a,b)=>b.at-a.at)
  for(const g of list){
    g.attention=attention(g,now)
    for(const t of Object.values(g.tracks))if(!t.end&&now-t.at>300000)t.state='信号过期'
  }
  list.sort((a,b)=>Number(!!b.attention)-Number(!!a.attention))
  return {list,history:history.reverse().slice(0,120),hooks:rows.filter(x=>!x.log&&!x.runtime).length,now}
}
