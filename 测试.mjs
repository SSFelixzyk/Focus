import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {summarize} from './状态.mjs'
import {select} from './事件.mjs'
const data=JSON.parse(fs.readFileSync(new URL('./并发样本.json',import.meta.url)))
const by=(s,name)=>s.list.find(x=>x.session===name&&!x.agent).tracks
for(const [t,a,b] of [[6000,false,false],[15000,false,true],[34000,true,true]]){
  test('桌面实测回放 '+t/1000+' 秒',()=>{
    const s=summarize(data.filter(x=>x.at<=t).reverse(),t)
    assert.equal(s.list.length,2)
    for(const [id,end] of [['甲',a],['乙',b]]){
      const x=by(s,id)
      assert.equal(x.Hook.end,end)
      assert.equal(x.记录.end,end)
      assert.equal(x.Hook.turn,x.记录.turn)
    }
  })
}
test('缺少提交事件仍可开启新轮，迟到的旧轮停止不覆盖新轮',()=>{
  const s=summarize([...data,{session:'甲',turn:'新轮',event:'PreToolUse',at:35000},{session:'甲',turn:'甲轮',event:'Stop',at:36000}],37000)
  assert.equal(by(s,'甲').Hook.state,'调用工具')
})
test('缺失结束信号时标记过期',()=>assert.equal(by(summarize(data.slice(0,8),400000),'乙').Hook.state,'信号过期'))
test('只保留字段名',()=>{
  const row=select({session_id:'abc',hook_event_name:'Stop',last_assistant_message:'私密内容',tool_input:'私密内容',cwd:'私密内容'})
  assert.ok(!JSON.stringify(row).includes('私密内容'))
})
test('模拟子任务独立结束',()=>{
  const s=summarize([...data.slice(0,8),{session:'甲',turn:'甲轮',event:'SubagentStop',agent:'子',at:6000}],7000)
  assert.equal(s.list.length,3)
  assert.equal(s.list.find(x=>x.agent==='子').tracks.Hook.end,true)
  assert.equal(by(s,'甲').Hook.end,false)
})
const trial=JSON.parse(fs.readFileSync(new URL('./介入样本.json',import.meta.url)))
const view=(at,filter=()=>true)=>summarize(trial.filter(x=>x.at<=at&&filter(x)),at).list
test('运行时能区分审批与非阻塞问题',()=>{
  const rows=view(2500)
  assert.equal(rows.find(x=>x.session==='审批').attention,'等待审批')
  assert.equal(rows.find(x=>x.session==='回复').attention,'有问题可答 · 非阻塞')
  assert.equal(view(3500).filter(x=>x.attention).length,0)
})
test('只有 Hook 时保持不确定，审批被拒后直到停止才清除',()=>{
  const hooks=t=>view(t,x=>!x.runtime).filter(x=>x.attention)
  assert.equal(hooks(2500).length,2)
  assert.equal(hooks(3800)[0].session,'审批')
  assert.equal(hooks(5500).length,0)
})
test('真实子 Agent 停止不结束父轮',()=>{
  const rows=view(6100,x=>x.session==='父任务')
  assert.equal(rows.find(x=>x.agent).tracks.Hook.end,true)
  assert.equal(rows.find(x=>!x.agent).tracks.Hook.end,false)
})
test('用户新消息可撤掉旧提示，信号过期也撤掉',()=>{
  const h={at:0,event:'PermissionRequest',session:'测试',turn:'旧'}
  assert.equal(summarize([h,{at:1,event:'UserMessage',turn:'新',log:true,session:'测试'}],2).list[0].attention,null)
  assert.equal(summarize([h],300001).list[0].attention,null)
})
import {classify} from './跨项目.mjs'
const working={local:true,turn:'inProgress',turnId:'轮',last:95000}
const active={at:100000,status:'active',flags:['waitingOnApproval']}
test('未加载、未读、空闲或运行中均不能单独判为待介入',()=>{
  for(const status of ['active','idle','notLoaded','systemError']){
    assert.equal(classify(working,{at:100000,status,flags:[],unread:true},101000).attention,null)
  }
})
test('跨项目采样区分审批与提问，过时或后来已结束的请求不置顶',()=>{
  assert.equal(classify(working,active,100001).attention,'采样时等待审批')
  assert.equal(classify(working,{...active,flags:['waitingOnUserInput']},100001).attention,'采样时等待回答')
  assert.equal(classify(working,active,131000).attention,null)
  assert.equal(classify({...working,turn:'completed',last:110000},active,111000).attention,null)
})
test('过期轮次和云端快照不会计为本机实时运行',()=>{
  assert.equal(classify(working,active,410000).running,false)
  assert.equal(classify({local:false},active,101000).running,false)
})
test('Hook 不能跨轮沿用，新快照可否定旧信号',()=>{
  const h={attention:'可能需要审批',tracks:{Hook:{turn:'轮',at:99000}}}
  assert.equal(classify(working,null,101000,h).attention,h.attention)
  assert.equal(classify({...working,turnId:'下一轮'},null,101000,h).attention,null)
  assert.equal(classify(working,{...active,flags:[]},101000,h).attention,null)
})
import {initial,update,decide} from './节奏.mjs'
import {instruction} from './单窗口.mjs'
const min=60000,start=1000000,now=start+51*min
const turn={id:'本轮',status:'inProgress'}
const entry=(stage,at=now)=>({stage,at,turn:turn.id,task:'测试',progress:'测试进展',next:'下一步'})
const calc=(s,stage,t=now)=>decide(s,[entry(stage)],turn,t)
test('计时与可以离开必须同时满足才提醒',()=>{
  assert.equal(calc(initial(start),'专注').mode,'工作')
  assert.equal(calc(initial(now),'可休息').mode,'工作')
  assert.equal(calc(initial(start),'可休息').mode,'建议休息')
  assert.equal(calc(initial(start),'可休息',now+11*min).mode,'工作')
})
test('稍后提醒在十分钟内静默，结束后重新判断',()=>{
  const s=update(initial(start),now,0,'稍后')
  assert.equal(calc(s,'已完成',now+9*min).mode,'工作')
  assert.equal(calc(s,'已完成',now+10*min).mode,'建议休息')
})
test('用户决策优先于休息，新轮次或用户确认后清除',()=>{
  const s=initial(start)
  assert.equal(calc(s,'等你决定').mode,'介入')
  assert.equal(decide(s,[entry('等你决定')],{id:'下一轮',status:'inProgress'},now).needs,false)
  update(s,now+1,0,'继续')
  assert.equal(calc(s,'等你决定',now+2).needs,false)
})
test('主动休息时保持静默，点击回来后显示离开期间的变化',()=>{
  const s=update(initial(start),now,0,'休息')
  assert.equal(calc(s,'等你决定',now+3000).mode,'休息')
  update(s,now+30000,0,'回来')
  const d=decide(s,[entry('专注',now-100),entry('可验收',now+5000)],turn,now+30000)
  assert.equal(d.mode,'恢复')
  assert.equal(d.elapsed,51*min)
  assert.equal(d.changed.length,1)
})
test('空闲满两分钟暂停，三分钟后回来扣除空闲时间',()=>{
  const s=update(initial(start),now,2*min)
  assert.equal(calc(s,'已完成').mode,'离开')
  update(s,now+min,40)
  assert.equal(calc(s,'已完成',now+min).elapsed,49*min)
  assert.equal(calc(s,'已完成',now+min).mode,'恢复')
})
test('离开满五分钟后首次输入重新计时，决策先展示',()=>{
  const s=update(initial(start),now,6*min)
  update(s,now+1000,0)
  assert.equal(calc(s,'等你决定',now+1000).mode,'介入')
  assert.equal(calc(s,'等你决定',now+1000).elapsed,0)
})
test('中断和状态不可用都不建议离开',()=>{
  for(const t of [null,{id:turn.id,status:'interrupted'},{id:turn.id,status:'failed'}])
    assert.equal(decide(initial(start),[entry('可休息')],t,now).safe,false)
})
test('只有已绑定线程的用户输入可获得报告提示，不携带用户原文',()=>{
  const id='00000000-0000-0000-0000-000000000001'
  const input={hook_event_name:'UserPromptSubmit',session_id:id,prompt:'测试私密内容'}
  assert.deepEqual(instruction(input,{id:'其他'}),{})
  assert.deepEqual(instruction({...input,hook_event_name:'Stop'},{id}),{})
  const msg=instruction(input,{id}).hookSpecificOutput.additionalContext
  assert.match(msg,/报告.mjs/)
  assert.ok(!msg.includes(input.prompt))
})
import {resume} from './节奏.mjs'
test('长对话间隔恢复进度，不当成离开，不重复弹出',()=>{
  const s=initial(start)
  const t={...turn,started:now/1000,previousEnd:now-34*min}
  const rows=[entry('可休息',now-35*min),entry('专注',now)]
  resume(s,t,rows,now)
  assert.equal(s.back.chat,true)
  assert.equal(s.start,start)
  assert.equal(decide(s,rows,t,now).before.at,now-35*min)
  update(s,now+1,0,'继续')
  resume(s,t,rows,now+2)
  assert.equal(s.back,null)
})
import {allocate,dayKey,weekOf,totals,track,reportDays} from './工时.mjs'
test('按本地午夜分账，跨年周一到周日相加',()=>{
  const a=new Date(2026,11,31,23,40),b=new Date(2027,0,1,0,25)
  const days=allocate({},+a,+b)
  assert.equal(days['2026-12-31'],20*min)
  assert.equal(days['2027-01-01'],25*min)
  assert.equal(reportDays(days,+b).week,45*min)
  assert.deepEqual(weekOf(b).slice(0,2),['2026-12-28','2026-12-29'])
  assert.equal(weekOf(b)[6],'2027-01-03')
  assert.equal(reportDays(days,+new Date(2027,0,4)).week,0)
})
test('停止后不再计时，重新开始和多次刷新不重记',()=>{
  const b={days:{},ended:false,since:null},s=initial(start)
  track(b,s,start)
  assert.equal(totals(b,start+min)[dayKey(new Date(start))],min)
  b.ended=true;track(b,s,start+min);track(b,s,start+10*min)
  b.ended=false;track(b,s,start+11*min)
  const end=start+13*min
  assert.equal(Object.values(totals(b,end)).reduce((a,x)=>a+x,0),3*min)
  assert.deepEqual(totals(b,end),totals(b,end))
})
test('空闲从最后输入起扣除，休息结束后工时累计',()=>{
  const b={days:{},ended:false,since:null},s=initial(start)
  track(b,s,start)
  track(b,update(s,start+10*min,2*min),start+10*min)
  track(b,update(s,start+18*min,0),start+18*min)
  track(b,update(s,start+22*min,0,'休息'),start+22*min)
  b.ended=true;track(b,s,start+23*min)
  assert.equal(Object.values(totals(b,start+25*min)).reduce((a,x)=>a+x,0),12*min)
})
import {guard,restore} from './停表.mjs'
const probe=(ms,window=true,awake=ms)=>({at:start+ms,window,awake:awake+500000})
test('窗口消失满十秒回退到最后一次确认，短暂消失不误停',()=>{
  const check=guard()
  for(const ms of [0,2000,4000,6000,8000])assert.equal(check(start+ms,probe(ms,ms===0||ms===8000)),null)
  for(const ms of [10000,12000,14000,16000,18000])assert.equal(check(start+ms,probe(ms,false)),null)
  const stop=check(start+20000,probe(20000,false))
  assert.equal(stop.at,start+8000)
  assert.match(stop.reason,/窗口/)
})
test('未知窗口状态不算作关闭',()=>{
  const check=guard()
  for(let ms=0;ms<=20000;ms+=2000)assert.equal(check(start+ms,probe(ms,null)),null)
})
test('休眠跨午夜不补记，唤醒时没有操作也能停',()=>{
  const check=guard(),a=+new Date(2026,11,31,23,50)
  const b={days:{},ended:false,since:a}
  check(a+min,null)
  const stop=check(a+240*min,null)
  assert.equal(stop.at,a+min)
  b.ended=true
  track(b,initial(a),stop.at)
  assert.deepEqual(b.days,{'2026-12-31':min})
})
test('短睡眠由 Windows 清醒时间识别，避免计入',()=>{
  const check=guard()
  check(start,probe(0))
  assert.equal(check(start+8000,probe(8000,true,1000)).at,start)
})
test('向后调时不产生负工时',()=>{
  const check=guard()
  check(start,probe(0))
  assert.equal(check(start-1000,null).at,start)
})
test('已停表或服务长期中断的账本不自动恢复',()=>{
  assert.equal(restore({ended:true,reason:'手动结束'},now),'手动结束')
  assert.match(restore({updated:now-30000},now),/中断/)
  assert.equal(restore({updated:now-1000},now),'')
  assert.equal(restore({},now),'')
})
