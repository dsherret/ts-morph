import { errors, ts } from "@ts-morph/common";
import { expect } from "chai";
import { CompletionEntry, CompletionEntryDetails, CompletionInfo } from "../../../../compiler";
import { Project } from "../../../../Project";

describe("CompletionInfo", () => {
  it("should expose all properties when populated", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const compilerCommitChars = [".", ","];
    const info = new CompletionInfo(project._context, {
      flags: ts.CompletionInfoFlags.MayIncludeAutoImports,
      isGlobalCompletion: true,
      isMemberCompletion: false,
      isNewIdentifierLocation: true,
      isIncomplete: true,
      optionalReplacementSpan: { start: 2, length: 4 },
      defaultCommitCharacters: compilerCommitChars,
      entries: [{
        name: "foo",
        kind: ts.ScriptElementKind.functionElement,
        sortText: "11",
      }],
    });

    expect(info.compilerObject.isGlobalCompletion).to.be.true;
    expect(info.getFlags()).to.equal(ts.CompletionInfoFlags.MayIncludeAutoImports);
    expect(info.isGlobalCompletion()).to.be.true;
    expect(info.isMemberCompletion()).to.be.false;
    expect(info.isNewIdentifierLocation()).to.be.true;
    expect(info.isIncomplete()).to.be.true;
    expect(info.getOptionalReplacementSpan()?.getStart()).to.equal(2);
    expect(info.getOptionalReplacementSpanOrThrow().getLength()).to.equal(4);
    expect(info.getEntries()).to.have.lengthOf(1);
    expect(info.getEntries()).to.equal(info.getEntries());

    const commitChars = info.getDefaultCommitCharactersOrThrow();
    expect(commitChars).to.deep.equal([".", ","]);
    commitChars.push(";");
    expect(compilerCommitChars).to.deep.equal([".", ","]);
    expect(info.getDefaultCommitCharacters()).to.deep.equal([".", ","]);
  });

  it("should handle undefined optional properties and throw from OrThrow companions", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const info = new CompletionInfo(project._context, {
      isGlobalCompletion: false,
      isMemberCompletion: true,
      isNewIdentifierLocation: false,
      entries: [],
    });

    expect(info.getFlags()).to.equal(ts.CompletionInfoFlags.None);
    expect(info.isIncomplete()).to.be.false;
    expect(info.getOptionalReplacementSpan()).to.be.undefined;
    expect(() => info.getOptionalReplacementSpanOrThrow()).to.throw(errors.InvalidOperationError);
    expect(() => info.getOptionalReplacementSpanOrThrow("custom span msg")).to.throw(errors.InvalidOperationError, "custom span msg");

    expect(info.getDefaultCommitCharacters()).to.be.undefined;
    expect(() => info.getDefaultCommitCharactersOrThrow()).to.throw(errors.InvalidOperationError);
    expect(() => info.getDefaultCommitCharactersOrThrow(() => "custom chars msg")).to.throw(errors.InvalidOperationError, "custom chars msg");
  });
});

describe("CompletionEntry", () => {
  it("should expose all properties when populated", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const sourceFile = project.createSourceFile("/a.ts", "export const myVal = 1;");
    const symbol = sourceFile.getVariableDeclarationOrThrow("myVal").getSymbolOrThrow();
    const compilerCommitChars = ["."];
    const data: ts.CompletionEntryData = {
      exportName: "myVal",
      moduleSpecifier: "./a",
    };
    const labelDetails: ts.CompletionEntryLabelDetails = {
      detail: ": number",
      description: "./a",
    };
    const entry = new CompletionEntry(project._context, {
      name: "myVal",
      kind: ts.ScriptElementKind.constElement,
      kindModifiers: "export",
      sortText: "16",
      insertText: "myVal",
      filterText: "myVal",
      isSnippet: true,
      replacementSpan: { start: 0, length: 3 },
      hasAction: true,
      source: "./a",
      sourceDisplay: [{ text: "./a", kind: "text" }],
      labelDetails,
      isRecommended: true,
      isFromUncheckedFile: true,
      isPackageJsonImport: true,
      isImportStatementCompletion: true,
      symbol: symbol.compilerSymbol,
      data,
      commitCharacters: compilerCommitChars,
    });

    expect(entry.compilerObject.name).to.equal("myVal");
    expect(entry.getName()).to.equal("myVal");
    expect(entry.getKind()).to.equal(ts.ScriptElementKind.constElement);
    expect(entry.getKindModifiers()).to.equal("export");
    expect(entry.getSortText()).to.equal("16");
    expect(entry.getInsertText()).to.equal("myVal");
    expect(entry.getInsertTextOrThrow()).to.equal("myVal");
    expect(entry.getFilterText()).to.equal("myVal");
    expect(entry.getFilterTextOrThrow()).to.equal("myVal");
    expect(entry.isSnippet()).to.be.true;
    expect(entry.getReplacementSpan()?.getStart()).to.equal(0);
    expect(entry.getReplacementSpanOrThrow().getLength()).to.equal(3);
    expect(entry.hasAction()).to.be.true;
    expect(entry.getSource()).to.equal("./a");
    expect(entry.getSourceOrThrow()).to.equal("./a");
    expect(entry.getSourceDisplay().map(p => p.getText())).to.deep.equal(["./a"]);
    expect(entry.getLabelDetails()).to.deep.equal(labelDetails);
    expect(entry.getLabelDetailsOrThrow()).to.deep.equal(labelDetails);
    expect(entry.isRecommended()).to.be.true;
    expect(entry.isFromUncheckedFile()).to.be.true;
    expect(entry.isPackageJsonImport()).to.be.true;
    expect(entry.isImportStatementCompletion()).to.be.true;
    expect(entry.getSymbol()).to.equal(symbol);
    expect(entry.getSymbolOrThrow()).to.equal(symbol);
    expect(entry.getData()).to.deep.equal(data);
    expect(entry.getDataOrThrow()).to.deep.equal(data);

    const commitChars = entry.getCommitCharactersOrThrow();
    expect(commitChars).to.deep.equal(["."]);
    commitChars.push(",");
    expect(compilerCommitChars).to.deep.equal(["."]);
    expect(entry.getCommitCharacters()).to.deep.equal(["."]);
  });

  it("should handle undefined optional properties and throw from OrThrow companions", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const entry = new CompletionEntry(project._context, {
      name: "bar",
      kind: ts.ScriptElementKind.memberVariableElement,
      sortText: "11",
    });

    expect(entry.getKindModifiers()).to.equal("");
    expect(entry.getInsertText()).to.be.undefined;
    expect(() => entry.getInsertTextOrThrow()).to.throw(errors.InvalidOperationError);
    expect(() => entry.getInsertTextOrThrow("custom insert")).to.throw(errors.InvalidOperationError, "custom insert");

    expect(entry.getFilterText()).to.be.undefined;
    expect(() => entry.getFilterTextOrThrow()).to.throw(errors.InvalidOperationError);

    expect(entry.isSnippet()).to.be.false;

    expect(entry.getReplacementSpan()).to.be.undefined;
    expect(() => entry.getReplacementSpanOrThrow()).to.throw(errors.InvalidOperationError);

    expect(entry.hasAction()).to.be.false;

    expect(entry.getSource()).to.be.undefined;
    expect(() => entry.getSourceOrThrow()).to.throw(errors.InvalidOperationError);

    expect(entry.getSourceDisplay()).to.deep.equal([]);

    expect(entry.getLabelDetails()).to.be.undefined;
    expect(() => entry.getLabelDetailsOrThrow()).to.throw(errors.InvalidOperationError);

    expect(entry.isRecommended()).to.be.false;
    expect(entry.isFromUncheckedFile()).to.be.false;
    expect(entry.isPackageJsonImport()).to.be.false;
    expect(entry.isImportStatementCompletion()).to.be.false;

    expect(entry.getSymbol()).to.be.undefined;
    expect(() => entry.getSymbolOrThrow()).to.throw(errors.InvalidOperationError);

    expect(entry.getData()).to.be.undefined;
    expect(() => entry.getDataOrThrow()).to.throw(errors.InvalidOperationError);

    expect(entry.getCommitCharacters()).to.be.undefined;
    expect(() => entry.getCommitCharactersOrThrow()).to.throw(errors.InvalidOperationError);
  });
});

describe("CompletionEntryDetails", () => {
  it("should expose all properties when populated", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    project.createSourceFile("/a.ts", "const x = 1;");
    const details = new CompletionEntryDetails(project._context, {
      name: "helper",
      kind: ts.ScriptElementKind.functionElement,
      kindModifiers: "export",
      displayParts: [{ text: "function helper(): void", kind: "text" }],
      documentation: [{ text: "Helper docs.", kind: "text" }],
      tags: [{ name: "returns", text: [{ text: "Nothing.", kind: "text" }] }],
      codeActions: [{
        description: "Add import",
        changes: [{
          fileName: "/a.ts",
          textChanges: [{ span: { start: 0, length: 0 }, newText: "import { helper } from './helper';\n" }],
        }],
      }],
      sourceDisplay: [{ text: "./helper", kind: "text" }],
    });

    expect(details.compilerObject.name).to.equal("helper");
    expect(details.getName()).to.equal("helper");
    expect(details.getKind()).to.equal(ts.ScriptElementKind.functionElement);
    expect(details.getKindModifiers()).to.equal("export");
    expect(details.getDisplayParts().map(p => p.getText())).to.deep.equal(["function helper(): void"]);
    expect(details.getDocumentation().map(p => p.getText())).to.deep.equal(["Helper docs."]);
    expect(details.getTags().map(t => t.getName())).to.deep.equal(["returns"]);
    expect(details.getCodeActions()).to.have.lengthOf(1);
    expect(details.getCodeActions()).to.equal(details.getCodeActions());
    expect(details.getCodeActions()[0].getDescription()).to.equal("Add import");
    expect(details.getSourceDisplay().map(p => p.getText())).to.deep.equal(["./helper"]);
  });

  it("should default optional arrays to empty arrays when undefined", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const details = new CompletionEntryDetails(project._context, {
      name: "prop",
      kind: ts.ScriptElementKind.memberVariableElement,
      kindModifiers: "",
      displayParts: [{ text: "(property) prop: number", kind: "text" }],
    });

    expect(details.getDocumentation()).to.deep.equal([]);
    expect(details.getTags()).to.deep.equal([]);
    expect(details.getCodeActions()).to.deep.equal([]);
    expect(details.getSourceDisplay()).to.deep.equal([]);
  });
});
