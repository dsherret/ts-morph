import { SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { ExtendedParser } from "../../../compiler/ast/utils";
import { insertIntoBracesOrSourceFileWithGetChildren, insertIntoTextRange, removeCommaSeparatedChild, replaceNodeText } from "../../../manipulation";
import { Project } from "../../../Project";
import { MethodDeclarationStructure, StructureKind } from "../../../structures";

describe("NodeHandler invariants", () => {
  function getSourceFile(text: string) {
    const project = new Project({ useInMemoryFileSystem: true });
    return project.createSourceFile("test.ts", text);
  }

  it("should reconcile descendants inside unwrapped SyntaxLists without wrapping the SyntaxList", () => {
    const sf = getSourceFile("class A { a() {} b() {} }\nconst x = 1;");
    const classDecl = sf.getClassOrThrow("A");
    const methodB = classDecl.getMethodOrThrow("b");
    const compilerFactory = sf._context.compilerFactory;

    // parse tokens on classDecl without wrapping its child SyntaxList
    const classChildren = ExtendedParser.getCompilerChildren(classDecl.compilerNode, sf.compilerNode);
    const membersSyntaxList = classChildren.find(c => c.kind === SyntaxKind.SyntaxList && c.pos > classDecl.compilerNode.pos)!;
    expect(compilerFactory.hasCompilerNode(membersSyntaxList)).to.be.false;

    sf.insertStatements(0, "const y = 2;");
    expect(methodB.wasForgotten()).to.be.false;
    expect(methodB.getName()).to.equal("b");

    const updatedClassChildren = ExtendedParser.getCompilerChildren(classDecl.compilerNode, sf.compilerNode);
    const updatedSyntaxList = updatedClassChildren.find(c => c.kind === SyntaxKind.SyntaxList && c.pos > classDecl.compilerNode.pos)!;
    expect(compilerFactory.hasCompilerNode(updatedSyntaxList)).to.be.false;
  });

  it("should forget wrapped descendants inside an unwrapped SyntaxList when RangeParentHandler replaces matching kinds", () => {
    const sf = getSourceFile("function foo() { const a = 1; }");
    const fn = sf.getFunctionOrThrow("foo");
    const stmt = fn.getStatements()[0];
    ExtendedParser.getCompilerChildren(fn.getBodyOrThrow().compilerNode, sf.compilerNode);
    sf.insertStatements(0, "const x = 0;");
    fn.setBodyText("const b = 2;");
    expect(stmt.wasForgotten()).to.be.true;
  });

  it("should forget wrapped descendants inside an unwrapped SyntaxList when ForgetChangedNodeHandler shrinks the list", () => {
    const sf = getSourceFile("class A { a() {} }");
    const classDecl = sf.getClassOrThrow("A");
    const methodA = classDecl.getMethodOrThrow("a");
    const compilerFactory = sf._context.compilerFactory;

    const classChildren = ExtendedParser.getCompilerChildren(classDecl.compilerNode, sf.compilerNode);
    const membersSyntaxList = classChildren.find(c => c.kind === SyntaxKind.SyntaxList && c.pos > classDecl.compilerNode.pos)!;
    expect(compilerFactory.hasCompilerNode(membersSyntaxList)).to.be.false;

    replaceNodeText({
      sourceFile: sf,
      start: methodA.getStart(),
      replacingLength: methodA.getWidth(),
      newText: "",
    });
    expect(classDecl.wasForgotten()).to.be.false;
    expect(methodA.wasForgotten()).to.be.true;

    const updatedClassChildren = ExtendedParser.getCompilerChildren(classDecl.compilerNode, sf.compilerNode);
    const updatedSyntaxList = updatedClassChildren.find(c => c.kind === SyntaxKind.SyntaxList && c.pos > classDecl.compilerNode.pos)!;
    expect(compilerFactory.hasCompilerNode(updatedSyntaxList)).to.be.false;
  });

  it("should forget wrapped descendants inside an unwrapped SyntaxList when ForgetChangedNodeHandler shifts child kinds", () => {
    const sf = getSourceFile("class A extends B { a() {} }");
    const classDecl = sf.getClassOrThrow("A");
    const methodA = classDecl.getMethodOrThrow("a");
    const compilerFactory = sf._context.compilerFactory;

    const classChildren = ExtendedParser.getCompilerChildren(classDecl.compilerNode, sf.compilerNode);
    const membersSyntaxList = classChildren.find(c => c.kind === SyntaxKind.SyntaxList && c.pos > classDecl.compilerNode.pos)!;
    expect(compilerFactory.hasCompilerNode(membersSyntaxList)).to.be.false;

    const extendsStart = sf.getFullText().indexOf("extends B ");
    replaceNodeText({
      sourceFile: sf,
      start: extendsStart,
      replacingLength: "extends B ".length,
      newText: "",
    });
    expect(classDecl.wasForgotten()).to.be.false;
    expect(methodA.wasForgotten()).to.be.true;

    const updatedClassChildren = ExtendedParser.getCompilerChildren(classDecl.compilerNode, sf.compilerNode);
    const updatedSyntaxList = updatedClassChildren.find(c => c.kind === SyntaxKind.SyntaxList && c.pos > classDecl.compilerNode.pos)!;
    expect(compilerFactory.hasCompilerNode(updatedSyntaxList)).to.be.false;
  });

  it("should reconcile descendants inside unwrapped SyntaxLists with RangeHandler", () => {
    const sf = getSourceFile("class A { a() {} }\nconst x = 1;");
    const classDecl = sf.getClassOrThrow("A");
    const methodA = classDecl.getMethodOrThrow("a");
    const compilerFactory = sf._context.compilerFactory;

    const classChildren = ExtendedParser.getCompilerChildren(classDecl.compilerNode, sf.compilerNode);
    const membersSyntaxList = classChildren.find(c => c.kind === SyntaxKind.SyntaxList && c.pos > classDecl.compilerNode.pos)!;
    expect(compilerFactory.hasCompilerNode(membersSyntaxList)).to.be.false;

    insertIntoTextRange({
      sourceFile: sf,
      insertPos: sf.getFullText().indexOf("a() {}"),
      newText: "b() {} ",
    });

    expect(methodA.wasForgotten()).to.be.false;
    expect(methodA.getName()).to.equal("a");
    const updatedClassChildren = ExtendedParser.getCompilerChildren(classDecl.compilerNode, sf.compilerNode);
    const updatedSyntaxList = updatedClassChildren.find(c => c.kind === SyntaxKind.SyntaxList && c.pos > classDecl.compilerNode.pos)!;
    expect(compilerFactory.hasCompilerNode(updatedSyntaxList)).to.be.false;
  });

  it("should not wrap unrelated sibling statements when removing a statement", () => {
    const sf = getSourceFile("const a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4;\nclass MyClass {}");
    const compilerFactory = sf._context.compilerFactory;
    const stmts = sf.compilerNode.statements;
    const classDecl = compilerFactory.getNodeFromCompilerNode(stmts[4], sf);

    classDecl.remove();
    expect(classDecl.wasForgotten()).to.be.true;

    // siblings not adjacent to the removed node should remain unwrapped
    const stmtsAfterRemove = sf.compilerNode.statements;
    expect(compilerFactory.hasCompilerNode(stmtsAfterRemove[0])).to.be.false;
    expect(compilerFactory.hasCompilerNode(stmtsAfterRemove[1])).to.be.false;
    expect(compilerFactory.hasCompilerNode(stmtsAfterRemove[2])).to.be.false;
  });

  it("should not wrap unrelated class members in insertIntoBracesOrSourceFileWithGetChildren", () => {
    const sf = getSourceFile("class A {\n  a = 1;\n  b = 2;\n  c = 3;\n  d = 4;\n}");
    const compilerFactory = sf._context.compilerFactory;
    const classDecl = sf.getClassOrThrow("A");

    const structures: MethodDeclarationStructure[] = [{ kind: StructureKind.Method, name: "foo" }];
    const inserted = insertIntoBracesOrSourceFileWithGetChildren({
      parent: classDecl,
      index: 0,
      expectedKind: SyntaxKind.MethodDeclaration,
      structures,
      getIndexedChildren: () => classDecl.compilerNode.members.filter(ts.isMethodDeclaration).map(m => compilerFactory.getNodeFromCompilerNode(m, sf)),
      write: writer => {
        writer.newLine().write("foo() {}").newLine();
      },
    });
    expect(inserted.length).to.equal(1);

    const members = classDecl.compilerNode.members;
    // members[0] is the inserted method, members[1] is the adjacent next member (wrapped for formatting);
    // non-adjacent existing members should remain unwrapped
    expect(compilerFactory.hasCompilerNode(members[2])).to.be.false;
    expect(compilerFactory.hasCompilerNode(members[3])).to.be.false;
    expect(compilerFactory.hasCompilerNode(members[4])).to.be.false;
  });

  it("should not wrap unrelated comma-separated siblings when removing a child", () => {
    const sf = getSourceFile("const arr = [1, 2, 3, 4, 5];");
    const compilerFactory = sf._context.compilerFactory;
    const arrayLit = sf.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayLiteralExpression);
    const elements = arrayLit.compilerNode.elements;

    const fourthElement = compilerFactory.getNodeFromCompilerNode(elements[3], sf);
    removeCommaSeparatedChild(fourthElement);

    const remainingElements = arrayLit.compilerNode.elements;
    expect(remainingElements.length).to.equal(4);
    expect(compilerFactory.hasCompilerNode(remainingElements[0])).to.be.false;
    expect(compilerFactory.hasCompilerNode(remainingElements[1])).to.be.false;
    expect(compilerFactory.hasCompilerNode(remainingElements[2])).to.be.false;
    expect(compilerFactory.hasCompilerNode(remainingElements[3])).to.be.false;
  });
});
