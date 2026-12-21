import { ts } from "@ts-morph/common";
import { expect } from "chai";
import { TextChange } from "../../../compiler";
import { getTextFromTextChanges } from "../../../manipulation/formatting";
import { Project } from "../../../Project";

describe("getTextFromTextChanges", () => {
  function getSourceFile(text: string) {
    const project = new Project({ useInMemoryFileSystem: true });
    return project.createSourceFile("test.ts", text);
  }

  it("should return original text when there are no text changes", () => {
    const sf = getSourceFile("const a = 1;");
    expect(getTextFromTextChanges(sf, [])).to.equal("const a = 1;");
  });

  it("should apply a single raw compiler text change", () => {
    const sf = getSourceFile("const a = 1;");
    const changes: ts.TextChange[] = [{ span: { start: 6, length: 1 }, newText: "foo" }];
    expect(getTextFromTextChanges(sf, changes)).to.equal("const foo = 1;");
  });

  it("should apply a single wrapped TextChange", () => {
    const sf = getSourceFile("const a = 1;");
    const changes: TextChange[] = [new TextChange({ span: { start: 6, length: 1 }, newText: "bar" })];
    expect(getTextFromTextChanges(sf, changes)).to.equal("const bar = 1;");
  });

  it("should apply already sorted raw compiler text changes", () => {
    const sf = getSourceFile("const a = 1; const b = 2;");
    const changes: ts.TextChange[] = [
      { span: { start: 6, length: 1 }, newText: "x" },
      { span: { start: 19, length: 1 }, newText: "y" },
    ];
    expect(getTextFromTextChanges(sf, changes)).to.equal("const x = 1; const y = 2;");
  });

  it("should sort unsorted text changes and preserve order for equal start positions", () => {
    const sf = getSourceFile("abcdef");
    const changes: (TextChange | ts.TextChange)[] = [
      { span: { start: 4, length: 1 }, newText: "E" },
      new TextChange({ span: { start: 1, length: 0 }, newText: "1" }),
      { span: { start: 1, length: 0 }, newText: "2" },
    ];
    expect(getTextFromTextChanges(sf, changes)).to.equal("a12bcdEf");
  });
});
