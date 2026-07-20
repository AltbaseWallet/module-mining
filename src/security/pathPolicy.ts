import path from 'node:path'

const DRIVE_OR_UNC = /^(?:[A-Za-z]:|[\\/]{2})/

export const assertSafeRelativePath = (relativePath: string, label = 'path'): string => {
  if (!relativePath || relativePath.includes('\0') || DRIVE_OR_UNC.test(relativePath)) {
    throw new Error(`${label} must be a non-empty relative path`)
  }
  const normalized = relativePath.replaceAll('\\', '/')
  if (normalized.startsWith('/') || normalized.split('/').some((part) => part === '.' || part === '..' || part === '')) {
    throw new Error(`${label} leaves the module directory`)
  }
  return normalized
}

export const resolveInside = (root: string, relativePath: string, label = 'path'): string => {
  const safeRelative = assertSafeRelativePath(relativePath, label)
  const resolvedRoot = path.resolve(root)
  const resolved = path.resolve(resolvedRoot, ...safeRelative.split('/'))
  const prefix = `${resolvedRoot}${path.sep}`
  if (resolved !== resolvedRoot && !resolved.startsWith(prefix)) throw new Error(`${label} leaves the module directory`)
  return resolved
}

export const assertJobRelativeFile = (relativePath: string, label = 'file'): string => {
  const normalized = assertSafeRelativePath(relativePath, label)
  if (normalized.endsWith('/')) throw new Error(`${label} must reference a file`)
  return normalized
}
