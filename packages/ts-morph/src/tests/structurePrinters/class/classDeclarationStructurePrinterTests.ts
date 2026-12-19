import { nameof } from "@ts-morph/common";
import { expect } from "chai";
import { FormatCodeSettings, Scope } from "../../../compiler";
import { ClassDeclarationStructurePrinter } from "../../../structurePrinters";
import { ClassDeclarationStructure, OptionalKind } from "../../../structures";
import { getStructureFactoryAndWriter } from "../../testHelpers";

describe("ClassDeclarationStructurePrinter", () => {
  interface Options {
    formatCodeSettings?: FormatCodeSettings;
    isAmbient?: boolean;
  }

  function doTest(structure: OptionalKind<ClassDeclarationStructure>, expectedOutput: string, options: Options = {}) {
    const { writer, factory } = getStructureFactoryAndWriter(options.formatCodeSettings);
    factory.forClassDeclaration({ isAmbient: options.isAmbient || false }).printText(writer, structure);
    expect(writer.toString()).to.equal(expectedOutput);
  }

  // todo: more tests

  describe(nameof<ClassDeclarationStructurePrinter>("printText"), () => {
    describe("member order", () => {
      it("should write the members in the correct order", () => {
        const structure: OptionalKind<ClassDeclarationStructure> = {
          name: "C",
          indexSignatures: [{
            keyName: "key",
            keyType: "string",
            returnType: "any",
          }, {
            isStatic: true,
            isReadonly: true,
            keyName: "key2",
            keyType: "number",
            returnType: "string",
          }],
          properties: [{
            name: "pNoKeyword",
          }, {
            scope: Scope.Public,
            name: "pPublic",
          }, {
            scope: Scope.Private,
            name: "pPrivate",
          }, {
            scope: Scope.Protected,
            name: "pProtected",
          }],
          ctors: [{}],
          staticBlocks: [{
            statements: ["test;"],
          }],
          methods: [{
            scope: Scope.Private,
            name: "m1",
          }, {
            scope: Scope.Protected,
            name: "m2",
          }, {
            scope: Scope.Public,
            name: "m3",
          }],
          getAccessors: [{ name: "g" }],
          setAccessors: [{ name: "s" }],
        };

        doTest(
          structure,
          `class C {
    [key: string]: any;
    static readonly [key2: number]: string;
    pNoKeyword;
    public pPublic;
    private pPrivate;
    protected pProtected;

    static {
        test;
    }

    constructor() {
    }

    get g() {
    }

    set s() {
    }

    private m1() {
    }

    protected m2() {
    }

    public m3() {
    }
}`,
        );
      });

      it("should write index signatures with blank line before methods when no properties exist", () => {
        doTest(
          {
            name: "C",
            indexSignatures: [{ returnType: "any" }],
            methods: [{ name: "m" }],
          },
          `class C {\n    [key: string]: any;\n\n    m() {\n    }\n}`,
        );
      });

      it("should write index signatures with newline before methods in ambient class", () => {
        doTest(
          {
            name: "C",
            hasDeclareKeyword: true,
            indexSignatures: [{ returnType: "any" }],
            methods: [{ name: "m" }],
          },
          `declare class C {\n    [key: string]: any;\n    m();\n}`,
        );
      });
    });

    describe("implements", () => {
      it("should write implements", () => {
        doTest(
          { name: "C", implements: ["Base1", writer => writer.write("Base2")] },
          `class C implements Base1, Base2 {\n}`,
        );
      });

      it("should write with a writer with queued child indentation", () => {
        doTest(
          { name: "C", implements: writer => writer.writeLine("Base1,").write("Base2") },
          `class C implements Base1,\n    Base2 {\n}`,
        );
      });

      it("should not write if empty", () => {
        doTest(
          { name: "C", implements: _ => {} },
          `class C {\n}`,
        );
      });
    });

    describe("extends", () => {
      it("should write with string", () => {
        doTest(
          { name: "C", extends: "Base" },
          `class C extends Base {\n}`,
        );
      });

      it("should write with writer and queued child indentation", () => {
        doTest(
          { name: "C", extends: writer => writer.writeLine("string |").write("number") },
          `class C extends string |\n    number {\n}`,
        );
      });

      it("should not write if empty", () => {
        doTest(
          { name: "C", extends: _ => {} },
          `class C {\n}`,
        );
      });
    });

    describe("property name quoting", () => {
      it("should quote invalid member names while preserving computed names, private identifiers, keywords, numeric literals, and quoted names", () => {
        doTest(
          {
            name: "C",
            properties: [
              { name: "p-1", type: "string" },
              { name: "#secret", initializer: "1" },
              { name: "#invalid-private", type: "number" },
              { name: "[Symbol.toStringTag]", initializer: "'C'" },
              { name: "default", type: "boolean" },
              { name: "0", type: "string" },
              { name: "'already-quoted'", type: "string" },
            ],
            getAccessors: [
              { name: "g-1" },
              { name: "#val" },
              { name: "[key]" },
            ],
            setAccessors: [
              { name: "s-1" },
              { name: "#val" },
              { name: "[key]" },
            ],
            methods: [
              { name: "m-1" },
              { name: "#compute" },
              { name: "[Symbol.iterator]", isGenerator: true },
              { name: "delete" },
            ],
          },
          `class C {
    "p-1": string;
    #secret = 1;
    "#invalid-private": number;
    [Symbol.toStringTag] = 'C';
    default: boolean;
    0: string;
    'already-quoted': string;

    get "g-1"() {
    }

    get #val() {
    }

    set #val() {
    }

    get [key]() {
    }

    set [key]() {
    }

    set "s-1"() {
    }

    "m-1"() {
    }

    #compute() {
    }

    *[Symbol.iterator]() {
    }

    delete() {
    }
}`,
        );
      });
    });
  });
});
