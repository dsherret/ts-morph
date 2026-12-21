import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { Node, TaggedTemplateExpression } from "../../../../../compiler";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../../../testHelpers";

function getInfo(text: string) {
  return getInfoFromTextWithDescendant<TaggedTemplateExpression>(text, SyntaxKind.TaggedTemplateExpression);
}

function getExpression(text: string) {
  return getInfo(text).descendant;
}

describe("TaggedTemplateExpression", () => {
  describe(nameof<TaggedTemplateExpression>("getTag"), () => {
    function doTest(text: string, expectedText: string) {
      const expression = getExpression(text);
      expect(expression.getTag().getText()).to.equal(expectedText);
    }

    it("should get the correct tag expression", () => {
      doTest("(x + 1)`hello world`", "(x + 1)");
    });

    it("should get the correct tag expression when type arguments exist", () => {
      doTest("styled.div<Props>`color: red;`", "styled.div");
    });
  });

  describe(nameof<TaggedTemplateExpression>("getTemplate"), () => {
    function doTest(text: string, expectedText: string) {
      const expression = getExpression(text);
      expect(expression.getTemplate().getText()).to.equal(expectedText);
    }

    it("should get the correct template expression", () => {
      doTest("(x + 1)`hello world`", "`hello world`");
    });

    it("should get the correct template expression when type arguments exist", () => {
      doTest("styled.div<Props>`color: red;`", "`color: red;`");
    });
  });

  describe(nameof<TaggedTemplateExpression>("removeTag"), () => {
    function doTest(text: string, expectedText: string) {
      const expression = getExpression(text);
      const sourceFile = expression._sourceFile;
      const tag = expression.getTag();
      const typeArgs = expression.getTypeArguments();
      const template = expression.getTemplate();
      const templateText = template.getText();
      const result = expression.removeTag();
      expect(result).to.equal(template);
      expect(result.getText()).to.equal(templateText);
      expect(template.getText()).to.equal(templateText, "should still know about the template");
      expect(expression.wasForgotten()).to.be.true;
      expect(tag.wasForgotten()).to.be.true;
      for (const typeArg of typeArgs)
        expect(typeArg.wasForgotten()).to.be.true;
      expect(sourceFile.getText()).to.equal(expectedText);
    }

    it("should remove the tag when a no substitution template literal", () => {
      doTest("(x + 1)`hello world`", "`hello world`");
    });

    it("should remove the tag when a tagged template", () => {
      doTest("(x + 1)`hello ${world}`", "`hello ${world}`");
    });

    it("should remove the tag and type arguments on a no substitution template literal", () => {
      doTest("tag<string>`hello`", "`hello`");
    });

    it("should remove the tag and multiple type arguments on a template with substitutions", () => {
      doTest("tag<string, number>`hello ${world}`", "`hello ${world}`");
    });

    it("should remove a member tag and type arguments on a multiline template", () => {
      doTest(
        "styled.div<Props, Theme>`\n  color: ${color};\n  background: white;\n`",
        "`\n  color: ${color};\n  background: white;\n`",
      );
    });

    it("should forget parsed type arguments and syntax list after mutating type arguments", () => {
      const { descendant, sourceFile } = getInfo("styled.div<Props>`color: red;`");
      descendant.addTypeArgument("Theme");
      const tag = descendant.getTag();
      const typeArgs = descendant.getTypeArguments();
      const syntaxList = typeArgs[0].getParentSyntaxListOrThrow();
      const template = descendant.getTemplate();

      const result = descendant.removeTag();

      expect(result).to.equal(template);
      expect(descendant.wasForgotten()).to.be.true;
      expect(tag.wasForgotten()).to.be.true;
      expect(syntaxList.wasForgotten()).to.be.true;
      expect(typeArgs.every(t => t.wasForgotten())).to.be.true;
      expect(template.wasForgotten()).to.be.false;
      expect(template.getText()).to.equal("`color: red;`");
      expect(sourceFile.getFullText()).to.equal("`color: red;`");
    });

    it("should preserve template descendants and keep template valid across subsequent edits", () => {
      const { descendant, sourceFile } = getInfo("const x = styled.div<Props>`hello ${world}`;");
      const template = descendant.getTemplate();
      if (!Node.isTemplateExpression(template))
        throw new Error("Expected a TemplateExpression.");
      const spanExpr = template.getTemplateSpans()[0].getExpression();

      const result = descendant.removeTag();

      expect(result).to.equal(template);
      expect(sourceFile.getFullText()).to.equal("const x = `hello ${world}`;");
      expect(spanExpr.wasForgotten()).to.be.false;
      expect(spanExpr).to.equal(template.getTemplateSpans()[0].getExpression());
      expect(spanExpr.getText()).to.equal("world");

      sourceFile.insertStatements(0, "const a = 1;");
      expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst x = `hello ${world}`;");
      expect(template.wasForgotten()).to.be.false;
      expect(template.getText()).to.equal("`hello ${world}`");
      expect(spanExpr.wasForgotten()).to.be.false;
      expect(spanExpr.getText()).to.equal("world");
    });

    it("should remove tag and type arguments inside a SyntaxList and stay valid across subsequent edits", () => {
      for (
        const [code, expectedAfterRemove, expectedAfterInsert] of [
          [
            "foo(styled.div<Props>`hello ${world}`);",
            "foo(`hello ${world}`);",
            "const a = 1;\nfoo(`hello ${world}`);",
          ],
          [
            "const arr = [styled.div<Props>`hello ${world}`];",
            "const arr = [`hello ${world}`];",
            "const a = 1;\nconst arr = [`hello ${world}`];",
          ],
        ]
      ) {
        const { descendant, sourceFile } = getInfo(code);
        expect(descendant.getParentSyntaxList()).to.not.be.undefined;
        const tag = descendant.getTag();
        const typeArgs = descendant.getTypeArguments();
        const template = descendant.getTemplate();
        if (!Node.isTemplateExpression(template))
          throw new Error("Expected a TemplateExpression.");
        const spanExpr = template.getTemplateSpans()[0].getExpression();

        const result = descendant.removeTag();

        expect(result).to.equal(template);
        expect(descendant.wasForgotten()).to.be.true;
        expect(tag.wasForgotten()).to.be.true;
        expect(typeArgs.every(t => t.wasForgotten())).to.be.true;
        expect(sourceFile.getFullText()).to.equal(expectedAfterRemove);
        expect(template.wasForgotten()).to.be.false;
        expect(spanExpr.wasForgotten()).to.be.false;
        expect(spanExpr.getText()).to.equal("world");

        sourceFile.insertStatements(0, "const a = 1;");
        expect(sourceFile.getFullText()).to.equal(expectedAfterInsert);
        expect(template.wasForgotten()).to.be.false;
        expect(template.getText()).to.equal("`hello ${world}`");
        expect(spanExpr.wasForgotten()).to.be.false;
        expect(spanExpr.getText()).to.equal("world");
      }
    });

    it("should keep parent SyntaxList and template synced inside project.forgetNodesCreatedInBlock", () => {
      for (
        const [code, expectedAfterInsert] of [
          ["foo(styled.div<Props>`hello ${world}`);", "const a = 1;\nfoo(`hello ${world}`);"],
          ["const arr = [styled.div<Props>`hello ${world}`];", "const a = 1;\nconst arr = [`hello ${world}`];"],
        ]
      ) {
        // case 1: template created before block, removeTag runs inside block
        {
          const { descendant, project, sourceFile } = getInfo(code);
          const template = descendant.getTemplate();
          if (!Node.isTemplateExpression(template))
            throw new Error("Expected a TemplateExpression.");
          const spanExpr = template.getTemplateSpans()[0].getExpression();

          let parentSyntaxList: Node | undefined;
          project.forgetNodesCreatedInBlock(() => {
            descendant.removeTag();
            parentSyntaxList = template.getParentSyntaxList();
          });

          expect(parentSyntaxList?.wasForgotten()).to.be.false;
          expect(template.wasForgotten()).to.be.false;
          expect(spanExpr.wasForgotten()).to.be.false;
          sourceFile.insertStatements(0, "const a = 1;");
          expect(sourceFile.getFullText()).to.equal(expectedAfterInsert);
          expect(template.getText()).to.equal("`hello ${world}`");
          expect(spanExpr.getText()).to.equal("world");
        }

        // case 2: expression created inside block and returned template remembered
        {
          const { project, sourceFile } = getInfoFromText(code);
          const { template, spanExpr } = project.forgetNodesCreatedInBlock(remember => {
            const expr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.TaggedTemplateExpression);
            const t = expr.removeTag();
            if (!Node.isTemplateExpression(t))
              throw new Error("Expected a TemplateExpression.");
            const s = t.getTemplateSpans()[0].getExpression();
            remember(t);
            remember(s);
            return { template: t, spanExpr: s };
          });

          expect(template.wasForgotten()).to.be.false;
          expect(spanExpr.wasForgotten()).to.be.false;
          sourceFile.insertStatements(0, "const a = 1;");
          expect(sourceFile.getFullText()).to.equal(expectedAfterInsert);
          expect(template.getText()).to.equal("`hello ${world}`");
          expect(spanExpr.getText()).to.equal("world");
        }
      }
    });

    it("should forget tag and type arguments while keeping template and descendants usable", () => {
      const { descendant, sourceFile } = getInfo("const x = styled.div<Props, Theme>`hello ${world}`;");
      const tag = descendant.getTag();
      const typeArgs = descendant.getTypeArguments();
      const syntaxList = typeArgs[0].getParentSyntaxListOrThrow();
      const template = descendant.getTemplate();
      if (!Node.isTemplateExpression(template))
        throw new Error("Expected a TemplateExpression.");
      const spanExpr = template.getTemplateSpans()[0].getExpression();

      const result = descendant.removeTag();

      expect(result).to.equal(template);
      expect(descendant.wasForgotten()).to.be.true;
      expect(tag.wasForgotten()).to.be.true;
      expect(syntaxList.wasForgotten()).to.be.true;
      for (const typeArg of typeArgs)
        expect(typeArg.wasForgotten()).to.be.true;
      expect(template.wasForgotten()).to.be.false;
      expect(spanExpr.wasForgotten()).to.be.false;

      sourceFile.insertStatements(0, "const a = 1;");
      expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst x = `hello ${world}`;");
      expect(template.wasForgotten()).to.be.false;
      expect(template.getText()).to.equal("`hello ${world}`");
      expect(spanExpr.wasForgotten()).to.be.false;
      expect(spanExpr.getText()).to.equal("world");
    });

    it("should remove tag and type arguments with comments around type arguments", () => {
      doTest("tag /* c1 */ <string> /* c2 */ `hello`", "`hello`");
    });

    it("should remove a generic call expression tag and tagged template type arguments and forget both", () => {
      const { descendant, sourceFile } = getInfo("styled<Base>(Button)<Props>`color: red;`");
      const tag = descendant.getTag();
      if (!Node.isCallExpression(tag))
        throw new Error("Expected a CallExpression tag.");
      const tagTypeArgs = tag.getTypeArguments();
      const templateTypeArgs = descendant.getTypeArguments();
      const template = descendant.getTemplate();

      const result = descendant.removeTag();

      expect(result).to.equal(template);
      expect(sourceFile.getFullText()).to.equal("`color: red;`");
      expect(descendant.wasForgotten()).to.be.true;
      expect(tag.wasForgotten()).to.be.true;
      expect(tagTypeArgs.map(t => t.wasForgotten())).to.deep.equal([true]);
      expect(templateTypeArgs.map(t => t.wasForgotten())).to.deep.equal([true]);
      expect(template.wasForgotten()).to.be.false;
      expect(template.getText()).to.equal("`color: red;`");
    });
  });

  describe(nameof<TaggedTemplateExpression>("getTypeArguments"), () => {
    function doTest(text: string, expected: string[]) {
      const expression = getExpression(text);
      expect(Node.isTypeArgumented(expression)).to.be.true;
      expect(expression.getTypeArguments().map(t => t.getText())).to.deep.equal(expected);
    }

    it("should get empty array when none exist", () => {
      doTest("tag`hello`", []);
    });

    it("should get empty array when only the tag call expression has type arguments", () => {
      doTest("styled<Base>(Button)`color: red;`", []);
    });

    it("should get the type arguments when they exist", () => {
      doTest("tag<string, number>`hello`", ["string", "number"]);
    });

    it("should get the type arguments on a generic member tag", () => {
      doTest("styled.div<Props, Theme>`color: ${color};`", ["Props", "Theme"]);
    });

    it("should get the type arguments on a multiline template", () => {
      doTest("styled.div<{ active: boolean }>`\n  color: red;\n`", ["{ active: boolean }"]);
    });
  });

  describe(nameof<TaggedTemplateExpression>("insertTypeArguments"), () => {
    function doTest(text: string, index: number, typeArgs: string[], expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      const result = descendant.insertTypeArguments(index, typeArgs);
      expect(result.map(t => t.getText())).to.deep.equal(typeArgs);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should do nothing when inserting an empty array", () => {
      doTest("tag`hello`", 0, [], "tag`hello`");
    });

    it("should insert when none exist", () => {
      doTest("tag`hello`", 0, ["string", "number"], "tag<string, number>`hello`");
    });

    it("should insert when none exist on a member tag", () => {
      doTest("styled.div`color: red;`", 0, ["Props", "Theme"], "styled.div<Props, Theme>`color: red;`");
    });

    it("should insert before trivia between the tag and template", () => {
      doTest("tag /* c */ `hello`", 0, ["string"], "tag<string> /* c */ `hello`");
    });

    it("should insert at the beginning when type arguments exist", () => {
      doTest("tag<boolean>`hello`", 0, ["string", "number"], "tag<string, number, boolean>`hello`");
    });

    it("should insert in the middle when type arguments exist", () => {
      doTest("styled.div<Props, Extra>`color: red;`", 1, ["Theme"], "styled.div<Props, Theme, Extra>`color: red;`");
    });

    it("should insert at the end when type arguments exist", () => {
      doTest("tag<string>`hello`", 1, ["number", "boolean"], "tag<string, number, boolean>`hello`");
    });

    it("should insert on a multiline template", () => {
      doTest(
        "styled.div`\n  color: ${color};\n`",
        0,
        ["Props"],
        "styled.div<Props>`\n  color: ${color};\n`",
      );
    });
  });

  describe(nameof<TaggedTemplateExpression>("insertTypeArgument"), () => {
    it("should insert a type argument when none exist", () => {
      const { descendant, sourceFile } = getInfo("styled.div`color: red;`");
      const result = descendant.insertTypeArgument(0, "Props");
      expect(result.getText()).to.equal("Props");
      expect(sourceFile.getFullText()).to.equal("styled.div<Props>`color: red;`");
    });

    it("should insert a type argument when some exist", () => {
      const { descendant, sourceFile } = getInfo("tag<string, boolean>`hello`");
      const result = descendant.insertTypeArgument(1, "number");
      expect(result.getText()).to.equal("number");
      expect(sourceFile.getFullText()).to.equal("tag<string, number, boolean>`hello`");
    });
  });

  describe(nameof<TaggedTemplateExpression>("addTypeArguments"), () => {
    it("should add type arguments when none exist on a member tag", () => {
      const { descendant, sourceFile } = getInfo("styled.div`color: ${color};`");
      const result = descendant.addTypeArguments(["Props", "Theme"]);
      expect(result.map(t => t.getText())).to.deep.equal(["Props", "Theme"]);
      expect(sourceFile.getFullText()).to.equal("styled.div<Props, Theme>`color: ${color};`");
    });

    it("should add type arguments when some exist", () => {
      const { descendant, sourceFile } = getInfo("tag<string>`hello`");
      const result = descendant.addTypeArguments(["number", "boolean"]);
      expect(result.map(t => t.getText())).to.deep.equal(["number", "boolean"]);
      expect(sourceFile.getFullText()).to.equal("tag<string, number, boolean>`hello`");
    });
  });

  describe(nameof<TaggedTemplateExpression>("addTypeArgument"), () => {
    it("should add a type argument when none exist", () => {
      const { descendant, sourceFile } = getInfo("tag`hello`");
      const result = descendant.addTypeArgument("string");
      expect(result.getText()).to.equal("string");
      expect(sourceFile.getFullText()).to.equal("tag<string>`hello`");
    });

    it("should add a type argument when one exists", () => {
      const { descendant, sourceFile } = getInfo("styled.div<Props>`color: red;`");
      const result = descendant.addTypeArgument("Theme");
      expect(result.getText()).to.equal("Theme");
      expect(sourceFile.getFullText()).to.equal("styled.div<Props, Theme>`color: red;`");
    });

    it("should add a type argument when the tag is a generic call expression", () => {
      const { descendant, sourceFile } = getInfo("styled<Base>(Button)`color: red;`");
      const result = descendant.addTypeArgument("Props");
      expect(result.getText()).to.equal("Props");
      expect(sourceFile.getFullText()).to.equal("styled<Base>(Button)<Props>`color: red;`");
    });

    it("should preserve tag and template nodes when adding the first type argument", () => {
      const { descendant, sourceFile } = getInfo("styled.div`\n  color: ${color};\n`");
      const tag = descendant.getTag();
      const template = descendant.getTemplate();
      if (!Node.isTemplateExpression(template))
        throw new Error("Expected a TemplateExpression.");
      const spanExpr = template.getTemplateSpans()[0].getExpression();

      descendant.addTypeArgument("Props");

      expect(sourceFile.getFullText()).to.equal("styled.div<Props>`\n  color: ${color};\n`");
      expect(tag.wasForgotten()).to.be.false;
      expect(tag.getText()).to.equal("styled.div");
      expect(template.wasForgotten()).to.be.false;
      expect(template.getText()).to.equal("`\n  color: ${color};\n`");
      expect(spanExpr.wasForgotten()).to.be.false;
      expect(spanExpr.getText()).to.equal("color");
    });
  });

  describe(nameof<TaggedTemplateExpression>("removeTypeArgument"), () => {
    it("should throw when there are no type arguments", () => {
      const expression = getExpression("tag`hello`");
      expect(() => expression.removeTypeArgument(0)).to.throw();
    });

    it("should remove the only type argument", () => {
      const { descendant, sourceFile } = getInfo("tag<string>`hello`");
      descendant.removeTypeArgument(0);
      expect(sourceFile.getFullText()).to.equal("tag`hello`");
    });

    it("should remove the only nested generic type argument", () => {
      const { descendant, sourceFile } = getInfo("styled.div<Array<string>>`color: red;`");
      descendant.removeTypeArgument(0);
      expect(sourceFile.getFullText()).to.equal("styled.div`color: red;`");
    });

    it("should remove one of multiple type arguments by index", () => {
      const { descendant, sourceFile } = getInfo("tag<string, number, boolean>`hello`");
      descendant.removeTypeArgument(1);
      expect(sourceFile.getFullText()).to.equal("tag<string, boolean>`hello`");
    });

    it("should not affect type arguments on a generic call expression tag", () => {
      const { descendant, sourceFile } = getInfo("styled<Base>(Button)<Props>`color: red;`");
      descendant.removeTypeArgument(0);
      expect(sourceFile.getFullText()).to.equal("styled<Base>(Button)`color: red;`");
    });

    it("should remove all type arguments by node and add a new one while preserving tag and multiline template", () => {
      const { descendant, sourceFile } = getInfo("styled.div<Props, Theme>`\n  color: ${color};\n`");
      const tag = descendant.getTag();
      const template = descendant.getTemplate();
      if (!Node.isTemplateExpression(template))
        throw new Error("Expected a TemplateExpression.");
      const spanExpr = template.getTemplateSpans()[0].getExpression();

      descendant.getTypeArguments().forEach(a => descendant.removeTypeArgument(a));
      descendant.addTypeArgument("NewProps");

      expect(sourceFile.getFullText()).to.equal("styled.div<NewProps>`\n  color: ${color};\n`");
      expect(tag.wasForgotten()).to.be.false;
      expect(tag.getText()).to.equal("styled.div");
      expect(template.wasForgotten()).to.be.false;
      expect(template.getText()).to.equal("`\n  color: ${color};\n`");
      expect(spanExpr.wasForgotten()).to.be.false;
      expect(spanExpr.getText()).to.equal("color");
    });
  });
});
