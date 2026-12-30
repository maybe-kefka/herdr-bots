import { launcherFiles as generate } from "@herdr-bots/bots/runner";

export {
  WINDOWS_LAUNCHER_HELPER, type LauncherFile, buildLauncherContent, buildCmdLauncherContent,
  buildCmdLauncherHelperContent,
} from "@herdr-bots/bots/runner";

export function launcherFiles(platform: NodeJS.Platform, nodePath: string, cliPath: string) {
  return generate({ platform, nodePath, cliPath });
}
