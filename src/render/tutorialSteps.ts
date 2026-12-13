import { BOARD_X, BOARD_Y, CELL, GRID_Y, RANDOM_CARDS_Y, RANDOM_CARD_H, STORY_CARD, VIEW_W, navRect, type Rect } from "./layout";

/** One page of the walkthrough; `target` (in view space) is highlighted, or nothing when absent. */
export interface TutorialStep {
  /** Stable id; seen steps are remembered per device, so new steps added later still show once. */
  id: string;
  text: string;
  /** A rectangle, or a function for targets placed by the view height (e.g. the bottom nav). */
  target?: Rect | (() => Rect);
}

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  { id: "welcome", text: "歡迎來到食光旅行！🍳\n跟著主廚環遊世界，合成料理、完成訂單。先花一分鐘認識畫面吧。" },
  { id: "generator", text: "這是產出器。點一下消耗 1 點電力，會在下面的空格產生食材。", target: { x: BOARD_X, y: BOARD_Y, w: CELL, h: CELL } },
  { id: "merge", text: "把兩個相同的物品拖在一起，就會合成成下一階：A → B → C → D → E。\n拖到空格是移動，拖到不同物品上是交換。", target: { x: BOARD_X, y: GRID_Y, w: 6 * CELL, h: 3 * CELL } },
  { id: "hud", text: "左上角是電力和金幣。電力每 60 秒回 1 點，不夠時可以到商店買。", target: { x: 8, y: 4, w: 252, h: 38 } },
  { id: "story", text: "劇情訂單：湊齊所有料理後按「交付」，就能前往下一關。點料理圖示可以看名稱。\n第 10、20、30 關是 Boss 關，過關可得食譜碎片。", target: STORY_CARD },
  {
    id: "random",
    text: "隨機訂單：交付可以換金幣，交付後會補上新的訂單。能交付的訂單會亮綠框，棋盤上訂單要的料理會有 ✓。",
    target: { x: 12, y: RANDOM_CARDS_Y, w: VIEW_W - 24, h: RANDOM_CARD_H },
  },
  { id: "stations", text: "最上排是料理台（左 5 格）和調味區（右 1 格），產出器放在這裡。\n過關、任務或商店可以開放更多格子，放不下的產出器會進倉庫。", target: { x: BOARD_X, y: BOARD_Y, w: 6 * CELL, h: CELL } },
  { id: "drops", text: "合成出較高階的料理，有機率在旁邊掉出金幣或電力，點一下就能領取。兩個同等級也可以先合成升等再領。", target: { x: BOARD_X, y: GRID_Y, w: 6 * CELL, h: 7 * CELL } },
  { id: "special", text: "把調味料拖到對應的料理上，可以做成特製料理，訂單獎勵更高。配方都在「📖 食譜」裡。" },
  // Replaces the old "buttons" step (HUD buttons moved), so players who saw that one get this once.
  { id: "nav", text: "下方是 📖 食譜、📦 倉庫、🛒 商店。\n右上角 ⚙️ 設定裡可以重看說明、換主題。", target: () => navRect() },
  { id: "done", text: "準備好了，出發吧！✈️\n先點幾下麵粉袋，把兩個麵團合成看看。" },
];

/** The highlight rectangle of a step (some depend on the current view height). */
export function stepTarget(step: TutorialStep): Rect | undefined {
  return typeof step.target === "function" ? step.target() : step.target;
}

/** Steps not seen yet, in order. */
export function unseenSteps(seen: readonly string[]): TutorialStep[] {
  return TUTORIAL_STEPS.filter((s) => !seen.includes(s.id));
}

const KEY = "food_travel_tutorial_seen";

export function loadSeenSteps(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function saveSeenSteps(ids: readonly string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...new Set(ids)]));
  } catch {
    // Storage unavailable; the walkthrough will just show again next time.
  }
}
