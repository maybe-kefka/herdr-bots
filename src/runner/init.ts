import { botTemplates as templates, initBot as core } from "@herdr-bots/bots/runner";
import { bindRuntime } from "../config/runtime-entries.js";

export const botTemplates = bindRuntime(templates);
export const initBot = bindRuntime(core);
