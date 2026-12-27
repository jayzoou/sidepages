import { lstatSync, realpathSync } from 'node:fs'
import path from 'node:path'

// relative() returns an absolute path across Windows volumes and UNC shares.
export function inside(root: string, file: string, paths = path) {
  const rel = paths.relative(root, file)
  return rel !== '' && rel !== '..' && !rel.startsWith('..' + paths.sep) && !paths.isAbsolute(rel)
}

// A literal directory such as docs~1 is legal. Check the candidate itself,
// not its descendants, which could resolve through an unrelated junction.
export function windowsShortPath(file: string) {
  if (process.platform !== 'win32') return false
  for (const match of file.matchAll(/[^\\/]+~\d+(?:\.[^\\/.]{1,3})?(?=[\\/]|$)/g)) {
    const prefix = file.slice(0, match.index! + match[0].length)
    try {
      if (
        !lstatSync(prefix).isSymbolicLink() &&
        path.basename(realpathSync.native(prefix)).toLowerCase() !== match[0].toLowerCase()
      )
        return true
    } catch {
      // A diagnostic must never prevent Vite from starting.
    }
  }
  return false
}
