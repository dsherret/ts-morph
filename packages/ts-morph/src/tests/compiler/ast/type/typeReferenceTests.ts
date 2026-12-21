import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { TypeReferenceNode } from "../../../../compiler";
import { WriterFunction } from "../../../../types";
import { getInfoFromText } from "../../testHelpers";

describe("TypeReferenceNode", () => {
  function getTypeReferenceNode(text: string) {
    const { sourceFile } = getInfoFromText(text);
    return {
      sourceFile,
      typeRefNode: sourceFile.getVariableDeclarations()[0].getTypeNodeOrThrow() as TypeReferenceNode,
    };
  }

  describe(nameof<TypeReferenceNode>("getTypeName"), () => {
    function doTest(text: string, expectedSyntaxKind: SyntaxKind, expectedTypeName: string) {
      const { typeRefNode } = getTypeReferenceNode(text);
      expect(typeRefNode.getTypeName().getKind()).to.equal(expectedSyntaxKind);
      expect(typeRefNode.getTypeName().getText()).to.equal(expectedTypeName);
    }

    it("should get the type name when an identifier", () => {
      doTest("const myVariable: Class<string>;", SyntaxKind.Identifier, "Class");
    });

    it("should get the type name when a fully qualified name", () => {
      doTest("const myVariable: Class.Tests<string>;", SyntaxKind.QualifiedName, "Class.Tests");
    });
  });

  describe(nameof<TypeReferenceNode>("setTypeName"), () => {
    function doTest(
      text: string,
      newName: string | WriterFunction,
      expectedText: string,
      expectedTypeName: string,
      expectedKind: SyntaxKind,
    ) {
      const { sourceFile, typeRefNode } = getTypeReferenceNode(text);
      const typeArgs = typeRefNode.getTypeArguments();
      const result = typeRefNode.setTypeName(newName);
      expect(result).to.equal(typeRefNode);
      expect(typeRefNode.wasForgotten()).to.be.false;
      for (const arg of typeArgs)
        expect(arg.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(typeRefNode.getTypeName().getText()).to.equal(expectedTypeName);
      expect(typeRefNode.getTypeName().getKind()).to.equal(expectedKind);
    }

    it("should set identifier and qualified type names while preserving type arguments and trivia", () => {
      doTest("const x: Foo<string>;", "Bar", "const x: Bar<string>;", "Bar", SyntaxKind.Identifier);
      doTest("const x: Foo<string, number>;", "Ns.Bar", "const x: Ns.Bar<string, number>;", "Ns.Bar", SyntaxKind.QualifiedName);
      doTest("const x: Ns.Foo<T>;", "Other.Bar", "const x: Other.Bar<T>;", "Other.Bar", SyntaxKind.QualifiedName);
      doTest("const x: Ns.Foo<T>;", "Bar", "const x: Bar<T>;", "Bar", SyntaxKind.Identifier);
      doTest("const x: Foo;", "Ns.Bar", "const x: Ns.Bar;", "Ns.Bar", SyntaxKind.QualifiedName);
      doTest("const x: /* lead */ Foo<string>;", "Bar", "const x: /* lead */ Bar<string>;", "Bar", SyntaxKind.Identifier);
      doTest("const x: Foo<string>;", "/* lead\nline */ Bar", "const x: /* lead\nline */ Bar<string>;", "Bar", SyntaxKind.Identifier);
      doTest("const x: Foo<string>;", "Bar /* inline */", "const x: Bar /* inline */<string>;", "Bar", SyntaxKind.Identifier);
      doTest("const x: Foo<string>;", writer => writer.write("Other.Baz"), "const x: Other.Baz<string>;", "Other.Baz", SyntaxKind.QualifiedName);
      doTest("const x: Foo<string>;", writer => writer.writeLine("Bar"), "const x: Bar<string>;", "Bar", SyntaxKind.Identifier);
      doTest("const x: Foo;", "Bar // comment", "const x: Bar // comment\n;", "Bar", SyntaxKind.Identifier);
    });

    it("should forget the replaced type name when changing between Identifier and QualifiedName", () => {
      {
        const { typeRefNode } = getTypeReferenceNode("const x: Foo<string>;");
        const oldName = typeRefNode.getTypeName();
        typeRefNode.setTypeName("Ns.Bar");
        expect(oldName.wasForgotten()).to.be.true;
        expect(typeRefNode.wasForgotten()).to.be.false;
      }
      {
        const { typeRefNode } = getTypeReferenceNode("const x: Ns.Foo<string>;");
        const oldName = typeRefNode.getTypeName();
        typeRefNode.setTypeName("Bar");
        expect(oldName.wasForgotten()).to.be.true;
        expect(typeRefNode.wasForgotten()).to.be.false;
      }
    });

    it("should reject trailing comments requiring a line break before type arguments or no-line-break ancestors", () => {
      function expectRejected(code: string, input: string | WriterFunction) {
        const { sourceFile } = getInfoFromText(code);
        const ref = sourceFile.getDescendantsOfKind(SyntaxKind.TypeReference).find(r => r.getTypeName().getText() === "Foo")!;
        const originalCompilerNode = sourceFile.compilerNode;
        expect(() => ref.setTypeName(input)).to.throw(errors.InvalidOperationError);
        expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
        expect(sourceFile.getFullText()).to.equal(code);
      }

      expectRejected("const x: Foo<string>;", "Bar // comment");
      expectRejected("const x: Foo<string>;", writer => writer.writeLine("Bar // comment"));
      expectRejected("const x: Foo<string>;", "Bar /* a\nb */");
      expectRejected("const x: Foo<string>;", "Bar\n/* c */");
      expectRejected("type T = Foo[];", "Bar // comment");
      expectRejected("type T = Foo['k'];", "Bar /* a\nb */");
      expectRejected("type T = [Foo?];", "Bar // comment");
      expectRejected("type T = Foo extends B ? C : D;", "Bar // comment");
      expectRejected("type T = A | Foo extends B ? C : D;", writer => writer.writeLine("Bar // comment"));
    });

    it("should strip pure trailing newlines when an ancestor disallows a following line break", () => {
      function doAncestorTest(code: string, expected: string, selectLast = false) {
        const { sourceFile } = getInfoFromText(code);
        const refs = sourceFile.getDescendantsOfKind(SyntaxKind.TypeReference);
        const ref = selectLast ? refs[1] : refs[0];
        ref.setTypeName(writer => writer.writeLine("Bar"));
        expect(ref.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(expected);
      }

      doAncestorTest("type T = Foo[];", "type T = Bar[];");
      doAncestorTest("type T = Foo['k'];", "type T = Bar['k'];");
      doAncestorTest("type T = [Foo?];", "type T = [Bar?];");
      doAncestorTest("type T = Foo extends B ? C : D;", "type T = Bar extends B ? C : D;");
      doAncestorTest("type T = A | Foo extends B ? C : D;", "type T = A | Bar extends B ? C : D;", true);
    });

    it("should not reparse when setting the same type name", () => {
      const { sourceFile, typeRefNode } = getTypeReferenceNode("const x: Ns.Foo<string>;");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(typeRefNode.setTypeName("Ns.Foo")).to.equal(typeRefNode);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });

    it("should throw on empty or whitespace input without modifying the source file", () => {
      const { sourceFile, typeRefNode } = getTypeReferenceNode("const x: Foo<string>;");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(() => typeRefNode.setTypeName("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => typeRefNode.setTypeName("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => typeRefNode.setTypeName(() => {})).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(sourceFile.getFullText()).to.equal("const x: Foo<string>;");
    });

    it("should produce valid TypeScript with no pre-emit diagnostics", () => {
      const { sourceFile } = getInfoFromText("namespace Ns { export interface Bar<T> { value: T; } }\ndeclare const x: Array<string>;", {
        includeLibDts: true,
      });
      const typeRefNode = sourceFile.getVariableDeclarations()[0].getTypeNodeOrThrow() as TypeReferenceNode;
      typeRefNode.setTypeName("Ns.Bar");
      expect(sourceFile.getFullText()).to.equal("namespace Ns { export interface Bar<T> { value: T; } }\ndeclare const x: Ns.Bar<string>;");
      expect(sourceFile.getPreEmitDiagnostics()).to.deep.equal([]);
    });
  });

  describe(nameof<TypeReferenceNode>("getTypeArguments"), () => {
    function doTest(text: string, expectedArgs: string[]) {
      const { typeRefNode } = getTypeReferenceNode(text);
      expect(typeRefNode.getTypeArguments().map(t => t.getText())).to.deep.equal(expectedArgs);
    }

    it("should return empty an empty array when there are no type args", () => {
      doTest("const myVariable: Class.Tests;", []);
    });

    it("should get the type args when an identifier", () => {
      doTest("const myVariable: Class<string>;", ["string"]);
    });

    it("should get the type args when a fully qualified name", () => {
      doTest("const myVariable: Class.Tests<string>;", ["string"]);
    });
  });
});
