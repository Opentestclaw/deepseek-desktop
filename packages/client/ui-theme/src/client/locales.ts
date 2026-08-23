/** `settings.theme` namespace dictionaries (the Appearance and font-size rows' copy). */

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'appearance.title': '外观',
  'appearance.light': '浅色',
  'appearance.dark': '深色',
  'appearance.system': '跟随系统',
  'appearance.dream.title': 'Dream Skin 皮肤',
  'appearance.dream.default': '当前使用项目默认皮肤',
  'appearance.dream.active': '当前使用：{name}',
  'appearance.dream.import': '导入 ZIP',
  'appearance.dream.importing': '正在导入…',
  'appearance.dream.restore': '恢复默认',
  'appearance.dream.invalid': '导入失败，请检查主题包格式',
  'fontSize.title': '字号大小',
  'fontSize.description': '仅影响会话内容的字号',
  'fontSize.unit': 'px',
  'fontSize.increase': '增大字号',
  'fontSize.decrease': '减小字号',
} satisfies Record<string, string>

/** The settings.theme namespace key union. */
export type ThemeKey = keyof typeof zh

/** English dictionary, checked complete against the zh key set. */
export const en = {
  'appearance.title': 'Appearance',
  'appearance.light': 'Light',
  'appearance.dark': 'Dark',
  'appearance.system': 'System',
  'appearance.dream.title': 'Dream Skin',
  'appearance.dream.default': 'Using the project default skin',
  'appearance.dream.active': 'Active: {name}',
  'appearance.dream.import': 'Import ZIP',
  'appearance.dream.importing': 'Importing…',
  'appearance.dream.restore': 'Restore default',
  'appearance.dream.invalid': 'Import failed. Check the theme package format.',
  'fontSize.title': 'Font size',
  'fontSize.description': 'Only affects conversation content',
  'fontSize.unit': 'px',
  'fontSize.increase': 'Increase font size',
  'fontSize.decrease': 'Decrease font size',
} satisfies Record<ThemeKey, string>
