import { errors, nameof, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { Node, NodeParentType, TemplateLiteralTypeNode, TemplateLiteralTypeSpan, TemplateMiddle, TemplateTail, TypeNode } from "../../../../compiler";
import { TemplateLiteralTypeSpan as MainTemplateLiteralTypeSpan } from "../../../../main";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../../testHelpers";

function getTemplateLiteralTypeSpan(text: string) {
  return getInfoFromTextWithDescendant<TemplateLiteralTypeSpan>(text, SyntaxKind.TemplateLiteralTypeSpan);
}

describe("TemplateLiteralTypeSpan", () => {
  it("should be exported from main and inherit from TypeNode", () => {
    expect(MainTemplateLiteralTypeSpan).to.equal(TemplateLiteralTypeSpan);
    const { descendant } = getTemplateLiteralTypeSpan("type T = `a${string}b`;");
    expect(descendant).to.be.instanceOf(TemplateLiteralTypeSpan);
    expect(descendant).to.be.instanceOf(TypeNode);
    const parent = descendant.getParent();
    assert<IsExact<NodeParentType<ts.TemplateLiteralTypeSpan>, TemplateLiteralTypeNode>>(true);
    expect(parent).to.be.instanceOf(TemplateLiteralTypeNode);
  });

  describe(nameof<TemplateLiteralTypeSpan>("getTypeNode"), () => {
    it("should get the type node for a single span", () => {
      const { descendant } = getTemplateLiteralTypeSpan("type T = `a${string}`;");
      const typeNode = descendant.getTypeNode();
      assert<IsExact<typeof typeNode, TypeNode>>(true);
      expect(typeNode.getKind()).to.equal(SyntaxKind.StringKeyword);
      expect(typeNode.getText()).to.equal("string");
    });

    it("should get the type nodes for multiple spans with complex types", () => {
      const { sourceFile } = getInfoFromText("type T = `a${string}b${number | boolean}c${`nested${bigint}`}d`;");
      const spans = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.TemplateLiteralType).getTemplateSpans();
      expect(spans.length).to.equal(3);

      expect(spans[0].getTypeNode().getText()).to.equal("string");
      expect(spans[1].getTypeNode().getText()).to.equal("number | boolean");
      expect(Node.isUnionTypeNode(spans[1].getTypeNode())).to.be.true;
      expect(spans[2].getTypeNode().getText()).to.equal("`nested${bigint}`");
      expect(Node.isTemplateLiteralTypeNode(spans[2].getTypeNode())).to.be.true;
    });
  });

  describe(nameof<TemplateLiteralTypeSpan>("setType"), () => {
    it("should replace the type with a string, forget the old type node, and keep the span and literal valid", () => {
      const { descendant, sourceFile } = getTemplateLiteralTypeSpan("type T = `a${string}b`;");
      const oldTypeNode = descendant.getTypeNode();
      const literal = descendant.getLiteral();

      const result = descendant.setType("number");
      expect(result).to.equal(descendant);
      expect(oldTypeNode.wasForgotten()).to.be.true;
      expect(descendant.wasForgotten()).to.be.false;
      expect(literal.wasForgotten()).to.be.false;
      expect(descendant.getTypeNode().getText()).to.equal("number");
      expect(descendant.getLiteral()).to.equal(literal);
      expect(sourceFile.getFullText()).to.equal("type T = `a${number}b`;");
    });

    it("should replace a middle span type with a complex type using a writer function and keep sibling spans valid", () => {
      const { sourceFile } = getInfoFromText("type T = `a${string}b${number}c`;");
      const spans = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.TemplateLiteralType).getTemplateSpans();
      const oldFirstTypeNode = spans[0].getTypeNode();
      const firstLiteral = spans[0].getLiteral();
      const secondSpan = spans[1];
      const secondTypeNode = secondSpan.getTypeNode();

      spans[0].setType(writer => writer.write(`"x" | "y"`));
      expect(oldFirstTypeNode.wasForgotten()).to.be.true;
      expect(spans[0].wasForgotten()).to.be.false;
      expect(firstLiteral.wasForgotten()).to.be.false;
      expect(secondSpan.wasForgotten()).to.be.false;
      expect(secondTypeNode.wasForgotten()).to.be.false;
      expect(Node.isUnionTypeNode(spans[0].getTypeNode())).to.be.true;
      expect(spans[0].getTypeNode().getText()).to.equal(`"x" | "y"`);
      expect(spans[0].getLiteral().getText()).to.equal("}b${");
      expect(spans[1].getTypeNode().getText()).to.equal("number");
      expect(sourceFile.getFullText()).to.equal(`type T = \`a\${"x" | "y"}b\${number}c\`;`);
    });

    it("should not reparse when setting the same type text", () => {
      const { descendant, sourceFile } = getTemplateLiteralTypeSpan("type T = `a${string}b`;");
      const originalCompilerNode = sourceFile.compilerNode;
      const originalTypeNode = descendant.getTypeNode();

      expect(descendant.setType("string")).to.equal(descendant);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(originalTypeNode.wasForgotten()).to.be.false;

      expect(descendant.setType(writer => writer.write("string"))).to.equal(descendant);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(originalTypeNode.wasForgotten()).to.be.false;
    });

    it("should throw on empty or whitespace input without modifying the source file", () => {
      const { descendant, sourceFile } = getTemplateLiteralTypeSpan("type T = `a${string}b`;");
      const originalCompilerNode = sourceFile.compilerNode;

      expect(() => descendant.setType("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setType("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setType(writer => writer.write(""))).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => descendant.setType(writer => writer.write("  \n  "))).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(sourceFile.getFullText()).to.equal("type T = `a${string}b`;");
    });

    it("should preserve trivia and comments surrounding the type node", () => {
      const { descendant, sourceFile } = getTemplateLiteralTypeSpan("type T = `a${ /* before */ string /* after */ }b`;");
      descendant.setType("number");
      expect(sourceFile.getFullText()).to.equal("type T = `a${ /* before */ number /* after */ }b`;");
    });

    it("should indent multi-line writer functions once without double-indenting", () => {
      const { descendant, sourceFile } = getTemplateLiteralTypeSpan("namespace N {\n    type T = `a${string}b`;\n}");
      descendant.setType(writer => {
        writer.writeLine("string").write("| number");
      });
      expect(sourceFile.getFullText()).to.equal("namespace N {\n    type T = `a${string\n    | number}b`;\n}");
    });

    it("should preserve nested multi-line template literal types without injecting extra indentation", () => {
      const { descendant, sourceFile } = getTemplateLiteralTypeSpan("namespace N {\n    type T = `a${string}b`;\n}");
      descendant.setType("`x\ny${number}`");
      expect(sourceFile.getFullText()).to.equal("namespace N {\n    type T = `a${`x\ny${number}`}b`;\n}");
    });
  });

  describe(nameof<TemplateLiteralTypeSpan>("getLiteral"), () => {
    it("should get the template tail for a single span", () => {
      const { descendant } = getTemplateLiteralTypeSpan("type T = `foo${string}bar`;");
      const literal = descendant.getLiteral();
      assert<IsExact<typeof literal, TemplateMiddle | TemplateTail>>(true);
      expect(Node.isTemplateTail(literal)).to.be.true;
      expect(literal.getText()).to.equal("}bar`");
      expect(literal.getLiteralText()).to.equal("bar");
    });

    it("should get template middle and template tail across multiple spans", () => {
      const { sourceFile } = getInfoFromText("type T = `a${string}b${number}c`;");
      const spans = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.TemplateLiteralType).getTemplateSpans();
      expect(spans.length).to.equal(2);

      const firstLiteral = spans[0].getLiteral();
      expect(Node.isTemplateMiddle(firstLiteral)).to.be.true;
      expect(firstLiteral.getText()).to.equal("}b${");
      expect(firstLiteral.getLiteralText()).to.equal("b");

      const secondLiteral = spans[1].getLiteral();
      expect(Node.isTemplateTail(secondLiteral)).to.be.true;
      expect(secondLiteral.getText()).to.equal("}c`");
      expect(secondLiteral.getLiteralText()).to.equal("c");
    });
  });

  describe("type guards", () => {
    it("should narrow with Node.isTemplateLiteralTypeSpan", () => {
      const { sourceFile } = getInfoFromText("type T = `a${string}`;\nconst s = `a${1}`;");
      const typeSpan: Node | undefined = sourceFile.getFirstDescendantByKind(SyntaxKind.TemplateLiteralTypeSpan);
      const valueSpan: Node | undefined = sourceFile.getFirstDescendantByKind(SyntaxKind.TemplateSpan);
      const templateType: Node | undefined = sourceFile.getFirstDescendantByKind(SyntaxKind.TemplateLiteralType);

      expect(Node.isTemplateLiteralTypeSpan(typeSpan)).to.be.true;
      expect(Node.isTemplateLiteralTypeSpan(valueSpan)).to.be.false;
      expect(Node.isTemplateLiteralTypeSpan(templateType)).to.be.false;
      expect(Node.isTemplateLiteralTypeSpan(undefined)).to.be.false;
      expect(Node.isTypeNode(typeSpan)).to.be.true;

      if (Node.isTemplateLiteralTypeSpan(typeSpan))
        assert<IsExact<typeof typeSpan, TemplateLiteralTypeSpan>>(true);
    });
  });
});
