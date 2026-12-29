import fs from 'node:fs'
import path from 'node:path'
import {events} from './事件.mjs'
import {projectRoot} from './项目路径.mjs'
if(!['安装','卸载',undefined].includes(process.argv[2]))throw Error('用法：node 配置.mjs 安装或卸载 [目标项目根目录]')
const root=projectRoot(process.argv[3])
if(!fs.statSync(root).isDirectory())throw Error('需要项目目录')
const file=path.join(root,'.codex','hooks.json')
const config=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')):{}
if(process.argv[2]==='卸载'&&!fs.existsSync(file))process.exit(0)
const hooks=config.hooks??={}
const command='node "' + path.join(import.meta.dirname,'记录.mjs').replaceAll('\\','/') + '"'
for(const name of events){
  const groups=(hooks[name]||[]).filter(g=>!(g.hooks?.length===1&&g.hooks[0].command===command))
  if(process.argv[2]!=='卸载')groups.push({hooks:[{type:'command',command,timeout:3}]})
  if(groups.length)hooks[name]=groups
  else delete hooks[name]
}
fs.mkdirSync(path.dirname(file),{recursive:true})
fs.writeFileSync(file,JSON.stringify(config,null,2)+'\n')
console.log(file)
