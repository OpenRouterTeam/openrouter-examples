import { expect, test } from "vitest";

import { sections, instructions } from "./coaching";
test("reads ordered section starts, ignoring ranges, duplicates and invalid times", () => {
  expect(
    sections(
      "## A [0:00]\n> bass [0:00-0:15]\n## B [0:15]\n## C [0:15]\n## D [1:72]\n## E [0:04]",
    ),
  ).toEqual([
    { label: "A", time: "0:00", seconds: 0 },
    { label: "B", time: "0:15", seconds: 15 },
  ]);
});
test("only Coach offers the guided course", () => {
  expect(instructions("coach")).toContain("Discover their intended use");
  expect(instructions("normal")).not.toContain("Discover their intended use");
});
