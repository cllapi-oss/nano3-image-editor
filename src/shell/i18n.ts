import { create } from 'zustand'

const zh = {
  title: 'Nano3图片编辑器',
  tagline: '点哪改哪，一句话改图',
  keyPh: '粘贴 cllapi 密钥（sk-…）',
  remember: '记住',
  clear: '清除',
  noKey: '没有密钥？去 cllapi 注册 →',
  pricing: '价格',
  keyTip: '只在官方页面或你自己部署的页面里粘贴密钥；建议为这个工具单独建一把带花费上限的密钥。密钥只存在你自己的浏览器里，只发给 cllapi 接口。',
  keyOk: '密钥可以用',
  keyBad: '密钥不对或已失效',
  keyNet: '暂时没连上接口，密钥先保存了',
  needKey: '先在右上角粘贴 cllapi 密钥',
  drop: '拖一张图到这里，或点击选择 / 直接粘贴',
  dropSub: '支持 PNG、JPEG、WebP。图片只存在你的浏览器里。',
  open: '打开编辑',
  del: '删除',
  delAsk: '从列表里删掉这张图？（只删本机，不影响已下载的文件）',
  running: '生成中…',
  failed: '没成功',
  backup: '换官转线路重试（¥0.20 起）',
  footer: '开源 · MIT · 按 cllapi 正常价格计费',
  notGoogle: '本项目与 Google 无关，Nano Banana 是 Google 的模型名。',
  lang: 'EN',
}
const en: typeof zh = {
  title: 'Nano3 Image Editor',
  tagline: 'Click any object, describe the change in one sentence',
  keyPh: 'Paste your cllapi key (sk-…)',
  remember: 'Remember',
  clear: 'Clear',
  noKey: 'No key? Sign up at cllapi →',
  pricing: 'Pricing',
  keyTip: 'Only paste your key into the official page or a copy you deployed yourself; we suggest a separate key with a spending limit. The key stays in your browser and is only sent to the cllapi API.',
  keyOk: 'Key works',
  keyBad: 'Key is wrong or revoked',
  keyNet: 'Could not reach the API; key saved anyway',
  needKey: 'Paste your cllapi key first (top right)',
  drop: 'Drop an image here, click to choose, or paste',
  dropSub: 'PNG, JPEG or WebP. Images stay in your browser.',
  open: 'Edit',
  del: 'Delete',
  delAsk: 'Remove this image from the list? (local only)',
  running: 'Generating…',
  failed: 'Failed',
  backup: 'Retry on the official line (from ¥0.20)',
  footer: 'Open source · MIT · billed at normal cllapi prices',
  notGoogle: 'Not affiliated with Google. Nano Banana is a Google model name.',
  lang: '中文',
}
const L = 'nano3-editor-lang'
function first(): 'zh' | 'en' {
  try {
    const v = localStorage.getItem(L)
    if (v === 'zh' || v === 'en') return v
  } catch {
    /* ignore */
  }
  return /^zh/i.test(navigator.language || 'zh') ? 'zh' : 'en'
}
export const useLang = create<{ lang: 'zh' | 'en' }>(() => ({ lang: first() }))
export function toggleLang(): void {
  const lang = useLang.getState().lang === 'zh' ? 'en' : 'zh'
  useLang.setState({ lang })
  try {
    localStorage.setItem(L, lang)
  } catch {
    /* ignore */
  }
}
export function useT(): typeof zh {
  return useLang((s) => s.lang) === 'zh' ? zh : en
}
