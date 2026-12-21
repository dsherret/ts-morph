import { nameof, NewLineKind, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { CaseBlock, CaseClause, DefaultClause } from "../../../../compiler";
import { IndentationText } from "../../../../options";
import { Project } from "../../../../Project";
import { CaseClauseStructure, CaseOrDefaultClauseStructures, DefaultClauseStructure, OptionalKind, StructureKind } from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { MakeRequired } from "../../../../typings";
import { getInfoFromText, OptionalKindAndTrivia } from "../../testHelpers";

function getCaseBlock(text: string) {
  const obj = getInfoFromText(text);
  const caseBlock = (obj.sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CaseBlock)) as CaseBlock;
  return { ...obj, caseBlock };
}

describe("CaseBlock", () => {
  const firstCase = "case 1: x = 1; break;";
  const secondCase = "case 2: x = 2; break;";
  const thirdCase = "case 3: x = 3; break;";
  const fourthCase = "case 4: x = 4; break;";
  const defaultCase = "default: x = 3; break;";

  function makeSwitch(clauses: string[]) {
    return `switch (x) {\n    ${clauses.join("\n    ")}\n}`;
  }

  const switchStatement = makeSwitch([firstCase, secondCase, defaultCase]);
  describe(nameof<CaseBlock>("getClauses"), () => {
    function doTest(code: string, clauses: string[]) {
      const { caseBlock } = getCaseBlock(code);
      expect(caseBlock.getClauses().map(s => s.getText())).to.deep.equal(clauses);
    }

    it("should get clauses of a case block", () => {
      doTest(switchStatement, [firstCase, secondCase, defaultCase]);
    });
  });

  describe(nameof<CaseBlock>("getIndentationLevel"), () => {
    it("should return 0 at top level", () => {
      const { caseBlock } = getCaseBlock("switch (x) {}");
      expect(caseBlock.getIndentationLevel()).to.equal(0);
      expect(caseBlock.getChildIndentationLevel()).to.equal(1);
    });

    it("should return the switch statement indentation level when nested in functions and blocks", () => {
      const { sourceFile } = getInfoFromText("function f() {\n    if (a) {\n        switch (x) {}\n    }\n}");
      const caseBlock = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CaseBlock);
      expect(caseBlock.getIndentationLevel()).to.equal(2);
      expect(caseBlock.getChildIndentationLevel()).to.equal(3);
    });

    it("should return the switch statement indentation level when nested inside another switch case and indent statements properly", () => {
      const { sourceFile } = getInfoFromText("switch (x) {\n    case 1:\n        switch (y) {}\n}");
      const switches = sourceFile.getDescendantsOfKind(SyntaxKind.SwitchStatement);
      const innerCaseBlock = switches[1].getCaseBlock();
      expect(innerCaseBlock.getIndentationLevel()).to.equal(2);
      expect(innerCaseBlock.getChildIndentationLevel()).to.equal(3);

      const innerClause = innerCaseBlock.addCaseClause({ expression: "2" });
      innerClause.addStatements("console.log(2);");
      expect(sourceFile.getFullText()).to.equal(
        [
          "switch (x) {",
          "    case 1:",
          "        switch (y) {",
          "            case 2:",
          "                console.log(2);",
          "        }",
          "}",
        ].join("\n"),
      );

      innerClause.set({ expression: "3", statements: ["console.log(3);", "break;"] });
      expect(sourceFile.getFullText()).to.equal(
        [
          "switch (x) {",
          "    case 1:",
          "        switch (y) {",
          "            case 3:",
          "                console.log(3);",
          "                break;",
          "        }",
          "}",
        ].join("\n"),
      );
    });
  });

  describe(nameof<CaseBlock>("addClause"), () => {
    function doTest(
      startCode: string,
      structure: string | WriterFunction | CaseOrDefaultClauseStructures,
      expectedCode: string,
    ) {
      const { sourceFile, caseBlock } = getCaseBlock(startCode);
      const result = caseBlock.addClause(structure);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
      return result;
    }

    it("should add a case clause structure to an empty switch", () => {
      const result = doTest(
        "switch (x) {}",
        { kind: StructureKind.CaseClause, expression: "5", statements: "console.log(5);" },
        "switch (x) {\n    case 5:\n        console.log(5);\n}",
      );
      expect(result).to.be.instanceOf(CaseClause);
    });

    it("should add a default clause structure at the end", () => {
      const result = doTest(
        "switch (x) {\n    case 1:\n        break;\n}",
        { kind: StructureKind.DefaultClause, statements: ["break;"] },
        "switch (x) {\n    case 1:\n        break;\n    default:\n        break;\n}",
      );
      expect(result).to.be.instanceOf(DefaultClause);
    });

    it("should add a clause from a string", () => {
      const result = doTest(
        "switch (x) {}",
        "case 1:\n    break;",
        "switch (x) {\n    case 1:\n        break;\n}",
      );
      expect(result).to.be.instanceOf(CaseClause);
    });

    it("should add a clause from a writer function", () => {
      const result = doTest(
        "switch (x) {}",
        writer => writer.writeLine("case 1:").indent(() => writer.writeLine("break;")),
        "switch (x) {\n    case 1:\n        break;\n}",
      );
      expect(result).to.be.instanceOf(CaseClause);
    });
  });

  describe(nameof<CaseBlock>("addClauses"), () => {
    function doTest(
      startCode: string,
      structures: string | WriterFunction | ReadonlyArray<string | WriterFunction | CaseOrDefaultClauseStructures>,
      expectedCode: string,
      expectedCount: number,
    ) {
      const { sourceFile, caseBlock } = getCaseBlock(startCode);
      const result = caseBlock.addClauses(structures);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
      expect(result.length).to.equal(expectedCount);
      return result;
    }

    it("should add mixed case, default, string, and writer clauses", () => {
      const result = doTest(
        "switch (x) {}",
        [
          { kind: StructureKind.CaseClause, expression: "1" },
          { kind: StructureKind.CaseClause, expression: "2", statements: ["doSomething();", "break;"] },
          "case 3:\n    break;",
          writer => writer.writeLine("case 4:").indent(() => writer.write("break;")),
          { kind: StructureKind.DefaultClause, statements: "return;" },
        ],
        [
          "switch (x) {",
          "    case 1:",
          "    case 2:",
          "        doSomething();",
          "        break;",
          "    case 3:",
          "        break;",
          "    case 4:",
          "        break;",
          "    default:",
          "        return;",
          "}",
        ].join("\n"),
        5,
      );
      expect(result[0]).to.be.instanceOf(CaseClause);
      expect(result[4]).to.be.instanceOf(DefaultClause);
    });

    it("should add multiple clauses from a single string", () => {
      doTest(
        "switch (x) {}",
        "case 1:\ncase 2:\n    break;",
        "switch (x) {\n    case 1:\n    case 2:\n        break;\n}",
        2,
      );
    });

    it("should do nothing when given an empty array, empty string, or no-op writer", () => {
      doTest("switch (x) {}", [], "switch (x) {}", 0);
      doTest("switch (x) {}", "", "switch (x) {}", 0);
      doTest("switch (x) {}", () => {}, "switch (x) {}", 0);
      doTest("switch (x) {}", ["", () => {}], "switch (x) {}", 0);
    });

    it("should ignore empty string or no-op writer items alongside real clauses", () => {
      doTest(
        "switch (x) {}",
        ["", () => {}, { kind: StructureKind.CaseClause, expression: "1", statements: "break;" }],
        "switch (x) {\n    case 1:\n        break;\n}",
        1,
      );
    });

    it("should insert into a nested switch inside a case clause with proper indentation", () => {
      const { sourceFile } = getInfoFromText("switch (x) {\n    case 1:\n        switch (y) {}\n}");
      const switches = sourceFile.getDescendantsOfKind(SyntaxKind.SwitchStatement);
      switches[1].addCaseClause({ expression: "2", statements: "break;" });
      switches[0].addDefaultClause({ statements: "break;" });
      expect(sourceFile.getFullText()).to.equal(
        [
          "switch (x) {",
          "    case 1:",
          "        switch (y) {",
          "            case 2:",
          "                break;",
          "        }",
          "    default:",
          "        break;",
          "}",
        ].join("\n"),
      );
    });
  });

  describe(nameof<CaseBlock>("insertClause"), () => {
    it("should insert a clause at the specified index", () => {
      const { sourceFile, caseBlock } = getCaseBlock("switch (x) {\n    case 1:\n        break;\n    default:\n        break;\n}");
      const result = caseBlock.insertClause(1, { kind: StructureKind.CaseClause, expression: "2", statements: "break;" });
      expect(result).to.be.instanceOf(CaseClause);
      expect(sourceFile.getFullText()).to.equal(
        "switch (x) {\n    case 1:\n        break;\n    case 2:\n        break;\n    default:\n        break;\n}",
      );
    });
  });

  describe(nameof<CaseBlock>("insertClauses"), () => {
    function doTest(
      startCode: string,
      index: number,
      structures: string | WriterFunction | ReadonlyArray<string | WriterFunction | CaseOrDefaultClauseStructures>,
      expectedCode: string,
      expectedCount: number,
    ) {
      const { sourceFile, caseBlock } = getCaseBlock(startCode);
      const result = caseBlock.insertClauses(index, structures);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
      expect(result.length).to.equal(expectedCount);
      return result;
    }

    it("should throw when specifying an out of range index", () => {
      const { caseBlock } = getCaseBlock("switch (x) {\n    case 1:\n        break;\n}");
      expect(() => caseBlock.insertClauses(2, [{ kind: StructureKind.DefaultClause }])).to.throw();
      expect(() => caseBlock.insertClauses(-2, [{ kind: StructureKind.DefaultClause }])).to.throw();
    });

    it("should insert at index 0, middle, end, and negative index", () => {
      const base = "switch (x) {\n    case 1:\n        break;\n    case 3:\n        break;\n}";
      doTest(
        base,
        0,
        [{ kind: StructureKind.CaseClause, expression: "0" }],
        "switch (x) {\n    case 0:\n    case 1:\n        break;\n    case 3:\n        break;\n}",
        1,
      );
      doTest(
        base,
        1,
        [{ kind: StructureKind.CaseClause, expression: "2", statements: "break;" }],
        "switch (x) {\n    case 1:\n        break;\n    case 2:\n        break;\n    case 3:\n        break;\n}",
        1,
      );
      doTest(
        base,
        2,
        [{ kind: StructureKind.DefaultClause, statements: "break;" }],
        "switch (x) {\n    case 1:\n        break;\n    case 3:\n        break;\n    default:\n        break;\n}",
        1,
      );
      doTest(
        base,
        -1,
        [{ kind: StructureKind.CaseClause, expression: "2", statements: "break;" }],
        "switch (x) {\n    case 1:\n        break;\n    case 2:\n        break;\n    case 3:\n        break;\n}",
        1,
      );
    });

    it("should format empty switch blocks with different spacing and indentation", () => {
      doTest(
        "switch (x) { }",
        0,
        [{ kind: StructureKind.CaseClause, expression: "1", statements: "break;" }],
        "switch (x) {\n    case 1:\n        break;\n}",
        1,
      );
      doTest(
        "switch (x) {\n}",
        0,
        [{ kind: StructureKind.CaseClause, expression: "1", statements: "break;" }],
        "switch (x) {\n    case 1:\n        break;\n}",
        1,
      );
      doTest(
        "function f() {\n    switch (x) {}\n}",
        0,
        [{ kind: StructureKind.CaseClause, expression: "1", statements: "break;" }],
        "function f() {\n    switch (x) {\n        case 1:\n            break;\n    }\n}",
        1,
      );
      doTest(
        "function f() {\n    switch (x) { }\n}",
        0,
        [{ kind: StructureKind.CaseClause, expression: "1", statements: "break;" }],
        "function f() {\n    switch (x) {\n        case 1:\n            break;\n    }\n}",
        1,
      );
      doTest(
        "function f() {\n    if (a) {\n        switch (x) {\n        }\n    }\n}",
        0,
        [{ kind: StructureKind.CaseClause, expression: "1", statements: "break;" }],
        "function f() {\n    if (a) {\n        switch (x) {\n            case 1:\n                break;\n        }\n    }\n}",
        1,
      );
    });

    it("should insert into single-line switch statements", () => {
      doTest(
        "switch (x) { case 1: break; case 2: break; }",
        0,
        [{ kind: StructureKind.CaseClause, expression: "0", statements: "break;" }],
        "switch (x) {\n    case 0:\n        break;\n    case 1: break; case 2: break; }",
        1,
      );
      doTest(
        "switch (x) { case 1: break; case 2: break; }",
        1,
        [{ kind: StructureKind.CaseClause, expression: "1.5", statements: "break;" }],
        "switch (x) { case 1: break;\n    case 1.5:\n        break;\n    case 2: break; }",
        1,
      );
      doTest(
        "switch (x) { case 1: break; }",
        1,
        [{ kind: StructureKind.DefaultClause, statements: "break;" }],
        "switch (x) { case 1: break;\n    default:\n        break;\n}",
        1,
      );
    });

    it("should preserve comments around insertion points", () => {
      doTest(
        "switch (x) {\n    // todo\n}",
        0,
        [{ kind: StructureKind.CaseClause, expression: "1", statements: "break;" }],
        "switch (x) {\n    // todo\n    case 1:\n        break;\n}",
        1,
      );
      doTest(
        "switch (x) { /* todo */ }",
        0,
        [{ kind: StructureKind.CaseClause, expression: "1", statements: "break;" }],
        "switch (x) { /* todo */\n    case 1:\n        break;\n}",
        1,
      );
      doTest(
        "switch (x) { // header\n    case 1:\n        break;\n}",
        0,
        [{ kind: StructureKind.CaseClause, expression: "0", statements: "break;" }],
        "switch (x) { // header\n    case 0:\n        break;\n    case 1:\n        break;\n}",
        1,
      );
      doTest(
        "switch (x) {\n    case 1: // fallthrough\n    case 2:\n        break;\n}",
        1,
        [{ kind: StructureKind.CaseClause, expression: "1.5" }],
        "switch (x) {\n    case 1: // fallthrough\n    case 1.5:\n    case 2:\n        break;\n}",
        1,
      );
      doTest(
        "switch (x) {\n    case 1:\n        break;\n    // handle 2\n    case 2:\n        break;\n}",
        1,
        [{ kind: StructureKind.CaseClause, expression: "1.5", statements: "break;" }],
        "switch (x) {\n    case 1:\n        break;\n    case 1.5:\n        break;\n    // handle 2\n    case 2:\n        break;\n}",
        1,
      );
      doTest(
        "switch (x) {\n    case 1:\n        break; // done\n}",
        1,
        [{ kind: StructureKind.DefaultClause, statements: "break;" }],
        "switch (x) {\n    case 1:\n        break; // done\n    default:\n        break;\n}",
        1,
      );
      doTest(
        "switch (x) {\n    case 1:\n        break;\n    // trailing\n}",
        1,
        [{ kind: StructureKind.DefaultClause, statements: "break;" }],
        "switch (x) {\n    case 1:\n        break;\n    // trailing\n    default:\n        break;\n}",
        1,
      );
      doTest(
        "switch (x) {\n    /** doc */\n    case 2:\n        break;\n}",
        0,
        [{ kind: StructureKind.CaseClause, expression: "1" }],
        "switch (x) {\n    case 1:\n    /** doc */\n    case 2:\n        break;\n}",
        1,
      );
    });

    it("should preserve existing clause node references without forgetting them", () => {
      const { caseBlock } = getCaseBlock("switch (x) {\n    case 1:\n        break;\n    case 3:\n        break;\n}");
      const [first, third] = caseBlock.getClauses();
      const inserted = caseBlock.insertCaseClause(1, { expression: "2", statements: "break;" });
      expect(first.wasForgotten()).to.be.false;
      expect(third.wasForgotten()).to.be.false;
      expect(first.getText()).to.equal("case 1:\n        break;");
      expect(inserted.getText()).to.equal("case 2:\n        break;");
      expect(third.getText()).to.equal("case 3:\n        break;");
    });

    it("should not crash when inserting before a clause with a leading comment after visiting the preceding non-empty clause", () => {
      const { sourceFile, caseBlock } = getCaseBlock(
        "switch (x) {\n    case 1:\n        // inner\n        break;\n    // handle 2\n    case 2:\n        break;\n}",
      );
      const first = caseBlock.getClauses()[0] as CaseClause;
      const expr = first.getExpression();
      const stmtsWithComments = first.getStatementsWithComments();
      const innerComment = stmtsWithComments[0];
      const breakStmt = stmtsWithComments[1];
      const movedComment = stmtsWithComments[2];

      const inserted = caseBlock.insertCaseClause(1, { expression: "1.5", statements: "break;" });
      expect(sourceFile.getFullText()).to.equal(
        "switch (x) {\n    case 1:\n        // inner\n        break;\n    case 1.5:\n        break;\n    // handle 2\n    case 2:\n        break;\n}",
      );
      expect(first.wasForgotten()).to.be.false;
      expect(expr.wasForgotten()).to.be.false;
      expect(innerComment.wasForgotten()).to.be.false;
      expect(breakStmt.wasForgotten()).to.be.false;
      expect(movedComment.wasForgotten()).to.be.true;
      expect(expr.getText()).to.equal("1");
      expect(breakStmt.getText()).to.equal("break;");
      expect(inserted.getExpression().getText()).to.equal("1.5");
    });

    it("should not crash when inserting before a clause with a leading comment after visiting parsed tokens on the preceding clause", () => {
      const { sourceFile, caseBlock } = getCaseBlock(
        "switch (x) {\n    case 1:\n        break;\n    // handle 2\n    case 2:\n        break;\n}",
      );
      const first = caseBlock.getClauses()[0] as CaseClause;
      const syntaxList = first.getChildSyntaxListOrThrow();
      const expr = first.getExpression();
      const breakStmt = first.getStatements()[0];

      caseBlock.insertCaseClause(1, { expression: "1.5", statements: "break;" });
      expect(sourceFile.getFullText()).to.equal(
        "switch (x) {\n    case 1:\n        break;\n    case 1.5:\n        break;\n    // handle 2\n    case 2:\n        break;\n}",
      );
      expect(first.wasForgotten()).to.be.false;
      expect(syntaxList.wasForgotten()).to.be.false;
      expect(expr.wasForgotten()).to.be.false;
      expect(breakStmt.wasForgotten()).to.be.false;
    });

    it("should not crash when inserting before a clause with a leading comment or JSDoc after visiting an empty preceding clause", () => {
      const { sourceFile: sf1, caseBlock: cb1 } = getCaseBlock(
        "switch (x) {\n    case 1:\n    // handle 2\n    case 2:\n        break;\n}",
      );
      const first1 = cb1.getClauses()[0] as CaseClause;
      const expr1 = first1.getExpression();
      cb1.insertCaseClause(1, { expression: "1.5" });
      expect(sf1.getFullText()).to.equal(
        "switch (x) {\n    case 1:\n    case 1.5:\n    // handle 2\n    case 2:\n        break;\n}",
      );
      expect(first1.wasForgotten()).to.be.false;
      expect(expr1.wasForgotten()).to.be.false;

      const { sourceFile: sf2, caseBlock: cb2 } = getCaseBlock(
        "switch (x) {\n    case 1:\n    /** doc 2 */\n    case 2:\n        break;\n}",
      );
      const first2 = cb2.getClauses()[0] as CaseClause;
      const expr2 = first2.getExpression();
      cb2.insertCaseClause(1, { expression: "1.5" });
      expect(sf2.getFullText()).to.equal(
        "switch (x) {\n    case 1:\n    case 1.5:\n    /** doc 2 */\n    case 2:\n        break;\n}",
      );
      expect(first2.wasForgotten()).to.be.false;
      expect(expr2.wasForgotten()).to.be.false;
    });

    it("should not crash when inserting before a clause with a JSDoc after visiting a non-empty preceding clause", () => {
      const { sourceFile, caseBlock } = getCaseBlock(
        "switch (x) {\n    case 1:\n        break;\n    /** doc 2 */\n    case 2:\n        break;\n}",
      );
      const first = caseBlock.getClauses()[0] as CaseClause;
      const expr = first.getExpression();
      const breakStmt = first.getStatements()[0];

      caseBlock.insertCaseClause(1, { expression: "1.5", statements: "break;" });
      expect(sourceFile.getFullText()).to.equal(
        "switch (x) {\n    case 1:\n        break;\n    case 1.5:\n        break;\n    /** doc 2 */\n    case 2:\n        break;\n}",
      );
      expect(first.wasForgotten()).to.be.false;
      expect(expr.wasForgotten()).to.be.false;
      expect(breakStmt.wasForgotten()).to.be.false;
    });

    it("should not crash when adding a clause with leadingTrivia, docs, or raw leading comment after visiting the preceding clause", () => {
      // non-empty preceding clause + leadingTrivia & docs
      const { sourceFile: sf1, caseBlock: cb1 } = getCaseBlock("switch (x) {\n    case 1:\n        break;\n}");
      const first1 = cb1.getClauses()[0] as CaseClause;
      const expr1 = first1.getExpression();
      const breakStmt1 = first1.getStatements()[0];
      cb1.addCaseClause({ leadingTrivia: "// handle 2", docs: [{ description: "Doc 2" }], expression: "2", statements: "break;" });
      expect(sf1.getFullText()).to.equal(
        "switch (x) {\n    case 1:\n        break;\n    // handle 2\n    /** Doc 2 */\n    case 2:\n        break;\n}",
      );
      expect(first1.wasForgotten()).to.be.false;
      expect(expr1.wasForgotten()).to.be.false;
      expect(breakStmt1.wasForgotten()).to.be.false;

      // empty preceding clause + raw leading comment
      const { sourceFile: sf2, caseBlock: cb2 } = getCaseBlock("switch (x) {\n    case 1:\n}");
      const first2 = cb2.getClauses()[0] as CaseClause;
      const expr2 = first2.getExpression();
      cb2.addClause("// handle 2\ncase 2:\n    break;");
      expect(sf2.getFullText()).to.equal("switch (x) {\n    case 1:\n    // handle 2\n    case 2:\n        break;\n}");
      expect(first2.wasForgotten()).to.be.false;
      expect(expr2.wasForgotten()).to.be.false;

      // preceding clause with trailing comment before } + newly added leadingTrivia
      const { sourceFile: sf3, caseBlock: cb3 } = getCaseBlock("switch (x) {\n    case 1:\n        break;\n    // stays\n}");
      const first3 = cb3.getClauses()[0] as CaseClause;
      const expr3 = first3.getExpression();
      const [breakStmt3, staysComment] = first3.getStatementsWithComments();
      cb3.addCaseClause({ leadingTrivia: "// before 2", expression: "2", statements: "break;" });
      expect(sf3.getFullText()).to.equal(
        "switch (x) {\n    case 1:\n        break;\n    // stays\n    // before 2\n    case 2:\n        break;\n}",
      );
      expect(first3.wasForgotten()).to.be.false;
      expect(expr3.wasForgotten()).to.be.false;
      expect(breakStmt3.wasForgotten()).to.be.false;
      expect(staysComment.wasForgotten()).to.be.false;

      // preceding clause with trailing JSDoc before } which attaches to newly added CaseClause
      const { sourceFile: sf4, caseBlock: cb4 } = getCaseBlock("switch (x) {\n    case 1:\n        break;\n    /** doc */\n}");
      const first4 = cb4.getClauses()[0] as CaseClause;
      const expr4 = first4.getExpression();
      const [breakStmt4, docComment4] = first4.getStatementsWithComments();
      const added4 = cb4.addCaseClause({ expression: "2", statements: "break;" });
      expect(sf4.getFullText()).to.equal(
        "switch (x) {\n    case 1:\n        break;\n    /** doc */\n    case 2:\n        break;\n}",
      );
      expect(first4.wasForgotten()).to.be.false;
      expect(expr4.wasForgotten()).to.be.false;
      expect(breakStmt4.wasForgotten()).to.be.false;
      expect(docComment4.wasForgotten()).to.be.true;
      expect(added4.getJsDocs().map(d => d.getDescription())).to.deep.equal(["doc"]);

      // preceding DefaultClause visited before adding a clause with leading comment
      const { sourceFile: sf5, caseBlock: cb5 } = getCaseBlock("switch (x) {\n    default:\n        break;\n}");
      const def5 = cb5.getClauses()[0] as DefaultClause;
      const breakStmt5 = def5.getStatements()[0];
      cb5.addCaseClause({ leadingTrivia: "// extra", expression: "1", statements: "break;" });
      expect(sf5.getFullText()).to.equal(
        "switch (x) {\n    default:\n        break;\n    // extra\n    case 1:\n        break;\n}",
      );
      expect(def5.wasForgotten()).to.be.false;
      expect(breakStmt5.wasForgotten()).to.be.false;
    });

    it("should respect custom indentation and CRLF manipulation settings when adding, prepending, and inserting between clauses", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        manipulationSettings: {
          indentationText: IndentationText.TwoSpaces,
          newLineKind: NewLineKind.CarriageReturnLineFeed,
        },
      });
      const sourceFile = project.createSourceFile("test.ts", "function f() {\r\n  switch (x) {}\r\n}");
      const caseBlock = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CaseBlock);
      caseBlock.addClauses([
        { kind: StructureKind.CaseClause, expression: "1", statements: ["console.log(1);", "break;"] },
        { kind: StructureKind.DefaultClause, statements: "break;" },
      ]);
      expect(sourceFile.getFullText()).to.equal(
        "function f() {\r\n  switch (x) {\r\n    case 1:\r\n      console.log(1);\r\n      break;\r\n    default:\r\n      break;\r\n  }\r\n}",
      );

      caseBlock.insertCaseClause(0, { expression: "0", statements: "break;" });
      caseBlock.insertCaseClause(2, { expression: "2", statements: "break;" });
      expect(sourceFile.getFullText()).to.equal(
        [
          "function f() {",
          "  switch (x) {",
          "    case 0:",
          "      break;",
          "    case 1:",
          "      console.log(1);",
          "      break;",
          "    case 2:",
          "      break;",
          "    default:",
          "      break;",
          "  }",
          "}",
        ].join("\r\n"),
      );
    });

    it("should respect tab indentation settings", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        manipulationSettings: {
          indentationText: IndentationText.Tab,
        },
      });
      const sourceFile = project.createSourceFile("test.ts", "function f() {\n\tswitch (x) {}\n}");
      const caseBlock = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CaseBlock);
      caseBlock.addCaseClause({ expression: "1", statements: "break;" });
      expect(sourceFile.getFullText()).to.equal("function f() {\n\tswitch (x) {\n\t\tcase 1:\n\t\t\tbreak;\n\t}\n}");
    });
  });

  describe(nameof<CaseBlock>("addCaseClause"), () => {
    it("should add a case clause at the end without requiring kind", () => {
      const { sourceFile, caseBlock } = getCaseBlock("switch (x) {\n    case 1:\n        break;\n}");
      const result = caseBlock.addCaseClause({ expression: "2", statements: ["console.log(2);", "break;"] });
      expect(result).to.be.instanceOf(CaseClause);
      expect(result.getExpression().getText()).to.equal("2");
      expect(sourceFile.getFullText()).to.equal(
        "switch (x) {\n    case 1:\n        break;\n    case 2:\n        console.log(2);\n        break;\n}",
      );
    });
  });

  describe(nameof<CaseBlock>("addCaseClauses"), () => {
    it("should add multiple case clauses including fallthrough and all structure properties", () => {
      const { sourceFile, caseBlock } = getCaseBlock("switch (x) {}");
      const fullStructure: OptionalKindAndTrivia<MakeRequired<CaseClauseStructure>> = {
        leadingTrivia: "// handle 2",
        trailingTrivia: " // end",
        docs: [{ description: "Case 2" }],
        expression: writer => writer.write("2"),
        statements: [
          { kind: StructureKind.VariableStatement, declarations: [{ name: "y", initializer: "2" }] },
          "break;",
        ],
      };
      const result = caseBlock.addCaseClauses([
        { expression: "1" },
        fullStructure,
      ]);
      expect(result.length).to.equal(2);
      expect(result[0]).to.be.instanceOf(CaseClause);
      expect(result[1]).to.be.instanceOf(CaseClause);
      expect(sourceFile.getFullText()).to.equal(
        [
          "switch (x) {",
          "    case 1:",
          "    // handle 2",
          "    /** Case 2 */",
          "    case 2:",
          "        let y = 2;",
          "        break; // end",
          "}",
        ].join("\n"),
      );
    });

    it("should return empty array for empty input", () => {
      const { sourceFile, caseBlock } = getCaseBlock("switch (x) {}");
      expect(caseBlock.addCaseClauses([])).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal("switch (x) {}");
    });
  });

  describe(nameof<CaseBlock>("insertCaseClause"), () => {
    it("should insert a case clause at the specified index", () => {
      const { sourceFile, caseBlock } = getCaseBlock("switch (x) {\n    case 2:\n        break;\n}");
      const result = caseBlock.insertCaseClause(0, { expression: "1" });
      expect(result).to.be.instanceOf(CaseClause);
      expect(sourceFile.getFullText()).to.equal("switch (x) {\n    case 1:\n    case 2:\n        break;\n}");
    });
  });

  describe(nameof<CaseBlock>("insertCaseClauses"), () => {
    it("should insert multiple case clauses at the specified index", () => {
      const { sourceFile, caseBlock } = getCaseBlock("switch (x) {\n    case 1:\n        break;\n    default:\n        break;\n}");
      const result = caseBlock.insertCaseClauses(1, [
        { expression: "2" },
        { expression: "3", statements: writer => writer.writeLine("console.log(3);").writeLine("break;") },
      ]);
      expect(result.map(c => c.getExpression().getText())).to.deep.equal(["2", "3"]);
      expect(sourceFile.getFullText()).to.equal(
        [
          "switch (x) {",
          "    case 1:",
          "        break;",
          "    case 2:",
          "    case 3:",
          "        console.log(3);",
          "        break;",
          "    default:",
          "        break;",
          "}",
        ].join("\n"),
      );
    });

    it("should return empty array when structures is empty", () => {
      const { sourceFile, caseBlock } = getCaseBlock("switch (x) {}");
      expect(caseBlock.insertCaseClauses(0, [])).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal("switch (x) {}");
    });
  });

  describe(nameof<CaseBlock>("addDefaultClause"), () => {
    function doTest(startCode: string, structure: OptionalKind<DefaultClauseStructure> | undefined, expectedCode: string) {
      const { sourceFile, caseBlock } = getCaseBlock(startCode);
      const result = structure == null ? caseBlock.addDefaultClause() : caseBlock.addDefaultClause(structure);
      expect(result).to.be.instanceOf(DefaultClause);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should add an empty default clause when no structure is provided", () => {
      doTest("switch (x) {}", undefined, "switch (x) {\n    default:\n}");
    });

    it("should add a default clause with statements at the end", () => {
      doTest(
        "switch (x) {\n    case 1:\n        break;\n}",
        { statements: ["console.log('default');", "break;"] },
        "switch (x) {\n    case 1:\n        break;\n    default:\n        console.log('default');\n        break;\n}",
      );
    });
  });

  describe(nameof<CaseBlock>("insertDefaultClause"), () => {
    it("should insert a default clause at the specified index", () => {
      const { sourceFile, caseBlock } = getCaseBlock("switch (x) {\n    case 1:\n        break;\n}");
      const result = caseBlock.insertDefaultClause(0, { statements: "return 0;" });
      expect(result).to.be.instanceOf(DefaultClause);
      expect(sourceFile.getFullText()).to.equal("switch (x) {\n    default:\n        return 0;\n    case 1:\n        break;\n}");
    });

    it("should insert an empty default clause when no structure is provided", () => {
      const { sourceFile, caseBlock } = getCaseBlock("switch (x) {\n    case 1:\n        break;\n}");
      const result = caseBlock.insertDefaultClause(0);
      expect(result).to.be.instanceOf(DefaultClause);
      expect(sourceFile.getFullText()).to.equal("switch (x) {\n    default:\n    case 1:\n        break;\n}");
    });

    it("should insert a default clause even when one already exists", () => {
      const { sourceFile, caseBlock } = getCaseBlock("switch (x) {\n    default:\n        break;\n}");
      const result = caseBlock.insertDefaultClause(0, { statements: "return;" });
      expect(result).to.be.instanceOf(DefaultClause);
      expect(caseBlock.getClauses().length).to.equal(2);
      expect(sourceFile.getFullText()).to.equal("switch (x) {\n    default:\n        return;\n    default:\n        break;\n}");
    });
  });

  describe(nameof<CaseBlock>("removeClauses"), () => {
    function doTest(code: string, range: [number, number], expectedCode: string) {
      const { sourceFile, caseBlock } = getCaseBlock(code);
      const nodes = caseBlock.removeClauses(range);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should remove clauses at the beginning of a case block", () => {
      doTest(switchStatement, [0, 1], makeSwitch([defaultCase]));
    });

    it("should remove clauses in the middle of a case block", () => {
      doTest(switchStatement, [1, 1], makeSwitch([firstCase, defaultCase]));
    });

    it("should remove clauses at the end case block", () => {
      doTest(switchStatement, [1, 2], makeSwitch([firstCase]));
    });
  });

  describe(nameof<CaseBlock>("removeClause"), () => {
    function doTest(code: string, index: number, expectedCode: string) {
      const { sourceFile, caseBlock } = getCaseBlock(code);
      caseBlock.removeClause(index);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should throw when specifying an invalid index", () => {
      const { caseBlock } = getCaseBlock(switchStatement);
      expect(() => caseBlock.removeClause(5)).to.throw();
    });

    it("should remove at the specified index", () => {
      doTest(switchStatement, 1, makeSwitch([firstCase, defaultCase]));
    });
  });
});
