import { EmitHint, NewLineKind, ScriptKind, ScriptTarget, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { printNode } from "../../../utils";

describe("printNode", () => {
  const nodeText = "class MyClass {\n    // comment\n    prop: string;\n}";
  const nodeTextNoComment = nodeText.replace("    // comment\n", "");
  const tsSourceFile = ts.createSourceFile("file.tsx", nodeText, ScriptTarget.Latest, false, ScriptKind.TSX);
  const tsClass = tsSourceFile.getChildren(tsSourceFile)[0].getChildren(tsSourceFile)[0];

  it("should print the node when specifying a compiler node and options", () => {
    expect(printNode(tsClass, { newLineKind: NewLineKind.CarriageReturnLineFeed })).to.equal(nodeTextNoComment.replace(/\n/g, "\r\n"));
  });

  it("should print with comments when specifying a source file", () => {
    expect(printNode(tsSourceFile)).to.equal(nodeText + "\n");
  });

  it("should print the node when specifying a compiler node and source file", () => {
    expect(printNode(tsClass, tsSourceFile)).to.equal(nodeText);
  });

  it("should print the node when specifying a compiler node, source file, and options", () => {
    expect(printNode(tsClass, tsSourceFile, { newLineKind: NewLineKind.CarriageReturnLineFeed })).to.equal(nodeText.replace(/\n/g, "\r\n"));
  });

  it("should print the node when specifying a compiler node and source file", () => {
    expect(printNode(tsClass)).to.equal(nodeTextNoComment);
  });

  it("should print a parsed node that has parents set", () => {
    const text = "function test() {\n    return 5;\n}";
    const sourceFile = ts.createSourceFile("file.ts", text, ScriptTarget.Latest, true);
    const functionDeclaration = ts.forEachChild(sourceFile, node => node)!;
    expect(printNode(functionDeclaration)).to.equal(text);
  });

  it("should print a parsed node that does not have its parent set, but is passed a source file", () => {
    const text = "function test() {\n    return 5;\n}";
    const sourceFile = ts.createSourceFile("file.ts", text, ScriptTarget.Latest, false);
    const functionDeclaration = ts.forEachChild(sourceFile, node => node)!;
    expect(printNode(functionDeclaration, sourceFile)).to.equal(text);
  });

  it("general compiler api test", () => {
    // https://github.com/Microsoft/TypeScript/wiki/Using-the-Compiler-API
    const text = "export function myFunction(): number {\n    return 5;\n}";
    const sourceFile = ts.createSourceFile("file.ts", text, ScriptTarget.Latest, false);
    expect(printNode(sourceFile.statements[0])).to.equal("export function myFunction(): number {\n    return 5;\n}");
  });

  it("should print the node when printing a jsx file", () => {
    const text = "const test = <Test />";
    const sourceFile = ts.createSourceFile("file.ts", text, ScriptTarget.Latest, false, ScriptKind.TSX);
    const node = (sourceFile.statements[0] as ts.VariableStatement).declarationList.declarations[0].initializer!;
    expect(printNode(node, { scriptKind: ScriptKind.TSX })).to.equal("<Test />");
  });

  it("should print the node when printing a non-jsx file", () => {
    const text = "const test = <string> asdf";
    const sourceFile = ts.createSourceFile("file.ts", text, ScriptTarget.Latest, false);
    const node = (sourceFile.statements[0] as ts.VariableStatement).declarationList.declarations[0].initializer!;
    expect(printNode(node, { scriptKind: ScriptKind.TS })).to.equal("<string>asdf");
  });

  describe("handlers", () => {
    it("should support substituteNode when printing a node with options", () => {
      const sourceFile = ts.createSourceFile("file.ts", "const value = foo;", ScriptTarget.Latest, true);
      const statement = sourceFile.statements[0];
      const result = printNode(statement, {
        handlers: {
          substituteNode(hint, node) {
            if (hint === EmitHint.Expression && ts.isIdentifier(node) && node.text === "foo")
              return ts.factory.createPropertyAccessExpression(ts.factory.createIdentifier("exports"), "foo");
            return node;
          },
        },
      });
      expect(result).to.equal("const value = exports.foo;");
    });

    it("should support substituteNode when printing a source file", () => {
      const sourceFile = ts.createSourceFile("file.ts", "const a = 1;\nconst b = 2;", ScriptTarget.Latest, true);
      const result = printNode(sourceFile, {
        handlers: {
          substituteNode(_hint, node) {
            if (ts.isNumericLiteral(node))
              return ts.factory.createNumericLiteral(Number(node.text) * 10);
            return node;
          },
        },
      });
      expect(result).to.equal("const a = 10;\nconst b = 20;\n");
    });

    it("should support substituteNode when specifying a compiler node, source file, and options", () => {
      const sourceFile = ts.createSourceFile("file.ts", "function test() {\n    return 1;\n}", ScriptTarget.Latest, false);
      const result = printNode(sourceFile.statements[0], sourceFile, {
        handlers: {
          substituteNode(_hint, node) {
            if (ts.isNumericLiteral(node) && node.text === "1")
              return ts.factory.createNumericLiteral(42);
            return node;
          },
        },
      });
      expect(result).to.equal("function test() {\n    return 42;\n}");
    });

    it("should support substituteNode on a synthetic node without a source file", () => {
      const syntheticNode = ts.factory.createBinaryExpression(
        ts.factory.createIdentifier("a"),
        SyntaxKind.PlusToken,
        ts.factory.createIdentifier("b"),
      );
      const result = printNode(syntheticNode, {
        handlers: {
          substituteNode(_hint, node) {
            if (ts.isIdentifier(node) && node.text === "b")
              return ts.factory.createNumericLiteral(2);
            return node;
          },
        },
      });
      expect(result).to.equal("a + 2");
    });

    it("should support onEmitNode", () => {
      const sourceFile = ts.createSourceFile("file.ts", "const x = 1;", ScriptTarget.Latest, true);
      const events: [string, SyntaxKind, EmitHint][] = [];
      const result = printNode(sourceFile.statements[0], {
        handlers: {
          onEmitNode(hint, node, emitCallback) {
            if (ts.isVariableDeclaration(node) || ts.isIdentifier(node) || ts.isNumericLiteral(node))
              events.push(["before", node.kind, hint]);
            emitCallback(hint, node);
            if (ts.isVariableDeclaration(node) || ts.isIdentifier(node) || ts.isNumericLiteral(node))
              events.push(["after", node.kind, hint]);
          },
        },
      });
      expect(result).to.equal("const x = 1;");
      expect(events).to.deep.equal([
        ["before", SyntaxKind.VariableDeclaration, EmitHint.Unspecified],
        ["before", SyntaxKind.Identifier, EmitHint.Unspecified],
        ["after", SyntaxKind.Identifier, EmitHint.Unspecified],
        ["before", SyntaxKind.NumericLiteral, EmitHint.Expression],
        ["after", SyntaxKind.NumericLiteral, EmitHint.Expression],
        ["after", SyntaxKind.VariableDeclaration, EmitHint.Unspecified],
      ]);
    });

    it("should support isEmitNotificationEnabled to filter onEmitNode calls", () => {
      const sourceFile = ts.createSourceFile("file.ts", "const a = 1 + 2;", ScriptTarget.Latest, true);
      const checkedKinds: SyntaxKind[] = [];
      const emittedLiterals: string[] = [];
      const result = printNode(sourceFile.statements[0], {
        handlers: {
          isEmitNotificationEnabled(node) {
            checkedKinds.push(node.kind);
            return ts.isNumericLiteral(node);
          },
          onEmitNode(hint, node, emitCallback) {
            emittedLiterals.push((node as ts.NumericLiteral).text);
            emitCallback(hint, node);
          },
        },
      });
      expect(result).to.equal("const a = 1 + 2;");
      expect(checkedKinds).to.include(SyntaxKind.VariableStatement);
      expect(checkedKinds).to.include(SyntaxKind.Identifier);
      expect(emittedLiterals).to.deep.equal(["1", "2"]);
    });

    it("should support hasGlobalName when emitting generated unique names", () => {
      const uniqueName = ts.factory.createUniqueName("foo", ts.GeneratedIdentifierFlags.Optimistic);
      const statement = ts.factory.createVariableStatement(
        undefined,
        ts.factory.createVariableDeclarationList(
          [ts.factory.createVariableDeclaration(uniqueName, undefined, undefined, ts.factory.createNumericLiteral(1))],
          ts.NodeFlags.Const,
        ),
      );
      expect(printNode(statement)).to.equal("const foo = 1;");
      const result = printNode(statement, {
        handlers: {
          hasGlobalName(name) {
            return name === "foo";
          },
        },
      });
      expect(result).to.equal("const foo_1 = 1;");
    });
  });
});
