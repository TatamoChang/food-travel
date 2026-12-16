import { Container, Graphics, Rectangle, Text } from "pixi.js";

export type { Rect } from "./layout";
import type { Rect } from "./layout";

/** Like makeText, but shortens `str` with "…" until it fits in `maxW` on one line. */
export function fitText(str: string, x: number, y: number, size: number, fill: number, maxW: number): Text {
  const t = makeText(str, x, y, size, fill);
  let s = str;
  while (t.width > maxW && s.length > 1) {
    s = s.slice(0, -1);
    t.text = `${s}…`;
  }
  return t;
}

/** Non-interactive label. The stage is "static", so descendants inherit hit-testing; "none" keeps a label from swallowing clicks meant for what is beneath it. */
export function makeText(str: string, x: number, y: number, size: number, fill = 0xffffff, wrap = 0): Text {
  const t = new Text({
    text: str,
    style: { fill, fontSize: size, wordWrap: wrap > 0, wordWrapWidth: wrap, breakWords: true },
  });
  t.position.set(x, y);
  t.eventMode = "none";
  return t;
}

/** Button look; the active theme sets it. */
export interface ButtonStyle {
  /** Fill of enabled buttons. */
  color: number;
  /** Disabled button fill and label; light themes use a pale grey. */
  off: number;
  offText: number;
  /** Outline colour and width (dark themes: comic ink; light themes: a thinner warm brown). */
  outline: number;
  outlineWidth: number;
  /** Glossy face: lighter upper half and a bright highlight, like the item icons. */
  glossy: boolean;
}

let buttonStyle: ButtonStyle = { color: 0x3f9d4f, off: 0x5c5650, offText: 0xb5ad9f, outline: 0x1d1712, outlineWidth: 2.5, glossy: false };

export function setButtonStyle(style: ButtonStyle) {
  buttonStyle = style;
}

/** Comic-style outline colour, shared with the item icons. */
export const INK = 0x1d1712;
/** Depth of a button's lip below its face. */
const LIP = 3;

/** `color` darkened towards black by `f` (0 = unchanged, 1 = black). */
/** `color` lightened towards white by `f` (0 = unchanged, 1 = white). */
export function tint(color: number, f: number): number {
  const ch = (v: number) => Math.round(v + (255 - v) * f);
  return (ch((color >> 16) & 0xff) << 16) | (ch((color >> 8) & 0xff) << 8) | ch(color & 0xff);
}

export function shade(color: number, f: number): number {
  const k = 1 - f;
  const r = Math.round(((color >> 16) & 0xff) * k);
  const g = Math.round(((color >> 8) & 0xff) * k);
  const b = Math.round((color & 0xff) * k);
  return (r << 16) | (g << 8) | b;
}

/** Emoji runs (with their variation selector) in a button label. */
const EMOJI = /(\p{Extended_Pictographic}\uFE0F?)/u;

/**
 * Button label centred in `rect`. Words get an outline in the button's dark shade; emoji are drawn
 * without it so they keep their own colours, and on glossy buttons a leading emoji sits on a pale badge.
 */
function buttonLabel(label: string, fontSize: number, enabled: boolean, base: number, rect: Rect): Container {
  const st = buttonStyle;
  const row = new Container();
  let x = 0;
  label.split(EMOJI).forEach((part, i) => {
    if (!part) return;
    const emoji = i % 2 === 1;
    const t = makeText(part, x, 0, fontSize, enabled ? 0xffffff : st.offText);
    if (emoji) {
      if (!enabled) t.alpha = 0.55;
      if (st.glossy && x === 0) {
        const r = fontSize * 0.95;
        row.addChild(new Graphics().circle(t.width / 2, t.height / 2, r).fill({ color: 0xfffaf0, alpha: enabled ? 0.9 : 0.5 }));
        x += r - t.width / 2 + 2;
      }
    } else if (enabled) {
      t.style.stroke = { color: shade(base, st.glossy ? 0.4 : 0.6), width: 3 };
    }
    row.addChild(t);
    x += t.width;
  });
  const b = row.getLocalBounds();
  row.position.set((rect.w - b.width) / 2 - b.x, (rect.h - row.height) / 2 - b.y);
  return row;
}

/**
 * Comic-style button: ink outline, a highlight band and a darker lip underneath that it presses into.
 * Disabled buttons are flat grey and take no input.
 */
export function addButton(parent: Container, rect: Rect, label: string, enabled: boolean, onTap: () => void, fontSize = 13) {
  const c = new Container();
  c.position.set(rect.x, rect.y);
  const st = buttonStyle;
  const base = enabled ? st.color : st.off;
  const stroke = { width: st.outlineWidth, color: st.outline };
  const lip = new Graphics().roundRect(0, LIP, rect.w, rect.h, 9).fill(shade(base, st.glossy ? 0.3 : 0.45)).stroke(stroke);
  const face = new Container();
  const g = new Graphics().roundRect(0, 0, rect.w, rect.h, 9).fill(base);
  if (st.glossy) {
    // Lighter upper half, then a soft white shine near the top edge.
    g.roundRect(0, 0, rect.w, rect.h * 0.55, 9).fill(tint(base, enabled ? 0.22 : 0.15));
    g.roundRect(6, 3, rect.w - 12, Math.max(3, rect.h * 0.22), 6).fill({ color: 0xffffff, alpha: enabled ? 0.45 : 0.25 });
  } else {
    g.roundRect(5, 3, rect.w - 10, Math.max(3, rect.h * 0.3), 6).fill({ color: 0xffffff, alpha: enabled ? 0.22 : 0.07 });
  }
  g.roundRect(0, 0, rect.w, rect.h, 9).stroke(stroke);
  face.addChild(g, buttonLabel(label, fontSize, enabled, base, rect));
  c.addChild(lip, face);
  if (enabled) {
    c.eventMode = "static";
    c.cursor = "pointer";
    c.hitArea = new Rectangle(0, 0, rect.w, rect.h + LIP);
    const press = (down: boolean) => (face.y = down ? LIP - 1 : 0);
    c.on("pointerdown", () => press(true));
    c.on("pointerup", () => press(false));
    c.on("pointerupoutside", () => press(false));
    c.on("pointertap", onTap);
  } else {
    c.eventMode = "none";
  }
  parent.addChild(c);
}

/**
 * Comic-style card: soft drop shadow, body (optionally translucent), ink outline,
 * and an optional inner accent frame (e.g. green when an order can be delivered).
 */
export function drawCard(parent: Container, rect: Rect, color: number, alpha = 1, accent?: number, radius = 12, outline = INK) {
  const g = new Graphics();
  g.roundRect(rect.x + 3, rect.y + 4, rect.w, rect.h, radius).fill({ color: 0x000000, alpha: outline === INK ? 0.28 : 0.14 });
  g.roundRect(rect.x, rect.y, rect.w, rect.h, radius).fill({ color, alpha }).stroke({ width: outline === INK ? 2.5 : 2, color: outline });
  if (accent !== undefined) g.roundRect(rect.x + 3, rect.y + 3, rect.w - 6, rect.h - 6, radius - 3).stroke({ width: 3, color: accent });
  g.eventMode = "none";
  parent.addChild(g);
  return g;
}
