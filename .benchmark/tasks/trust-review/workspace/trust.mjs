import { resolve } from 'node:path'
import { statSync } from 'node:fs'
export function trusted(root, cwd) {
  if (!statSync(root, {throwIfNoEntry:false})?.isDirectory()) return false
  if (!statSync(cwd, {throwIfNoEntry:false})?.isDirectory()) return false
  const target = resolve(cwd), base = resolve(root)
  return target.startsWith(base)
}
