export const EDITOR_NAME = 'Nano3图片编辑器'

export function editorStep(n: { snap?: { ed?: string; ly?: string; edit?: unknown; inpaint?: unknown; bg?: boolean; prompt?: string; tool?: { kind?: string } }; er?: string; title?: string }): string {
  const s = n.snap
  if (s?.ed) return s.ed
  if (s?.edit) return s.inpaint ? '局部重绘' : s.bg ? '移除背景' : s.tool?.kind === 'outpaint' ? '扩图' : '改图'
  if (s?.ly) return '改图层'
  if (s?.bg && (s.prompt || '').startsWith('图 2 是标注图：在图 1 上用编号 1 的彩色方框标出了要提取的东西')) return '提取'
  if (n.er) return n.title === '调色' ? '调色' : '裁剪'
  return ''
}
export const EDITED_WHY = `这张是${EDITOR_NAME}出的图，要再改就选中它点工具条上的「${EDITOR_NAME}」`
