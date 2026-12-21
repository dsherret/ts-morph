import { expect } from "chai";
import { RenameLocation } from "../../../compiler";
import { RenameLocationTextManipulator } from "../../../manipulation/textManipulators/RenameLocationTextManipulator";

describe("RenameLocationTextManipulator", () => {
  it("should deduplicate identical rename locations", () => {
    const manipulator = new RenameLocationTextManipulator([
      createRenameLocation(0, 3),
      createRenameLocation(10, 3),
      createRenameLocation(10, 3),
    ], "Mike");

    expect(manipulator.getNewText("Tom = foo.Tom;")).to.equal("Mike = foo.Mike;");
  });

  it("should prefer a duplicate location that carries prefix text", () => {
    const manipulator = new RenameLocationTextManipulator([
      createRenameLocation(2, 1),
      createRenameLocation(2, 1, { prefixText: "p: " }),
    ], "innerP");

    expect(manipulator.getNewText("{ p }")).to.equal("{ p: innerP }");
  });

  it("should prefer a duplicate location that carries suffix text", () => {
    const manipulator = new RenameLocationTextManipulator([
      createRenameLocation(2, 1),
      createRenameLocation(2, 1, { suffixText: " as p" }),
    ], "innerP");

    expect(manipulator.getNewText("{ p }")).to.equal("{ innerP as p }");
  });

  it("should prefer the longer span when rename locations share the same start", () => {
    const manipulator = new RenameLocationTextManipulator([
      createRenameLocation(2, 2),
      createRenameLocation(2, 4),
    ], "X");

    expect(manipulator.getNewText("01234567")).to.equal("01X67");
  });

  it("should skip overlapping rename locations", () => {
    const manipulator = new RenameLocationTextManipulator([
      createRenameLocation(4, 4),
      createRenameLocation(2, 4),
    ], "bar");

    expect(manipulator.getNewText("0123456789")).to.equal("0123bar89");
  });

  it("should preserve adjacent non-overlapping rename locations", () => {
    const manipulator = new RenameLocationTextManipulator([
      createRenameLocation(0, 3),
      createRenameLocation(3, 3),
    ], "X");

    expect(manipulator.getNewText("foobar")).to.equal("XX");
  });

  it("should deduplicate identical zero-length rename locations", () => {
    const manipulator = new RenameLocationTextManipulator([
      createRenameLocation(3, 0),
      createRenameLocation(3, 0),
    ], "X");

    expect(manipulator.getNewText("foobar")).to.equal("fooXbar");
  });

  it("should ignore a single out-of-bounds rename location", () => {
    const manipulator = new RenameLocationTextManipulator([
      createRenameLocation(4, 5),
    ], "X");

    expect(manipulator.getNewText("foobar")).to.equal("foobar");
  });

  it("should handle strictly ascending non-overlapping locations with affixes", () => {
    const manipulator = new RenameLocationTextManipulator([
      createRenameLocation(0, 3),
      createRenameLocation(6, 3, { prefixText: "old: " }),
      createRenameLocation(12, 3, { suffixText: " as old" }),
    ], "newName");

    expect(manipulator.getNewText("old + old + old")).to.equal("newName + old: newName + newName as old");
  });
});

function createRenameLocation(start: number, length: number, opts?: { prefixText?: string; suffixText?: string }): RenameLocation {
  return {
    getTextSpan: () => ({
      getStart: () => start,
      getLength: () => length,
      getEnd: () => start + length,
    }),
    getPrefixText: () => opts?.prefixText,
    getSuffixText: () => opts?.suffixText,
  } as RenameLocation;
}
