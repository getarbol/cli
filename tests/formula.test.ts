import { expect, test } from "bun:test";
import { formula } from "../scripts/formula";

test("the formula installs each platform's own archive, by its own sum", () => {
  const platforms = ["darwin-arm64", "darwin-x64", "linux-arm64", "linux-x64"];
  const sums = new Map(platforms.map((platform, index) => [`arbol-${platform}.tar.gz`, String(index).repeat(64)]));
  const written = formula("7.1.0", sums);
  expect(written).toContain('version "7.1.0"');
  for (const [archive, sum] of sums) {
    expect(written).toContain(`releases/download/v7.1.0/${archive}"\n      sha256 "${sum}"`);
  }
  sums.delete("arbol-linux-x64.tar.gz");
  expect(() => formula("7.1.0", sums)).toThrow();
});
