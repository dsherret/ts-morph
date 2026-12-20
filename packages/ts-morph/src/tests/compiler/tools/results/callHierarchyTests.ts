import { errors, ts } from "@ts-morph/common";
import { expect } from "chai";
import { CallHierarchyIncomingCall, CallHierarchyItem, CallHierarchyOutgoingCall } from "../../../../compiler";
import { Project } from "../../../../Project";

describe("CallHierarchyItem", () => {
  it("should expose all properties when populated", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const sourceFile = project.createSourceFile("/a.ts", "class MyClass { run() {} }");
    const item = new CallHierarchyItem(project._context, {
      name: "run",
      kind: ts.ScriptElementKind.memberFunctionElement,
      kindModifiers: "public",
      file: sourceFile.getFilePath(),
      span: { start: 16, length: 8 },
      selectionSpan: { start: 16, length: 3 },
      containerName: "MyClass",
    });

    expect(item.compilerObject.name).to.equal("run");
    expect(item.getSourceFile()).to.equal(sourceFile);
    expect(item.getFilePath()).to.equal(sourceFile.getFilePath());
    expect(item.getName()).to.equal("run");
    expect(item.getKind()).to.equal(ts.ScriptElementKind.memberFunctionElement);
    expect(item.getKindModifiers()).to.equal("public");
    expect(item.getContainerName()).to.equal("MyClass");
    expect(item.getContainerNameOrThrow()).to.equal("MyClass");
    expect(item.getSpan().getStart()).to.equal(16);
    expect(item.getSpan().getLength()).to.equal(8);
    expect(item.getSpan()).to.equal(item.getSpan());
    expect(item.getSelectionSpan().getStart()).to.equal(16);
    expect(item.getSelectionSpan().getLength()).to.equal(3);
    expect(item.getSelectionSpan()).to.equal(item.getSelectionSpan());
  });

  it("should handle undefined optional properties and throw from getContainerNameOrThrow", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const sourceFile = project.createSourceFile("/a.ts", "function run() {}");
    const item = new CallHierarchyItem(project._context, {
      name: "run",
      kind: ts.ScriptElementKind.functionElement,
      file: sourceFile.getFilePath(),
      span: { start: 0, length: 17 },
      selectionSpan: { start: 9, length: 3 },
    });

    expect(item.getKindModifiers()).to.equal("");
    expect(item.getContainerName()).to.be.undefined;
    expect(() => item.getContainerNameOrThrow()).to.throw(errors.InvalidOperationError);
    expect(() => item.getContainerNameOrThrow("custom container msg")).to.throw(errors.InvalidOperationError, "custom container msg");
    expect(() => item.getContainerNameOrThrow(() => "fn container msg")).to.throw(errors.InvalidOperationError, "fn container msg");
  });
});

describe("CallHierarchyIncomingCall", () => {
  it("should wrap from item and fromSpans", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const sourceFile = project.createSourceFile("/a.ts", "function caller() { target(); }");
    const incoming = new CallHierarchyIncomingCall(project._context, {
      from: {
        name: "caller",
        kind: ts.ScriptElementKind.functionElement,
        file: sourceFile.getFilePath(),
        span: { start: 0, length: 31 },
        selectionSpan: { start: 9, length: 6 },
      },
      fromSpans: [{ start: 20, length: 6 }],
    });

    expect(incoming.compilerObject.from.name).to.equal("caller");
    expect(incoming.getFrom().getName()).to.equal("caller");
    expect(incoming.getFrom()).to.equal(incoming.getFrom());
    expect(incoming.getFromSpans().map(s => ({ start: s.getStart(), length: s.getLength() }))).to.deep.equal([
      { start: 20, length: 6 },
    ]);
    expect(incoming.getFromSpans()).to.equal(incoming.getFromSpans());
  });
});

describe("CallHierarchyOutgoingCall", () => {
  it("should wrap to item and fromSpans", () => {
    const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
    const sourceFile = project.createSourceFile("/a.ts", "function target() {}");
    const outgoing = new CallHierarchyOutgoingCall(project._context, {
      to: {
        name: "target",
        kind: ts.ScriptElementKind.functionElement,
        file: sourceFile.getFilePath(),
        span: { start: 0, length: 20 },
        selectionSpan: { start: 9, length: 6 },
      },
      fromSpans: [{ start: 20, length: 6 }],
    });

    expect(outgoing.compilerObject.to.name).to.equal("target");
    expect(outgoing.getTo().getName()).to.equal("target");
    expect(outgoing.getTo()).to.equal(outgoing.getTo());
    expect(outgoing.getFromSpans().map(s => ({ start: s.getStart(), length: s.getLength() }))).to.deep.equal([
      { start: 20, length: 6 },
    ]);
    expect(outgoing.getFromSpans()).to.equal(outgoing.getFromSpans());
  });
});
