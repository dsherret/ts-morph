import { ts } from "@ts-morph/common";
import { expect } from "chai";
import { QuickInfo } from "../../../../compiler";
import { Project } from "../../../../Project";

describe("QuickInfo", () => {
  it("should expose all properties when populated", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const quickInfo = new QuickInfo(project._context, {
      kind: ts.ScriptElementKind.functionElement,
      kindModifiers: "export",
      textSpan: { start: 10, length: 5 },
      displayParts: [{ text: "function", kind: "keyword" }, { text: " foo", kind: "functionName" }],
      documentation: [{ text: "Docs here.", kind: "text" }],
      tags: [{ name: "deprecated", text: [{ text: "Use bar instead.", kind: "text" }] }],
      canIncreaseVerbosityLevel: true,
    });

    expect(quickInfo.compilerObject.kind).to.equal(ts.ScriptElementKind.functionElement);
    expect(quickInfo.getKind()).to.equal(ts.ScriptElementKind.functionElement);
    expect(quickInfo.getKindModifiers()).to.equal("export");
    expect(quickInfo.getTextSpan().getStart()).to.equal(10);
    expect(quickInfo.getTextSpan().getLength()).to.equal(5);
    expect(quickInfo.getTextSpan().getEnd()).to.equal(15);
    expect(quickInfo.getTextSpan()).to.equal(quickInfo.getTextSpan());
    expect(quickInfo.getDisplayParts().map(p => ({ text: p.getText(), kind: p.getKind() }))).to.deep.equal([
      { text: "function", kind: "keyword" },
      { text: " foo", kind: "functionName" },
    ]);
    expect(quickInfo.getDocumentation().map(p => p.getText())).to.deep.equal(["Docs here."]);
    expect(quickInfo.getTags().map(t => t.getName())).to.deep.equal(["deprecated"]);
    expect(quickInfo.canIncreaseVerbosityLevel()).to.be.true;
  });

  it("should default optional arrays and flags cleanly when undefined", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const quickInfo = new QuickInfo(project._context, {
      kind: ts.ScriptElementKind.constElement,
      kindModifiers: "",
      textSpan: { start: 0, length: 1 },
    });

    expect(quickInfo.getDisplayParts()).to.deep.equal([]);
    expect(quickInfo.getDocumentation()).to.deep.equal([]);
    expect(quickInfo.getTags()).to.deep.equal([]);
    expect(quickInfo.canIncreaseVerbosityLevel()).to.be.false;
  });
});
