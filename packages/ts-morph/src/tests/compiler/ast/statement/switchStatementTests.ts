import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { CaseClause, DefaultClause, SwitchStatement } from "../../../../compiler";
import { StructureKind } from "../../../../structures";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

function getStatement(text: string) {
  return getInfoFromTextWithDescendant<SwitchStatement>(text, SyntaxKind.SwitchStatement).descendant;
}

describe("SwitchStatement", () => {
  const expression = "x + 1";
  const clause = "case 5:\n    break;";
  const caseBlock = `{\n  ${clause}\n}`;
  const statement = `switch (${expression}) ${caseBlock}`;

  describe(nameof<SwitchStatement>("getExpression"), () => {
    function doTest(text: string, expectedText: string) {
      const labeledStatement = getStatement(text);
      expect(labeledStatement.getExpression().getText()).to.equal(expectedText);
    }

    it("should get the correct expression", () => {
      doTest(statement, expression);
    });
  });

  describe(nameof<SwitchStatement>("getCaseBlock"), () => {
    function doTest(text: string, expectedText: string) {
      const labeledStatement = getStatement(text);
      expect(labeledStatement.getCaseBlock().getText()).to.equal(expectedText);
    }

    it("should get the correct case block", () => {
      doTest(statement, caseBlock);
    });
  });

  describe(nameof<SwitchStatement>("getClauses"), () => {
    function doTest(code: string, clauses: string[]) {
      const labeledStatement = getStatement(code);
      expect(labeledStatement.getClauses().map(s => s.getText())).to.deep.equal(clauses);
    }

    it("should get clauses of a case block", () => {
      doTest(statement, [clause]);
    });
  });

  describe(nameof<SwitchStatement>("addClause"), () => {
    it("should add a clause", () => {
      const switchStatement = getStatement("switch (x) {}");
      const result = switchStatement.addClause({ kind: StructureKind.CaseClause, expression: "1", statements: "break;" });
      expect(result).to.be.instanceOf(CaseClause);
      expect(switchStatement.getSourceFile().getFullText()).to.equal("switch (x) {\n    case 1:\n        break;\n}");
    });
  });

  describe(nameof<SwitchStatement>("addClauses"), () => {
    it("should add clauses", () => {
      const switchStatement = getStatement("switch (x) {}");
      const result = switchStatement.addClauses([
        { kind: StructureKind.CaseClause, expression: "1", statements: "break;" },
        { kind: StructureKind.DefaultClause, statements: "return;" },
      ]);
      expect(result.length).to.equal(2);
      expect(switchStatement.getSourceFile().getFullText()).to.equal(
        "switch (x) {\n    case 1:\n        break;\n    default:\n        return;\n}",
      );
    });
  });

  describe(nameof<SwitchStatement>("insertClause"), () => {
    it("should insert a clause", () => {
      const switchStatement = getStatement("switch (x) {\n    default:\n        break;\n}");
      const result = switchStatement.insertClause(0, { kind: StructureKind.CaseClause, expression: "1", statements: "break;" });
      expect(result).to.be.instanceOf(CaseClause);
      expect(switchStatement.getSourceFile().getFullText()).to.equal(
        "switch (x) {\n    case 1:\n        break;\n    default:\n        break;\n}",
      );
    });
  });

  describe(nameof<SwitchStatement>("insertClauses"), () => {
    it("should insert clauses", () => {
      const switchStatement = getStatement("switch (x) {\n    default:\n        break;\n}");
      const result = switchStatement.insertClauses(0, [
        { kind: StructureKind.CaseClause, expression: "1" },
        { kind: StructureKind.CaseClause, expression: "2", statements: "break;" },
      ]);
      expect(result.length).to.equal(2);
      expect(switchStatement.getSourceFile().getFullText()).to.equal(
        "switch (x) {\n    case 1:\n    case 2:\n        break;\n    default:\n        break;\n}",
      );
    });
  });

  describe(nameof<SwitchStatement>("addCaseClause"), () => {
    it("should add a case clause", () => {
      const switchStatement = getStatement("switch (x) {}");
      const result = switchStatement.addCaseClause({ expression: "5", statements: "console.log(5);" });
      expect(result).to.be.instanceOf(CaseClause);
      expect(switchStatement.getSourceFile().getFullText()).to.equal("switch (x) {\n    case 5:\n        console.log(5);\n}");
    });
  });

  describe(nameof<SwitchStatement>("addCaseClauses"), () => {
    it("should add case clauses", () => {
      const switchStatement = getStatement("switch (x) {}");
      const result = switchStatement.addCaseClauses([
        { expression: "5" },
        { expression: "9", statements: "break;" },
      ]);
      expect(result.length).to.equal(2);
      expect(switchStatement.getSourceFile().getFullText()).to.equal("switch (x) {\n    case 5:\n    case 9:\n        break;\n}");
    });
  });

  describe(nameof<SwitchStatement>("insertCaseClause"), () => {
    it("should insert a case clause", () => {
      const switchStatement = getStatement("switch (x) {\n    case 5:\n        break;\n}");
      const result = switchStatement.insertCaseClause(0, { expression: "9" });
      expect(result).to.be.instanceOf(CaseClause);
      expect(switchStatement.getSourceFile().getFullText()).to.equal("switch (x) {\n    case 9:\n    case 5:\n        break;\n}");
    });
  });

  describe(nameof<SwitchStatement>("insertCaseClauses"), () => {
    it("should insert case clauses", () => {
      const switchStatement = getStatement("switch (x) {\n    default:\n        break;\n}");
      const result = switchStatement.insertCaseClauses(0, [
        { expression: "1" },
        { expression: "2", statements: "break;" },
      ]);
      expect(result.length).to.equal(2);
      expect(switchStatement.getSourceFile().getFullText()).to.equal(
        "switch (x) {\n    case 1:\n    case 2:\n        break;\n    default:\n        break;\n}",
      );
    });
  });

  describe(nameof<SwitchStatement>("addDefaultClause"), () => {
    it("should add a default clause", () => {
      const switchStatement = getStatement("switch (x) {\n    case 1:\n        break;\n}");
      const result = switchStatement.addDefaultClause({ statements: "return;" });
      expect(result).to.be.instanceOf(DefaultClause);
      expect(switchStatement.getSourceFile().getFullText()).to.equal(
        "switch (x) {\n    case 1:\n        break;\n    default:\n        return;\n}",
      );
    });
  });

  describe(nameof<SwitchStatement>("insertDefaultClause"), () => {
    it("should insert a default clause", () => {
      const switchStatement = getStatement("switch (x) {\n    case 1:\n        break;\n}");
      const result = switchStatement.insertDefaultClause(0);
      expect(result).to.be.instanceOf(DefaultClause);
      expect(switchStatement.getSourceFile().getFullText()).to.equal(
        "switch (x) {\n    default:\n    case 1:\n        break;\n}",
      );
    });
  });

  describe(nameof<SwitchStatement>("removeClause"), () => {
    function doTest(code: string, index: number, expectedCode: string) {
      const labeledStatement = getStatement(code);
      const sourceFile = labeledStatement.getSourceFile();
      labeledStatement.removeClause(index);
      expect(sourceFile.getFullText()).to.deep.equal(expectedCode);
    }

    // most of the tests are in caseBlockTests
    it("should remove the clause", () => {
      doTest("switch (1) { case: 1: return 5; }", 0, "switch (1) { }");
    });
  });

  describe(nameof<SwitchStatement>("removeClauses"), () => {
    function doTest(code: string, range: [number, number], expectedCode: string) {
      const labeledStatement = getStatement(code);
      const sourceFile = labeledStatement.getSourceFile();
      labeledStatement.removeClauses(range);
      expect(sourceFile.getFullText()).to.deep.equal(expectedCode);
    }

    // most of the tests are in caseBlockTests
    it("should remove the clause", () => {
      doTest("switch (1) { case: 1: case 2: case 3: return 5; }", [0, 1], "switch (1) { case 3: return 5; }");
    });
  });
});
