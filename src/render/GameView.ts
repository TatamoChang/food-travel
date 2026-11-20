import { Application, Container, Graphics, Rectangle, type Text, type FederatedPointerEvent } from "pixi.js";
import { Board, COLS, ROWS } from "../core/board";
import { Game, STATIONS, STATION_SLOTS, type StationId, type TapResult } from "../core/game";
import { story, type Requirement } from "../core/orders";
import { getItem, itemLabel, recipeFor, type RecipeTier } from "../core/registry";
import { STATION_NAMES } from "../core/shop";
import {
  BOARD_X,
  BOARD_Y,
  CELL,
  GRID_Y,
  STORY_CARD,
  VIEW_H,
  VIEW_W,
  fitViewHeight,
  navRect,
  randomCardRect,
} from "./layout";
import { ShopView } from "./ShopView";
import { RecipeView } from "./RecipeView";
import { WarehouseView } from "./WarehouseView";
import { backdropSprite, iconSprite } from "./icons";
import { SettingsView } from "./SettingsView";
import { ThemeView } from "./ThemeView";
import { TutorialView } from "./TutorialView";
import { getTheme, loadThemeId, saveThemeId, type Theme } from "./themes";
import { prepSlotHint } from "./slotHint";
import { addButton, fitText, makeText, setButtonColor, type Rect } from "./ui";

const DRAG_THRESHOLD = 6;
/** Icon size and row height on random order cards. */
const ICON_SMALL = 26;
const REQ_ROW_H = 30;
/** Icon size and column width on the story card. */
const STORY_ICON = 32;
const STORY_COL = 48;
/** Highlight of an order that can be delivered now, and the badge on items an order needs. */
const READY = 0x8fe388;
const NEEDED_BADGE = 0x3fa34d;
const TOAST_MS = 2500;
/** Toasts with a button stay longer so there is time to tap it. */
const ACTION_TOAST_MS = 4000;

interface Toast {
  text: string;
  /** Toasts with the same key are not queued twice; defaults to the text. */
  key?: string;
  action?: { label: string; run: () => void };
}

const CHAIN_COLORS: Record<string, number> = {
  pizza: 0xe8b04a,
  sushi: 0x6fbf73,
  croissant: 0xe07a5f,
  salt: 0xc9d3dd,
  spice: 0x9a6b3f,
  coin: 0xf2c230,
  energy: 0x5cc8f0,
};

const TIER_COLORS: Record<RecipeTier, number> = { daily: 0xffd27a, green: 0x4caf50, orange: 0xf08a24, red: 0xe0483a };

interface Drag {
  from: number;
  node: Container;
  startX: number;
  startY: number;
  offX: number;
  offY: number;
  moved: boolean;
}

export class GameView {
  private readonly root = new Container();
  /** Theme illustration behind everything. */
  private readonly backdrop = new Container();
  private readonly layer = new Container();
  /** Energy and coin pills; their text changes every frame. */
  private readonly hudEnergy: Text;
  private readonly hudCoins: Text;
  private readonly shop: ShopView;
  private readonly warehouse: WarehouseView;
  private readonly recipes: RecipeView;
  private readonly themes: ThemeView;
  private readonly settings: SettingsView;
  private readonly tutorial: TutorialView;
  private theme: Theme = getTheme(loadThemeId());
  private readonly toast = new Container();
  private toastUntil = 0;
  private toastKey: string | null = null;
  private readonly toastQueue: Toast[] = [];
  private drag: Drag | null = null;

  constructor(
    private readonly app: Application,
    private readonly game: Game,
    private readonly onChange: () => void,
  ) {
    this.root.addChild(this.backdrop, this.layer);
    const pill = (x: number, w: number) => new Graphics().roundRect(x, 6, w, 34, 17).fill({ color: 0x000000, alpha: 0.5 });
    this.hudEnergy = makeText("", 22, 13, 15);
    this.hudCoins = makeText("", 160, 13, 15);
    for (const t of [this.hudEnergy, this.hudCoins]) t.style.stroke = { color: 0x1d1712, width: 3 };
    this.root.addChild(pill(10, 138), pill(154, 104), this.hudEnergy, this.hudCoins);
    // Panel actions can change the stations and board, so redraw before saving.
    const changed = () => {
      this.render();
      onChange();
    };
    this.shop = new ShopView(game, changed);
    this.warehouse = new WarehouseView(game, changed);
    this.recipes = new RecipeView(game);
    this.themes = new ThemeView(game, (id) => this.applyTheme(id), changed);
    this.tutorial = new TutorialView(() => this.theme.accent);
    this.settings = new SettingsView([
      { label: "❓ 說明", description: "從頭重看畫面說明", run: () => this.tutorial.replay() },
      { label: "🎨 主題", description: "購買與切換畫面主題", run: () => this.themes.open(this.theme.id) },
    ]);
    this.toast.eventMode = "none";
    this.root.addChild(
      this.shop.container,
      this.warehouse.container,
      this.recipes.container,
      this.themes.container,
      this.settings.container,
      this.toast,
      this.tutorial.container,
    );
    app.stage.addChild(this.root);

    app.stage.eventMode = "static";
    app.stage.hitArea = app.screen;
    app.stage.on("pointermove", (e) => this.onMove(e));
    app.stage.on("pointerup", (e) => this.onUp(e));
    app.stage.on("pointerupoutside", (e) => this.onUp(e));
    app.renderer.on("resize", () => this.fit());
    app.ticker.add(() => this.updateHud());

    this.fit();
    this.applyTheme(this.theme.id);
    this.tutorial.showUnseen();
  }

  /** Switch theme: palette, button colour and backdrop; remembered on this device. A theme not owned falls back to classic. */
  applyTheme(id: string) {
    this.theme = getTheme(this.game.isThemeOwned(id) ? id : "classic");
    saveThemeId(this.theme.id);
    setButtonColor(this.theme.button);
    this.app.renderer.background.color = this.theme.background;
    this.drawBackdrop();
    this.render();
  }

  /** Theme art (drawn for 360x720) scaled to cover the current view height, centred horizontally. */
  private drawBackdrop() {
    this.backdrop.removeChildren().forEach((c) => c.destroy());
    const scale = VIEW_H / 720;
    const art = backdropSprite(this.theme.id, (VIEW_W - VIEW_W * scale) / 2, 0, scale);
    if (art) this.backdrop.addChild(art);
  }

  /** Scale the view to the window; on a taller or shorter screen the view height changes and everything is redrawn. */
  private fit() {
    const { width, height } = this.app.screen;
    const before = VIEW_H;
    fitViewHeight(width, height);
    const s = Math.min(width / VIEW_W, height / VIEW_H);
    this.root.scale.set(s);
    this.root.position.set((width - VIEW_W * s) / 2, (height - VIEW_H * s) / 2);
    if (VIEW_H !== before) {
      this.drawBackdrop();
      this.render();
    }
  }

  private updateHud() {
    this.game.tick();
    this.shop.update();
    const now = Date.now();
    const e = this.game.energy;
    const next = e.msToNext(now);
    const timer = next > 0 ? ` ${this.game.activeCharge ? "🔌" : ""}${Math.ceil(next / 1000)}s` : "";
    this.hudEnergy.text = `⚡${e.value}/${e.max}${timer}`;
    this.hudCoins.text = `🪙${this.game.coins}`;
    this.updateToast(now);
  }

  /** Queue a toast unless the same text is already showing or waiting (e.g. repeated taps on a full board). */
  private notify(toast: Toast) {
    const key = toast.key ?? toast.text;
    if (this.toastKey === key || this.toastQueue.some((t) => (t.key ?? t.text) === key)) return;
    this.toastQueue.push(toast);
  }

  /** Show game notices and view toasts one at a time near the middle of the screen. */
  private updateToast(now: number) {
    for (const text of this.game.notices.splice(0)) this.notify({ text });
    if (now < this.toastUntil) return;
    this.toast.removeChildren().forEach((c) => c.destroy());
    this.toastKey = null;
    const next = this.toastQueue.shift();
    if (!next) return;
    const t = makeText(next.text, 0, 0, 15, 0xffffff);
    const btnW = next.action ? 86 : 0;
    const w = t.width + 28 + (next.action ? btnW + 8 : 0);
    const h = Math.max(t.height + 20, next.action ? 44 : 0);
    const x = (VIEW_W - w) / 2;
    const y = GRID_Y + 54;
    t.position.set(x + 14, y + (h - t.height) / 2);
    this.toast.addChild(new Graphics().roundRect(x, y, w, h, 12).fill({ color: 0x000000, alpha: 0.85 }).stroke({ width: 2, color: this.theme.accent }), t);
    // Only a toast with a button takes input; plain ones let taps through to the board.
    this.toast.eventMode = next.action ? "passive" : "none";
    if (next.action) {
      const { run, label } = next.action;
      addButton(this.toast, { x: x + w - btnW - 8, y: y + 7, w: btnW, h: h - 14 }, label, true, () => {
        this.toastUntil = 0; // cleared on the next frame, not mid-tap
        run();
      });
    }
    this.toastKey = next.key ?? next.text;
    this.toastUntil = now + (next.action ? ACTION_TOAST_MS : TOAST_MS);
  }

  /** Tell the player why tapping a generator did nothing. */
  private explainTap(result: TapResult) {
    if (result.ok) return;
    if (result.reason === "board-full") {
      this.notify({ text: "📦 棋盤滿了，先合成或交付騰出空位" });
    } else if (result.reason === "no-energy") {
      const secs = Math.ceil(this.game.energy.msToNext(Date.now()) / 1000);
      const wait = secs > 0 ? `，${secs} 秒後 +1` : "";
      this.notify({ text: `⚡ 電力不足${wait}`, key: "no-energy", action: { label: "🛒 買電力", run: () => this.shop.open("energy") } });
    }
  }

  private cellRect(i: number): Rect {
    return { x: BOARD_X + Board.col(i) * CELL, y: GRID_Y + Board.row(i) * CELL, w: CELL, h: CELL };
  }

  private slotRect(station: StationId, slot: number): Rect {
    return { x: BOARD_X + Game.spawnOrigin(station, slot) * CELL, y: BOARD_Y, w: CELL, h: CELL };
  }

  /** Normal grid cell under a point; the station row is not a drop target. */
  private cellAt(x: number, y: number): number | null {
    const c = Math.floor((x - BOARD_X) / CELL);
    const r = Math.floor((y - GRID_Y) / CELL);
    return c >= 0 && c < COLS && r >= 0 && r < ROWS ? r * COLS + c : null;
  }

  render() {
    this.layer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.drawTopButtons();
    this.drawOrders();
    this.drawStations();
    this.drawBoard();
    this.drawNav();
    this.updateHud();
  }

  /** Random-order requirement rows: icon, then the name (shortened to fit) over "tier have/need". */
  private drawRequirements(reqs: readonly Requirement[], x: number, y: number, w: number) {
    reqs.forEach((r, i) => {
      const info = getItem(r.itemId)!;
      const have = this.game.board.count(r.itemId);
      const iy = y + i * REQ_ROW_H;
      const icon = iconSprite(r.itemId, x, iy + 1, ICON_SMALL);
      if (icon) this.layer.addChild(icon);
      const tx = x + ICON_SMALL + 3;
      const color = have >= r.count ? READY : 0xffffff;
      this.layer.addChild(fitText(info.name, tx, iy - 1, 12, color, x + w - tx));
      this.layer.addChild(makeText(`${itemLabel(r.itemId)} ${Math.min(have, r.count)}/${r.count}`, tx, iy + 13, 12, color));
    });
  }

  /** Story requirements as icon columns with "tier have/need" underneath; tap one to see the dish name. */
  private drawStoryRequirements(reqs: readonly Requirement[], x: number, y: number) {
    reqs.forEach((r, i) => {
      const have = this.game.board.count(r.itemId);
      const cx = x + i * STORY_COL;
      const icon = iconSprite(r.itemId, cx + (STORY_COL - STORY_ICON) / 2, y, STORY_ICON);
      if (icon) this.layer.addChild(icon);
      const label = `${itemLabel(r.itemId)} ${Math.min(have, r.count)}/${r.count}`;
      const t = makeText(label, 0, y + STORY_ICON + 2, 12, have >= r.count ? READY : 0xffffff);
      t.x = cx + (STORY_COL - t.width) / 2;
      const hit = new Graphics().rect(cx, y - 2, STORY_COL, STORY_ICON + 20).fill({ color: 0x000000, alpha: 0.001 });
      hit.eventMode = "static";
      hit.cursor = "pointer";
      hit.on("pointertap", () => this.notify({ text: `${getItem(r.itemId)!.name}　${label}` }));
      this.layer.addChild(hit, t);
    });
  }

  /** Button whose action mutates the game; the board is redrawn and the save hook fires afterwards. */
  private button(rect: Rect, label: string, enabled: boolean, action: () => void) {
    addButton(this.layer, rect, label, enabled, () => {
      action();
      this.render();
      this.onChange();
    });
  }

  /** Top right: the settings menu (walkthrough, themes). */
  private drawTopButtons() {
    addButton(this.layer, { x: VIEW_W - 56, y: 4, w: 44, h: 38 }, "⚙️", true, () => this.settings.open(), 18);
  }

  /** Bottom navigation, within thumb reach; in the rebuilt layer so the warehouse count stays current. */
  private drawNav() {
    const r = navRect();
    const gap = 8;
    const w = (r.w - gap * 2) / 3;
    const n = this.game.warehouse.length;
    const items: [string, () => void][] = [
      ["📖 食譜", () => this.recipes.open()],
      [n > 0 ? `📦 倉庫 ${n}` : "📦 倉庫", () => this.warehouse.open()],
      ["🛒 商店", () => this.shop.open()],
    ];
    items.forEach(([label, open], i) => addButton(this.layer, { x: r.x + i * (w + gap), y: r.y, w, h: r.h }, label, true, open, 15));
  }

  private drawOrders() {
    const g = this.game;
    const stage = g.currentStage;

    const sc = STORY_CARD;
    const boss = !!stage?.boss;
    const t = this.theme;
    const storyReady = g.canDeliverStory();
    const card = new Graphics().roundRect(sc.x, sc.y, sc.w, sc.h, 10).fill({ color: boss ? 0x4a2020 : t.storyCard, alpha: t.cardAlpha });
    // A deliverable order lights up green; otherwise a boss keeps its red frame.
    if (storyReady) card.stroke({ width: 3, color: READY });
    else if (boss) card.stroke({ width: 3, color: 0xe0483a });
    this.layer.addChild(card);
    if (stage) {
      const head = `${boss ? "👑 BOSS　" : ""}第 ${g.stageIndex + 1}/${story.stages.length} 關　${stage.title}${stage.rewardShard ? "　🧩+1" : ""}`;
      this.layer.addChild(makeText(head, sc.x + 10, sc.y + 8, 14, boss ? 0xff8a7a : t.accent));
      this.drawStoryRequirements(stage.requirements, sc.x + 8, sc.y + 30);
      const bx = sc.x + sc.w - 10 - 70;
      this.button({ x: bx, y: sc.y + 28, w: 70, h: 40 }, "交付", storyReady, () => g.deliverStory());
      const reward = makeText(`🪙${stage.reward} ⚡${stage.rewardEnergy}`, 0, sc.y + 71, 12, 0xd8cbb8);
      reward.x = bx + 35 - reward.width / 2;
      this.layer.addChild(reward);
    } else {
      this.layer.addChild(makeText("🎉 劇情全部完成！", sc.x + 10, sc.y + 34, 16, t.accent));
    }

    g.randomOrders.forEach((o, i) => {
      const rect = randomCardRect(i);
      const ready = g.canDeliverRandom(o.id);
      const card = new Graphics().roundRect(rect.x, rect.y, rect.w, rect.h, 10).fill({ color: t.randomCard, alpha: t.cardAlpha });
      if (ready) card.stroke({ width: 3, color: READY });
      this.layer.addChild(card);
      this.layer.addChild(makeText("隨機訂單", rect.x + 8, rect.y + 5, 12, t.subtle));
      this.drawRequirements(o.requirements, rect.x + 6, rect.y + 25, rect.w - 10);
      this.button({ x: rect.x + 6, y: rect.y + rect.h - 38, w: rect.w - 12, h: 32 }, `交付 🪙${o.reward}`, ready, () => g.deliverRandom(o.id));
    });
  }

  /** Items some order (story or random) still asks for, to badge on the board. */
  private neededItems(): Set<string> {
    const reqs = [...(this.game.currentStage?.requirements ?? []), ...this.game.randomOrders.flatMap((o) => o.requirements)];
    return new Set(reqs.map((r) => r.itemId));
  }

  /** Top row: prep station (left 5) and seasoning area (right 1). Tap a generator to produce; empty slots open the warehouse. */
  private drawStations() {
    const g = this.game;
    for (const station of STATIONS) {
      const first = this.slotRect(station, 0);
      const t = this.theme;
      const color = station === "prep" ? t.prepFrame : t.spiceFrame;
      this.layer.addChild(
        new Graphics()
          .roundRect(first.x, first.y, CELL * STATION_SLOTS[station], CELL, 8)
          .fill({ color: t.cell, alpha: Math.min(1, t.cellAlpha + 0.2) })
          .stroke({ width: 2, color }),
      );
      for (let slot = 0; slot < STATION_SLOTS[station]; slot++) {
        const r = this.slotRect(station, slot);
        const id = g.stations[station][slot];
        if (slot >= g.slotsOpen[station]) {
          const hint = prepSlotHint(g, slot);
          this.slotHint(r, hint.short, () => {
            if (g.lockedSlotSource(slot)?.kind === "shop") this.shop.open("expand");
            else g.notices.push(prepSlotHint(g, slot).long);
          });
        } else if (!id) {
          this.slotHint(r, `${STATION_NAMES[station]}\n空`, () => this.warehouse.open());
        } else {
          const node = this.makeItem(id);
          node.position.set(r.x, r.y);
          node.eventMode = "static";
          node.cursor = "pointer";
          node.on("pointertap", () => {
            if (this.drag) return;
            this.explainTap(g.tapStation(station, slot));
            this.render();
            this.onChange();
          });
          this.layer.addChild(node);
        }
      }
    }
  }

  private slotHint(r: Rect, label: string, onTap: () => void) {
    const hit = new Graphics().roundRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8, 8).fill({ color: 0x000000, alpha: 0.25 });
    hit.eventMode = "static";
    hit.cursor = "pointer";
    hit.on("pointertap", onTap);
    const t = makeText(label, 0, 0, 12, 0xa89f90);
    t.style.align = "center";
    t.position.set(r.x + (r.w - t.width) / 2, r.y + (r.h - t.height) / 2);
    this.layer.addChild(hit, t);
  }

  private drawBoard() {
    for (let i = 0; i < COLS * ROWS; i++) {
      const r = this.cellRect(i);
      this.layer.addChild(new Graphics().roundRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2, 6).fill({ color: this.theme.cell, alpha: this.theme.cellAlpha }));
    }
    const needed = this.neededItems();
    this.game.board.cells.forEach((id, i) => {
      if (!id) return;
      const node = this.makeItem(id);
      if (needed.has(id)) {
        node.addChild(new Graphics().circle(CELL - 11, CELL - 11, 8).fill(NEEDED_BADGE).stroke({ width: 2, color: 0xffffff }));
        const check = makeText("✓", 0, 0, 12, 0xffffff);
        check.style.fontWeight = "bold";
        check.position.set(CELL - 11 - check.width / 2, CELL - 11 - check.height / 2);
        node.addChild(check);
      }
      const r = this.cellRect(i);
      node.position.set(r.x, r.y);
      node.eventMode = "static";
      node.cursor = "pointer";
      node.on("pointerdown", (e) => this.onDown(e, i, node));
      this.layer.addChild(node);
    });
  }

  private makeItem(id: string): Container {
    const info = getItem(id)!;
    const color = CHAIN_COLORS[info.chainId] ?? 0x999999;
    const c = new Container();
    c.hitArea = new Rectangle(0, 0, CELL, CELL);
    const icon = iconSprite(id, 4, 4, CELL - 8);
    if (info.kind === "generator") {
      c.addChild(new Graphics().roundRect(3, 3, CELL - 6, CELL - 6, 8).fill(0x1f1a17).stroke({ width: 3, color }));
    } else if (info.kind === "special") {
      const tier = recipeFor(id)?.tier ?? "daily";
      c.addChild(new Graphics().roundRect(3, 3, CELL - 6, CELL - 6, 8).stroke({ width: tier === "daily" ? 2 : 3, color: TIER_COLORS[tier], alpha: 0.9 }));
    }
    if (icon) {
      c.addChild(icon);
    } else {
      // No icon drawn yet: coloured block with the name.
      const g = new Graphics().roundRect(4, 4, CELL - 8, CELL - 8, 8).fill(color);
      c.addChild(g, makeText(info.name, 6, 24, 12, 0x1f1a17, CELL - 12));
    }
    if (info.kind !== "generator") {
      const lt = makeText(itemLabel(id), 4, 2, 12, 0xffffff);
      lt.style.fontWeight = "bold";
      lt.style.stroke = { color: 0x1d1712, width: 3 };
      c.addChild(lt);
    }
    return c;
  }

  private local(e: FederatedPointerEvent) {
    return this.root.toLocal(e.global);
  }

  private onDown(e: FederatedPointerEvent, from: number, node: Container) {
    if (this.drag) return;
    const p = this.local(e);
    this.drag = { from, node, startX: p.x, startY: p.y, offX: p.x - node.x, offY: p.y - node.y, moved: false };
    this.layer.addChild(node);
  }

  private onMove(e: FederatedPointerEvent) {
    const d = this.drag;
    if (!d) return;
    const p = this.local(e);
    if (!d.moved && Math.hypot(p.x - d.startX, p.y - d.startY) < DRAG_THRESHOLD) return;
    d.moved = true;
    d.node.position.set(p.x - d.offX, p.y - d.offY);
    d.node.alpha = 0.85;
  }

  private onUp(e: FederatedPointerEvent) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    const p = this.local(e);
    const g = this.game;

    if (d.moved) {
      const to = this.cellAt(p.x, p.y);
      if (to !== null) g.move(d.from, to);
    } else {
      // A tap on a dropped coin or energy item collects it.
      const got = g.collect(d.from);
      if (got) this.notify({ text: got.kind === "coin" ? `🪙 +${got.amount}` : `⚡ +${got.amount}` });
    }
    this.render();
    this.onChange();
  }
}
