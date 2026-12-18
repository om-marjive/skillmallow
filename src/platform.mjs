export const windows=/Windows NT/.test(globalThis.navigator?.userAgent??'')
export const shortcut=windows?'Ctrl K':'⌘ K'
export const managerName=windows?'File Explorer':'Finder'
export const bin=windows?'the Recycle Bin':'Trash'
export const manifestPath=folder=>folder+(windows?'\\':'/')+'SKILL.md'
export const skillFolder=path=>path.replace(/[\\/]SKILL\.md$/i,'')
