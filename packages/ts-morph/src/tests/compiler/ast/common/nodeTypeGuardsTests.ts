import { nameof, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { ClassDeclaration, ExpressionStatement, FunctionDeclaration, Node, TypeAliasDeclaration, VariableStatement } from "../../../../compiler";
import { StructureKind, Structures } from "../../../../structures";
import { getInfoFromText } from "../../testHelpers";

describe("Node", () => {
  // most of the type guards are not worth the effort to test... it's auto generated from code so it should be close to correct

  describe(nameof(Node, "hasExpression"), () => {
    it("should have an expression when it's a function call", () => {
      const { firstChild } = getInfoFromText("funcCall()");
      expect(Node.hasExpression(firstChild)).to.be.true;
      if (Node.hasExpression(firstChild))
        expect(firstChild.getExpression().getText()).to.equal("funcCall()");
    });

    it("should not have an expression when it doesn't", () => {
      const { firstChild } = getInfoFromText("class Test {}");
      expect(Node.hasExpression(firstChild)).to.be.false;
    });

    it("should have an expression when it's a return statement with a value", () => {
      const { firstChild } = getInfoFromText("return 5;");
      expect(Node.hasExpression(firstChild)).to.be.true;
      if (Node.hasExpression(firstChild))
        expect(firstChild.getExpression().getText()).to.equal("5");
    });

    it("should not have an expression when it's a return statement without a value", () => {
      const { firstChild } = getInfoFromText("return;");
      expect(Node.hasExpression(firstChild)).to.be.false;
    });
  });

  describe(nameof(Node, "hasName"), () => {
    it("should have a name when it does", () => {
      const { firstChild } = getInfoFromText<ClassDeclaration>("class MyClass {}");
      expect(Node.hasName(firstChild)).to.be.true;
      if (Node.hasName(firstChild)) {
        assert<IsExact<typeof firstChild, ClassDeclaration & { getName(): string; getNameNode(): Node }>>(true);
        expect(firstChild.getName()).to.equal("MyClass");
      }
    });

    it("should not have a name when it doesn't", () => {
      const { firstChild } = getInfoFromText("func()");
      expect(Node.hasName(firstChild)).to.be.false;
    });
  });

  describe(nameof(Node, "hasStructure"), () => {
    it("should have a structure when it does", () => {
      const { firstChild } = getInfoFromText<Node>("class MyClass {}");
      expect(Node.hasStructure(firstChild)).to.be.true;
      if (Node.hasStructure(firstChild)) {
        assert<IsExact<typeof firstChild, Node & { getStructure(): Structures }>>(true);
        expect((firstChild.getStructure() as any).name).to.equal("MyClass");
      }
    });

    it("should have a structure for a source file and function overload", () => {
      const { sourceFile } = getInfoFromText("function f(): void;\nfunction f() {}");
      expect(Node.hasStructure(sourceFile)).to.be.true;
      expect(sourceFile.getStructure().kind).to.equal(StructureKind.SourceFile);

      const overload = sourceFile.getFunctions()[0].getOverloads()[0];
      expect(Node.hasStructure(overload)).to.be.true;
      expect(overload.getStructure().kind).to.equal(StructureKind.FunctionOverload);
    });

    it("should not have a structure when it doesn't", () => {
      const { firstChild } = getInfoFromText<ExpressionStatement>("func();");
      expect(Node.hasStructure(firstChild.getExpression().getChildren()[0])).to.be.false;
    });

    it("should not have a structure for an expression statement", () => {
      const { firstChild } = getInfoFromText<ExpressionStatement>(`console.log("Hello World");`);
      expect(Node.hasStructure(firstChild)).to.be.false;
    });

    it("should have a structure for known and unknown jsdoc tags", () => {
      const { firstChild } = getInfoFromText<FunctionDeclaration>("/**\n * @param a - Desc.\n * @custom foo\n */\nfunction f(a) {}");
      const tags = firstChild.getJsDocs()[0].getTags();
      expect(tags.length).to.equal(2);
      for (const tag of tags) {
        expect(Node.hasStructure(tag)).to.be.true;
        if (Node.hasStructure(tag))
          expect(tag.getStructure().kind).to.equal(StructureKind.JSDocTag);
      }
    });

    it("should handle jsx nodes accurately", () => {
      const { sourceFile } = getInfoFromText(`<div ns:attr="1" {...spread} /><ns:tag></ns:tag>`, { isJsx: true });
      for (const kind of [SyntaxKind.JsxNamespacedName, SyntaxKind.JsxOpeningElement, SyntaxKind.JsxClosingElement]) {
        const nodes = sourceFile.getDescendantsOfKind(kind);
        expect(nodes.length).to.be.greaterThan(0);
        for (const node of nodes)
          expect(Node.hasStructure(node), node.getKindName()).to.be.false;
      }
      for (const kind of [SyntaxKind.JsxAttribute, SyntaxKind.JsxSpreadAttribute, SyntaxKind.JsxSelfClosingElement, SyntaxKind.JsxElement] as const) {
        const nodes: Node[] = sourceFile.getDescendantsOfKind(kind);
        expect(nodes.length).to.be.greaterThan(0);
        for (const node of nodes) {
          expect(Node.hasStructure(node), node.getKindName()).to.be.true;
          if (Node.hasStructure(node))
            expect(node.getStructure().kind).to.not.be.undefined;
        }
      }
      const kindNames = sourceFile.getDescendants()
        .filter(n => Node.hasStructure(n) && n.getStructure().kind == null)
        .map(n => n.getKindName());
      expect(kindNames).to.deep.equal([]);
    });

    it("should only have a structure when it has a kind", () => {
      const { sourceFile } = getInfoFromText(
        "label: for (;;) {}\nfor await (const x of y) {}\nswitch (a) { case 1: break; default: break; }\n"
          + "const f = function() {}, g = () => {}, C = class {};\nconst { a = 1 } = obj;\n"
          + "type T = [a: string];\ntype U = { a: string };\ntype Fn = () => void;\ntype Ctor = new () => void;\n"
          + "const v = x as string;\nconst w = x satisfies number;\nnamespace N {}\nimport x = require('x');",
      );
      const kindNames = sourceFile.getDescendants()
        .filter(n => Node.hasStructure(n) && n.getStructure().kind == null)
        .map(n => n.getKindName());
      expect(kindNames).to.deep.equal([]);
    });
  });

  describe(nameof(Node, "isNode"), () => {
    const { firstChild, project } = getInfoFromText("class MyClass {}");

    it("should get when it is", () => {
      expect(Node.isNode(firstChild)).to.be.true;
    });

    it("should get when it's not", () => {
      expect(Node.isNode(project)).to.be.false;
    });
  });

  describe(nameof(Node, "isTypeNode"), () => {
    it("should recognize keyword types from a type declaration", () => {
      const { firstChild } = getInfoFromText<TypeAliasDeclaration>(
        "type T = any | bigint | boolean | never | number | object | string | symbol | undefined | unknown | void;",
      );
      const type = firstChild.getTypeNodeOrThrow().asKindOrThrow(SyntaxKind.UnionType);
      const expectedKinds = [
        SyntaxKind.AnyKeyword,
        SyntaxKind.BigIntKeyword,
        SyntaxKind.BooleanKeyword,
        SyntaxKind.NeverKeyword,
        SyntaxKind.NumberKeyword,
        SyntaxKind.ObjectKeyword,
        SyntaxKind.StringKeyword,
        SyntaxKind.SymbolKeyword,
        SyntaxKind.UndefinedKeyword,
        SyntaxKind.UnknownKeyword,
        SyntaxKind.VoidKeyword,
      ];
      const typeNodes = type.getTypeNodes();

      expect(typeNodes.map(t => t.getKind())).to.deep.equal(expectedKinds);
      for (const typeNode of typeNodes)
        expect(Node.isTypeNode(typeNode), typeNode.getText()).to.be.true;
    });

    it("should recognize a standalone keyword type node", () => {
      const { firstChild } = getInfoFromText<TypeAliasDeclaration>("type A = number;");
      const typeNode = firstChild.getTypeNodeOrThrow();

      expect(typeNode.getKind()).to.equal(SyntaxKind.NumberKeyword);
      expect(Node.isTypeNode(typeNode)).to.be.true;
    });

    it("should recognize the intrinsic keyword type", () => {
      const { firstChild } = getInfoFromText<TypeAliasDeclaration>("type T = intrinsic;");
      const typeNode = firstChild.getTypeNodeOrThrow();

      expect(typeNode.getKind()).to.equal(SyntaxKind.IntrinsicKeyword);
      expect(Node.isTypeNode(typeNode)).to.be.true;
    });

    it("should recognize a template literal type span", () => {
      const { firstChild } = getInfoFromText<TypeAliasDeclaration>("type T = `a${string}`;");
      const span = firstChild.getTypeNodeOrThrow().asKindOrThrow(SyntaxKind.TemplateLiteralType).getTemplateSpans()[0];

      expect(span.getKind()).to.equal(SyntaxKind.TemplateLiteralTypeSpan);
      expect(Node.isTypeNode(span)).to.be.true;
    });

    it("should not recognize the void expression or its void operator token as a type node", () => {
      const { firstChild } = getInfoFromText<ExpressionStatement>("void 0;");
      const voidExpr = firstChild.getExpression();
      const token = voidExpr.getFirstChildByKindOrThrow(SyntaxKind.VoidKeyword);

      expect(Node.isTypeNode(voidExpr)).to.be.false;
      expect(Node.isTypeNode(token)).to.be.false;
    });

    it("should return false for undefined and non-type nodes", () => {
      expect(Node.isTypeNode(undefined)).to.be.false;

      const { firstChild } = getInfoFromText<VariableStatement>("const number = 1;");
      expect(Node.isTypeNode(firstChild.getDeclarations()[0].getNameNode())).to.be.false;

      const { firstChild: nullTypeAlias } = getInfoFromText<TypeAliasDeclaration>("type T = null;");
      const literalType = nullTypeAlias.getTypeNodeOrThrow().asKindOrThrow(SyntaxKind.LiteralType);
      expect(Node.isTypeNode(literalType)).to.be.true;
      expect(Node.isTypeNode(literalType.getLiteral())).to.be.false;
    });
  });

  describe("keyword type token guards", () => {
    it("should narrow BigIntKeyword, IntrinsicKeyword, UnknownKeyword, and VoidKeyword", () => {
      const { sourceFile } = getInfoFromText("type A = bigint;\ntype B = intrinsic;\ntype C = unknown;\ntype D = void;\nvoid 0;");
      const [typeA, typeB, typeC, typeD] = sourceFile.getTypeAliases();

      const bigIntNode: Node | undefined = typeA.getTypeNode();
      expect(Node.isBigIntKeyword(bigIntNode)).to.be.true;
      expect(Node.isBigIntKeyword(undefined)).to.be.false;
      expect(Node.isBigIntKeyword(typeB.getTypeNode())).to.be.false;
      if (Node.isBigIntKeyword(bigIntNode))
        assert<IsExact<typeof bigIntNode, Node<ts.Token<SyntaxKind.BigIntKeyword>>>>(true);

      const intrinsicNode: Node | undefined = typeB.getTypeNode();
      expect(Node.isIntrinsicKeyword(intrinsicNode)).to.be.true;
      expect(Node.isIntrinsicKeyword(undefined)).to.be.false;
      expect(Node.isIntrinsicKeyword(bigIntNode)).to.be.false;
      if (Node.isIntrinsicKeyword(intrinsicNode))
        assert<IsExact<typeof intrinsicNode, Node<ts.Token<SyntaxKind.IntrinsicKeyword>>>>(true);

      const unknownNode: Node | undefined = typeC.getTypeNode();
      expect(Node.isUnknownKeyword(unknownNode)).to.be.true;
      expect(Node.isUnknownKeyword(undefined)).to.be.false;
      expect(Node.isUnknownKeyword(bigIntNode)).to.be.false;
      if (Node.isUnknownKeyword(unknownNode))
        assert<IsExact<typeof unknownNode, Node<ts.Token<SyntaxKind.UnknownKeyword>>>>(true);

      const voidTypeNode: Node | undefined = typeD.getTypeNode();
      expect(Node.isVoidKeyword(voidTypeNode)).to.be.true;
      expect(Node.isVoidKeyword(undefined)).to.be.false;
      expect(Node.isVoidKeyword(bigIntNode)).to.be.false;
      if (Node.isVoidKeyword(voidTypeNode))
        assert<IsExact<typeof voidTypeNode, Node<ts.Token<SyntaxKind.VoidKeyword>>>>(true);

      const voidExpr = sourceFile.getStatements()[4].asKindOrThrow(SyntaxKind.ExpressionStatement).getExpression();
      const voidToken: Node | undefined = voidExpr.getFirstChildByKind(SyntaxKind.VoidKeyword);
      expect(Node.isVoidKeyword(voidToken)).to.be.true;
      expect(Node.isTypeNode(voidToken)).to.be.false;
      if (Node.isVoidKeyword(voidToken))
        assert<IsExact<typeof voidToken, Node<ts.Token<SyntaxKind.VoidKeyword>>>>(true);
    });
  });
});
