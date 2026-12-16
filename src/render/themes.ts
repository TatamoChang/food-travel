/** Visual themes: backdrop illustration (src/assets/themes/<id>.svg) and UI palette. The choice is a per-device preference, not part of the save. */
export interface Theme {
  id: string;
  name: string;
  description: string;
  /** Screen colour behind everything (and around the 360x720 view on wide screens). */
  background: number;
  /** Board cell fill; translucent when a backdrop should show through. */
  cell: number;
  cellAlpha: number;
  storyCard: number;
  randomCard: number;
  cardAlpha: number;
  /** Story card title and toast border. */
  accent: number;
  /** "隨機訂單" label. */
  subtle: number;
  button: number;
  prepFrame: number;
  spiceFrame: number;
  /** Main text on cards; requirement counts once met; secondary text (rewards, empty-slot hints). */
  text: number;
  ready: number;
  muted: number;
  /** Boss story card fill. */
  bossCard: number;
  bossText: number;
  /** Second board cell colour for a checkerboard; omit for a plain board. */
  cellAlt?: number;
  /** Tray drawn behind the board cells; omit to let the backdrop show between cells. */
  boardFrame?: number;
  /** Tile behind a generator. */
  generatorTile?: number;
  /** Disabled button fill and label. */
  buttonOff?: number;
  buttonOffText?: number;
  /** Outline of buttons and cards; omit for the comic ink outline. */
  outline?: number;
  /** HUD pill fill and text; omit for translucent black pills with white text. */
  pill?: number;
  pillText?: number;
  /** Glossy buttons (lighter top half and shine) to match the painted icons. */
  glossyButtons?: boolean;
}

/** Text colours shared by the dark themes. */
const DARK_TEXT = { text: 0xffffff, ready: 0x8fe388, muted: 0xd8cbb8, bossCard: 0x4a2020, bossText: 0xff8a7a } as const;

export const THEMES: readonly Theme[] = [
  {
    id: "classic",
    name: "經典",
    description: "原本的深色木紋配色",
    background: 0x1f1a17,
    cell: 0x2a2420,
    cellAlpha: 1,
    storyCard: 0x3d3028,
    randomCard: 0x2c3a4a,
    cardAlpha: 1,
    accent: 0xffd27a,
    subtle: 0x9fc3e8,
    button: 0x3f9d4f,
    prepFrame: 0x6b5235,
    spiceFrame: 0x4f6138,
    ...DARK_TEXT,
  },
  {
    id: "taipei",
    name: "台灣台北",
    description: "台北 101、夜空與紅燈籠",
    background: 0x241a40,
    cell: 0x1c1230,
    cellAlpha: 0.62,
    storyCard: 0x5a1f2b,
    randomCard: 0x3a2350,
    cardAlpha: 0.92,
    accent: 0xffd34d,
    subtle: 0xf2a6a0,
    button: 0xc8382e,
    prepFrame: 0xe0a63a,
    spiceFrame: 0x4fb3a5,
    ...DARK_TEXT,
  },
  {
    id: "newyork",
    name: "美國紐約",
    description: "帝國大廈、自由女神與黃色計程車",
    background: 0x2f5f9a,
    cell: 0x1d2a3a,
    cellAlpha: 0.6,
    storyCard: 0x23344d,
    randomCard: 0x2f4560,
    cardAlpha: 0.92,
    accent: 0xffd34d,
    subtle: 0xa8d0f0,
    button: 0xd98e04,
    prepFrame: 0xf2c230,
    spiceFrame: 0x5fa88f,
    ...DARK_TEXT,
  },
  {
    id: "paris",
    name: "法國巴黎",
    description: "艾菲爾鐵塔、粉紫天空與塞納河",
    background: 0x5c4d82,
    cell: 0x2d2a45,
    cellAlpha: 0.55,
    storyCard: 0x3d3560,
    randomCard: 0x4a4470,
    cardAlpha: 0.92,
    accent: 0xffc8dc,
    subtle: 0xd8c8f0,
    button: 0x7a5cc4,
    prepFrame: 0xd4a5c0,
    spiceFrame: 0x8fb3d9,
    ...DARK_TEXT,
  },
  {
    id: "halloween",
    name: "萬聖節",
    description: "滿月、鬼屋、蝙蝠與南瓜燈",
    background: 0x1d1238,
    cell: 0x1a1028,
    cellAlpha: 0.62,
    storyCard: 0x3a1f4f,
    randomCard: 0x2e2244,
    cardAlpha: 0.92,
    accent: 0xffb02e,
    subtle: 0xc8b0f0,
    button: 0xe0701e,
    prepFrame: 0xf28c28,
    spiceFrame: 0x8bc34a,
    ...DARK_TEXT,
  },
  {
    id: "beach",
    name: "陽光海灘",
    description: "米白格子棋盤、白色訂單卡與明亮的海灘",
    background: 0x8fd3f0,
    cell: 0xfbf0d9,
    cellAlt: 0xf3e2bf,
    boardFrame: 0xe2bf84,
    generatorTile: 0xfff6e2,
    buttonOff: 0xd9ccb8,
    buttonOffText: 0x8f7f6a,
    outline: 0x8a5a2a,
    glossyButtons: true,
    pill: 0xfffaf0,
    pillText: 0x5a3a22,
    cellAlpha: 1,
    storyCard: 0xfffaf0,
    randomCard: 0xffffff,
    cardAlpha: 0.97,
    accent: 0xe07a1f,
    subtle: 0x3d8ec4,
    button: 0x5cc94a,
    prepFrame: 0xd9a55a,
    spiceFrame: 0x7fbf5a,
    text: 0x5a3a22,
    ready: 0x2f9a3a,
    muted: 0x9a7a5a,
    bossCard: 0xffe3dc,
    bossText: 0xc8382e,
  },
];

/** Button colours the player can pick in ⚙️ settings; "theme" keeps each theme's own colour. Per-device, like the theme. */
export const BUTTON_COLORS: readonly { id: string; name: string; swatch: string; color?: number }[] = [
  { id: "theme", name: "主題預設", swatch: "🎨" },
  { id: "green", name: "亮綠", swatch: "🟢", color: 0x5cc94a },
  { id: "orange", name: "暖橘", swatch: "🟠", color: 0xffa21f },
  { id: "blue", name: "天藍", swatch: "🔵", color: 0x3fb0e8 },
];

const BUTTON_KEY = "food_travel_button_color";

/** Button fill for a theme under the chosen button colour (unknown ids fall back to the theme's own). */
export function buttonColorFor(theme: Theme, choiceId: string): number {
  return BUTTON_COLORS.find((c) => c.id === choiceId)?.color ?? theme.button;
}

export function loadButtonColorId(): string {
  try {
    const id = localStorage.getItem(BUTTON_KEY) ?? "";
    return BUTTON_COLORS.some((c) => c.id === id) ? id : "theme";
  } catch {
    return "theme";
  }
}

export function saveButtonColorId(id: string) {
  try {
    localStorage.setItem(BUTTON_KEY, id);
  } catch {
    // Storage unavailable; the choice just won't persist.
  }
}

const KEY = "food_travel_theme";

export function getTheme(id: string): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export function loadThemeId(): string {
  try {
    return getTheme(localStorage.getItem(KEY) ?? "").id;
  } catch {
    return THEMES[0].id;
  }
}

export function saveThemeId(id: string) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Storage unavailable; the theme just won't persist.
  }
}
