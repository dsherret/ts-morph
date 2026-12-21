import { expect } from "chai";
import { getFastChildIndentationLevel, getFastChildIndentationText, getFastIndentationLevel, getFastIndentationText } from "../../../manipulation/helpers";
import { IndentationText } from "../../../options";
import { Project } from "../../../Project";

describe("indentation helpers", () => {
  const samples = [
    "class A { foo() {} bar() {} }",
    "export class A {\n    foo() {\n        const x = 1;\n    }\n    bar() {}\n}",
    "export type { T };\nclass A {}",
    "declare module \"foo\" {\n    export type { T };\n    class A {\n        foo() {}\n    }\n}",
    "namespace A.B {\n    export { T };\n    class C {}\n}",
    "namespace N { export { T }; class A {} }",
    "const o = {\n    a: 1,\n    b: {\n        c: 2,\n    },\n};",
    "function f() {\n    const o = {\n        a: 1,\n    };\n}",
    "const o = { a: 1 };",
    "@dec\nexport class A {\n    @propDec\n    prop = 1;\n    static {\n        const x = 1;\n    }\n    constructor() {}\n}",
    "class Broken {\n    foo() {\n}\nclass After {}",
    "import a from \"x\" with {\n    type: \"json\"\n};",
    "const {\n    a,\n} = obj;\nconst [\n    b,\n] = arr;",
    "switch (x) {\n    case 1:\n        break;\n    default:\n        break;\n}",
    "const x = 1;\r\nclass A {\r\n    foo() {}\r\n}\r\n",
    "namespace N {\n    throw new Error();\n    const x = 1;\n}",
    "namespace N {\n    return;\n    const x = 1;\n}",
    "  \tnamespace N {\n    export { T };\n    class A {}\n}",
    "\f\vclass A {\n    foo() {}\n}",
  ];

  it("should match Node#getIndentationLevel and Node#getChildIndentationLevel across syntax constructs and indentation settings", () => {
    for (const indentText of [IndentationText.FourSpaces, IndentationText.TwoSpaces, IndentationText.EightSpaces, IndentationText.Tab]) {
      for (const code of samples) {
        const project = new Project({
          useInMemoryFileSystem: true,
          skipAddingFilesFromTsConfig: true,
          manipulationSettings: { indentationText: indentText },
        });
        const sf = project.createSourceFile("/test.ts", code);
        const nodes = [sf, ...sf.getDescendants()];
        for (const node of nodes) {
          expect(getFastIndentationLevel(node), `${code} :: ${node.getKindName()}`).to.equal(node.getIndentationLevel());
          expect(getFastChildIndentationLevel(node), `${code} :: ${node.getKindName()}`).to.equal(node.getChildIndentationLevel());
        }
        const firstStmt = sf.getStatements()[0];
        if (firstStmt != null) {
          expect(getFastIndentationText(firstStmt)).to.equal(firstStmt.getIndentationText());
          expect(getFastChildIndentationText(firstStmt)).to.equal(firstStmt.getChildIndentationText());
        }
      }
    }
  });
});
