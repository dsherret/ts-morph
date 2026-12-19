import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { CaseClause, Node, SwitchStatement, VariableDeclarationKind } from "../../../../compiler";
import { CaseClauseStructure, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { getInfoFromTextWithDescendant, OptionalKindAndTrivia, OptionalTrivia } from "../../testHelpers";

function getCaseClause(text: string) {
  return getInfoFromTextWithDescendant<CaseClause>(text, SyntaxKind.CaseClause).descendant;
}

describe("CaseClause", () => {
  describe(nameof<CaseClause>("getStatementsWithComments"), () => {
    function doTest(text: string, expectedTexts: string[]) {
      const caseClause = getCaseClause(text);
      expect(caseClause.getStatementsWithComments().map(s => s.getText())).to.deep.equal(expectedTexts);
    }

    it("should get the statements", () => {
      doTest("switch (y) {\n  case 5:\n    let x = 1;\n    //a\n}", ["let x = 1;", "//a"]);
    });

    it("should not include JSDoc comments belonging to a following CaseClause", () => {
      doTest("switch (y) {\n  case 1:\n    break;\n  /** doc */\n  case 2:\n    break;\n}", ["break;"]);
      doTest("switch (y) {\n  case 1:\n  /** doc */\n  case 2:\n    break;\n}", []);
    });

    it("should include JSDoc comments before default or closing brace", () => {
      doTest("switch (y) {\n  case 1:\n    break;\n  /** doc */\n  default:\n    break;\n}", ["break;", "/** doc */"]);
      doTest("switch (y) {\n  case 1:\n    break;\n  /** doc */\n}", ["break;", "/** doc */"]);
    });
  });

  describe(nameof<CaseClause>("getExpression"), () => {
    function doTest(text: string, expectedText: string) {
      const caseClause = getCaseClause(text);
      expect(caseClause.getExpression().getText()).to.equal(expectedText);
    }

    it("should get the expression", () => {
      doTest("switch (y) { case 5: let x = 1; }", "5");
    });
  });

  describe(nameof<CaseClause>("remove"), () => {
    function doTest(code: string, expectedCode: string) {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<CaseClause>(code, SyntaxKind.CaseClause);
      descendant.remove();
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should remove the case clause", () => {
      doTest(
        "switch (x) {\n    case 1:\n        break;\n    default:\n        break;\n}",
        "switch (x) {\n    default:\n        break;\n}",
      );
    });
  });

  describe(nameof<CaseClause>("set"), () => {
    function doTest(code: string, structure: Partial<CaseClauseStructure>, expectedCode: string) {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<CaseClause>(code, SyntaxKind.CaseClause);
      descendant.set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should not change when nothing is specified", () => {
      const code = "switch (x) {\n    case 1:\n        break;\n}";
      doTest(code, {}, code);
    });

    it("should set everything", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<CaseClauseStructure>> = {
        docs: [{ description: "Test" }],
        expression: "2",
        statements: ["console.log(2);", "break;"],
      };
      doTest(
        "switch (x) {\n    case 1:\n        break;\n}",
        structure,
        "switch (x) {\n    /** Test */\n    case 2:\n        console.log(2);\n        break;\n}",
      );
    });

    it("should clear statements when given an empty array", () => {
      doTest(
        "switch (x) {\n    case 1:\n        x = 1;\n        break;\n    case 2:\n        break;\n}",
        { statements: [] },
        "switch (x) {\n    case 1:\n    case 2:\n        break;\n}",
      );
    });

    it("should clear docs when given an empty array", () => {
      doTest(
        "switch (x) {\n    /** Old */\n    case 1:\n        break;\n}",
        { docs: [] },
        "switch (x) {\n    case 1:\n        break;\n}",
      );
    });

    it("should set properties on a case clause inside a nested switch", () => {
      const { descendant: outerSwitch, sourceFile } = getInfoFromTextWithDescendant<SwitchStatement>(
        "function f() {\n    switch (x) {\n        case 1:\n            switch (y) {\n                case 2:\n                    break;\n            }\n    }\n}",
        SyntaxKind.SwitchStatement,
      );
      const innerSwitch = outerSwitch.getFirstDescendantByKindOrThrow(SyntaxKind.SwitchStatement);
      const innerClause = innerSwitch.getClauses()[0] as CaseClause;
      innerClause.set({
        docs: [{ description: "Inner" }],
        expression: "3",
        statements: ["console.log(3);", "break;"],
      });
      expect(sourceFile.getFullText()).to.equal(
        [
          "function f() {",
          "    switch (x) {",
          "        case 1:",
          "            switch (y) {",
          "                /** Inner */",
          "                case 3:",
          "                    console.log(3);",
          "                    break;",
          "            }",
          "    }",
          "}",
        ].join("\n"),
      );
    });

    it("should set docs on a following case clause after visiting the preceding non-empty or empty clause", () => {
      const { descendant: sw1, sourceFile: sf1 } = getInfoFromTextWithDescendant<SwitchStatement>(
        "switch (x) {\n    case 1:\n        break;\n    case 2:\n        break;\n}",
        SyntaxKind.SwitchStatement,
      );
      const [c1, c2] = sw1.getClauses() as CaseClause[];
      const expr1 = c1.getExpression();
      const break1 = c1.getStatements()[0];
      c2.set({ docs: [{ description: "Doc 2" }] });
      expect(sf1.getFullText()).to.equal(
        "switch (x) {\n    case 1:\n        break;\n    /** Doc 2 */\n    case 2:\n        break;\n}",
      );
      expect(c1.wasForgotten()).to.be.false;
      expect(expr1.wasForgotten()).to.be.false;
      expect(break1.wasForgotten()).to.be.false;

      const { descendant: sw2, sourceFile: sf2 } = getInfoFromTextWithDescendant<SwitchStatement>(
        "switch (x) {\n    case 1:\n    case 2:\n        break;\n}",
        SyntaxKind.SwitchStatement,
      );
      const [emptyC1, targetC2] = sw2.getClauses() as CaseClause[];
      const emptyExpr1 = emptyC1.getExpression();
      targetC2.set({ docs: [{ description: "Doc 2" }] });
      expect(sf2.getFullText()).to.equal(
        "switch (x) {\n    case 1:\n    /** Doc 2 */\n    case 2:\n        break;\n}",
      );
      expect(emptyC1.wasForgotten()).to.be.false;
      expect(emptyExpr1.wasForgotten()).to.be.false;
    });
  });

  describe(nameof<CaseClause>("getStructure"), () => {
    function doTest(text: string, expectedStructure: OptionalTrivia<MakeRequired<CaseClauseStructure>>) {
      const caseClause = getCaseClause(text);
      expect(Node.hasStructure(caseClause)).to.be.true;
      expect(caseClause.getStructure()).to.deep.equal(expectedStructure);
    }

    it("should get structure for empty case clause", () => {
      doTest("switch (x) {\n    case 1:\n}", {
        kind: StructureKind.CaseClause,
        docs: [],
        expression: "1",
        statements: [],
      });
    });

    it("should get structure with docs and statements", () => {
      doTest("switch (x) {\n    /** Doc */\n    case 5:\n        const a = 1;\n        break;\n}", {
        kind: StructureKind.CaseClause,
        docs: [{ kind: StructureKind.JSDoc, description: "Doc", tags: [] }],
        expression: "5",
        statements: [
          {
            kind: StructureKind.VariableStatement,
            declarationKind: VariableDeclarationKind.Const,
            declarations: [{
              kind: StructureKind.VariableDeclaration,
              docs: [],
              hasExclamationToken: false,
              initializer: "1",
              name: "a",
              type: undefined,
            }],
            docs: [],
            hasDeclareKeyword: false,
            isDefaultExport: false,
            isExported: false,
          },
          "break;",
        ],
      });
    });

    it("should round-trip into another switch statement", () => {
      const { descendant: sourceClause } = getInfoFromTextWithDescendant<CaseClause>(
        "switch (x) {\n    /** Doc */\n    case 5:\n        console.log(5);\n        break;\n}",
        SyntaxKind.CaseClause,
      );
      const { descendant: targetSwitch, sourceFile } = getInfoFromTextWithDescendant<SwitchStatement>("switch (y) {}", SyntaxKind.SwitchStatement);
      targetSwitch.addClause(sourceClause.getStructure());
      expect(sourceFile.getFullText()).to.equal(
        "switch (y) {\n    /** Doc */\n    case 5:\n        console.log(5);\n        break;\n}",
      );
    });

    it("should round-trip a case clause containing a block statement", () => {
      const { descendant: sourceClause } = getInfoFromTextWithDescendant<CaseClause>(
        "switch (x) {\n    case 1: {\n        const a = 1;\n        break;\n    }\n}",
        SyntaxKind.CaseClause,
      );
      const { descendant: targetSwitch, sourceFile } = getInfoFromTextWithDescendant<SwitchStatement>("switch (y) {}", SyntaxKind.SwitchStatement);
      targetSwitch.addClause(sourceClause.getStructure());
      expect(sourceFile.getFullText()).to.equal(
        "switch (y) {\n    case 1:\n        {\n            const a = 1;\n            break;\n        }\n}",
      );
    });
  });
});
