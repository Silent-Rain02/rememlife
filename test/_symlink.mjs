// Windows without developer mode rejects symlink creation with EPERM.
// Link-specific assertions are skipped there; product code is unchanged.
import fs from 'node:fs'
import path from 'node:path'

export function canSymlink(dir) {
  try {
    const probe = path.join(dir, '.symlink-probe')
    fs.symlinkSync(dir, probe, 'dir')
    fs.unlinkSync(probe)
    return true
  } catch (e) {
    if (e.code === 'EPERM' || e.code === 'EACCES') return false
    throw e
  }
}
