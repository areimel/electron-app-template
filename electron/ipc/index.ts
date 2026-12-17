import { register as app } from "./app";
import { register as data } from "./data";
import { register as settings } from "./settings";
import { register as editor } from "./editor";
import { register as clipboard } from "./clipboard";
import { register as timer } from "./timer";
import { register as system } from "./system";
import { register as news } from "./news";
import { register as player } from "./player";
import { register as widgets } from "./widgets";
import { register as update } from "./update";

export function registerIpc(): void {
  for (const register of [app, data, settings, editor, clipboard, timer, system, news, player, widgets, update]) register();
}
