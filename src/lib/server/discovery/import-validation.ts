import "server-only";
import type { NormalizedImport } from "./import-identity";

/** Final submission accepts only the summaries produced by the supported parsers. */
export function isSafeImport(input: NormalizedImport): boolean {
  if (input.sourceType === "MANUAL") return true;
  if (input.sourceType === "OAUTH") return false;
  return input.items.every(item => {
    if (input.sourceType === "BROWSER") {
      return /^[a-z0-9.-]+$/.test(item.sourceLabel) && item.sourceLabel.includes(".") &&
        item.excerpt === `Browser visit to ${item.sourceLabel}. Account status unknown.`;
    }
    const match = /^([a-z0-9.-]+) (receipt|verification|registration|subscription|message) email$/.exec(item.sourceLabel);
    return !!match && match[1].includes(".") &&
      item.excerpt === `Imported ${match[2]} email from ${match[1]}; content and account status unverified.`;
  });
}
