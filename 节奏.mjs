const minute=60000
export function initial(now){
  return {start:now,limit:50,snooze:0,rest:0,away:0,back:null,ack:0}
}
export function resume(s,turn,rows,now){
  if(!turn||turn.id===s.seen)return
  s.seen=turn.id
  const gap=turn.started*1000-turn.previousEnd
  if(turn.previousEnd&&gap>=10*minute&&now-turn.started*1000<10*minute&&
      !s.back&&!s.away&&!s.rest&&rows.some(r=>r.at<=turn.previousEnd)){
    s.back={since:turn.previousEnd,elapsed:gap,at:now,chat:true}
  }
}
function returnToWork(s,now,since){
  const elapsed=Math.max(0,now-since)
  if(elapsed>=5*minute){s.start=now;s.snooze=0}
  if(elapsed>=2*minute||s.rest)s.back={since,elapsed,at:now}
  if(elapsed<5*minute)s.start+=elapsed
  s.away=0
  s.rest=0
}
export function update(s,now,idle,action){
  if(action==='休息'){
    s.rest=now;s.away=0;s.back=null
  }else if(action==='回来'){
    returnToWork(s,now,s.rest||s.away||now)
  }else if(s.rest&&now-s.rest>=5*minute&&idle!=null&&idle<5000){
    returnToWork(s,now,s.rest)
  }else if(!s.rest&&idle!=null){
    if(idle>=2*minute&&!s.away){s.away=Math.max(s.start,now-idle);s.back=null}
    if(s.away&&idle<10000)returnToWork(s,now,s.away)
  }
  if(action==='稍后')s.snooze=now+10*minute
  if(action==='继续'){s.back=null;s.ack=now}
  if(action==='回顾')s.back={since:0,elapsed:0,at:now}
  if(action==='重置')Object.assign(s,initial(now),{limit:s.limit,ack:s.ack})
  if([25,50,75].includes(action))s.limit=action
  return s
}
export function decide(s,rows,turn,now){
  const report=rows.at(-1)
  const current=!!(report&&turn&&report.turn===turn.id)
  const stopped=['failed','interrupted'].includes(turn?.status)
  const active=turn?.status==='inProgress'
  const stage=stopped?'已中断':current?report.stage:active?'处理中':'等待更新'
  const elapsed=Math.max(0,(s.rest||s.away||now)-s.start)
  const due=elapsed>=s.limit*minute&&now>=s.snooze
  const needs=stage==='等你决定'&&s.ack<report.at
  const safe=(stage==='可休息'&&active&&now-report.at<10*minute)||
    (['可验收','已完成'].includes(stage)&&now-report.at<2*60*minute)
  let mode='工作'
  if(s.rest)mode='休息'
  else if(s.away)mode='离开'
  else if(needs)mode='介入'
  else if(s.back)mode='恢复'
  else if(due&&safe)mode='建议休息'
  const before=s.back?.since?rows.filter(x=>x.at<=s.back.since&&x!==report).at(-1):null
  return {mode,elapsed,stage,needs,safe,due,current,active,report,before,changed:s.back?.since?rows.filter(x=>x.at>=s.back.since):[],...s}
}
