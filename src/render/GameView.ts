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
import { BUTTON_COLORS, buttonColorFor, getTheme, loadButtonColorId, loadThemeId, saveButtonColorId, saveThemeId, type Theme } from "./themes";
import { prepSlotHint } from "./slotHint";
import { Fx, ease } from "./fx";
import { INK, addButton, drawCard, fitText, makeText, setButtonStyle, type Rect } from "./ui";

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
/** Centres of the energy and coin pills, where collected drops fly to. */
const ENERGY_PILL = { x: 79, y: 23 };
const COIN_PILL = { x: 206, y: 23 };
/** How often a final-tier or special dish on the board twinkles. */
const TWINKLE_MS = 700;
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
  /** Pill backgrounds behind the HUD texts; redrawn when the theme changes. */
  private readonly pills = new Graphics();
  private readonly shop: ShopView;
  private readonly warehouse: WarehouseView;
  private readonly recipes: RecipeView;
  private readonly themes: ThemeView;
  private readonly settings: SettingsView;
  private readonly buttonColors: SettingsView;
  private buttonColorId = loadButtonColorId();
  private readonly tutorial: TutorialView;
  private theme: Theme = getTheme(loadThemeId());
  private readonly toast = new Container();
  private toastUntil = 0;
  private toastKey: string | null = null;
  private readonly toastQueue: Toast[] = [];
  private drag: Drag | null = null;
  private readonly fx: Fx;
  /** Board cell -> its item node from the last render, for animating what just changed. */
  private cellNodes = new Map<number, Container>();
  private nextTwinkle = 0;

  constructor(
    private readonly app: Application,
    private readonly game: Game,
    private readonly onChange: () => void,
  ) {
    this.root.addChild(this.backdrop, this.layer);
    this.hudEnergy = makeText("", 22, 13, 15);
    this.hudCoins = makeText("", 160, 13, 15);
    this.root.addChild(this.pills, this.hudEnergy, this.hudCoins);
    // Pulses scale the pill labels around their centre.
    for (const t of [this.hudEnergy, this.hudCoins]) t.anchor.set(0.5);
    this.hudEnergy.position.set(ENERGY_PILL.x, ENERGY_PILL.y);
    this.hudCoins.position.set(COIN_PILL.x, COIN_PILL.y);
    this.fx = new Fx(app.ticker);
    this.root.addChild(this.fx.layer);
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
    this.buttonColors = new SettingsView("按鈕顏色", "🔘", () =>
      BUTTON_COLORS.map((c) => ({
        label: `${c.swatch} ${c.name}`,
        description: c.id === this.buttonColorId ? `✔ 目前使用：${c.name}` : c.id === "theme" ? "跟著主題的配色" : `所有按鈕改成${c.name}`,
        run: () => {
          this.buttonColorId = c.id;
          saveButtonColorId(c.id);
          this.applyTheme(this.theme.id);
        },
      })),
    );
    this.settings = new SettingsView("設定", "⚙️", () => [
      { label: "❓ 說明", description: "從頭重看畫面說明", run: () => this.tutorial.replay() },
      { label: "🎨 主題", description: "購買與切換畫面主題", run: () => this.themes.open(this.theme.id) },
      { label: "🔘 按鈕", description: "選擇按鈕顏色", run: () => this.buttonColors.open() },
    ]);
    this.toast.eventMode = "none";
    this.root.addChild(
      this.shop.container,
      this.warehouse.container,
      this.recipes.container,
      this.themes.container,
      this.settings.container,
      this.buttonColors.container,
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
    const t = this.theme;
    setButtonStyle({
      color: buttonColorFor(t, this.buttonColorId),
      off: t.buttonOff ?? 0x5c5650,
      offText: t.buttonOffText ?? 0xb5ad9f,
      outline: t.outline ?? INK,
      outlineWidth: t.outline === undefined ? 2.5 : 2,
      glossy: !!t.glossyButtons,
    });
    this.drawPills();
    this.app.renderer.background.color = this.theme.background;
    this.drawBackdrop();
    this.render();
  }

  /** Energy and coin pills in the theme's colours. */
  private drawPills() {
    const t = this.theme;
    this.pills.clear();
    for (const [x, w] of [[10, 138], [154, 104]]) {
      this.pills.roundRect(x, 6, w, 34, 17).fill({ color: t.pill ?? 0x000000, alpha: t.pill === undefined ? 0.55 : 0.95 }).stroke({ width: t.outline ? 2 : 2.5, color: t.outline ?? INK });
    }
    for (const text of [this.hudEnergy, this.hudCoins]) {
      text.style.fill = t.pillText ?? 0xffffff;
      text.style.stroke = t.pill === undefined ? { color: INK, width: 3 } : { width: 0 };
    }
  }

  /** A card on the main screen, outlined in the theme's colour. */
  private card(rect: Rect, color: number, alpha = 1, accent?: number, radius = 12) {
    return drawCard(this.layer, rect, color, alpha, accent, radius, this.theme.outline ?? INK);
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
    if (now >= this.nextTwinkle) {
      this.nextTwinkle = now + TWINKLE_MS;
      this.twinkleOne();
    }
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
    drawCard(this.toast, { x, y, w, h }, 0x1d1712, 0.92, this.theme.accent);
    this.toast.addChild(t);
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
      const color = have >= r.count ? this.theme.ready : this.theme.text;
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
      const t = makeText(label, 0, y + STORY_ICON + 2, 12, have >= r.count ? this.theme.ready : this.theme.text);
      t.x = cx + (STORY_COL - t.width) / 2;
      const hit = new Graphics().rect(cx, y - 2, STORY_COL, STORY_ICON + 20).fill({ color: 0x000000, alpha: 0.001 });
      hit.eventMode = "static";
      hit.cursor = "pointer";
      hit.on("pointertap", () => this.notify({ text: `${getItem(r.itemId)!.name}　${label}` }));
      this.layer.addChild(hit, t);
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
    // A deliverable order lights up green; otherwise a boss keeps its red frame.
    this.card(sc, boss ? t.bossCard : t.storyCard, t.cardAlpha, storyReady ? READY : boss ? 0xe0483a : undefined);
    if (stage) {
      const head = `${boss ? "👑 BOSS　" : ""}第 ${g.stageIndex + 1}/${story.stages.length} 關　${stage.title}${stage.rewardShard ? "　🧩+1" : ""}`;
      this.layer.addChild(makeText(head, sc.x + 10, sc.y + 8, 14, boss ? t.bossText : t.accent));
      this.drawStoryRequirements(stage.requirements, sc.x + 8, sc.y + 30);
      const bx = sc.x + sc.w - 10 - 70;
      this.deliverButton({ x: bx, y: sc.y + 26, w: 70, h: 40 }, "交付", storyReady, stage.requirements, sc, () => g.deliverStory());
      const reward = makeText(`🪙${stage.reward} ⚡${stage.rewardEnergy}`, 0, sc.y + 71, 12, t.muted);
      reward.x = bx + 35 - reward.width / 2;
      this.layer.addChild(reward);
    } else {
      this.layer.addChild(makeText("🎉 劇情全部完成！", sc.x + 10, sc.y + 34, 16, t.accent));
    }

    g.randomOrders.forEach((o, i) => {
      const rect = randomCardRect(i);
      const ready = g.canDeliverRandom(o.id);
      this.card(rect, t.randomCard, t.cardAlpha, ready ? READY : undefined);
      this.layer.addChild(makeText("隨機訂單", rect.x + 8, rect.y + 5, 12, t.subtle));
      this.drawRequirements(o.requirements, rect.x + 6, rect.y + 25, rect.w - 10);
      this.deliverButton({ x: rect.x + 6, y: rect.y + rect.h - 40, w: rect.w - 12, h: 32 }, `交付 🪙${o.reward}`, ready, o.requirements, rect, () =>
        g.deliverRandom(o.id),
      );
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
      const frame = { x: first.x, y: first.y, w: CELL * STATION_SLOTS[station], h: CELL };
      this.card(frame, t.cell, Math.min(1, t.cellAlpha + 0.2), color, 10);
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
            const result = g.tapStation(station, slot);
            this.explainTap(result);
            this.render();
            this.onChange();
            if (result.ok) this.animateSpawn(result.spawnedAt, r);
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
    const t = makeText(label, 0, 0, 12, this.theme.muted);
    t.style.align = "center";
    t.position.set(r.x + (r.w - t.width) / 2, r.y + (r.h - t.height) / 2);
    this.layer.addChild(hit, t);
  }

  private drawBoard() {
    if (this.theme.boardFrame !== undefined) {
      const first = this.cellRect(0);
      this.card({ x: first.x - 4, y: first.y - 4, w: COLS * CELL + 8, h: ROWS * CELL + 8 }, this.theme.boardFrame, 1, undefined, 12);
    }
    for (let i = 0; i < COLS * ROWS; i++) {
      const r = this.cellRect(i);
      const { cell, cellAlt, cellAlpha } = this.theme;
      const color = cellAlt !== undefined && (Math.floor(i / COLS) + (i % COLS)) % 2 === 1 ? cellAlt : cell;
      this.layer.addChild(new Graphics().roundRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2, 6).fill({ color, alpha: cellAlpha }));
    }
    const needed = this.neededItems();
    this.cellNodes = new Map();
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
      this.cellNodes.set(i, node);
    });
  }

  private makeItem(id: string): Container {
    const info = getItem(id)!;
    const color = CHAIN_COLORS[info.chainId] ?? 0x999999;
    const c = new Container();
    c.hitArea = new Rectangle(0, 0, CELL, CELL);
    const icon = iconSprite(id, 4, 4, CELL - 8);
    if (info.kind === "generator") {
      c.addChild(new Graphics().roundRect(3, 3, CELL - 6, CELL - 6, 8).fill(this.theme.generatorTile ?? 0x1f1a17).stroke({ width: 3, color }));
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
    centrePivot(node);
    const p = this.local(e);
    this.drag = { from, node, startX: p.x, startY: p.y, offX: p.x - node.x, offY: p.y - node.y, moved: false };
    this.layer.addChild(node);
  }

  private onMove(e: FederatedPointerEvent) {
    const d = this.drag;
    if (!d) return;
    const p = this.local(e);
    if (!d.moved && Math.hypot(p.x - d.startX, p.y - d.startY) < DRAG_THRESHOLD) return;
    if (!d.moved) this.fx.tween(d.node, { scale: 1.15 }, 120);
    d.moved = true;
    d.node.position.set(p.x - d.offX, p.y - d.offY);
    d.node.alpha = 0.9;
  }

  private onUp(e: FederatedPointerEvent) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    const p = this.local(e);
    const g = this.game;

    const before = [...g.board.cells];
    let after: () => void = () => {};
    if (d.moved) {
      const to = this.cellAt(p.x, p.y);
      const r = to !== null ? g.move(d.from, to) : null;
      if (r?.type === "merged") after = () => this.animateMerge(to!, r.result, before);
    } else {
      // A tap on a dropped coin or energy item collects it.
      const id = before[d.from];
      const got = g.collect(d.from);
      if (got && id) {
        this.notify({ text: got.kind === "coin" ? `🪙 +${got.amount}` : `⚡ +${got.amount}` });
        after = () => this.flyToPill(id, this.cellRect(d.from), got.kind === "coin" ? COIN_PILL : ENERGY_PILL);
      }
    }
    this.render();
    this.onChange();
    after();
  }

  // ---------- effects (run after render(), on the freshly drawn nodes) ----------

  /** New item flies out of the generator's slot into its cell. */
  private animateSpawn(cell: number, from: Rect) {
    const node = this.cellNodes.get(cell);
    if (!node) return;
    const r = this.cellRect(cell);
    centrePivot(node);
    node.position.set(from.x + CELL / 2, from.y + CELL / 2);
    node.scale.set(0.4);
    this.fx.tween(node, { x: r.x + CELL / 2, y: r.y + CELL / 2 }, 280, ease.outCubic);
    this.fx.tween(node, { scale: 1 }, 320, ease.outBack);
  }

  /** Merge result bounces with a burst; drops that appeared beside it pop in. */
  private animateMerge(cell: number, result: string, before: (string | null)[]) {
    this.pop(cell, 1.45);
    const c = this.cellRect(cell);
    const info = getItem(result)!;
    const big = info.kind === "special" || info.stageIndex >= 4;
    this.fx.burst(c.x + CELL / 2, c.y + CELL / 2, CHAIN_COLORS[info.chainId] ?? 0xffffff, big ? 18 : 10, big ? 1.5 : 1);
    this.game.board.cells.forEach((id, i) => {
      if (id && !before[i] && i !== cell) this.fx.wait(120, () => this.pop(i, 0.2));
    });
  }

  /** Scale a board item from `from` back to 1 with an overshoot. */
  private pop(cell: number, from: number) {
    const node = this.cellNodes.get(cell);
    if (!node || node.destroyed) return;
    centrePivot(node);
    node.scale.set(from);
    this.fx.tween(node, { scale: 1 }, 340, ease.outBack);
  }

  /** Deliver button that animates: the taken dishes fly into the card, then coins fly to the coin pill. */
  private deliverButton(rect: Rect, label: string, enabled: boolean, reqs: readonly Requirement[], card: Rect, deliver: () => { ok: boolean }) {
    addButton(this.layer, rect, label, enabled, () => {
      const taken = this.cellsTakenBy(reqs);
      const stageBefore = this.game.stageIndex;
      const boss = !!this.game.currentStage?.boss;
      if (!deliver().ok) return;
      this.render();
      this.onChange();
      const target = { x: card.x + card.w / 2, y: card.y + card.h / 2 };
      taken.forEach(({ cell, id }, k) => {
        const r = this.cellRect(cell);
        const ghost = iconSprite(id, -(CELL - 8) / 2, -(CELL - 8) / 2, CELL - 8);
        if (!ghost) return;
        const holder = new Container();
        holder.addChild(ghost);
        holder.position.set(r.x + CELL / 2, r.y + CELL / 2);
        this.fx.fly(holder, target.x, target.y, 420, k * 60);
      });
      const coinsAt = 420 + taken.length * 60;
      this.fx.wait(coinsAt, () => {
        this.fx.burst(target.x, target.y, 0xffd34d, 8);
        for (let k = 0; k < 5; k++) this.flyToPill("coin_1", { x: target.x - CELL / 2, y: target.y - CELL / 2, w: CELL, h: CELL }, COIN_PILL, k * 70, 0.55);
      });
      if (this.game.stageIndex > stageBefore) this.celebrate(boss);
    });
  }

  /** Cells the board will give up for these requirements (Board.take takes the lowest indices first). */
  private cellsTakenBy(reqs: readonly Requirement[]): { cell: number; id: string }[] {
    const out: { cell: number; id: string }[] = [];
    for (const r of reqs) {
      let left = r.count;
      this.game.board.cells.forEach((id, i) => {
        if (left > 0 && id === r.itemId) {
          out.push({ cell: i, id });
          left--;
        }
      });
    }
    return out;
  }

  /** An item icon flies from `from` to a HUD pill, which then pulses. */
  private flyToPill(id: string, from: Rect, pill: { x: number; y: number }, delay = 0, size = 1) {
    const s = (CELL - 8) * size;
    const ghost = iconSprite(id, -s / 2, -s / 2, s);
    if (!ghost) return;
    const holder = new Container();
    holder.addChild(ghost);
    holder.position.set(from.x + from.w / 2, from.y + from.h / 2);
    this.fx.fly(holder, pill.x, pill.y, 480, delay, () => {
      const label = pill === COIN_PILL ? this.hudCoins : this.hudEnergy;
      label.scale.set(1.3);
      this.fx.tween(label, { scale: 1 }, 260, ease.outBack);
    });
  }

  /** Stage cleared: confetti over the story card; a boss adds fireworks across the screen. */
  private celebrate(boss: boolean) {
    const sc = STORY_CARD;
    this.fx.confetti(sc.x, 0, sc.w, boss ? 70 : 36);
    if (!boss) return;
    [0, 260, 520, 780].forEach((ms, k) =>
      this.fx.wait(ms, () => this.fx.burst(60 + ((k * 97) % 240), GRID_Y + 40 + ((k * 131) % 260), [0xe0483a, 0xffd34d, 0x5cc8f0, 0x8fe388][k], 22, 2)),
    );
  }

  /** A random final-tier (E) or special dish on the board gets a little star. */
  private twinkleOne() {
    const shiny = this.game.board.cells.flatMap((id, i) => {
      const info = id ? getItem(id) : undefined;
      return info && info.category === "dish" && (info.kind === "special" || info.stageIndex >= 4) ? [i] : [];
    });
    if (shiny.length === 0) return;
    const r = this.cellRect(shiny[Math.floor(Math.random() * shiny.length)]);
    this.fx.twinkle(r.x + 8 + Math.random() * (CELL - 16), r.y + 8 + Math.random() * (CELL - 16));
  }
}

/** Move a node's pivot to its centre (keeping it in place) so it scales around the middle. Items are CELL x CELL. */
function centrePivot(node: Container) {
  if (node.pivot.x !== 0) return;
  node.pivot.set(CELL / 2, CELL / 2);
  node.position.set(node.x + CELL / 2, node.y + CELL / 2);
}
