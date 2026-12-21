import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { Identifier, MemberName, Node, PrivateIdentifier, PropertyAccessExpression, SuperPropertyAccessExpression } from "../../../../compiler";
import { getInfoFromText } from "../../testHelpers";

describe("PropertyAccessExpression", () => {
  function getPropertyAccessExpression(text: string) {
    const { sourceFile } = getInfoFromText(text);
    return sourceFile.getVariableDeclarations()[0].getInitializerOrThrow() as PropertyAccessExpression;
  }

  it("should get the property access expression when only one dot", () => {
    const propertyAccessExpression = getPropertyAccessExpression("const t = M.N;");
    expect(propertyAccessExpression.getExpression().getText()).to.equal("M");
    expect(propertyAccessExpression.getNameNode().getText()).to.equal("N");
  });

  it("should get the nested property access expression when two dots", () => {
    const propertyAccessExpression = getPropertyAccessExpression("const t = M.N.O;");
    const nestedExpression = propertyAccessExpression.getExpression() as PropertyAccessExpression;
    expect(nestedExpression.getText()).to.equal("M.N");
    expect(nestedExpression.getExpression().getText()).to.equal("M");
    expect(nestedExpression.getName()).to.equal("N");
    expect(propertyAccessExpression.getNameNode().getText()).to.equal("O");
  });

  describe(nameof<PropertyAccessExpression>("getNameNode"), () => {
    it("should get an identifier for a regular property access", () => {
      const propertyAccessExpression = getPropertyAccessExpression("const t = obj.prop;");
      const nameNode = propertyAccessExpression.getNameNode();
      assert<IsExact<typeof nameNode, Identifier | PrivateIdentifier>>(true);
      assert<IsExact<typeof nameNode, MemberName>>(true);
      expect(nameNode).to.be.instanceOf(Identifier);
      expect(Node.isIdentifier(nameNode)).to.be.true;
      expect(nameNode.getText()).to.equal("prop");
    });

    it("should get a private identifier for a private field access", () => {
      const { sourceFile } = getInfoFromText("class C { #prop = 1; method() { return this.#prop; } }");
      const propAccess = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PropertyAccessExpression);
      const nameNode = propAccess.getNameNode();
      assert<IsExact<typeof nameNode, Identifier | PrivateIdentifier>>(true);
      expect(nameNode).to.be.instanceOf(PrivateIdentifier);
      expect(Node.isPrivateIdentifier(nameNode)).to.be.true;
      expect(propAccess.getExpression().getText()).to.equal("this");
      expect(nameNode.getText()).to.equal("#prop");
      expect(nameNode.getDefinitionNodes()).to.deep.equal([sourceFile.getClassOrThrow("C").getPropertyOrThrow("#prop")]);
    });

    it("should get a private identifier for an optional chaining private field access", () => {
      const { sourceFile } = getInfoFromText("class C { #prop = 1; method(obj?: C) { return obj?.#prop; } }");
      const propAccess = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PropertyAccessExpression);
      const nameNode = propAccess.getNameNode();
      expect(propAccess.hasQuestionDotToken()).to.be.true;
      expect(propAccess.getExpression().getText()).to.equal("obj");
      expect(nameNode).to.be.instanceOf(PrivateIdentifier);
      expect(nameNode.getText()).to.equal("#prop");
    });

    it("should get a private identifier for a private method access", () => {
      const { sourceFile } = getInfoFromText("class C { #method() {} run() { this.#method(); } }");
      const propAccess = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PropertyAccessExpression);
      const nameNode = propAccess.getNameNode();
      expect(nameNode).to.be.instanceOf(PrivateIdentifier);
      expect(nameNode.getText()).to.equal("#method");
      expect(nameNode.getDefinitionNodes()).to.deep.equal([sourceFile.getClassOrThrow("C").getMethodOrThrow("#method")]);
    });

    it("should widen getNameNode on SuperPropertyAccessExpression", () => {
      const { sourceFile } = getInfoFromText("class A { prop = 1; } class B extends A { m() { return super.prop; } }");
      const superPropAccess = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PropertyAccessExpression) as SuperPropertyAccessExpression;
      const nameNode = superPropAccess.getNameNode();
      assert<IsExact<typeof nameNode, Identifier | PrivateIdentifier>>(true);
      expect(nameNode).to.be.instanceOf(Identifier);
      expect(nameNode.getText()).to.equal("prop");
    });
  });

  describe(nameof<PropertyAccessExpression>("getName"), () => {
    it("should get the name for regular and private identifiers", () => {
      const { sourceFile } = getInfoFromText(
        "class C { prop = 1; #priv = 2; method(obj?: C) { return this.prop + this.#priv + (obj?.#priv ?? 0); } }",
      );
      const propAccesses = sourceFile.getDescendantsOfKind(SyntaxKind.PropertyAccessExpression);
      expect(propAccesses.map(p => p.getName())).to.deep.equal(["prop", "#priv", "#priv"]);
    });
  });

  describe(nameof<PropertyAccessExpression>("rename"), () => {
    it("should rename a regular property access", () => {
      const { sourceFile } = getInfoFromText("const obj = { prop: 1 }; const a = obj.prop; const b = obj.prop;");
      const propAccess = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PropertyAccessExpression);
      propAccess.rename("renamed");
      expect(sourceFile.getFullText()).to.equal("const obj = { renamed: 1 }; const a = obj.renamed; const b = obj.renamed;");
      expect(propAccess.wasForgotten()).to.be.false;
      expect(propAccess.getName()).to.equal("renamed");
    });

    it("should rename a private identifier property access", () => {
      const { sourceFile } = getInfoFromText(
        "class C { #prop = 1; method(obj?: C) { return this.#prop + (obj?.#prop ?? 0); } }",
      );
      const [thisAccess, optionalAccess] = sourceFile.getDescendantsOfKind(SyntaxKind.PropertyAccessExpression);
      thisAccess.rename("#renamed");
      expect(sourceFile.getFullText()).to.equal(
        "class C { #renamed = 1; method(obj?: C) { return this.#renamed + (obj?.#renamed ?? 0); } }",
      );
      expect(thisAccess.wasForgotten()).to.be.false;
      expect(thisAccess.getName()).to.equal("#renamed");
      expect(optionalAccess.wasForgotten()).to.be.false;
      expect(optionalAccess.getName()).to.equal("#renamed");
    });

    it("should rename from an optional chaining private identifier property access", () => {
      const { sourceFile } = getInfoFromText(
        "class C { #prop = 1; method(obj?: C) { return this.#prop + (obj?.#prop ?? 0); } }",
      );
      const optionalAccess = sourceFile.getDescendantsOfKind(SyntaxKind.PropertyAccessExpression)[1];
      optionalAccess.rename("#updated");
      expect(sourceFile.getFullText()).to.equal(
        "class C { #updated = 1; method(obj?: C) { return this.#updated + (obj?.#updated ?? 0); } }",
      );
      expect(optionalAccess.getName()).to.equal("#updated");
    });

    it("should rename via getNameNode directly", () => {
      const { sourceFile } = getInfoFromText("class C { #prop = 1; method() { return this.#prop; } }");
      const propAccess = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PropertyAccessExpression);
      propAccess.getNameNode().rename("#bar");
      expect(sourceFile.getFullText()).to.equal("class C { #bar = 1; method() { return this.#bar; } }");
      expect(propAccess.getName()).to.equal("#bar");
    });

    it("should support renaming a private identifier property access to a regular identifier", () => {
      const { sourceFile } = getInfoFromText("class C { #prop = 1; method() { return this.#prop; } }");
      const propAccess = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PropertyAccessExpression);
      const oldNameNode = propAccess.getNameNode();
      propAccess.rename("publicProp");
      expect(oldNameNode.wasForgotten()).to.be.true;
      expect(sourceFile.getFullText()).to.equal("class C { publicProp = 1; method() { return this.publicProp; } }");
      const updatedPropAccess = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PropertyAccessExpression);
      expect(updatedPropAccess.getNameNode()).to.be.instanceOf(Identifier);
      expect(updatedPropAccess.getName()).to.equal("publicProp");
    });
  });

  describe(nameof<PropertyAccessExpression>("findReferences"), () => {
    it("should find references for a regular property access", () => {
      const { sourceFile } = getInfoFromText("const obj = { prop: 1 }; const a = obj.prop; const b = obj.prop;");
      const propAccess = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PropertyAccessExpression);
      const referencedSymbols = propAccess.findReferences();
      expect(referencedSymbols.length).to.equal(1);
      expect(referencedSymbols[0].getReferences().length).to.equal(3);
    });

    it("should find references for a private identifier property access", () => {
      const { sourceFile } = getInfoFromText(
        "class C { #prop = 1; method(obj?: C) { return this.#prop + (obj?.#prop ?? 0); } }",
      );
      const [thisAccess, optionalAccess] = sourceFile.getDescendantsOfKind(SyntaxKind.PropertyAccessExpression);

      for (const propAccess of [thisAccess, optionalAccess]) {
        const referencedSymbols = propAccess.findReferences();
        expect(referencedSymbols.length).to.equal(1);
        expect(referencedSymbols[0].getReferences().map(r => r.getNode().getParentOrThrow().getText())).to.deep.equal([
          "#prop = 1;",
          "this.#prop",
          "obj?.#prop",
        ]);
      }
    });
  });

  describe(nameof<PropertyAccessExpression>("findReferencesAsNodes"), () => {
    it("should find references as nodes for a private identifier property access", () => {
      const { sourceFile } = getInfoFromText(
        "class C { #prop = 1; method(obj?: C) { return this.#prop + (obj?.#prop ?? 0); } }",
      );
      const propDec = sourceFile.getClassOrThrow("C").getPropertyOrThrow("#prop");
      const [thisAccess, optionalAccess] = sourceFile.getDescendantsOfKind(SyntaxKind.PropertyAccessExpression);
      const expectedNodes = [propDec.getNameNode(), thisAccess.getNameNode(), optionalAccess.getNameNode()];

      expect(thisAccess.findReferencesAsNodes()).to.deep.equal(expectedNodes);
      expect(optionalAccess.findReferencesAsNodes()).to.deep.equal(expectedNodes);
      expect(thisAccess.getNameNode().findReferencesAsNodes()).to.deep.equal(expectedNodes);
    });
  });

  describe("type guards", () => {
    it("should match MemberNamedNode, ReferenceFindableNode, RenameableNode, and hasName, and not NamedNode", () => {
      const { sourceFile } = getInfoFromText(
        "enum E {} class C { #prop = 1; prop = 2; method() { return this.#prop + this.prop; } }",
      );
      const enumDec = sourceFile.getEnumOrThrow("E");
      const propDec = sourceFile.getClassOrThrow("C").getPropertyOrThrow("#prop");
      const [privateAccess, regularAccess] = sourceFile.getDescendantsOfKind(SyntaxKind.PropertyAccessExpression);

      for (const propAccess of [privateAccess, regularAccess]) {
        const node: Node = propAccess;
        expect(Node.isMemberNamed(node)).to.be.true;
        if (Node.isMemberNamed(node)) {
          const nameNode = node.getNameNode();
          assert<IsExact<typeof nameNode, MemberName>>(true);
          expect(node.getName()).to.equal(nameNode.getText());
        }
        expect(Node.isNamed(node)).to.be.false;
        expect(Node.isReferenceFindable(node)).to.be.true;
        expect(Node.isRenameable(node)).to.be.true;
        expect(Node.hasName(node)).to.be.true;
      }

      expect(Node.isMemberNamed(undefined)).to.be.false;
      expect(Node.isMemberNamed(enumDec)).to.be.false;
      expect(Node.isMemberNamed(propDec)).to.be.false;
      expect(Node.isMemberNamed(privateAccess.getNameNode())).to.be.false;
    });
  });
});
