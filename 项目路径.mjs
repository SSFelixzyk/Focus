import path from 'node:path'
import fs from 'node:fs'
// 独立版默认只配置自身目录。兼容早期安装在其他仓库子目录的版本。
export function projectRoot(value){
  if(value)return fs.realpathSync(path.resolve(value))
  const here=import.meta.dirname
  if(fs.existsSync(path.join(here,'.git')))return here
  const old=path.resolve(here,'../..')
  const file=path.join(old,'.codex','hooks.json')
  if(fs.existsSync(file)&&fs.readFileSync(file,'utf8').includes(path.join(here,'记录.mjs').replaceAll('\\','/')))return old
  return here
}
