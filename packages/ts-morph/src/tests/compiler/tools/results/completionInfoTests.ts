import { errors, ts } from "@ts-morph/common";
import { expect } from "chai";
import { CompletionEntry, CompletionInfo } from "../../../../compiler";
import { Project } from "../../../../Project";

describe("CompletionInfo", () => {
  it("should expose all properties when populated", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const info = new CompletionInfo(project._context, {
      isIncomplete: true,
      entries: [{
        name: "foo",
        kind: ts.CompletionItemKind.Function,
        sortText: "11",
      }],
    });

    expect(info.compilerObject.isIncomplete).to.be.true;
    expect(info.isIncomplete()).to.be.true;
    expect(info.getEntries()).to.have.lengthOf(1);
    expect(info.getEntries()).to.equal(info.getEntries());
  });

  it("should expose non-incomplete empty lists", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const info = new CompletionInfo(project._context, {
      isIncomplete: false,
      entries: [],
    });

    expect(info.isIncomplete()).to.be.false;
    expect(info.getEntries()).to.deep.equal([]);
  });
});

describe("CompletionEntry", () => {
  it("should expose all properties when populated", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const sourceFile = project.createSourceFile("/a.ts", "export const myVal = 1;");
    const symbol = sourceFile.getVariableDeclarationOrThrow("myVal").getSymbolOrThrow();
    const labelDetails: ts.CompletionEntryLabelDetails = {
      detail: ": number",
      description: "./a",
    };
    const entry = new CompletionEntry(project._context, {
      name: "myVal",
      kind: ts.CompletionItemKind.Constant,
      sortText: "16",
      insertText: "myVal",
      filterText: "myVal",
      detail: "const myVal: 1",
      labelDetails,
      symbol: symbol.compilerSymbol,
    });

    expect(entry.compilerObject.name).to.equal("myVal");
    expect(entry.getName()).to.equal("myVal");
    expect(entry.getKind()).to.equal(ts.CompletionItemKind.Constant);
    expect(entry.getKindOrThrow()).to.equal(ts.CompletionItemKind.Constant);
    expect(entry.getSortText()).to.equal("16");
    expect(entry.getSortTextOrThrow()).to.equal("16");
    expect(entry.getInsertText()).to.equal("myVal");
    expect(entry.getInsertTextOrThrow()).to.equal("myVal");
    expect(entry.getFilterText()).to.equal("myVal");
    expect(entry.getFilterTextOrThrow()).to.equal("myVal");
    expect(entry.getDetail()).to.equal("const myVal: 1");
    expect(entry.getDetailOrThrow()).to.equal("const myVal: 1");
    expect(entry.getLabelDetails()).to.deep.equal(labelDetails);
    expect(entry.getLabelDetailsOrThrow()).to.deep.equal(labelDetails);
    expect(entry.getSymbol()).to.equal(symbol);
    expect(entry.getSymbolOrThrow()).to.equal(symbol);
  });

  it("should handle undefined optional properties and throw from OrThrow companions", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const entry = new CompletionEntry(project._context, {
      name: "bar",
    });

    expect(entry.getKind()).to.be.undefined;
    expect(() => entry.getKindOrThrow()).to.throw(errors.InvalidOperationError);
    expect(() => entry.getKindOrThrow("custom kind")).to.throw(errors.InvalidOperationError, "custom kind");

    expect(entry.getSortText()).to.be.undefined;
    expect(() => entry.getSortTextOrThrow()).to.throw(errors.InvalidOperationError);

    expect(entry.getInsertText()).to.be.undefined;
    expect(() => entry.getInsertTextOrThrow()).to.throw(errors.InvalidOperationError);
    expect(() => entry.getInsertTextOrThrow("custom insert")).to.throw(errors.InvalidOperationError, "custom insert");

    expect(entry.getFilterText()).to.be.undefined;
    expect(() => entry.getFilterTextOrThrow()).to.throw(errors.InvalidOperationError);

    expect(entry.getDetail()).to.be.undefined;
    expect(() => entry.getDetailOrThrow()).to.throw(errors.InvalidOperationError);

    expect(entry.getLabelDetails()).to.be.undefined;
    expect(() => entry.getLabelDetailsOrThrow()).to.throw(errors.InvalidOperationError);

    expect(entry.getSymbol()).to.be.undefined;
    expect(() => entry.getSymbolOrThrow()).to.throw(errors.InvalidOperationError);
  });
});
