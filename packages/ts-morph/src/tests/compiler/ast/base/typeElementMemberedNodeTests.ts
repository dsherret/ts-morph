import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import {
  CallSignatureDeclaration,
  CommentTypeElement,
  ConstructSignatureDeclaration,
  GetAccessorDeclaration,
  IndexSignatureDeclaration,
  InterfaceDeclaration,
  MethodSignature,
  Node,
  PropertySignature,
  SetAccessorDeclaration,
  TypeElementMemberedNode,
  TypeLiteralNode,
} from "../../../../compiler";
import {
  CallSignatureDeclarationStructure,
  ConstructSignatureDeclarationStructure,
  GetAccessorDeclarationStructure,
  IndexSignatureDeclarationStructure,
  MethodSignatureStructure,
  PropertySignatureStructure,
  SetAccessorDeclarationStructure,
  StructureKind,
  TypeElementMemberedNodeStructure,
  TypeElementMemberStructures,
} from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { MakeRequired } from "../../../../typings";
import { getInfoFromText, getInfoFromTextWithDescendant, OptionalKindAndTrivia } from "../../testHelpers";

describe("TypeElementMemberedNode", () => {
  describe(nameof<TypeElementMemberedNode>("addMember"), () => {
    function doTest(startCode: string, member: string | WriterFunction | TypeElementMemberStructures, expectedCode: string) {
      const { sourceFile, firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addMember(member);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(Node);
    }

    it("should add a member", () => {
      const expectedText = "interface i {\n    // test\n    p1;\n    p2;\n    p3;\n}";
      doTest("interface i {\n    // test\n    p1;\n    p2;\n}", {
        kind: StructureKind.PropertySignature,
        name: "p3",
      }, expectedText);
    });
  });

  describe(nameof<TypeElementMemberedNode>("addMembers"), () => {
    type MembersType = string | WriterFunction | (string | WriterFunction | TypeElementMemberStructures)[];
    function doTest(startCode: string, members: MembersType, expectedCode: string, expectedResultCount: number) {
      const { sourceFile, firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addMembers(members);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
      expect(result.length).to.equal(expectedResultCount);
    }

    it("should add members", () => {
      const expectedText = "interface i {\n    // test\n    p1;\n    p2;\n    p3;\n    m4();\n}";
      doTest(
        "interface i {\n    // test\n    p1;\n    p2;\n}",
        [{
          kind: StructureKind.PropertySignature,
          name: "p3",
        }, {
          kind: StructureKind.MethodSignature,
          name: "m4",
        }],
        expectedText,
        2,
      );
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertMember"), () => {
    function doTest(startCode: string, insertIndex: number, member: string | WriterFunction | TypeElementMemberStructures, expectedCode: string) {
      const { sourceFile, firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertMember(insertIndex, member);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(Node);
    }

    it("should insert at the specified index", () => {
      const expectedText = "interface i {\n    p1;\n    p2;\n    p3;\n}";
      doTest("interface i {\n    p1;\n    p3;\n}", 1, {
        kind: StructureKind.PropertySignature,
        name: "p2",
      }, expectedText);
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertMembers"), () => {
    type MembersType = string | WriterFunction | (string | WriterFunction | TypeElementMemberStructures)[];
    function doTest(startCode: string, insertIndex: number, members: MembersType, expectedCode: string, expectedResultCount: number) {
      const { sourceFile, firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertMembers(insertIndex, members);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
      expect(result.length).to.equal(expectedResultCount);
    }

    it("should accept providing a string", () => {
      doTest("interface i {\n}", 0, "// test", "interface i {\n    // test\n}", 1);
    });

    it("should accept providing a writer function", () => {
      doTest("interface i {\n}", 0, writer => writer.write("// test"), "interface i {\n    // test\n}", 1);
    });

    it("should insert all the different kinds of members", () => {
      const expectedText = `interface i {\n    new();\n    p1;\n    m1();\n    [key: string];\n    (): void;\n    // testing\n}`;
      doTest(
        "interface i {\n}",
        0,
        [{
          kind: StructureKind.ConstructSignature,
        }, {
          kind: StructureKind.PropertySignature,
          name: "p1",
        }, {
          kind: StructureKind.MethodSignature,
          name: "m1",
        }, {
          kind: StructureKind.IndexSignature,
        }, {
          kind: StructureKind.CallSignature,
        }, "// testing"],
        expectedText,
        6,
      );
    });

    it("should insert between members", () => {
      const expectedText = "interface i {\n    p1;\n    p2;\n    p3;\n}";
      doTest(
        "interface i {\n    p1;\n    p3;\n}",
        1,
        [{
          kind: StructureKind.PropertySignature,
          name: "p2",
        }],
        expectedText,
        1,
      );
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertConstructSignatures"), () => {
    function doTest(
      startCode: string,
      insertIndex: number,
      structures: OptionalKindAndTrivia<ConstructSignatureDeclarationStructure>[],
      expectedCode: string,
    ) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertConstructSignatures(insertIndex, structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should insert when none exists", () => {
      doTest("interface i {\n}", 0, [{}], "interface i {\n    new();\n}");
    });

    it("should insert multiple into other", () => {
      doTest(
        "interface i {\n    method1();\n    method2();\n}",
        1,
        [{ returnType: "string" }, {}],
        "interface i {\n    method1();\n    new(): string;\n    new();\n    method2();\n}",
      );
    });

    it("should insert when the structure has everything", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<ConstructSignatureDeclarationStructure>> = {
        docs: [{ description: "Test" }],
        parameters: [{ name: "param" }],
        returnType: "T",
        typeParameters: [{ name: "T" }],
      };
      doTest("interface i {\n}", 0, [structure], "interface i {\n    /** Test */\n    new<T>(param): T;\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertConstructSignature"), () => {
    function doTest(
      startCode: string,
      insertIndex: number,
      structure: OptionalKindAndTrivia<ConstructSignatureDeclarationStructure>,
      expectedCode: string,
    ) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertConstructSignature(insertIndex, structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(ConstructSignatureDeclaration);
    }

    it("should insert at index", () => {
      doTest("interface i {\n    method1();\n    method2();\n}", 1, {}, "interface i {\n    method1();\n    new();\n    method2();\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("addConstructSignatures"), () => {
    function doTest(startCode: string, structures: OptionalKindAndTrivia<ConstructSignatureDeclarationStructure>[], expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addConstructSignatures(structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should add multiple at end", () => {
      doTest("interface i {\n    method1();\n}", [{}, {}], "interface i {\n    method1();\n    new();\n    new();\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("addConstructSignature"), () => {
    function doTest(startCode: string, structure: OptionalKindAndTrivia<ConstructSignatureDeclarationStructure>, expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addConstructSignature(structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(ConstructSignatureDeclaration);
    }

    it("should add at end", () => {
      doTest("interface i {\n    method1();\n}", {}, "interface i {\n    method1();\n    new();\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("getConstructSignatures"), () => {
    describe("none", () => {
      it("should not have any", () => {
        const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier {\n}\n");
        expect(firstChild.getConstructSignatures().length).to.equal(0);
      });
    });

    describe("has construct signatures", () => {
      const text = "interface Identifier {\n    prop: string;\n    new(): string;\n    method1():void;\n    method2():string;\n}\n";
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(text);

      it("should get the right number of construct signatures", () => {
        expect(firstChild.getConstructSignatures().length).to.equal(1);
      });

      it("should get a construct signature of the right instance of", () => {
        expect(firstChild.getConstructSignatures()[0]).to.be.instanceOf(ConstructSignatureDeclaration);
      });
    });
  });

  describe(nameof<TypeElementMemberedNode>("getConstructSignature"), () => {
    const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier { new(): string; new(str: string): string; }");

    it("should get the first that matches", () => {
      expect(firstChild.getConstructSignature(c => c.getParameters().length > 0)).to.equal(firstChild.getConstructSignatures()[1]);
    });

    it("should return undefined when none match", () => {
      expect(firstChild.getConstructSignature(c => c.getParameters().length > 5)).to.be.undefined;
    });
  });

  describe(nameof<TypeElementMemberedNode>("getConstructSignatureOrThrow"), () => {
    const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier { new(): string; new(str: string): string; }");

    it("should get the first that matches", () => {
      expect(firstChild.getConstructSignatureOrThrow(c => c.getParameters().length > 0)).to.equal(firstChild.getConstructSignatures()[1]);
    });

    it("should throw when none match", () => {
      expect(() => firstChild.getConstructSignatureOrThrow(c => c.getParameters().length > 5)).to.throw();
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertIndexSignatures"), () => {
    function doTest(
      startCode: string,
      insertIndex: number,
      structures: OptionalKindAndTrivia<IndexSignatureDeclarationStructure>[],
      expectedCode: string,
    ) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertIndexSignatures(insertIndex, structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should insert when none exists", () => {
      doTest("interface i {\n}", 0, [{}, { returnType: "number" }], "interface i {\n    [key: string];\n    [key: string]: number;\n}");
    });

    it("should insert multiple into other", () => {
      doTest("interface i {\n    method1();\n    method2();\n}", 1, [{ returnType: "number" }, {
        keyName: "key2",
        keyType: "number",
        returnType: writer => writer.write("Date"),
      }], "interface i {\n    method1();\n    [key: string]: number;\n    [key2: number]: Date;\n    method2();\n}");
    });

    it("should insert when the structure has everything", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<IndexSignatureDeclarationStructure>> = {
        docs: [{ description: "Test" }],
        returnType: "string",
        isReadonly: true,
        isStatic: false,
        keyName: "keyName",
        keyType: "number",
      };
      doTest("interface i {\n}", 0, [structure], "interface i {\n    /** Test */\n    readonly [keyName: number]: string;\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertIndexSignature"), () => {
    function doTest(startCode: string, insertIndex: number, structure: OptionalKindAndTrivia<IndexSignatureDeclarationStructure>, expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertIndexSignature(insertIndex, structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(IndexSignatureDeclaration);
    }

    it("should insert at index", () => {
      doTest(
        "interface i {\n    method1();\n    method2();\n}",
        1,
        { returnType: "Date" },
        "interface i {\n    method1();\n    [key: string]: Date;\n    method2();\n}",
      );
    });
  });

  describe(nameof<TypeElementMemberedNode>("addIndexSignatures"), () => {
    function doTest(startCode: string, structures: OptionalKindAndTrivia<IndexSignatureDeclarationStructure>[], expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addIndexSignatures(structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should add multiple at end", () => {
      doTest(
        "interface i {\n    method1();\n}",
        [{ returnType: "string" }, { returnType: "Date" }],
        "interface i {\n    method1();\n    [key: string]: string;\n    [key: string]: Date;\n}",
      );
    });
  });

  describe(nameof<TypeElementMemberedNode>("addIndexSignature"), () => {
    function doTest(startCode: string, structure: OptionalKindAndTrivia<IndexSignatureDeclarationStructure>, expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addIndexSignature(structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(IndexSignatureDeclaration);
    }

    it("should add at end", () => {
      doTest("interface i {\n    method1();\n}", { returnType: "string" }, "interface i {\n    method1();\n    [key: string]: string;\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("getIndexSignatures"), () => {
    describe("none", () => {
      it("should not have any", () => {
        const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier {\n}\n");
        expect(firstChild.getIndexSignatures().length).to.equal(0);
      });
    });

    describe("has index signatures", () => {
      const text = "interface Identifier {\n    prop: string;\n    [key: string]: string;\n    method1():void;\n    method2():string;\n}\n";
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(text);

      it("should get the right number of index signatures", () => {
        expect(firstChild.getIndexSignatures().length).to.equal(1);
      });

      it("should get a construct signature of the right instance of", () => {
        expect(firstChild.getIndexSignatures()[0]).to.be.instanceOf(IndexSignatureDeclaration);
      });
    });
  });

  describe(nameof<TypeElementMemberedNode>("getIndexSignature"), () => {
    const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier { [key: string]: string; [key2: string]: Date; }");

    it("should get the first that matches", () => {
      expect(firstChild.getIndexSignature(c => c.getKeyName() === "key2")).to.equal(firstChild.getIndexSignatures()[1]);
    });

    it("should return undefined when none match", () => {
      expect(firstChild.getIndexSignature(c => c.getKeyName() === "other")).to.be.undefined;
    });
  });

  describe(nameof<TypeElementMemberedNode>("getIndexSignatureOrThrow"), () => {
    const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier { [key: string]: string; [key2: string]: Date; }");

    it("should get the first that matches", () => {
      expect(firstChild.getIndexSignatureOrThrow(c => c.getKeyName() === "key2")).to.equal(firstChild.getIndexSignatures()[1]);
    });

    it("should throw when none match", () => {
      expect(() => firstChild.getIndexSignatureOrThrow(c => c.getKeyName() === "other")).to.throw();
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertCallSignatures"), () => {
    function doTest(startCode: string, insertIndex: number, structures: OptionalKindAndTrivia<CallSignatureDeclarationStructure>[], expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertCallSignatures(insertIndex, structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should insert when none exists", () => {
      doTest("interface i {\n}", 0, [{}], "interface i {\n    (): void;\n}");
    });

    it("should insert multiple into other", () => {
      doTest(
        "interface i {\n    method1();\n    method2();\n}",
        1,
        [{ returnType: "string" }, {}],
        "interface i {\n    method1();\n    (): string;\n    (): void;\n    method2();\n}",
      );
    });

    it("should insert when the structure has everything", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<CallSignatureDeclarationStructure>> = {
        docs: [{ description: "Test" }],
        parameters: [{ name: "param" }],
        returnType: "T",
        typeParameters: [{ name: "T" }],
      };
      doTest("interface i {\n}", 0, [structure], "interface i {\n    /** Test */\n    <T>(param): T;\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertCallSignature"), () => {
    function doTest(startCode: string, insertIndex: number, structure: OptionalKindAndTrivia<CallSignatureDeclarationStructure>, expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertCallSignature(insertIndex, structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(CallSignatureDeclaration);
    }

    it("should insert at index", () => {
      doTest("interface i {\n    method1();\n    method2();\n}", 1, {}, "interface i {\n    method1();\n    (): void;\n    method2();\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("addCallSignatures"), () => {
    function doTest(startCode: string, structures: OptionalKindAndTrivia<CallSignatureDeclarationStructure>[], expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addCallSignatures(structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should add multiple at end", () => {
      doTest("interface i {\n    method1();\n}", [{}, {}], "interface i {\n    method1();\n    (): void;\n    (): void;\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("addCallSignature"), () => {
    function doTest(startCode: string, structure: OptionalKindAndTrivia<CallSignatureDeclarationStructure>, expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addCallSignature(structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(CallSignatureDeclaration);
    }

    it("should add at end", () => {
      doTest("interface i {\n    method1();\n}", {}, "interface i {\n    method1();\n    (): void;\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("getCallSignatures"), () => {
    describe("none", () => {
      it("should not have any", () => {
        const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier {\n}\n");
        expect(firstChild.getCallSignatures().length).to.equal(0);
      });
    });

    describe("has call signatures", () => {
      const code = "interface Identifier {\n    prop: string;\n    new(): string;\n    (): number;\n    method1():void;\n    method2():string;\n}\n";
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(code);

      it("should get the right number of call signatures", () => {
        expect(firstChild.getCallSignatures().length).to.equal(1);
      });

      it("should get a call signature of the right instance of", () => {
        expect(firstChild.getCallSignatures()[0]).to.be.instanceOf(CallSignatureDeclaration);
      });
    });
  });

  describe(nameof<TypeElementMemberedNode>("getCallSignature"), () => {
    const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier { (): string; (str: string): string; }");

    it("should get the first that matches", () => {
      expect(firstChild.getCallSignature(c => c.getParameters().length > 0)).to.equal(firstChild.getCallSignatures()[1]);
    });

    it("should return undefined when none match", () => {
      expect(firstChild.getCallSignature(c => c.getParameters().length > 5)).to.be.undefined;
    });
  });

  describe(nameof<TypeElementMemberedNode>("getCallSignatureOrThrow"), () => {
    const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier { (): string; (str: string): string; }");

    it("should get the first that matches", () => {
      expect(firstChild.getCallSignatureOrThrow(c => c.getParameters().length > 0)).to.equal(firstChild.getCallSignatures()[1]);
    });

    it("should throw when none match", () => {
      expect(() => firstChild.getCallSignatureOrThrow(c => c.getParameters().length > 5)).to.throw();
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertMethods"), () => {
    function doTest(startCode: string, insertIndex: number, structures: OptionalKindAndTrivia<MethodSignatureStructure>[], expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertMethods(insertIndex, structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should insert when none exists", () => {
      doTest("interface i {\n}", 0, [{ name: "method" }], "interface i {\n    method();\n}");
    });

    it("should insert multiple into other methods", () => {
      doTest(
        "interface i {\n    method1();\n    method4();\n}",
        1,
        [{ name: "method2", hasQuestionToken: true, returnType: "string" }, { name: "method3" }],
        "interface i {\n    method1();\n    method2?(): string;\n    method3();\n    method4();\n}",
      );
    });

    it("should insert all the method's properties when specified", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<MethodSignatureStructure>> = {
        docs: [{ description: "Test" }],
        name: "method",
        hasQuestionToken: true,
        returnType: "number",
        parameters: [{ name: "param" }],
        typeParameters: [{ name: "T" }],
      };
      doTest("interface i {\n}", 0, [structure], "interface i {\n    /** Test */\n    method?<T>(param): number;\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertMethod"), () => {
    function doTest(startCode: string, insertIndex: number, structure: OptionalKindAndTrivia<MethodSignatureStructure>, expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertMethod(insertIndex, structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(MethodSignature);
    }

    it("should insert at index", () => {
      doTest("interface i {\n    method1();\n    method3();\n}", 1, { name: "method2" }, "interface i {\n    method1();\n    method2();\n    method3();\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("addMethods"), () => {
    function doTest(startCode: string, structures: OptionalKindAndTrivia<MethodSignatureStructure>[], expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addMethods(structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should add multiple at end", () => {
      doTest(
        "interface i {\n    method1();\n}",
        [{ name: "method2" }, { name: "method3" }],
        "interface i {\n    method1();\n    method2();\n    method3();\n}",
      );
    });
  });

  describe(nameof<TypeElementMemberedNode>("addMethod"), () => {
    function doTest(startCode: string, structure: OptionalKindAndTrivia<MethodSignatureStructure>, expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addMethod(structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(MethodSignature);
    }

    it("should add at end", () => {
      doTest("interface i {\n    method1();\n}", { name: "method2" }, "interface i {\n    method1();\n    method2();\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("getMethod"), () => {
    const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier { method1(); method2(); method3(); }");

    it("should get the first that matches by name", () => {
      expect(firstChild.getMethod("method2")!.getName()).to.equal("method2");
    });

    it("should return the first that matches by a find function", () => {
      expect(firstChild.getMethod(m => m.getName() === "method3")!.getName()).to.equal("method3");
    });

    it("should return undefined when none match", () => {
      expect(firstChild.getMethod(m => m.getParameters().length > 5)).to.be.undefined;
    });
  });

  describe(nameof<TypeElementMemberedNode>("getMethodOrThrow"), () => {
    const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier { method1(); method2(); method3(); }");

    it("should get the first that matches by name", () => {
      expect(firstChild.getMethodOrThrow("method2").getName()).to.equal("method2");
    });

    it("should return the first that matches by a find function", () => {
      expect(firstChild.getMethodOrThrow(m => m.getName() === "method3").getName()).to.equal("method3");
    });

    it("should throw when none match", () => {
      expect(() => firstChild.getMethodOrThrow(m => m.getParameters().length > 5)).to.throw();
    });
  });

  describe(nameof<TypeElementMemberedNode>("getMethods"), () => {
    describe("no methods", () => {
      it("should not have any methods", () => {
        const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier {\n}\n");
        expect(firstChild.getMethods().length).to.equal(0);
      });
    });

    describe("has methods", () => {
      const {
        firstChild,
      } = getInfoFromText<InterfaceDeclaration>("interface Identifier {\n    prop: string;\n    method1():void;\n    method2():string;\n}\n");

      it("should get the right number of methods", () => {
        expect(firstChild.getMethods().length).to.equal(2);
      });

      it("should get a method of the right instance of", () => {
        expect(firstChild.getMethods()[0]).to.be.instanceOf(MethodSignature);
      });
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertGetAccessors"), () => {
    function doTest(startCode: string, insertIndex: number, structures: OptionalKindAndTrivia<GetAccessorDeclarationStructure>[], expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertGetAccessors(insertIndex, structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should insert when none exists", () => {
      doTest("interface i {\n}", 0, [{ name: "getter" }], "interface i {\n    get getter();\n}");
    });

    it("should insert multiple into other methods", () => {
      doTest(
        "interface i {\n    method1();\n    method4();\n}",
        1,
        [{ name: "g2", returnType: "string" }, { name: "g3" }],
        "interface i {\n    method1();\n    get g2(): string;\n    get g3();\n    method4();\n}",
      );
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertGetAccessor"), () => {
    function doTest(startCode: string, insertIndex: number, structure: OptionalKindAndTrivia<GetAccessorDeclarationStructure>, expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertGetAccessor(insertIndex, structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(GetAccessorDeclaration);
    }

    it("should insert at index", () => {
      doTest("interface i {\n    method1();\n    method3();\n}", 1, { name: "g2" }, "interface i {\n    method1();\n    get g2();\n    method3();\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("addGetAccessors"), () => {
    function doTest(startCode: string, structures: OptionalKindAndTrivia<GetAccessorDeclarationStructure>[], expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addGetAccessors(structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should add multiple at end", () => {
      doTest(
        "interface i {\n    method1();\n}",
        [{ name: "g2" }, { name: "g3" }],
        "interface i {\n    method1();\n    get g2();\n    get g3();\n}",
      );
    });

    it("should add multiple beside set accessor", () => {
      doTest(
        "interface i {\n    set a1();\n    set a2();\n}",
        [{ name: "a1" }, { name: "a2" }],
        "interface i {\n    get a1();\n    set a1();\n    get a2();\n    set a2();\n}",
      );
    });
  });

  describe(nameof<TypeElementMemberedNode>("addGetAccessor"), () => {
    function doTest(startCode: string, structure: OptionalKindAndTrivia<GetAccessorDeclarationStructure>, expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addGetAccessor(structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(GetAccessorDeclaration);
    }

    it("should add at end", () => {
      doTest("interface i {\n    g1();\n}", { name: "g2", returnType: "string" }, "interface i {\n    g1();\n    get g2(): string;\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("getGetAccessor"), () => {
    const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier { get g1(); get g2(); get g3(); }");

    it("should get the first that matches by name", () => {
      expect(firstChild.getGetAccessor("g3")!.getName()).to.equal("g3");
    });

    it("should return the first that matches by a find function", () => {
      expect(firstChild.getGetAccessor(m => m.getName() === "g3")!.getName()).to.equal("g3");
    });

    it("should return undefined when none match", () => {
      expect(firstChild.getGetAccessor(m => m.getParameters().length > 5)).to.be.undefined;
    });
  });

  describe(nameof<TypeElementMemberedNode>("getGetAccessorOrThrow"), () => {
    const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier { get g1(); get g2(); get g3(); }");

    it("should get the first that matches by name", () => {
      expect(firstChild.getGetAccessorOrThrow("g2").getName()).to.equal("g2");
    });

    it("should return the first that matches by a find function", () => {
      expect(firstChild.getGetAccessorOrThrow(m => m.getName() === "g3").getName()).to.equal("g3");
    });

    it("should throw when none match", () => {
      expect(() => firstChild.getGetAccessorOrThrow(m => m.getParameters().length > 5)).to.throw();
    });
  });

  describe(nameof<TypeElementMemberedNode>("getGetAccessors"), () => {
    describe("no get accessors", () => {
      it("should not have any methods", () => {
        const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier {\n}\n");
        expect(firstChild.getGetAccessors().length).to.equal(0);
      });
    });

    describe("has get accessors", () => {
      const {
        firstChild,
      } = getInfoFromText<InterfaceDeclaration>("interface Identifier {\n    prop: string;\n    get value():string;\n    get value2():number;\n}\n");

      it("should get the right number of methods", () => {
        expect(firstChild.getGetAccessors().length).to.equal(2);
      });

      it("should get a method of the right instance of", () => {
        expect(firstChild.getGetAccessors()[0]).to.be.instanceOf(GetAccessorDeclaration);
      });
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertSetAccessors"), () => {
    function doTest(startCode: string, insertIndex: number, structures: OptionalKindAndTrivia<SetAccessorDeclarationStructure>[], expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertSetAccessors(insertIndex, structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should insert when none exists", () => {
      doTest("interface i {\n}", 0, [{ name: "setter" }], "interface i {\n    set setter();\n}");
    });

    it("should insert multiple into other methods", () => {
      doTest(
        "interface i {\n    method1();\n    method4();\n}",
        1,
        [{ name: "g2", returnType: "string" }, { name: "g3" }],
        "interface i {\n    method1();\n    set g2(): string;\n    set g3();\n    method4();\n}",
      );
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertSetAccessor"), () => {
    function doTest(startCode: string, insertIndex: number, structure: OptionalKindAndTrivia<SetAccessorDeclarationStructure>, expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertSetAccessor(insertIndex, structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(SetAccessorDeclaration);
    }

    it("should insert at index", () => {
      doTest("interface i {\n    method1();\n    method3();\n}", 1, { name: "g2" }, "interface i {\n    method1();\n    set g2();\n    method3();\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("addSetAccessors"), () => {
    function doTest(startCode: string, structures: OptionalKindAndTrivia<SetAccessorDeclarationStructure>[], expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addSetAccessors(structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should add multiple at end", () => {
      doTest(
        "interface i {\n    method1();\n}",
        [{ name: "g2" }, { name: "g3" }],
        "interface i {\n    method1();\n    set g2();\n    set g3();\n}",
      );
    });

    it("should add multiple beside get accessor", () => {
      doTest(
        "interface i {\n    get a1();\n    get a2();\n}",
        [{ name: "a1" }, { name: "a2" }],
        "interface i {\n    get a1();\n    set a1();\n    get a2();\n    set a2();\n}",
      );
    });
  });

  describe(nameof<TypeElementMemberedNode>("addSetAccessor"), () => {
    function doTest(startCode: string, structure: OptionalKindAndTrivia<SetAccessorDeclarationStructure>, expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addSetAccessor(structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(SetAccessorDeclaration);
    }

    it("should add at end", () => {
      doTest("interface i {\n    s1();\n}", { name: "s2", parameters: [{ name: "s", type: "string" }] }, "interface i {\n    s1();\n    set s2(s: string);\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("getSetAccessor"), () => {
    const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier { set g1(); set g2(); set g3(); }");

    it("should get the first that matches by name", () => {
      expect(firstChild.getSetAccessor("g3")!.getName()).to.equal("g3");
    });

    it("should return the first that matches by a find function", () => {
      expect(firstChild.getSetAccessor(m => m.getName() === "g3")!.getName()).to.equal("g3");
    });

    it("should return undefined when none match", () => {
      expect(firstChild.getSetAccessor(m => m.getParameters().length > 5)).to.be.undefined;
    });
  });

  describe(nameof<TypeElementMemberedNode>("getSetAccessorOrThrow"), () => {
    const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier { set g1(); set g2(); set g3(); }");

    it("should get the first that matches by name", () => {
      expect(firstChild.getSetAccessorOrThrow("g2").getName()).to.equal("g2");
    });

    it("should return the first that matches by a find function", () => {
      expect(firstChild.getSetAccessorOrThrow(m => m.getName() === "g3").getName()).to.equal("g3");
    });

    it("should throw when none match", () => {
      expect(() => firstChild.getSetAccessorOrThrow(m => m.getParameters().length > 5)).to.throw();
    });
  });

  describe(nameof<TypeElementMemberedNode>("getSetAccessors"), () => {
    describe("no set accessors", () => {
      it("should not have any methods", () => {
        const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier {\n}\n");
        expect(firstChild.getSetAccessors().length).to.equal(0);
      });
    });

    describe("has set accessors", () => {
      const {
        firstChild,
      } = getInfoFromText<InterfaceDeclaration>("interface Identifier {\n    prop: string;\n    set value():string;\n    set value2():number;\n}\n");

      it("should get the right number of methods", () => {
        expect(firstChild.getSetAccessors().length).to.equal(2);
      });

      it("should get a method of the right instance of", () => {
        expect(firstChild.getSetAccessors()[0]).to.be.instanceOf(SetAccessorDeclaration);
      });
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertProperties"), () => {
    function doTest(startCode: string, insertIndex: number, structures: OptionalKindAndTrivia<PropertySignatureStructure>[], expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertProperties(insertIndex, structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should insert when none exists", () => {
      doTest("interface i {\n}", 0, [{ name: "prop" }], "interface i {\n    prop;\n}");
    });

    it("should insert multiple into other properties", () => {
      doTest(
        "interface i {\n    prop1;\n    prop4;\n}",
        1,
        [{ name: "prop2", hasQuestionToken: true, type: "string" }, { name: "prop3" }],
        "interface i {\n    prop1;\n    prop2?: string;\n    prop3;\n    prop4;\n}",
      );
    });

    it("should insert all the property's properties when specified", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<PropertySignatureStructure>> = {
        name: "prop",
        isReadonly: true,
        docs: [{ description: "Test" }],
        hasQuestionToken: true,
        type: "number",
        initializer: "5", // doesn't make sense
      };
      doTest("interface i {\n}", 0, [structure], "interface i {\n    /** Test */\n    readonly prop?: number = 5;\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("insertProperty"), () => {
    function doTest(startCode: string, insertIndex: number, structure: OptionalKindAndTrivia<PropertySignatureStructure>, expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.insertProperty(insertIndex, structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(PropertySignature);
    }

    it("should insert at index", () => {
      doTest("interface i {\n    prop1;\n    prop3;\n}", 1, { name: "prop2" }, "interface i {\n    prop1;\n    prop2;\n    prop3;\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("addProperties"), () => {
    function doTest(startCode: string, structures: OptionalKindAndTrivia<PropertySignatureStructure>[], expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addProperties(structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should add multiple at end", () => {
      doTest("interface i {\n    prop1;\n}", [{ name: "prop2" }, { name: "prop3" }], "interface i {\n    prop1;\n    prop2;\n    prop3;\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("addProperty"), () => {
    function doTest(startCode: string, structure: OptionalKindAndTrivia<PropertySignatureStructure>, expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startCode);
      const result = firstChild.addProperty(structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceOf(PropertySignature);
    }

    it("should add at end", () => {
      doTest("interface i {\n    prop1;\n}", { name: "prop2" }, "interface i {\n    prop1;\n    prop2;\n}");
    });
  });

  describe(nameof<TypeElementMemberedNode>("getProperty"), () => {
    const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier { prop1: string; prop2: number; prop3: Date; }");

    it("should get the first that matches by name", () => {
      expect(firstChild.getProperty("prop2")!.getName()).to.equal("prop2");
    });

    it("should return the first that matches by a find function", () => {
      expect(firstChild.getProperty(p => p.getName() === "prop3")!.getName()).to.equal("prop3");
    });

    it("should return undefined when none match", () => {
      expect(firstChild.getProperty(p => p.getName() === "none")).to.be.undefined;
    });
  });

  describe(nameof<TypeElementMemberedNode>("getPropertyOrThrow"), () => {
    const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier { prop1: string; prop2: number; prop3: Date; }");

    it("should get the first that matches by name", () => {
      expect(firstChild.getPropertyOrThrow("prop2").getName()).to.equal("prop2");
    });

    it("should return the first that matches by a find function", () => {
      expect(firstChild.getPropertyOrThrow(p => p.getName() === "prop3").getName()).to.equal("prop3");
    });

    it("should throw when none match", () => {
      expect(() => firstChild.getPropertyOrThrow(p => p.getName() === "none")).to.throw();
    });
  });

  describe(nameof<TypeElementMemberedNode>("getProperties"), () => {
    describe("no properties", () => {
      it("should not have any properties", () => {
        const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier {\n}\n");
        expect(firstChild.getProperties().length).to.equal(0);
      });
    });

    describe("has properties", () => {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface Identifier {\nprop: string;\nprop2: number;method1(): void;\n}\n");

      it("should get the right number of properties", () => {
        expect(firstChild.getProperties().length).to.equal(2);
      });

      it("should get a property of the right instance of", () => {
        expect(firstChild.getProperties()[0]).to.be.instanceOf(PropertySignature);
      });
    });
  });

  describe(nameof<TypeElementMemberedNode>("getMembers"), () => {
    function doTest(text: string, members: string[]) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(text);
      expect(firstChild.getMembers().map(m => m.getText())).to.deep.equal(members);
    }

    it("should get the members not including comment nodes", () => {
      doTest("interface T {\n  //a\n  /*b*/\n  prop;\n  //c\n}", ["prop;"]);
    });
  });

  describe(nameof<TypeElementMemberedNode>("getMembersWithComments"), () => {
    function doTest(text: string, members: string[]) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(text);
      expect(firstChild.getMembersWithComments().map(m => m.getText())).to.deep.equal(members);
    }

    it("should get the members including comment nodes", () => {
      doTest("interface T {\n  //a\n  /*b*/\n  prop;\n  //c\n}", [
        "//a",
        "/*b*/",
        "prop;",
        "//c",
      ]);
    });

    it(`should parse comments as ${"CommentTypeElement"}`, () => {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface T {\n  //a\n  /*b*/\n}");
      const members = firstChild.getMembersWithComments();
      expect(members.length).to.equal(2);
      expect(members[0]).to.be.instanceOf(CommentTypeElement);
      expect(members[1]).to.be.instanceOf(CommentTypeElement);
    });
  });

  describe("comment nodes", () => {
    it("should insert taking into account comments in an interface", () => {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>("interface T {\n  //a\n  /*b*/\n}");
      firstChild.insertProperty(1, { name: "p" });
      expect(firstChild.getText()).to.equal("interface T {\n  //a\n    p;\n  /*b*/\n}");
    });

    it("should insert taking into account comments in a type literal", () => {
      const { descendant } = getInfoFromTextWithDescendant<TypeLiteralNode>("type t = {\n  //a\n  /*b*/\n}", SyntaxKind.TypeLiteral);
      descendant.insertProperty(1, { name: "p" });
      expect(descendant.getText()).to.equal("{\n  //a\n    p;\n  /*b*/\n}");
    });
  });

  describe(nameof<InterfaceDeclaration>("set"), () => {
    function doTest(startingCode: string, structure: TypeElementMemberedNodeStructure, expectedCode: string) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startingCode);
      firstChild.set(structure);
      expect(firstChild.getText()).to.equal(expectedCode);
    }

    it("should not modify anything if the structure doesn't specify the members", () => {
      const code = "interface Identifier {\n    (): string;\n    new(): string;\n    [key: string]: number;\n    p;\n    m();\n}";
      doTest(code, {}, code);
    });

    it("should modify and replace existing when changed", () => {
      const structure: MakeRequired<TypeElementMemberedNodeStructure> = {
        callSignatures: [{ returnType: "string" }],
        constructSignatures: [{ returnType: "string" }],
        indexSignatures: [{ keyName: "key", keyType: "string", returnType: "number" }],
        getAccessors: [{ name: "a", returnType: "string" }],
        setAccessors: [{ name: "a", parameters: [{ name: "param", type: "string" }] }],
        properties: [{ name: "p" }],
        methods: [{ name: "m" }],
      };
      doTest(
        "interface Identifier {\n    (p): string;\n    new(p): string;\n    [other: string]: number;\n    pOld;\n    mOld();\n    get pOld(): string;\n    set pOld(param: string);\n}",
        structure,
        "interface Identifier {\n    (): string;\n    new(): string;\n    [key: string]: number;\n    p;\n    get a(): string;\n    set a(param: string);\n    m();\n}",
      );
    });

    it("should remove when specifying empty values", () => {
      const structure: MakeRequired<TypeElementMemberedNodeStructure> = {
        callSignatures: [],
        constructSignatures: [],
        indexSignatures: [],
        getAccessors: [],
        setAccessors: [],
        properties: [],
        methods: [],
      };
      const code =
        "interface Identifier {\n    (): string;\n    new(): string;\n    [key: string]: number;\n    p;\n    m();\n    get pOld(): string;\n    set pOld(param: string);\n}";
      doTest(code, structure, "interface Identifier {\n}");
    });
  });

  describe(nameof<InterfaceDeclaration>("getStructure"), () => {
    function doTest(startingCode: string, expectedStructure: TypeElementMemberedNodeStructure) {
      const { firstChild } = getInfoFromText<InterfaceDeclaration>(startingCode);
      const structure = firstChild.getStructure();
      expect(structure.callSignatures).to.deep.equal(expectedStructure.callSignatures);
      expect(structure.constructSignatures).to.deep.equal(expectedStructure.constructSignatures);
      expect(structure.indexSignatures).to.deep.equal(expectedStructure.indexSignatures);
      expect(structure.methods!.map(m => m.name)).to.deep.equal(expectedStructure.methods!.map(m => m.name));
      expect(structure.properties!.map(m => m.name)).to.deep.equal(expectedStructure.properties!.map(m => m.name));
    }

    it("should be empty arrays when empty", () => {
      doTest("interface Identifier {\n}", {
        callSignatures: [],
        constructSignatures: [],
        indexSignatures: [],
        methods: [],
        properties: [],
      });
    });

    it("should get when all exist", () => {
      doTest(
        `interface Identifier {\n\n
    (): void;
    new(): string;
    [test: string]: string;
    method(): string;
    prop: string;
}`,
        {
          callSignatures: [{
            kind: StructureKind.CallSignature,
            docs: [],
            parameters: [],
            returnType: "void",
            typeParameters: [],
          }],
          constructSignatures: [{
            kind: StructureKind.ConstructSignature,
            docs: [],
            parameters: [],
            returnType: "string",
            typeParameters: [],
          }],
          indexSignatures: [{
            kind: StructureKind.IndexSignature,
            docs: [],
            isReadonly: false,
            isStatic: false,
            keyName: "test",
            keyType: "string",
            returnType: "string",
          }],
          methods: [{ kind: StructureKind.MethodSignature, name: "method" }],
          properties: [{ kind: StructureKind.PropertySignature, name: "prop" }],
        },
      );
    });
  });
});
