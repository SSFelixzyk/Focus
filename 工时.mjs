const pad=n=>String(n).padStart(2,'0')
export function dayKey(d){
  return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
}
export function weekOf(date){
  const d=new Date(date.getFullYear(),date.getMonth(),date.getDate(),12)
  d.setDate(d.getDate()-(d.getDay()+6)%7)
  return Array.from({length:7},()=>{
    const key=dayKey(d)
    d.setDate(d.getDate()+1)
    return key
  })
}
// 按本地午夜分段，不能假设夏令时切换日恰好是 24 小时。
export function allocate(days,from,to){
  while(Number.isFinite(from)&&Number.isFinite(to)&&from<to){
    const d=new Date(from)
    const end=Math.min(to,new Date(d.getFullYear(),d.getMonth(),d.getDate()+1).getTime())
    if(!(end>from))break
    const key=dayKey(d)
    days[key]=(days[key]||0)+end-from
    from=end
  }
  return days
}
export function totals(book,now){
  const days={...book.days}
  if(book.since!=null)allocate(days,book.since,now)
  return days
}
export function track(book,state,now){
  const pause=state.rest||state.away
  if(book.since!=null&&(book.ended||pause)){
    allocate(book.days,book.since,Math.min(pause||now,now))
    book.since=null
  }else if(book.since==null&&!book.ended&&!pause){
    book.since=now
  }
}
export function reportDays(days,now){
  const d=new Date(now),today=dayKey(d)
  return {days,today,day:days[today]||0,week:weekOf(d).reduce((sum,k)=>sum+(days[k]||0),0)}
}
