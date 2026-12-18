import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { ClassDeclaration, ExpressionStatement, Node, TypeAliasDeclaration, VariableStatement } from "../../../../compiler";
import { Structures } from "../../../../structures";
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
      expect(Node.hasName(firstChild)).to.be.true;
      if (Node.hasStructure(firstChild)) {
        assert<IsExact<typeof firstChild, Node & { getStructure(): Structures }>>(true);
        expect((firstChild.getStructure() as any).name).to.equal("MyClass");
      }
    });

    it("should not have a structure when it doesn't", () => {
      const { firstChild } = getInfoFromText<ExpressionStatement>("func();");
      expect(Node.hasStructure(firstChild.getExpression().getChildren()[0])).to.be.false;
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
});
