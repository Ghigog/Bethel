import { expect, it } from "vitest";
import { shortCount } from "@/lib/tokens";

it("shortens a count of tokens", () => {
  expect([0, 940, 1000, 12_340, 99_960, 184_200, 999_600, 1_240_000].map(shortCount)).toEqual(["0", "940", "1k", "12.3k", "100k", "184k", "1M", "1.2M"]);
});
