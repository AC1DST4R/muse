export interface ThemeDef {
  id: string;
  name: string;
  swatch: [string, string, string];
  mode: 'dark' | 'light';
}

export const THEMES: ThemeDef[] = [
  { id: 'midnight', name: 'Midnight Mint', swatch: ['#0a0f16', '#38e2b0', '#7c5cff'], mode: 'dark' },
  { id: 'carbon', name: 'Carbon', swatch: ['#101214', '#e9ecef', '#3ddc97'], mode: 'dark' },
  { id: 'violet', name: 'Ultraviolet', swatch: ['#120d20', '#a78bfa', '#f472b6'], mode: 'dark' },
  { id: 'sunset', name: 'Sunset Tape', swatch: ['#16100d', '#ff9f5a', '#ff5d73'], mode: 'dark' },
  { id: 'ocean', name: 'Deep Ocean', swatch: ['#06131a', '#3ec6d8', '#5b8cff'], mode: 'dark' },
  { id: 'rose', name: 'Rosé', swatch: ['#170f14', '#f472b6', '#fb923c'], mode: 'dark' },
  { id: 'forest', name: 'Forest', swatch: ['#0a120e', '#7fce6b', '#e2c56a'], mode: 'dark' },
  { id: 'daylight', name: 'Daylight', swatch: ['#f6f7f9', '#0f766e', '#4f46e5'], mode: 'light' },
  { id: 'paper', name: 'Paper', swatch: ['#f4efe7', '#a3542a', '#4b6b4a'], mode: 'light' },
];

export function themeById(id: string): ThemeDef {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0];
}
