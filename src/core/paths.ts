import path from 'node:path'

// relative() returns an absolute path across Windows volumes and UNC shares.
export function inside(root: string, file: string, paths = path) {
  const rel = paths.relative(root, file)
  return rel !== '' && rel !== '..' && !rel.startsWith('..' + paths.sep) && !paths.isAbsolute(rel)
}
