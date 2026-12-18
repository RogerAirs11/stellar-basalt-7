import { expect, it } from "vitest";
import { modernDestination } from "../../src/web/frontends/modern-horse/handover";

it("preserves canonical horse and browse links without copying unrelated parameters", () => {
  expect(modernDestination("/horse/5876", "?ignored=1")).toBe("/f/modern-horse/#/horses/5876");
  expect(modernDestination("/browse", "")).toBe("/f/modern-horse/#/horses");
  const result = modernDestination("/browse", "?q=اسب+%26+%23&ignored=1");
  expect(result).toBe("/f/modern-horse/#/horses?q=%D8%A7%D8%B3%D8%A8+%26+%23");
  for (const path of ["/", "/horse/0", "/horse/9007199254740992", "/horse/abc"]) {
    expect(modernDestination(path, "")).toBe("/f/modern-horse/");
  }
});
