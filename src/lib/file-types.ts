export type PreviewKind = 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'none'

/** Extensions we always treat as plain text, regardless of MIME (e.g. `.ts` is video/mp2t by MIME). */
const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'log',
  'csv',
  'tsv',
  'json',
  'jsonc',
  'json5',
  'xml',
  'yaml',
  'yml',
  'toml',
  'ini',
  'conf',
  'cfg',
  'env',
  'properties',
  'sql',
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'mts',
  'cts',
  'tsx',
  'css',
  'scss',
  'less',
  'html',
  'htm',
  'vue',
  'svelte',
  'py',
  'rb',
  'php',
  'go',
  'rs',
  'java',
  'kt',
  'kts',
  'scala',
  'c',
  'h',
  'cpp',
  'hpp',
  'cc',
  'cs',
  'swift',
  'm',
  'sh',
  'bash',
  'zsh',
  'fish',
  'ps1',
  'bat',
  'lua',
  'pl',
  'r',
  'dart',
  'ex',
  'exs',
  'erl',
  'hs',
  'clj',
  'graphql',
  'gql',
  'proto',
  'tf',
  'hcl',
  'gradle',
  'srt',
  'vtt',
  'diff',
  'patch',
  'gitignore',
  'dockerignore',
  'editorconfig',
  'lock',
])

const TEXT_FILENAMES = new Set([
  'dockerfile',
  'makefile',
  'readme',
  'license',
  'changelog',
  '.env',
  '.gitignore',
  '.dockerignore',
  '.editorconfig',
  '.npmrc',
  '.prettierrc',
])

const BROWSER_IMAGES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/bmp',
  'image/svg+xml',
  'image/x-icon',
  'image/vnd.microsoft.icon',
  'image/apng',
])

export function extensionOf(name: string): string {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(i + 1).toLowerCase() : ''
}

export function previewKind(name: string, mime: string | null): PreviewKind {
  const ext = extensionOf(name)
  if (TEXT_EXTENSIONS.has(ext) || TEXT_FILENAMES.has(name.toLowerCase())) {
    return 'text'
  }
  if (!mime) return 'none'
  if (BROWSER_IMAGES.has(mime)) return 'image'
  if (mime.startsWith('video/')) return 'video'
  if (mime.startsWith('audio/')) return 'audio'
  if (mime === 'application/pdf') return 'pdf'
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    mime === 'application/javascript'
  ) {
    return 'text'
  }
  return 'none'
}

/** Text previews above this size are not loaded inline. */
export const MAX_TEXT_PREVIEW_BYTES = 2 * 1024 * 1024
