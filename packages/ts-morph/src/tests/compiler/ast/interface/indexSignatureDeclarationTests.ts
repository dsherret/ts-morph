import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ClassDeclaration, ClassExpression, IndexSignatureDeclaration, InterfaceDeclaration } from "../../../../compiler";
import { IndexSignatureDeclarationStructure, StructureKind } from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { MakeRequired } from "../../../../typings";
import { fillStructures, getInfoFromText, getInfoFromTextWithDescendant, OptionalKindAndTrivia, OptionalTrivia } from "../../testHelpers";

describe("IndexSignatureDeclaration", () => {
  function getFirstIndexSignatureWithInfo(code: string) {
    const opts = getInfoFromText<InterfaceDeclaration>(code);
    return { ...opts, firstIndexSignature: opts.firstChild.getIndexSignatures()[0] };
  }

  describe(nameof<IndexSignatureDeclaration>("getKeyName"), () => {
    function doTest(code: string, expectedName: string) {
      const { firstIndexSignature } = getFirstIndexSignatureWithInfo(code);
      expect(firstIndexSignature.getKeyName()).to.equal(expectedName);
    }

    it("should get the key name", () => {
      doTest("interface Identifier { [keyName: string]: number; }", "keyName");
    });
  });

  describe(nameof<IndexSignatureDeclaration>("getKeyNameNode"), () => {
    function doTest(code: string, expectedName: string) {
      const { firstIndexSignature, sourceFile } = getFirstIndexSignatureWithInfo(code);
      expect(firstIndexSignature.getKeyNameNode().getText()).to.equal(expectedName);
    }

    it("should get the key name node", () => {
      doTest("interface Identifier { [keyName: string]: number; }", "keyName");
    });
  });

  describe(nameof<IndexSignatureDeclaration>("setKeyName"), () => {
    function doTest(code: string, name: string, expectedCode: string) {
      const { firstIndexSignature, sourceFile } = getFirstIndexSignatureWithInfo(code);
      firstIndexSignature.setKeyName(name);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should set the key name", () => {
      doTest("interface Identifier { [keyName: string]: number; }", "newKeyName", "interface Identifier { [newKeyName: string]: number; }");
    });

    function doThrowTest(name: string) {
      const { firstIndexSignature, sourceFile } = getFirstIndexSignatureWithInfo("interface Identifier { [keyName: string]: number; }");
      expect(() => firstIndexSignature.setKeyName(name)).to.throw(errors.ArgumentNullOrWhitespaceError);
    }

    it("should throw when specifying an empty string", () => {
      doThrowTest("");
    });
  });

  describe(nameof<IndexSignatureDeclaration>("getKeyType"), () => {
    function doTest(code: string, expected: string) {
      const { firstIndexSignature } = getFirstIndexSignatureWithInfo(code);
      expect(firstIndexSignature.getKeyType().getText()).to.equal(expected);
    }

    it("should get", () => {
      doTest("interface Identifier { [keyName: string]: number; }", "string");
    });
  });

  describe(nameof<IndexSignatureDeclaration>("getKeyTypeNode"), () => {
    function doTest(code: string, expectedName: string) {
      const { firstIndexSignature } = getFirstIndexSignatureWithInfo(code);
      expect(firstIndexSignature.getKeyTypeNode().getText()).to.equal(expectedName);
    }

    it("should get", () => {
      doTest("interface Identifier { [keyName: string]: number; }", "string");
    });
  });

  describe(nameof<IndexSignatureDeclaration>("setKeyType"), () => {
    function doTest(code: string, name: string, expectedCode: string) {
      const { firstIndexSignature, sourceFile } = getFirstIndexSignatureWithInfo(code);
      firstIndexSignature.setKeyType(name);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should set", () => {
      doTest("interface Identifier { [keyName: string]: number; }", "number", "interface Identifier { [keyName: number]: number; }");
    });

    function doThrowTest(name: string) {
      const { firstIndexSignature } = getFirstIndexSignatureWithInfo("interface Identifier { [keyName: string]: number; }");
      expect(() => firstIndexSignature.setKeyType(name)).to.throw(errors.ArgumentNullOrWhitespaceError);
    }

    it("should throw when specifying an empty string", () => {
      doThrowTest("");
    });
  });

  describe(nameof<IndexSignatureDeclaration>("getReturnType"), () => {
    function doTest(code: string, expected: string) {
      const { firstIndexSignature, sourceFile } = getFirstIndexSignatureWithInfo(code);
      expect(firstIndexSignature.getReturnType().getText()).to.equal(expected);
    }

    it("should get when it exists", () => {
      doTest("interface Identifier { [keyName: string]: number; }", "number");
    });

    it("should get when it doesn't exist", () => {
      doTest("interface Identifier { [keyName: string]; }", "any");
    });
  });

  describe(nameof<IndexSignatureDeclaration>("getReturnTypeNode"), () => {
    function doTest(code: string, expectedName: string | undefined) {
      const { firstIndexSignature } = getFirstIndexSignatureWithInfo(code);
      const returnTypeNode = firstIndexSignature.getReturnTypeNode();
      expect(returnTypeNode?.getText()).to.equal(expectedName);
    }

    it("should get when exists", () => {
      doTest("interface Identifier { [keyName: string]: number; }", "number");
    });

    it("should be undefined when not exists", () => {
      doTest("interface Identifier { [keyName: string]; }", undefined);
    });
  });

  describe(nameof<IndexSignatureDeclaration>("setReturnType"), () => {
    function doTest(code: string, textOrWriterFunction: string | WriterFunction, expectedCode: string) {
      const { firstIndexSignature, sourceFile } = getFirstIndexSignatureWithInfo(code);
      firstIndexSignature.setReturnType(textOrWriterFunction);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should set with a string", () => {
      doTest("interface Identifier { [keyName: string]: number; }", "Date", "interface Identifier { [keyName: string]: Date; }");
    });

    it("should set with a writer function", () => {
      doTest("interface Identifier { [keyName: string]: number; }", writer => writer.write("Date"), "interface Identifier { [keyName: string]: Date; }");
    });

    it("should set when it doesn't exist", () => {
      doTest("interface Identifier { [keyName: string]; }", "Date", "interface Identifier { [keyName: string]: Date; }");
    });

    it("should remove when specifying an empty string", () => {
      doTest("interface Identifier { [keyName: string]: number; }", "", "interface Identifier { [keyName: string]; }");
    });
  });

  describe(nameof<IndexSignatureDeclaration>("setIsReadonly"), () => {
    function doTest(code: string, value: boolean, expectedCode: string) {
      const { firstIndexSignature, sourceFile } = getFirstIndexSignatureWithInfo(code);
      firstIndexSignature.setIsReadonly(value);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should set as readonly", () => {
      doTest("interface Identifier { [keyName: string]: number; }", true, "interface Identifier { readonly [keyName: string]: number; }");
    });

    it("should set as not readonly", () => {
      doTest("interface Identifier { readonly [keyName: string]: number; }", false, "interface Identifier { [keyName: string]: number; }");
    });
  });

  describe(nameof<IndexSignatureDeclaration>("setIsStatic"), () => {
    function doTest(code: string, value: boolean, expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(code);
      const firstIndexSignature = firstChild.getIndexSignatures()[0];
      firstIndexSignature.setIsStatic(value);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should set as static", () => {
      doTest("class Identifier { [keyName: string]: number; }", true, "class Identifier { static [keyName: string]: number; }");
    });

    it("should insert static before readonly", () => {
      doTest("class Identifier { readonly [keyName: string]: number; }", true, "class Identifier { static readonly [keyName: string]: number; }");
    });

    it("should set as not static", () => {
      doTest("class Identifier { static readonly [keyName: string]: number; }", false, "class Identifier { readonly [keyName: string]: number; }");
    });

    it("should insert readonly after static", () => {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>("class Identifier { static [keyName: string]: number; }");
      firstChild.getIndexSignatures()[0].setIsReadonly(true);
      expect(sourceFile.getFullText()).to.equal("class Identifier { static readonly [keyName: string]: number; }");
    });
  });

  describe(nameof<IndexSignatureDeclaration>("setOrder"), () => {
    it("should change order in a class declaration", () => {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(
        "class Identifier {\n    prop: string;\n\n    method() {}\n\n    [key: string]: any;\n}",
      );
      firstChild.getIndexSignatures()[0].setOrder(0);
      expect(sourceFile.getFullText()).to.equal("class Identifier {\n    [key: string]: any;\n    prop: string;\n\n    method() {}\n}");
    });

    it("should change order in a class expression", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ClassExpression>(
        "const C = class {\n    method() {}\n\n    [key: string]: any;\n};",
        SyntaxKind.ClassExpression,
      );
      descendant.getIndexSignatures()[0].setOrder(0);
      expect(sourceFile.getFullText()).to.equal("const C = class {\n    [key: string]: any;\n\n    method() {}\n};");
    });
  });

  describe(nameof<IndexSignatureDeclaration>("remove"), () => {
    function doTest(code: string, indexToRemove: number, expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<InterfaceDeclaration>(code);
      firstChild.getIndexSignatures()[indexToRemove].remove();
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should remove when it's the only member", () => {
      doTest("interface Identifier {\n    [key: string]: string;\n}", 0, "interface Identifier {\n}");
    });

    it("should remove when it's the first member", () => {
      doTest(
        "interface Identifier {\n    [key: string]: string;\n    prop: string;\n    [key: string]: string;\n}",
        0,
        "interface Identifier {\n    prop: string;\n    [key: string]: string;\n}",
      );
    });

    it("should remove when it's the middle member", () => {
      doTest(
        "interface Identifier {\n    [key: string]: string;\n    [key2: number]: number;\n    [key3: number]: Date;\n}",
        1,
        "interface Identifier {\n    [key: string]: string;\n    [key3: number]: Date;\n}",
      );
    });

    it("should remove when it's the last member", () => {
      doTest("interface Identifier {\n    [key: string]: string;\n    [key2: number]: number;\n}", 1, "interface Identifier {\n    [key: string]: string;\n}");
    });

    it("should only remove the new signature specified", () => {
      doTest(
        "interface Identifier {\n    [key: string]: string;\n    [key2: number]: string;\n    [key3: number]: Date;\n}",
        1,
        "interface Identifier {\n    [key: string]: string;\n    [key3: number]: Date;\n}",
      );
    });

    function doClassTest(code: string, indexToRemove: number, expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(code);
      firstChild.getIndexSignatures()[indexToRemove].remove();
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should remove when it's the only member in a class", () => {
      doClassTest("class Identifier {\n    [key: string]: string;\n}", 0, "class Identifier {\n}");
    });

    it("should remove when it's between properties in a class", () => {
      doClassTest(
        "class Identifier {\n    prop1: string;\n    [key: string]: string;\n    prop2: number;\n}",
        0,
        "class Identifier {\n    prop1: string;\n    prop2: number;\n}",
      );
    });

    it("should preserve blank line when removing between methods in a class", () => {
      doClassTest(
        "class Identifier {\n    method1() {}\n\n    [key: string]: string;\n\n    method2() {}\n}",
        0,
        "class Identifier {\n    method1() {}\n\n    method2() {}\n}",
      );
    });

    it("should remove in a class expression", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ClassExpression>(
        "const C = class {\n    method1() {}\n\n    [key: string]: string;\n\n    method2() {}\n};",
        SyntaxKind.ClassExpression,
      );
      descendant.getIndexSignatures()[0].remove();
      expect(sourceFile.getFullText()).to.equal("const C = class {\n    method1() {}\n\n    method2() {}\n};");
    });
  });

  describe(nameof<IndexSignatureDeclaration>("set"), () => {
    function doTest(code: string, structure: Partial<IndexSignatureDeclarationStructure>, expectedCode: string) {
      const { firstIndexSignature, sourceFile } = getFirstIndexSignatureWithInfo(code);
      firstIndexSignature.set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should not change when nothing is set", () => {
      doTest("interface Identifier { [key: string]: number; }", {}, "interface Identifier { [key: string]: number; }");
    });

    it("should change when setting", () => {
      const allProps: OptionalKindAndTrivia<MakeRequired<IndexSignatureDeclarationStructure>> = {
        docs: [{ description: "Desc" }],
        keyName: "newKeyName",
        keyType: "number",
        returnType: "Date",
        isReadonly: true,
        isStatic: false,
      };
      doTest(
        "interface Identifier {\n    [key: string]: SomeReference;\n}",
        allProps,
        "interface Identifier {\n    /** Desc */\n    readonly [newKeyName: number]: Date;\n}",
      );
    });

    it("should change when setting on a class index signature including static", () => {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>("class Identifier {\n    [key: string]: SomeReference;\n}");
      const allProps: OptionalKindAndTrivia<MakeRequired<IndexSignatureDeclarationStructure>> = {
        docs: [{ description: "Desc" }],
        keyName: "newKeyName",
        keyType: "number",
        returnType: "Date",
        isReadonly: true,
        isStatic: true,
      };
      firstChild.getIndexSignatures()[0].set(allProps);
      expect(sourceFile.getFullText()).to.equal("class Identifier {\n    /** Desc */\n    static readonly [newKeyName: number]: Date;\n}");
    });

    it("should change the return type when using a writer", () => {
      doTest(
        "interface Identifier { [key: string]: number; }",
        { returnType: writer => writer.write("string") },
        "interface Identifier { [key: string]: string; }",
      );
    });
  });

  describe(nameof<IndexSignatureDeclaration>("getStructure"), () => {
    function doTest(code: string, expectedStructure: OptionalTrivia<MakeRequired<IndexSignatureDeclarationStructure>>) {
      const { firstIndexSignature } = getFirstIndexSignatureWithInfo(code);
      const structure = firstIndexSignature.getStructure();
      expect(structure).to.deep.equal(fillStructures.indexSignature(expectedStructure));
    }

    it("should get when not has anything", () => {
      // use type aliases to make sure the node text and not the type text is returned
      doTest("interface Identifier { [key: OtherType]: MyType; } type OtherType = number; type MyType = string;", {
        kind: StructureKind.IndexSignature,
        isReadonly: false,
        isStatic: false,
        keyName: "key",
        keyType: "OtherType",
        docs: [],
        returnType: "MyType",
      });
    });

    it("should get when doesn't have return type", () => {
      doTest("interface Identifier { [key: string]; }", {
        kind: StructureKind.IndexSignature,
        isReadonly: false,
        isStatic: false,
        keyName: "key",
        keyType: "string",
        docs: [],
        returnType: undefined,
      });
    });

    it("should get when has everything", () => {
      const code = `
interface Identifier {
    /** Test */
    readonly [key: string]: number;
}`;
      doTest(code, {
        kind: StructureKind.IndexSignature,
        isReadonly: true,
        isStatic: false,
        keyName: "key",
        keyType: "string",
        docs: [{ description: "Test" }],
        returnType: "number",
      });
    });

    it("should get when static in a class", () => {
      const code = `
class Identifier {
    /** Test */
    static readonly [key: string]: number;
}`;
      const { firstChild } = getInfoFromText<ClassDeclaration>(code);
      const structure = firstChild.getIndexSignatures()[0].getStructure();
      expect(structure).to.deep.equal(fillStructures.indexSignature({
        kind: StructureKind.IndexSignature,
        isReadonly: true,
        isStatic: true,
        keyName: "key",
        keyType: "string",
        docs: [{ description: "Test" }],
        returnType: "number",
      }));
    });
  });
});
