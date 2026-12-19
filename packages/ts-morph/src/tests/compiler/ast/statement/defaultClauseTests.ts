import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { DefaultClause, Node, SwitchStatement } from "../../../../compiler";
import { DefaultClauseStructure, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { getInfoFromTextWithDescendant, OptionalTrivia } from "../../testHelpers";

function getDefaultClause(text: string) {
  return getInfoFromTextWithDescendant<DefaultClause>(text, SyntaxKind.DefaultClause).descendant;
}

describe("DefaultClause", () => {
  describe(nameof<DefaultClause>("getStatementsWithComments"), () => {
    function doTest(text: string, expectedTexts: string[]) {
      const defaultClause = getDefaultClause(text);
      expect(defaultClause.getStatementsWithComments().map(s => s.getText())).to.deep.equal(expectedTexts);
    }

    it("should get the correct statements", () => {
      doTest("switch (x) {\n  default:\n    let x = 1;\n    //a\n}", ["let x = 1;", "//a"]);
    });

    it("should not include JSDoc comments belonging to a following CaseClause", () => {
      doTest("switch (x) {\n  default:\n    break;\n  /** doc */\n  case 1:\n    break;\n}", ["break;"]);
      doTest("switch (x) {\n  default:\n  /** doc */\n  case 1:\n    break;\n}", []);
    });

    it("should not crash when setting docs on a following CaseClause after visiting DefaultClause", () => {
      const { descendant: sw, sourceFile } = getInfoFromTextWithDescendant<SwitchStatement>(
        "switch (x) {\n    default:\n        break;\n    case 1:\n        break;\n}",
        SyntaxKind.SwitchStatement,
      );
      const [defClause, caseClause] = sw.getClauses();
      const breakStmt = defClause.getStatements()[0];
      if (!Node.isCaseClause(caseClause))
        throw new Error("Expected CaseClause");
      caseClause.set({ docs: [{ description: "Doc" }] });
      expect(sourceFile.getFullText()).to.equal(
        "switch (x) {\n    default:\n        break;\n    /** Doc */\n    case 1:\n        break;\n}",
      );
      expect(defClause.wasForgotten()).to.be.false;
      expect(breakStmt.wasForgotten()).to.be.false;
    });
  });

  describe(nameof<DefaultClause>("remove"), () => {
    it("should remove the default clause", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<DefaultClause>(
        "switch (x) {\n    case 1:\n        break;\n    default:\n        break;\n}",
        SyntaxKind.DefaultClause,
      );
      descendant.remove();
      expect(sourceFile.getFullText()).to.equal("switch (x) {\n    case 1:\n        break;\n}");
    });
  });

  describe(nameof<DefaultClause>("set"), () => {
    function doTest(code: string, structure: Partial<DefaultClauseStructure>, expectedCode: string) {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<DefaultClause>(code, SyntaxKind.DefaultClause);
      descendant.set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should not change when nothing is specified", () => {
      const code = "switch (x) {\n    default:\n        break;\n}";
      doTest(code, {}, code);
    });

    it("should set statements", () => {
      doTest(
        "switch (x) {\n    default:\n        break;\n}",
        { statements: ["console.log('default');", "return;"] },
        "switch (x) {\n    default:\n        console.log('default');\n        return;\n}",
      );
    });

    it("should clear statements when given an empty array", () => {
      doTest(
        "switch (x) {\n    default:\n        break;\n}",
        { statements: [] },
        "switch (x) {\n    default:\n}",
      );
    });
  });

  describe(nameof<DefaultClause>("getStructure"), () => {
    function doTest(text: string, expectedStructure: OptionalTrivia<MakeRequired<DefaultClauseStructure>>) {
      const defaultClause = getDefaultClause(text);
      expect(Node.hasStructure(defaultClause)).to.be.true;
      expect(defaultClause.getStructure()).to.deep.equal(expectedStructure);
    }

    it("should get structure for empty default clause", () => {
      doTest("switch (x) {\n    default:\n}", {
        kind: StructureKind.DefaultClause,
        statements: [],
      });
    });

    it("should get structure with statements", () => {
      doTest("switch (x) {\n    default:\n        console.log(1);\n        break;\n}", {
        kind: StructureKind.DefaultClause,
        statements: ["console.log(1);", "break;"],
      });
    });

    it("should round-trip into another switch statement", () => {
      const { descendant: sourceClause } = getInfoFromTextWithDescendant<DefaultClause>(
        "switch (x) {\n    default:\n        console.log(1);\n        break;\n}",
        SyntaxKind.DefaultClause,
      );
      const { descendant: targetSwitch, sourceFile } = getInfoFromTextWithDescendant<SwitchStatement>("switch (y) {}", SyntaxKind.SwitchStatement);
      targetSwitch.addClause(sourceClause.getStructure());
      expect(sourceFile.getFullText()).to.equal(
        "switch (y) {\n    default:\n        console.log(1);\n        break;\n}",
      );
    });
  });
});
