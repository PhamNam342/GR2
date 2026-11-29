/** Token màu / khoảng cách theo Figma "Design system v2" */
export const colors = {
  brand: '#316bee',
  brandSoft: '#eef4ff',
  text: '#182230',
  text2: '#667085',
  text3: '#98a2b3',
  page: '#f5f7fb',
  card: '#ffffff',
  border: '#e3e8f0',
  success: '#079455',
  successSoft: '#ecfdf3',
  danger: '#d92d20',
  dangerSoft: '#fef3f2',
  warning: '#dc6803',
  warningSoft: '#fffaeb',
} as const;

export const radius = { control: 8, card: 12, pill: 999 } as const;

export const shadow = {
  shadowColor: '#101828',
  shadowOpacity: 0.06,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 2,
} as const;
