import {
  botTemplates as templates, initBot as init, setupWithTemplates, type SetupOptions,
} from "@herdr-bots/bots/runner";
import { bindRuntime } from "../config/runtime-entries.js";

export const botTemplates = bindRuntime(templates);
export const initBot = bindRuntime(init);

export interface BoardSetupOptions extends SetupOptions {
  withSupervisor?: boolean;
  withRouter?: boolean;
}

export const setupHome = bindRuntime((options: BoardSetupOptions = {}) =>
  setupWithTemplates(options, scaffold => ({
    ...(options.withSupervisor ? { createdSupervisor: scaffold("supervisor") } : {}),
    ...(options.withRouter ? { createdRouter: scaffold("router") } : {}),
  })));
