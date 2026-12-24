import { SceneBooks, SceneCounter, SceneKitchen, SceneKitchenBoard, SceneLive, SceneOffline, ScenePay, SceneSystem, SceneWebhook } from "./scenes";

/** Scenes by name, so server pages can choose one without importing client code into their own module graph. */
export const SCENES = {
  system: SceneSystem, kitchen: SceneKitchen, pay: ScenePay, offline: SceneOffline, books: SceneBooks, live: SceneLive,
  kitchenBoard: SceneKitchenBoard, counter: SceneCounter, webhook: SceneWebhook,
};
export type SceneName = keyof typeof SCENES;
