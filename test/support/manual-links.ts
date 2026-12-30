import { pathToFileURL } from "node:url";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";

// Checkout names can contain words forbidden in the orchestration manual.
export function withRelativeManualLinks(manual: string): string {
  return manual.replaceAll(`](${pathToFileURL(PACKAGE_ROOT).href}/`, "](");
}
