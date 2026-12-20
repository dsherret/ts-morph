import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ClassDeclaration, Scope, TypeParameterVariance } from "../../../../compiler";
import {
  ClassDeclarationSpecificStructure,
  ClassDeclarationStructure,
  ClassLikeDeclarationBaseSpecificStructure,
  InterfaceDeclarationStructure,
  OptionalKind,
  StructureKind,
} from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { fillStructures, getInfoFromText, getInfoFromTextWithDescendant, OptionalKindAndTrivia, OptionalTrivia } from "../../testHelpers";

describe("ClassDeclaration", () => {
  describe(nameof<ClassDeclaration>("getType"), () => {
    it("should get the class' type", () => {
      const { sourceFile } = getInfoFromText("class Identifier { prop: string; }");
      expect(sourceFile.getClassOrThrow("Identifier").getType().getText()).to.deep.equal("Identifier");
    });
  });

  describe(nameof<ClassDeclaration>("addMethods"), () => {
    it("should add a method whose structure has an inherited name getter", () => {
      class MethodStructure {
        get name() {
          return "method";
        }
      }
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>("class C {}");
      const [method] = firstChild.addMethods([new MethodStructure()]);
      expect(method.getName()).to.equal("method");
      expect(sourceFile.getText()).to.equal("class C {\n    method() {\n    }\n}");
    });

    it("should read a getter based name once so overloads and the implementation match", () => {
      let count = 0;
      const structure = {
        get name() {
          return `m${count++}`;
        },
        overloads: [{}],
      };
      const { firstChild } = getInfoFromText<ClassDeclaration>("class C {}");
      firstChild.addMethods([structure]);
      const names = firstChild.getText().match(/m\d+/g)!;
      expect(names.length).to.equal(2);
      expect(names[0]).to.equal(names[1]);
    });

    it("should not mutate the input structure or its overloads", () => {
      const overload = Object.freeze({ returnType: "void" });
      const structure = Object.freeze({
        name: "method",
        scope: Scope.Public,
        isStatic: true,
        isAbstract: false,
        hasQuestionToken: false,
        overloads: [overload],
      });
      Object.freeze(structure.overloads);
      const original = { ...structure, overloads: [{ ...overload }] };
      const { firstChild } = getInfoFromText<ClassDeclaration>("class C {}");
      firstChild.addMethods([structure]);
      expect(firstChild.getText()).to.equal("class C {\n    public static method(): void;\n    public static method() {\n    }\n}");
      expect(structure).to.deep.equal(original);
      expect(structure.overloads[0]).to.equal(overload);
    });
  });

  describe(nameof<ClassDeclaration>("remove"), () => {
    function doTest(text: string, index: number, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      sourceFile.getClasses()[index].remove();
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should remove the class declaration", () => {
      doTest("class I {}\n\nclass J {}\n\nclass K {}", 1, "class I {}\n\nclass K {}");
    });
  });

  describe(nameof<ClassDeclaration>("set"), () => {
    function doTest(
      startingCode: string,
      structure: OptionalKind<ClassDeclarationSpecificStructure & ClassLikeDeclarationBaseSpecificStructure>,
      expectedCode: string,
    ) {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(startingCode);
      firstChild.set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should not modify anything if the structure doesn't change anything", () => {
      const code = `
class Identifier extends Test {
    [key: string]: any;
    constructor() {}
    method() {}
    property: string;
    get prop() {}
    set prop() {}
}
`;
      doTest(code, {}, code);
    });

    it("should replace the existing items when specified", () => {
      const code = `
class Identifier extends Test {
    [key: string]: any;
    constructor() {}
    method() {}
    property: string;
    get prop() {}
    set prop() {}
}
`;
      const expectedCode = `
class Identifier extends Other {
    [key: string]: string;

    constructor() {
    }

    static {
        test;
    }

    p;

    get g() {
    }

    set s(value: string) {
    }

    m() {
    }
}
`;
      const structure: OptionalKindAndTrivia<MakeRequired<ClassDeclarationSpecificStructure & ClassLikeDeclarationBaseSpecificStructure>> = {
        extends: "Other",
        indexSignatures: [{ returnType: "string" }],
        ctors: [{}],
        staticBlocks: [{ statements: ["test;"] }],
        properties: [{ name: "p" }],
        getAccessors: [{ name: "g" }],
        setAccessors: [{ name: "s", parameters: [{ name: "value", type: "string" }] }],
        methods: [{ name: "m" }],
      };
      doTest(code, structure, expectedCode);
    });

    it("should remove the existing items when specifying empty values", () => {
      const code = `
class Identifier extends Test {
    [key: string]: any;
    constructor() {}
    method() {}
    property: string;
    get prop() {}
    set prop() {}
}
`;
      const expectedCode = `
class Identifier {
}
`;
      const structure: OptionalKindAndTrivia<MakeRequired<ClassDeclarationSpecificStructure & ClassLikeDeclarationBaseSpecificStructure>> = {
        extends: undefined,
        indexSignatures: [],
        ctors: [],
        staticBlocks: [],
        properties: [],
        getAccessors: [],
        setAccessors: [],
        methods: [],
      };
      doTest(code, structure, expectedCode);
    });
  });

  describe(nameof<ClassDeclaration>("getStructure"), () => {
    function doTest(code: string, expectedStructure: OptionalTrivia<MakeRequired<ClassDeclarationStructure>>) {
      const { descendant } = getInfoFromTextWithDescendant<ClassDeclaration>(code, SyntaxKind.ClassDeclaration);
      const structure = descendant.getStructure();
      expect(structure).to.deep.equal(fillStructures.classDeclaration(expectedStructure));
    }

    it("should get the structure for an empty class", () => {
      doTest("class Identifier {}", {
        kind: StructureKind.Class,
        ctors: [],
        staticBlocks: [],
        decorators: [],
        docs: [],
        extends: undefined,
        implements: [],
        getAccessors: [],
        hasDeclareKeyword: false,
        indexSignatures: [],
        isAbstract: false,
        isDefaultExport: false,
        isExported: false,
        methods: [],
        name: "Identifier",
        properties: [],
        setAccessors: [],
        typeParameters: [],
      });
    });

    it("should get the structure of a class that has everything", () => {
      const code = `
/** Test */
@dec export default abstract class Identifier<T> extends Base implements IBase {
    [key: string]: any;
    static readonly [key2: number]: string;
    constructor() {}
    static {}
    method() {}
    prop: string;
    get getAccessor() {}
    set setAccessor(value: string) {}
}
`;
      doTest(code, {
        kind: StructureKind.Class,
        ctors: [{ statements: [], overloads: [] }],
        staticBlocks: [{}],
        decorators: [{ name: "dec" }],
        docs: [{ description: "Test" }],
        extends: "Base",
        implements: ["IBase"],
        getAccessors: [{ name: "getAccessor", statements: [] }],
        hasDeclareKeyword: false,
        indexSignatures: [
          { keyName: "key", keyType: "string", returnType: "any" },
          { isStatic: true, isReadonly: true, keyName: "key2", keyType: "number", returnType: "string" },
        ],
        isAbstract: true,
        isDefaultExport: true,
        isExported: true,
        methods: [{ name: "method", statements: [], overloads: [] }],
        name: "Identifier",
        properties: [{ name: "prop", type: "string" }],
        setAccessors: [{ name: "setAccessor", parameters: [{ name: "value", type: "string" }], statements: [] }],
        typeParameters: [{ name: "T", variance: TypeParameterVariance.None }],
      });
    });

    it("should get the structure of an ambient class", () => {
      const code = `
declare class Identifier {
    [key: string]: any;
    constructor(): string;
    constructor(): number;
    method();
    method(p);
    prop: string;
    get getAccessor();
    set setAccessor(value: string);
}
`;
      doTest(code, {
        kind: StructureKind.Class,
        ctors: [{ returnType: "string" }, { returnType: "number" }],
        staticBlocks: [],
        decorators: [],
        docs: [],
        extends: undefined,
        implements: [],
        getAccessors: [{ name: "getAccessor" }],
        hasDeclareKeyword: true,
        indexSignatures: [{ keyName: "key", keyType: "string", returnType: "any" }],
        isAbstract: false,
        isDefaultExport: false,
        isExported: false,
        methods: [{ name: "method" }, { name: "method", parameters: [{ name: "p" }] }],
        name: "Identifier",
        properties: [{ name: "prop", type: "string" }],
        setAccessors: [{ name: "setAccessor", parameters: [{ name: "value", type: "string" }] }],
        typeParameters: [],
      });
    });

    it("should get the structure of an abstract class with abstract methods", () => {
      const code = `
abstract class Identifier {
    abstract method(): void;
    abstract overloaded(a: string): void;
    abstract overloaded(a: number): void;
    concrete(): void;
    concrete() {}
}
`;
      doTest(code, {
        kind: StructureKind.Class,
        ctors: [],
        staticBlocks: [],
        decorators: [],
        docs: [],
        extends: undefined,
        implements: [],
        getAccessors: [],
        hasDeclareKeyword: false,
        indexSignatures: [],
        isAbstract: true,
        isDefaultExport: false,
        isExported: false,
        methods: [
          { name: "method", isAbstract: true, returnType: "void" },
          { name: "overloaded", isAbstract: true, parameters: [{ name: "a", type: "string" }], returnType: "void" },
          { name: "overloaded", isAbstract: true, parameters: [{ name: "a", type: "number" }], returnType: "void" },
          { name: "concrete", statements: [], overloads: [{ returnType: "void" }] },
        ],
        name: "Identifier",
        properties: [],
        setAccessors: [],
        typeParameters: [],
      });
    });
  });

  describe(nameof<ClassDeclaration>("extractInterface"), () => {
    function doTest(code: string, name: string | undefined, expectedStructure: InterfaceDeclarationStructure, filePath?: string) {
      const { descendant } = getInfoFromTextWithDescendant<ClassDeclaration>(code, SyntaxKind.ClassDeclaration, { filePath });
      const structure = descendant.extractInterface(name);

      if (expectedStructure.docs == null)
        expectedStructure.docs = [];
      if (expectedStructure.typeParameters == null)
        expectedStructure.typeParameters = [];
      if (expectedStructure.properties == null)
        expectedStructure.properties = [];
      if (expectedStructure.methods == null)
        expectedStructure.methods = [];

      expect(structure).to.deep.equal(expectedStructure);
    }

    it("should use the class name when no name", () => {
      doTest("class Test { }", undefined, { kind: StructureKind.Interface, name: "Test" });
    });

    it("should use the file's base name when no name and no class name", () => {
      doTest("export default class { }", undefined, { kind: StructureKind.Interface, name: "File_42$" }, "/dir/File^_4#2$.ts");
    });

    it("should get when class has everything", () => {
      doTest(
        `
/** Test */
abstract class Test<T extends string = number, U> extends Base implements IBase {
    /**
     * Description.
     * @param param1 Test description.
     */
    constructor(@dec public param1: string, readonly param2?: number, public readonly param3: string, private param3) {}
    static test: number;
    /** Description */
    prop1: string;
    readonly prop2?: number;
    protected myProtectedProp: number;
    private myPrivateProp: string;
    /** MyGet */
    get myGet() { return 5; }
    /** MyGetAndSet Get */
    get myGetAndSet() { return ""; }
    /** MyGetAndSet Set */
    set myGetAndSet(value: string) {}
    /** MySet */
    set mySet(value: string) {}
    static get myStaticGet() {}
    protected get myProtectedAccessor() { return 5; }
    protected set myProtectedAccessor(value: string) {}
    private get myPrivateAccessor() { return 5; }
    /** Method */
    myMethod<T extends string = number, U>(@dec param1: string) { return 5; }
    overloadMethod(str: string): void;
    overloadMethod(): string;
    overloadMethod() { return ""; }
    abstract myAbstractMethod?(): number;
    static myStaticMethod() {}
    protected myProtected() {}
    private myPrivate() {}
}`,
        undefined,
        {
          kind: StructureKind.Interface,
          name: "Test",
          docs: [{ kind: StructureKind.JSDoc, description: "Test", tags: [] }],
          typeParameters: [
            { kind: StructureKind.TypeParameter, name: "T", isConst: false, constraint: "string", default: "number", variance: TypeParameterVariance.None },
            { kind: StructureKind.TypeParameter, name: "U", isConst: false, constraint: undefined, default: undefined, variance: TypeParameterVariance.None },
          ],
          properties: [{
            kind: StructureKind.PropertySignature,
            name: "param1",
            type: "string",
            hasQuestionToken: false,
            isReadonly: false,
            docs: [{ kind: StructureKind.JSDoc, description: "Test description." }],
          }, {
            kind: StructureKind.PropertySignature,
            name: "param2",
            type: "number | undefined",
            hasQuestionToken: true,
            isReadonly: true,
            docs: [],
          }, {
            kind: StructureKind.PropertySignature,
            name: "param3",
            type: "string",
            hasQuestionToken: false,
            isReadonly: true,
            docs: [],
          }, {
            kind: StructureKind.PropertySignature,
            name: "prop1",
            type: "string",
            hasQuestionToken: false,
            isReadonly: false,
            docs: [{ kind: StructureKind.JSDoc, description: "Description", tags: [] }],
          }, {
            kind: StructureKind.PropertySignature,
            name: "prop2",
            type: "number | undefined",
            hasQuestionToken: true,
            isReadonly: true,
            docs: [],
          }, {
            kind: StructureKind.PropertySignature,
            name: "myGet",
            type: "number",
            hasQuestionToken: false,
            isReadonly: true,
            docs: [{ kind: StructureKind.JSDoc, description: "MyGet", tags: [] }],
          }, {
            kind: StructureKind.PropertySignature,
            name: "myGetAndSet",
            type: "string",
            hasQuestionToken: false,
            isReadonly: false,
            docs: [{ kind: StructureKind.JSDoc, description: "MyGetAndSet Get", tags: [] }],
          }, {
            kind: StructureKind.PropertySignature,
            name: "mySet",
            type: "string",
            hasQuestionToken: false,
            isReadonly: false,
            docs: [{ kind: StructureKind.JSDoc, description: "MySet", tags: [] }],
          }],
          methods: [{
            kind: StructureKind.MethodSignature,
            docs: [{ kind: StructureKind.JSDoc, description: "Method", tags: [] }],
            name: "myMethod",
            returnType: "number",
            hasQuestionToken: false,
            parameters: [{
              kind: StructureKind.Parameter,
              decorators: [],
              docs: [],
              hasQuestionToken: false,
              hasOverrideKeyword: false,
              initializer: undefined,
              isReadonly: false,
              isRestParameter: false,
              name: "param1",
              type: "string",
              scope: undefined,
            }],
            typeParameters: [
              { kind: StructureKind.TypeParameter, name: "T", isConst: false, constraint: "string", default: "number", variance: TypeParameterVariance.None },
              { kind: StructureKind.TypeParameter, name: "U", isConst: false, constraint: undefined, default: undefined, variance: TypeParameterVariance.None },
            ],
          }, {
            kind: StructureKind.MethodSignature,
            docs: [],
            name: "overloadMethod",
            returnType: "void",
            hasQuestionToken: false,
            parameters: [{
              kind: StructureKind.Parameter,
              decorators: [],
              docs: [],
              hasQuestionToken: false,
              hasOverrideKeyword: false,
              initializer: undefined,
              isReadonly: false,
              isRestParameter: false,
              name: "str",
              type: "string",
              scope: undefined,
            }],
            typeParameters: [],
          }, {
            kind: StructureKind.MethodSignature,
            docs: [],
            name: "overloadMethod",
            returnType: "string",
            hasQuestionToken: false,
            parameters: [],
            typeParameters: [],
          }, {
            kind: StructureKind.MethodSignature,
            docs: [],
            name: "myAbstractMethod",
            returnType: "number",
            hasQuestionToken: true,
            parameters: [],
            typeParameters: [],
          }],
        },
      );
    });

    it("should handle constructor and method overloads", () => {
      doTest(
        `
class Test {
    /**
     * @param param Test.
     */
    constructor(public param: string, protected paramProtected: number);
    /**
     * @param param2 Test2.
     */
    constructor(public param2: number, private paramPrivate: number);
    constructor() {}
    /**
     * Description1.
     */
    method(param1: string): string;
    /** Description2. */
    method(param2: number): number;
    /** Ignores this implementation */
    method() {
    }
}`,
        undefined,
        {
          kind: StructureKind.Interface,
          name: "Test",
          properties: [{
            kind: StructureKind.PropertySignature,
            name: "param",
            type: "string",
            hasQuestionToken: false,
            isReadonly: false,
            docs: [{ kind: StructureKind.JSDoc, description: "Test." }],
          }, {
            kind: StructureKind.PropertySignature,
            name: "param2",
            type: "number",
            hasQuestionToken: false,
            isReadonly: false,
            docs: [{ kind: StructureKind.JSDoc, description: "Test2." }],
          }],
          methods: [{
            kind: StructureKind.MethodSignature,
            docs: [{ kind: StructureKind.JSDoc, description: "\nDescription1.", tags: [] }],
            name: "method",
            returnType: "string",
            hasQuestionToken: false,
            parameters: [{
              kind: StructureKind.Parameter,
              decorators: [],
              docs: [],
              hasQuestionToken: false,
              hasOverrideKeyword: false,
              initializer: undefined,
              isReadonly: false,
              isRestParameter: false,
              name: "param1",
              type: "string",
              scope: undefined,
            }],
            typeParameters: [],
          }, {
            kind: StructureKind.MethodSignature,
            docs: [{ kind: StructureKind.JSDoc, description: "Description2.", tags: [] }],
            name: "method",
            returnType: "number",
            hasQuestionToken: false,
            parameters: [{
              kind: StructureKind.Parameter,
              decorators: [],
              docs: [],
              hasQuestionToken: false,
              hasOverrideKeyword: false,
              initializer: undefined,
              isReadonly: false,
              isRestParameter: false,
              name: "param2",
              type: "number",
              scope: undefined,
            }],
            typeParameters: [],
          }],
        },
      );
    });

    it("should exclude private identifier properties, methods, and accessors", () => {
      const { descendant, sourceFile, project } = getInfoFromTextWithDescendant<ClassDeclaration>(
        `
class Test {
    publicProp: string;
    "#notPrivate": number;
    #privateProp: string = "";
    accessor #privateAutoAccessor: number = 1;
    static #staticPrivateProp: number = 2;
    get publicGet() { return 1; }
    get #privateGet() { return 1; }
    get #privateGetAndSet() { return ""; }
    set #privateGetAndSet(value: string) {}
    set #privateSet(value: string) {}
    publicMethod(): void {}
    #privateMethod(): void {}
    #privateOverloaded(a: string): string;
    #privateOverloaded(a: number): number;
    #privateOverloaded(a: string | number) { return a; }
}`,
        SyntaxKind.ClassDeclaration,
      );

      const structure = descendant.extractInterface("ITest");
      expect(structure.properties?.map(p => p.name)).to.deep.equal(["publicProp", `"#notPrivate"`, "publicGet"]);
      expect(structure.methods?.map(m => m.name)).to.deep.equal(["publicMethod"]);

      sourceFile.addInterface(structure);
      expect(project.getLanguageService().compilerObject.getSyntacticDiagnostics(sourceFile.getFilePath())).to.deep.equal([]);
    });
  });

  describe(nameof<ClassDeclaration>("extractStaticInterface"), () => {
    function doTest(code: string, name: string, expectedStructure: InterfaceDeclarationStructure, filePath?: string) {
      const { descendant } = getInfoFromTextWithDescendant<ClassDeclaration>(code, SyntaxKind.ClassDeclaration, { filePath });
      const structure = descendant.extractStaticInterface(name);
      expect(structure).to.deep.equal(expectedStructure);
    }

    it("should use the file's base name in the constructor signature return types when no class name", () => {
      doTest("export default class { constructor() {} }", "Test", {
        kind: StructureKind.Interface,
        name: "Test",
        constructSignatures: [{
          kind: StructureKind.ConstructSignature,
          docs: [],
          parameters: [],
          returnType: "File_42$",
        }],
        methods: [],
        properties: [],
      }, "/dir/File^_4#2$.ts");
    });

    it("should get when class has everything", () => {
      doTest(
        `
/** Test */
class Test<T extends string = number, U> extends Base implements IBase {
    /**
     * Description.
     */
    constructor(@dec public param1: string, readonly param2?: number, public readonly param3: string, private param4) {}
    test: number;
    /** Description */
    static prop1: string;
    static readonly prop2?: number;
    protected static myProtectedProp: number;
    private static myPrivateProp: string;
    /** MyGet */
    static get myGet() { return 5; }
    /** MyGetAndSet Get */
    static get myGetAndSet() { return ""; }
    /** MyGetAndSet Set */
    static set myGetAndSet(value: string) {}
    /** MySet */
    static set mySet(value: string) {}
    get myStaticGet() {}
    protected static get myProtectedAccessor() { return 5; }
    protected static set myProtectedAccessor(value: string) {}
    private static get myPrivateAccessor() { return 5; }
    /** Method */
    static myMethod<T extends string = number, U>(@dec param1: string) { return 5; }
    static overloadMethod(str: string): void;
    static overloadMethod(): string;
    static overloadMethod() { return ""; }
    myInstanceMethod() {}
    static protected myProtected() {}
    static private myPrivate() {}
}`,
        "Name",
        {
          kind: StructureKind.Interface,
          name: "Name",
          constructSignatures: [{
            kind: StructureKind.ConstructSignature,
            docs: [{ kind: StructureKind.JSDoc, description: "\nDescription.", tags: [] }],
            parameters: [{
              kind: StructureKind.Parameter,
              decorators: [],
              docs: [],
              hasQuestionToken: false,
              hasOverrideKeyword: false,
              initializer: undefined,
              isReadonly: false,
              isRestParameter: false,
              name: "param1",
              type: "string",
              scope: undefined,
            }, {
              kind: StructureKind.Parameter,
              decorators: [],
              docs: [],
              hasQuestionToken: true,
              hasOverrideKeyword: false,
              initializer: undefined,
              isReadonly: false,
              isRestParameter: false,
              name: "param2",
              type: "number",
              scope: undefined,
            }, {
              kind: StructureKind.Parameter,
              decorators: [],
              docs: [],
              hasQuestionToken: false,
              hasOverrideKeyword: false,
              initializer: undefined,
              isReadonly: false,
              isRestParameter: false,
              name: "param3",
              type: "string",
              scope: undefined,
            }, {
              kind: StructureKind.Parameter,
              decorators: [],
              docs: [],
              hasQuestionToken: false,
              hasOverrideKeyword: false,
              initializer: undefined,
              isReadonly: false,
              isRestParameter: false,
              name: "param4",
              type: undefined,
              scope: undefined,
            }],
            returnType: "Test",
          }],
          properties: [{
            kind: StructureKind.PropertySignature,
            name: "prop1",
            type: "string",
            hasQuestionToken: false,
            isReadonly: false,
            docs: [{ kind: StructureKind.JSDoc, description: "Description", tags: [] }],
          }, {
            kind: StructureKind.PropertySignature,
            name: "prop2",
            type: "number | undefined",
            hasQuestionToken: true,
            isReadonly: true,
            docs: [],
          }, {
            kind: StructureKind.PropertySignature,
            name: "myGet",
            type: "number",
            hasQuestionToken: false,
            isReadonly: true,
            docs: [{ kind: StructureKind.JSDoc, description: "MyGet", tags: [] }],
          }, {
            kind: StructureKind.PropertySignature,
            name: "myGetAndSet",
            type: "string",
            hasQuestionToken: false,
            isReadonly: false,
            docs: [{ kind: StructureKind.JSDoc, description: "MyGetAndSet Get", tags: [] }],
          }, {
            kind: StructureKind.PropertySignature,
            name: "mySet",
            type: "string",
            hasQuestionToken: false,
            isReadonly: false,
            docs: [{ kind: StructureKind.JSDoc, description: "MySet", tags: [] }],
          }],
          methods: [{
            kind: StructureKind.MethodSignature,
            docs: [{ kind: StructureKind.JSDoc, description: "Method", tags: [] }],
            name: "myMethod",
            returnType: "number",
            hasQuestionToken: false,
            parameters: [{
              kind: StructureKind.Parameter,
              decorators: [],
              docs: [],
              hasQuestionToken: false,
              hasOverrideKeyword: false,
              initializer: undefined,
              isReadonly: false,
              isRestParameter: false,
              name: "param1",
              type: "string",
              scope: undefined,
            }],
            typeParameters: [{
              kind: StructureKind.TypeParameter,
              name: "T",
              isConst: false,
              constraint: "string",
              default: "number",
              variance: TypeParameterVariance.None,
            }, {
              kind: StructureKind.TypeParameter,
              name: "U",
              isConst: false,
              constraint: undefined,
              default: undefined,
              variance: TypeParameterVariance.None,
            }],
          }, {
            kind: StructureKind.MethodSignature,
            docs: [],
            name: "overloadMethod",
            returnType: "void",
            hasQuestionToken: false,
            parameters: [{
              kind: StructureKind.Parameter,
              decorators: [],
              docs: [],
              hasQuestionToken: false,
              hasOverrideKeyword: false,
              initializer: undefined,
              isReadonly: false,
              isRestParameter: false,
              name: "str",
              type: "string",
              scope: undefined,
            }],
            typeParameters: [],
          }, {
            kind: StructureKind.MethodSignature,
            docs: [],
            name: "overloadMethod",
            returnType: "string",
            hasQuestionToken: false,
            parameters: [],
            typeParameters: [],
          }],
        },
      );
    });

    it("should handle constructor and method overloads", () => {
      doTest(
        `
class Test {
    /**
     * Test.
     */
    constructor(public param: string);
    /**
     * Test2.
     */
    constructor(private param2: number);
    constructor() {}
    /**
     * Description1.
     */
    static method(param1: string): string;
    /** Description2. */
    static method(param2: number): number;
    /** Ignores this implementation */
    static method() {
    }
}`,
        "Name",
        {
          kind: StructureKind.Interface,
          name: "Name",
          constructSignatures: [{
            kind: StructureKind.ConstructSignature,
            docs: [{ kind: StructureKind.JSDoc, description: "\nTest.", tags: [] }],
            parameters: [{
              kind: StructureKind.Parameter,
              decorators: [],
              docs: [],
              hasQuestionToken: false,
              hasOverrideKeyword: false,
              initializer: undefined,
              isReadonly: false,
              isRestParameter: false,
              name: "param",
              type: "string",
              scope: undefined,
            }],
            returnType: "Test",
          }, {
            kind: StructureKind.ConstructSignature,
            docs: [{ kind: StructureKind.JSDoc, description: "\nTest2.", tags: [] }],
            parameters: [{
              kind: StructureKind.Parameter,
              decorators: [],
              docs: [],
              hasQuestionToken: false,
              hasOverrideKeyword: false,
              initializer: undefined,
              isReadonly: false,
              isRestParameter: false,
              name: "param2",
              type: "number",
              scope: undefined,
            }],
            returnType: "Test",
          }],
          properties: [],
          methods: [{
            kind: StructureKind.MethodSignature,
            docs: [{ kind: StructureKind.JSDoc, description: "\nDescription1.", tags: [] }],
            name: "method",
            returnType: "string",
            hasQuestionToken: false,
            parameters: [{
              kind: StructureKind.Parameter,
              decorators: [],
              docs: [],
              hasQuestionToken: false,
              hasOverrideKeyword: false,
              initializer: undefined,
              isReadonly: false,
              isRestParameter: false,
              name: "param1",
              type: "string",
              scope: undefined,
            }],
            typeParameters: [],
          }, {
            kind: StructureKind.MethodSignature,
            docs: [{ kind: StructureKind.JSDoc, description: "Description2.", tags: [] }],
            name: "method",
            returnType: "number",
            hasQuestionToken: false,
            parameters: [{
              kind: StructureKind.Parameter,
              decorators: [],
              docs: [],
              hasQuestionToken: false,
              hasOverrideKeyword: false,
              initializer: undefined,
              isReadonly: false,
              isRestParameter: false,
              name: "param2",
              type: "number",
              scope: undefined,
            }],
            typeParameters: [],
          }],
        },
      );
    });

    it("should exclude static private identifier properties, methods, and accessors", () => {
      const { descendant, sourceFile, project } = getInfoFromTextWithDescendant<ClassDeclaration>(
        `
class Test {
    static publicProp: string;
    static "#notPrivate": number;
    static #staticPrivateProp: string = "";
    static accessor #staticPrivateAutoAccessor: number = 1;
    #instancePrivateProp: number = 2;
    static get publicGet() { return 1; }
    static get #staticPrivateGet() { return 1; }
    static get #staticPrivateGetAndSet() { return ""; }
    static set #staticPrivateGetAndSet(value: string) {}
    static set #staticPrivateSet(value: string) {}
    static publicMethod(): void {}
    static #staticPrivateMethod(): void {}
    static #staticPrivateOverloaded(a: string): string;
    static #staticPrivateOverloaded(a: number): number;
    static #staticPrivateOverloaded(a: string | number) { return a; }
}`,
        SyntaxKind.ClassDeclaration,
      );

      const structure = descendant.extractStaticInterface("ITestStatic");
      expect(structure.properties?.map(p => p.name)).to.deep.equal(["publicProp", `"#notPrivate"`, "publicGet"]);
      expect(structure.methods?.map(m => m.name)).to.deep.equal(["publicMethod"]);

      sourceFile.addInterface(structure);
      expect(project.getLanguageService().compilerObject.getSyntacticDiagnostics(sourceFile.getFilePath())).to.deep.equal([]);
    });
  });

  describe("property name quoting", () => {
    it("should quote invalid member names while preserving private identifiers and computed property names", () => {
      const { firstChild, sourceFile, project } = getInfoFromText<ClassDeclaration>("class C {\n}\n");
      firstChild.addProperty({ name: "quote-key", type: "string" });
      firstChild.addProperty({ name: "#secret", initializer: "1" });
      firstChild.addProperty({ name: "[Symbol.toStringTag]", initializer: "'C'" });
      firstChild.addMethod({ name: "method-1" });
      firstChild.addMethod({ name: "#compute" });
      firstChild.addMethod({ name: "[Symbol.iterator]", isGenerator: true });
      firstChild.addGetAccessor({ name: "get-1" });
      firstChild.addGetAccessor({ name: "#val" });
      firstChild.addSetAccessor({ name: "set-1" });
      firstChild.addSetAccessor({ name: "#val" });

      expect(sourceFile.getFullText()).to.equal(
        `class C {\n`
          + `    "quote-key": string;\n`
          + `    #secret = 1;\n`
          + `    [Symbol.toStringTag] = 'C';\n\n`
          + `    "method-1"() {\n    }\n\n`
          + `    #compute() {\n    }\n\n`
          + `    *[Symbol.iterator]() {\n    }\n\n`
          + `    get "get-1"() {\n    }\n\n`
          + `    get #val() {\n    }\n\n`
          + `    set "set-1"() {\n    }\n\n`
          + `    set #val() {\n    }\n`
          + `}\n`,
      );
      expect(project.getLanguageService().compilerObject.getSyntacticDiagnostics(sourceFile.getFilePath())).to.deep.equal([]);
    });
  });
});
