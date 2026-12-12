import { Graphics } from "pixi.js";
import { PANEL_W, PANEL_X, ScrollPanel } from "./Panel";
import { makeText } from "./ui";

const ROW_H = 76;

/** Settings menu behind the ⚙️ button: replay the walkthrough, change theme. */
export class SettingsView extends ScrollPanel {
  constructor(private readonly items: { label: string; description: string; run: () => void }[]) {
    super("設定");
  }

  open() {
    this.build("⚙️", (list) => {
      this.items.forEach((item, i) => {
        const y = i * ROW_H;
        list.addChild(new Graphics().roundRect(PANEL_X + 12, y, PANEL_W - 24, ROW_H - 8, 10).fill(0x3d3028).stroke({ width: 2, color: 0x1d1712 }));
        list.addChild(makeText(item.description, PANEL_X + 24, y + 10, 13, 0xd8cbb8, PANEL_W - 150));
        this.button(list, { x: PANEL_X + PANEL_W - 128, y: y + 14, w: 104, h: 40 }, item.label, true, () => {
          this.close();
          item.run();
        });
      });
      return this.items.length * ROW_H;
    });
  }
}
