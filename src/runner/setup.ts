import { setupWithTemplates, type SetupOptions } from "@herdr-bots/bots/runner";
import { bindRuntime } from "../config/runtime-entries.js";

interface Options extends SetupOptions {
  withSupervisor?: boolean;
  withRouter?: boolean;
}

export const setupHome = bindRuntime((options: Options = {}) =>
  setupWithTemplates(options, scaffold => ({
    ...(options.withSupervisor ? { createdSupervisor: scaffold("supervisor") } : {}),
    ...(options.withRouter ? { createdRouter: scaffold("router") } : {}),
  })));
