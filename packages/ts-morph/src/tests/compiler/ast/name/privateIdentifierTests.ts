import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { ClassDeclaration, MethodDeclaration, PrivateIdentifier, PropertyDeclaration } from "../../../../compiler";
import { getInfoFromText } from "../../testHelpers";

function getInfoFromTextWithFirstProperty(text: string) {
  const obj = getInfoFromText<ClassDeclaration>(text);
  const firstProp = obj.firstChild.getProperties()[0];
  return { ...obj, firstProp };
}

describe("PrivateIdentifier", () => {
  describe(nameof<PrivateIdentifier>("getText"), () => {
    function doTest(text: string, expectedText: string) {
      const { firstProp } = getInfoFromTextWithFirstProperty(text);
      const identifier = firstProp.getNameNode() as PrivateIdentifier;
      expect(identifier.getText()).to.equal(expectedText);
    }

    it("should get the correct text", () => {
      doTest("class C { #test; }", "#test");
    });
  });

  describe(nameof<PrivateIdentifier>("rename"), () => {
    function doTest(text: string, newName: string, expectedText: string) {
      const { sourceFile, firstProp } = getInfoFromTextWithFirstProperty(text);
      const identifier = firstProp.getNameNode() as PrivateIdentifier;
      identifier.rename(newName);
      if (!newName.startsWith("#"))
        expect(identifier.wasForgotten()).to.be.true;
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should support renaming", () => {
      doTest("class C { #test; method() { this.#test = 4; } }", "#test2", "class C { #test2; method() { this.#test2 = 4; } }");
    });

    it("should support renaming to an identifier", () => {
      doTest("class C { #test; method() { this.#test = 4; } }", "test", "class C { test; method() { this.test = 4; } }");
    });
  });

  describe(nameof<PrivateIdentifier>("findReferences"), () => {
    it("should find all references", () => {
      const { firstProp } = getInfoFromTextWithFirstProperty(
        "class C { #test = 1; method(other?: C) { return this.#test + (other?.#test ?? 0); } }",
      );
      const identifier = firstProp.getNameNode() as PrivateIdentifier;
      const referencedSymbols = identifier.findReferences();
      expect(referencedSymbols.length).to.equal(1);
      expect(referencedSymbols[0].getReferences().map(r => r.getNode().getParentOrThrow().getText())).to.deep.equal([
        "#test = 1;",
        "this.#test",
        "other?.#test",
      ]);
    });
  });

  describe(nameof<PrivateIdentifier>("findReferencesAsNodes"), () => {
    it("should find all referencing nodes excluding the definition", () => {
      const { firstProp } = getInfoFromTextWithFirstProperty(
        "class C { #test = 1; method(other?: C) { return this.#test + (other?.#test ?? 0); } }",
      );
      const identifier = firstProp.getNameNode() as PrivateIdentifier;
      const referencingNodes = identifier.findReferencesAsNodes();
      expect(referencingNodes.map(n => n.getParentOrThrow().getText())).to.deep.equal([
        "this.#test",
        "other?.#test",
      ]);
    });
  });

  describe(nameof<PrivateIdentifier>("getDefinitionNodes"), () => {
    it("should get the property declaration", () => {
      const { sourceFile } = getInfoFromText("class C { #test = 1; method() { return this.#test; } }");
      const identifier = sourceFile.getDescendantsOfKind(SyntaxKind.PrivateIdentifier)[1];
      expect(identifier.getDefinitionNodes().map(n => ({ kind: n.getKind(), text: n.getText() }))).to.deep.equal([
        { kind: SyntaxKind.PropertyDeclaration, text: "#test = 1;" },
      ]);
    });

    it("should get the property declaration when it has no initializer or semicolon", () => {
      const { sourceFile } = getInfoFromText("class C {\n  #test\n  method() { return this.#test; }\n}");
      const identifier = sourceFile.getDescendantsOfKind(SyntaxKind.PrivateIdentifier)[1];
      expect(identifier.getDefinitionNodes().map(n => ({ kind: n.getKind(), text: n.getText() }))).to.deep.equal([
        { kind: SyntaxKind.PropertyDeclaration, text: "#test" },
      ]);
    });

    it("should get the method declaration", () => {
      const { sourceFile } = getInfoFromText("class C { #method() {} run() { this.#method(); } }");
      const identifier = sourceFile.getDescendantsOfKind(SyntaxKind.PrivateIdentifier)[1];
      expect(identifier.getDefinitionNodes().map(n => ({ kind: n.getKind(), text: n.getText() }))).to.deep.equal([
        { kind: SyntaxKind.MethodDeclaration, text: "#method() {}" },
      ]);
    });
  });

  describe(nameof<PrivateIdentifier>("getDefinitionNodeByKind"), () => {
    it("should get the matching property declaration", () => {
      const { sourceFile } = getInfoFromText("class C { #test = 1; method() { return this.#test; } }");
      const identifier = sourceFile.getDescendantsOfKind(SyntaxKind.PrivateIdentifier)[1];
      const result = identifier.getDefinitionNodeByKind(SyntaxKind.PropertyDeclaration);
      assert<IsExact<typeof result, PropertyDeclaration | undefined>>(true);
      expect(result).to.equal(sourceFile.getClassOrThrow("C").getPropertyOrThrow("#test"));
    });

    it("should get the matching method declaration", () => {
      const { sourceFile } = getInfoFromText("class C { #method() {} run() { this.#method(); } }");
      const identifier = sourceFile.getDescendantsOfKind(SyntaxKind.PrivateIdentifier)[1];
      const result = identifier.getDefinitionNodeByKind(SyntaxKind.MethodDeclaration);
      assert<IsExact<typeof result, MethodDeclaration | undefined>>(true);
      expect(result).to.equal(sourceFile.getClassOrThrow("C").getMethodOrThrow("#method"));
    });

    it("should return undefined when no definition node matches the specified syntax kind", () => {
      const { sourceFile } = getInfoFromText("class C { #test = 1; method() { return this.#test; } }");
      const identifier = sourceFile.getDescendantsOfKind(SyntaxKind.PrivateIdentifier)[1];
      const result = identifier.getDefinitionNodeByKind(SyntaxKind.MethodDeclaration);
      assert<IsExact<typeof result, MethodDeclaration | undefined>>(true);
      expect(result).to.be.undefined;
    });
  });

  describe(nameof<PrivateIdentifier>("getDefinitionNodeByKindOrThrow"), () => {
    it("should get the matching property declaration", () => {
      const { sourceFile } = getInfoFromText("class C { #test = 1; method() { return this.#test; } }");
      const identifier = sourceFile.getDescendantsOfKind(SyntaxKind.PrivateIdentifier)[1];
      const result = identifier.getDefinitionNodeByKindOrThrow(SyntaxKind.PropertyDeclaration);
      assert<IsExact<typeof result, PropertyDeclaration>>(true);
      expect(result).to.equal(sourceFile.getClassOrThrow("C").getPropertyOrThrow("#test"));
    });

    it("should throw with the default message when no definition node matches the specified syntax kind", () => {
      const { sourceFile } = getInfoFromText("class C { #test = 1; method() { return this.#test; } }");
      const identifier = sourceFile.getDescendantsOfKind(SyntaxKind.PrivateIdentifier)[1];
      expect(() => identifier.getDefinitionNodeByKindOrThrow(SyntaxKind.MethodDeclaration))
        .to.throw(errors.InvalidOperationError, /Expected to find a definition node with syntax kind MethodDeclaration\./);
    });

    it("should throw with a custom string or function message when provided", () => {
      const { sourceFile } = getInfoFromText("class C { #test = 1; method() { return this.#test; } }");
      const identifier = sourceFile.getDescendantsOfKind(SyntaxKind.PrivateIdentifier)[1];
      expect(() => identifier.getDefinitionNodeByKindOrThrow(SyntaxKind.MethodDeclaration, "Custom message"))
        .to.throw(errors.InvalidOperationError, /Custom message/);
      expect(() => identifier.getDefinitionNodeByKindOrThrow(SyntaxKind.MethodDeclaration, () => "Custom lazy message"))
        .to.throw(errors.InvalidOperationError, /Custom lazy message/);
    });
  });
});
