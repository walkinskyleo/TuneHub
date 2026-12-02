/** 从文件名或工程名生成安全的导出文件名主体。 */
export function safeBaseName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '').trim();
  const cleaned = base
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/[. ]+$/, '')
    .slice(0, 120);
  return cleaned || 'audio';
}
