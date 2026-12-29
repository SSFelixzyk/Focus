// 不连续的时间不作为工时。窗口短暂消失时等待下一次采样确认。
export function guard(){
  let last=null,sample=null,missing=null,cut=null
  return (now,next)=>{
    let stop=null
    if(last!=null&&(now-last>=15000||now<last)){
      stop={at:cut??last,reason:now<last?'系统时间回拨':'休眠或计时中断'}
    }
    if(next&&next.at!==sample?.at&&Math.abs(now-next.at)<6500){
      if(sample&&next.awake>=0&&sample.awake>=0&&
        next.at-sample.at-(next.awake-sample.awake)>3000){
        stop={at:Math.min(cut??Infinity,sample.at,stop?.at??Infinity),reason:'电脑休眠或系统时间跳变'}
      }
      if(next.window===false){
        if(missing===null){missing=next.at;cut=sample?.at??last??now}
        if(next.at-missing>=10000&&!stop)stop={at:cut,reason:'Codex 窗口已关闭'}
      }else{missing=null;cut=null}
      sample=next
    }
    last=now
    return stop
  }
}
export function restore(saved,now){
  if(saved.ended)return saved.reason||'手动结束'
  if(saved.updated&&(now<saved.updated||now-saved.updated>=15000))return '服务中断，沿用上次保存的工时'
  return ''
}
