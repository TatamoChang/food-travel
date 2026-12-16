import { Graphics } from "pixi.js";
import { PANEL_W, PANEL_X, ScrollPanel } from "./Panel";
import { makeText } from "./ui";

const ROW_H = 76;

export interface SettingsItem {
  label: string;
  description: string;
  run: () => void;
}

/** A menu of rows (description + one button): the ⚙️ settings, and sub-menus such as the button colour. Items are read on each open so they can show the current choice. */
export class SettingsView extends ScrollPanel {
  constructor(
    title: string,
    private readonly icon: string,
    private readonly items: () => SettingsItem[],
  ) {
    super(title);
  }

  open() {
    const items = this.items();
    this.build(this.icon, (list) => {
      items.forEach((item, i) => {
        const y = i * ROW_H;
        list.addChild(new Graphics().roundRect(PANEL_X + 12, y, PANEL_W - 24, ROW_H - 8, 10).fill(0x3d3028).stroke({ width: 2, color: 0x1d1712 }));
        list.addChild(makeText(item.description, PANEL_X + 24, y + 10, 13, 0xd8cbb8, PANEL_W - 150));
        this.button(list, { x: PANEL_X + PANEL_W - 128, y: y + 14, w: 104, h: 40 }, item.label, true, () => {
          this.close();
          item.run();
        });
      });
      return items.length * ROW_H;
    });
  }
}
