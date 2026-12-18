import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ObjectLiteralExpression, SpreadAssignment } from "../../../../../compiler";
import { SpreadAssignmentStructure, StructureKind } from "../../../../../structures";
import { MakeRequired } from "../../../../../typings";
import { getInfoFromText, getInfoFromTextWithDescendant, OptionalKindAndTrivia, OptionalTrivia } from "../../../testHelpers";

describe("SpreadAssignment", () => {
  function getSpreadAssignment(text: string) {
    const opts = getInfoFromText(text);
    const spreadAssignment = opts.sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.SpreadAssignment);
    return {
      spreadAssignment,
      ...opts,
    };
  }

  describe(nameof<SpreadAssignment>("getExpression"), () => {
    it("should get the spread assignment expression", () => {
      const { spreadAssignment } = getSpreadAssignment("const t = { ...obj }");
      expect(spreadAssignment.getExpression().getText()).to.equal("obj");
    });
  });

  describe(nameof<SpreadAssignment>("remove"), () => {
    function doTest(code: string, index: number, expectedCode: string) {
      const { sourceFile, descendant } = getInfoFromTextWithDescendant<ObjectLiteralExpression>(code, SyntaxKind.ObjectLiteralExpression);

      descendant.getProperties()[index].remove();
      expect(descendant.getText()).to.equal(expectedCode);
    }

    it("should remove the first", () => {
      doTest("const t = { ...prop1, ...prop2 };", 0, "{ ...prop2 }");
    });

    it("should remove in the middle", () => {
      doTest("const t = { ...prop1, ...prop2, };", 1, "{ ...prop1 }");
    });

    it("should remove the last", () => {
      doTest("const t = { ...prop1, ...prop2, ...prop3 };", 2, "{ ...prop1, ...prop2 }");
    });

    it("should remove the first when on separate lines", () => {
      doTest(`const t = {\n    ...prop1,\n    ...prop2,\n    ...prop3\n};`, 0, `{\n    ...prop2,\n    ...prop3\n}`);
    });

    it("should remove in the middle when on separate lines", () => {
      doTest(`const t = {\n    ...prop1,\n    ...prop2,\n    ...prop3\n};`, 1, `{\n    ...prop1,\n    ...prop3\n}`);
    });

    it("should remove the last when on separate lines", () => {
      doTest(`const t = {\n    ...prop1,\n    ...prop2,\n    ...prop3\n};`, 2, `{\n    ...prop1,\n    ...prop2\n}`);
    });
  });

  describe(nameof<SpreadAssignment>("set"), () => {
    function test(code: string, structure: Partial<SpreadAssignmentStructure>, expected: string) {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<SpreadAssignment>(code, SyntaxKind.SpreadAssignment);
      descendant.set(structure);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should not changed when nothing specified", () => {
      const code = "const t = { ...assignment };";
      test(code, {}, code);
    });

    it("should set everything", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<SpreadAssignmentStructure>> = {
        docs: [{ description: "Test" }],
        expression: "newExpression",
      };
      test("const t = { ...assignment };", structure, "const t = {\n    /** Test */\n    ...newExpression };");
    });
  });

  describe(nameof<SpreadAssignment>("getStructure"), () => {
    function doTest(text: string, expectedStructure: OptionalTrivia<MakeRequired<SpreadAssignmentStructure>>) {
      const { descendant } = getInfoFromTextWithDescendant<SpreadAssignment>(text, SyntaxKind.SpreadAssignment);
      const structure = descendant.getStructure();
      expect(structure).to.deep.equal(expectedStructure);
    }

    it("should get", () => {
      doTest("const t = { ...assignment };", {
        kind: StructureKind.SpreadAssignment,
        docs: [],
        expression: "assignment",
      });
    });

    it("should get with docs", () => {
      doTest("const t = {\n    /** Test */\n    ...assignment\n};", {
        kind: StructureKind.SpreadAssignment,
        docs: [{ kind: StructureKind.JSDoc, description: "Test", tags: [] }],
        expression: "assignment",
      });
    });
  });
});
