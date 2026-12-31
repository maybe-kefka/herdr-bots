import { readWhitelistedPreview, readWhitelistedRaw, type BoardFilePreview, type BoardFileRaw } from "../../adapters/ask-files.js";
import { BoardFilePreviewError } from "../../model/errors.js";
import type { BoardItem } from "@herdr-bots/protocol/types";
import { readBoardItem } from "./items.js";

function whitelistedItem(home: string, id: string): BoardItem {
  try {
    return readBoardItem(home, id);
  } catch {
    throw new BoardFilePreviewError("item not found", 404);
  }
}

export function readBoardFilePreview(home: string, id: string, path: string): BoardFilePreview {
  return readWhitelistedPreview(whitelistedItem(home, id), path);
}

export function readBoardFileRaw(home: string, id: string, path: string): BoardFileRaw {
  return readWhitelistedRaw(whitelistedItem(home, id), path);
}
