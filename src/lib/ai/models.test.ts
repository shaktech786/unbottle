import { readdirSync, readFileSync } from "fs";
import path from "path";
import { describe, it, expect } from "vitest";
import { MODELS } from "./models";

// Add an ID here only after confirming it on Anthropic's model page.
const KNOWN_MODEL_IDS = ["claude-sonnet-5", "claude-haiku-4-5"];

const SRC = path.resolve(__dirname, "../..");
const MODELS_FILE = path.join(SRC, "lib", "ai", "models.ts");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.[cm]?[jt]sx?$/.test(entry.name) && !/\.test\.[jt]sx?$/.test(entry.name)
      ? [full]
      : [];
  });
}

describe("Claude model IDs", () => {
  it("appear as literals only in lib/ai/models.ts", () => {
    const offenders = sourceFiles(SRC)
      .filter((file) => file !== MODELS_FILE)
      .flatMap((file) =>
        (readFileSync(file, "utf8").match(/claude-[a-z0-9][\w.-]*/gi) ?? []).map(
          (id) => `${path.relative(SRC, file)}: ${id}`,
        ),
      );

    expect(offenders).toEqual([]);
  });

  it("are all on the known list", () => {
    for (const id of Object.values(MODELS)) {
      expect(KNOWN_MODEL_IDS).toContain(id);
    }
  });
});
