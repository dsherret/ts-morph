import { errors, nameof, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import {
  CallExpression,
  ClassDeclaration,
  ConstructorDeclaration,
  FunctionDeclaration,
  Identifier,
  InterfaceDeclaration,
  ModuleDeclaration,
  PropertyAccessExpression,
  SourceFile,
} from "../../../../compiler";
import { Project } from "../../../../Project";
import { getInfoFromText } from "../../testHelpers";

describe("Identifier", () => {
  describe(nameof<Identifier>("rename"), () => {
    it("should rename", () => {
      const text = "function myFunction() {} const reference = myFunction;";
      const { firstChild, sourceFile } = getInfoFromText<FunctionDeclaration>(text);
      firstChild.getNameNodeOrThrow().rename("newFunction");
      expect(sourceFile.getFullText()).to.equal(text.replace(/myFunction/g, "newFunction"));
    });

    it("should rename an identifier to a ThisKeyword", () => {
      const text = "const that = this; that.test;";
      const { sourceFile } = getInfoFromText(text);
      const thatIdentifier = sourceFile.getFirstDescendantOrThrow(d => d.getKind() === SyntaxKind.Identifier && d.getText() === "that") as Identifier;
      thatIdentifier.rename("this");
      expect(thatIdentifier.wasForgotten()).to.be.true;
      expect(sourceFile.getFullText()).to.equal("const this = this; this.test;");
    });
  });

  describe(nameof<Identifier>("getDefinitions"), () => {
    it("should get the definition", () => {
      const sourceFileText = "function myFunction() {}\nconst reference = myFunction;";
      const { firstChild, sourceFile, project } = getInfoFromText<FunctionDeclaration>(sourceFileText);
      const secondSourceFile = project.createSourceFile("second.ts", "const reference2 = myFunction;");
      const definitions = (secondSourceFile.getVariableDeclarationOrThrow("reference2").getInitializerOrThrow() as any as Identifier).getDefinitions();
      expect(definitions.length).to.equal(1);
      expect(definitions[0].getName()).to.equal("myFunction");
      expect(definitions[0].getSourceFile().getFullText()).to.equal(sourceFileText);
      expect(definitions[0].getKind()).to.equal(ts.ScriptElementKind.functionElement);
      expect(definitions[0].getTextSpan().getStart()).to.equal(firstChild.getNameNodeOrThrow().getStart());
      expect(definitions[0].getDeclarationNode()).to.equal(firstChild);
    });

    it("should get the definition when nested inside a namespace", () => {
      const { firstChild, sourceFile, project } = getInfoFromText<FunctionDeclaration>(
        "namespace N { export function myFunction() {} }\nconst reference = N.myFunction;",
      );
      const definitions = (sourceFile.getVariableDeclarationOrThrow("reference").getInitializerOrThrow() as PropertyAccessExpression)
        .getNameNode().getDefinitions();

      expect(definitions.length).to.equal(1);
      expect(definitions[0].getDeclarationNode()).to.equal(firstChild.getFunctions()[0]);
    });

    it("should get the definition even when near a comma", () => {
      const { firstChild, sourceFile, project } = getInfoFromText<FunctionDeclaration>(
        "const someConst=23,myFunction=function () {}; \nconst reference = myFunction();",
      );
      const definitions = (sourceFile.getVariableDeclarationOrThrow("reference").getInitializerOrThrow() as CallExpression)
        .getExpressionIfKindOrThrow(SyntaxKind.Identifier).getDefinitions();

      expect(definitions.length).to.equal(1);
      expect(definitions[0].getDeclarationNode()).to.equal(sourceFile.getVariableDeclarationOrThrow("myFunction"));
    });
  });

  describe(nameof<Identifier>("getImplementations"), () => {
    it("should get the implementations", () => {
      const sourceFileText = "interface MyInterface {}\nexport class Class1 implements MyInterface {}\nclass Class2 implements MyInterface {}";
      const { firstChild, sourceFile, project } = getInfoFromText<InterfaceDeclaration>(sourceFileText);
      const implementations = firstChild.getNameNode().getImplementations();
      expect(implementations.length).to.equal(2);
      expect(implementations[0].getNode().getText()).to.equal("Class1");
      expect(implementations[1].getNode().getText()).to.equal("Class2");
    });
  });

  describe(nameof<Identifier>("findReferences"), () => {
    it("should find all the references", () => {
      const { firstChild, sourceFile, project } = getInfoFromText<FunctionDeclaration>("function myFunction() {}\nconst reference = myFunction;");
      const secondSourceFile = project.createSourceFile("second.ts", "const reference2 = myFunction;");
      const referencedSymbols = firstChild.getNameNodeOrThrow().findReferences();
      expect(referencedSymbols.length).to.equal(1);
      const referencedSymbol = referencedSymbols[0];
      const references = referencedSymbol.getReferences();

      // definition
      const definition = referencedSymbol.getDefinition();
      expect(definition.getSourceFile()).to.equal(sourceFile);
      expect(definition.getContainerName()).to.equal("");
      expect(definition.getContainerKind()).to.equal("");
      expect(definition.getKind()).to.equal("function");
      expect(definition.getName()).to.equal("function myFunction(): void");
      expect(definition.getTextSpan().getStart()).to.equal(9);
      expect(definition.getTextSpan().getLength()).to.equal("myFunction".length);
      expect(definition.getDisplayParts()[0].getText()).to.equal("function"); // only bother testing the first one
      expect(definition.getDisplayParts()[0].getKind()).to.equal("keyword");

      // first reference
      expect(references[0].getSourceFile()).to.equal(sourceFile);
      expect(references[0].getTextSpan().getStart()).to.equal(9);
      expect(references[0].getTextSpan().getLength()).to.equal("myFunction".length);
      expect(references[0].isDefinition()).to.equal(true);
      expect(references[0].isInString()).to.equal(undefined);
      expect(references[0].isWriteAccess()).to.equal(true);
      expect(references[0].getNode().getParentOrThrow().getKind()).to.equal(SyntaxKind.FunctionDeclaration);

      // second reference
      expect(references[1].getSourceFile()).to.equal(sourceFile);
      expect(references[1].getTextSpan().getStart()).to.equal(43);
      expect(references[1].getTextSpan().getLength()).to.equal("myFunction".length);
      expect(references[1].isDefinition()).to.equal(false);
      expect(references[1].isInString()).to.equal(undefined);
      expect(references[1].isWriteAccess()).to.equal(false);
      expect(references[1].getNode().getParentOrThrow().getKind()).to.equal(SyntaxKind.VariableDeclaration);

      // third reference
      expect(references[2].getSourceFile()).to.equal(secondSourceFile);
      expect(references[2].getTextSpan().getStart()).to.equal(19);
      expect(references[2].getTextSpan().getLength()).to.equal("myFunction".length);
      expect(references[2].isDefinition()).to.equal(false);
      expect(references[2].isInString()).to.equal(undefined);
      expect(references[2].isWriteAccess()).to.equal(false);
      expect(references[2].getNode().getParentOrThrow().getKind()).to.equal(SyntaxKind.VariableDeclaration);
    });

    it("should get the right node when the reference is at the start of a property access expression", () => {
      const { firstChild, sourceFile, project } = getInfoFromText<ModuleDeclaration>(`
namespace MyNamespace {
    export class MyClass {
    }
}

const t = MyNamespace.MyClass;
`);
      const referencedSymbols = (firstChild.getNameNode() as Identifier).findReferences();
      expect(referencedSymbols.length).to.equal(1);
      const referencedSymbol = referencedSymbols[0];
      const references = referencedSymbol.getReferences();
      const propAccessExpr = sourceFile.getVariableDeclarations()[0].getInitializerOrThrow() as PropertyAccessExpression;
      expect(references[1].getNode()).to.equal(propAccessExpr.getExpression());
    });
  });

  describe(nameof<Identifier>("findReferencesAsNodes"), () => {
    it("should find all the references and exclude the definition", () => {
      const { firstChild, sourceFile, project } = getInfoFromText<FunctionDeclaration>("function myFunction() {}\nconst reference = myFunction;");
      const secondSourceFile = project.createSourceFile("second.ts", "const reference2 = myFunction;");
      const referencingNodes = firstChild.getNameNodeOrThrow().findReferencesAsNodes();
      expect(referencingNodes.length).to.equal(2);
      expect(referencingNodes[0].getParentOrThrow().getText()).to.equal("reference = myFunction");
      expect(referencingNodes[1].getParentOrThrow().getText()).to.equal("reference2 = myFunction");
    });
  });

  describe(nameof<Identifier>("getDefinitionNodes"), () => {
    it("should get the definition nodes", () => {
      const { sourceFile } = getInfoFromText<FunctionDeclaration>("function myFunction() {}\nconst reference = myFunction;");
      const definitionNodes = sourceFile.getVariableDeclarationOrThrow("reference")
        .getInitializerIfKindOrThrow(SyntaxKind.Identifier)
        .getDefinitionNodes();
      expect(definitionNodes.length).to.equal(1);
      expect(definitionNodes[0].getText()).to.equal("function myFunction() {}");
    });

    it("should get the namespace import identifier of one that's exported from an imported namespace export that doesn't import a namespace", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import * as ts from "./Test"; export { ts };`);
      project.createSourceFile("Test.ts", `export class Test {}`);

      const ident = mainSourceFile.getExportDeclarations()[0].getNamedExports()[0].getNameNode();
      expect((ident as Identifier).getDefinitionNodes().map(t => t.getText()))
        .to.deep.equal([`export class Test {}`].sort());
    });

    it("should get the namespace import source file when the target file has leading comments", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import * as ts from "./Test"; export { ts };`);
      const testSourceFile = project.createSourceFile("Test.ts", `// comment\nexport class Test {}`);

      const ident = mainSourceFile.getExportDeclarations()[0].getNamedExports()[0].getNameNode();
      expect((ident as Identifier).getDefinitionNodes()).to.deep.equal([testSourceFile]);
    });

    function doAnonymousDefaultExportTest(
      exportText: string,
      usageText: string,
      expected: Array<{ kind: SyntaxKind; text: string }>,
    ) {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("export.ts", exportText);
      const mainSourceFile = project.createSourceFile("main.ts", `import value from "./export";\n${usageText}`);
      const ident = mainSourceFile.getStatements()[1].getFirstDescendantByKindOrThrow(SyntaxKind.Identifier);
      expect(ident.getDefinitionNodes().map(n => ({ kind: n.getKind(), text: n.getText() }))).to.deep.equal(expected);
    }

    it("should get an anonymous default exported function when referenced and when called", () => {
      doAnonymousDefaultExportTest("export default function() {}", "value;", [
        { kind: SyntaxKind.FunctionDeclaration, text: "export default function() {}" },
      ]);
      doAnonymousDefaultExportTest("export default function() {}", "value();", [
        { kind: SyntaxKind.FunctionDeclaration, text: "export default function() {}" },
      ]);
    });

    it("should get an anonymous default exported class when referenced and when instantiated", () => {
      doAnonymousDefaultExportTest("export default class {}\n", "value;", [
        { kind: SyntaxKind.ClassDeclaration, text: "export default class {}" },
      ]);
      doAnonymousDefaultExportTest("export default class {}\n", "new value();", [
        { kind: SyntaxKind.ClassDeclaration, text: "export default class {}" },
      ]);
      doAnonymousDefaultExportTest("export default class { constructor() {} }\n", "new value();", [
        { kind: SyntaxKind.ClassDeclaration, text: "export default class { constructor() {} }" },
        { kind: SyntaxKind.Constructor, text: "constructor() {}" },
      ]);
    });

    it("should get an anonymous default exported function that has a js doc", () => {
      doAnonymousDefaultExportTest("/** Docs */\nexport default function() {}", "value;", [
        { kind: SyntaxKind.FunctionDeclaration, text: "export default function() {}" },
      ]);
    });

    it("should get the export assignment or arrow function of a default exported arrow function", () => {
      doAnonymousDefaultExportTest("export default () => 5;", "value;", [
        { kind: SyntaxKind.ExportAssignment, text: "export default () => 5;" },
      ]);
      doAnonymousDefaultExportTest("export default () => 5;", "value();", [
        { kind: SyntaxKind.ArrowFunction, text: "() => 5" },
      ]);
      doAnonymousDefaultExportTest("export default (x: number) => x;", "value(1);", [
        { kind: SyntaxKind.ArrowFunction, text: "(x: number) => x" },
      ]);
      doAnonymousDefaultExportTest("export default x => x;", "value(1);", [
        { kind: SyntaxKind.ArrowFunction, text: "x => x" },
      ]);
    });

    it("should get declarations with string literal and computed property names", () => {
      {
        const { sourceFile } = getInfoFromText(`const obj = { "foo": 1 }; obj.foo;`);
        const ident = sourceFile.getStatements()[1].getDescendantsOfKind(SyntaxKind.Identifier)[1];
        expect(ident.getDefinitionNodes().map(n => ({ kind: n.getKind(), text: n.getText() }))).to.deep.equal([
          { kind: SyntaxKind.PropertyAssignment, text: `"foo": 1` },
        ]);
      }
      {
        const { sourceFile } = getInfoFromText(`const key = "foo"; interface I { [key]: number; } declare const o: I; o.foo;`);
        const ident = sourceFile.getStatements()[3].getDescendantsOfKind(SyntaxKind.Identifier)[1];
        expect(ident.getDefinitionNodes().map(n => ({ kind: n.getKind(), text: n.getText() }))).to.deep.equal([
          { kind: SyntaxKind.PropertySignature, text: `[key]: number;` },
        ]);
      }
    });
  });

  describe(nameof<Identifier>("getDefinitionNodeByKind"), () => {
    it("should get the definition node matching the specified syntax kind", () => {
      const { sourceFile } = getInfoFromText("class MyClass {}\nconst reference = MyClass;");
      const ident = sourceFile.getVariableDeclarationOrThrow("reference").getInitializerIfKindOrThrow(SyntaxKind.Identifier);
      const result = ident.getDefinitionNodeByKind(SyntaxKind.ClassDeclaration);
      assert<IsExact<typeof result, ClassDeclaration | undefined>>(true);
      expect(result).to.equal(sourceFile.getClassOrThrow("MyClass"));
    });

    it("should return undefined when no definition node matches the specified syntax kind", () => {
      const { sourceFile } = getInfoFromText("function myFunction() {}\nconst reference = myFunction;");
      const ident = sourceFile.getVariableDeclarationOrThrow("reference").getInitializerIfKindOrThrow(SyntaxKind.Identifier);
      const result = ident.getDefinitionNodeByKind(SyntaxKind.ClassDeclaration);
      assert<IsExact<typeof result, ClassDeclaration | undefined>>(true);
      expect(result).to.be.undefined;
    });

    it("should return undefined when the identifier has no definitions", () => {
      const { sourceFile } = getInfoFromText("const reference = unresolvedIdentifier;");
      const ident = sourceFile.getVariableDeclarationOrThrow("reference").getInitializerIfKindOrThrow(SyntaxKind.Identifier);
      const result = ident.getDefinitionNodeByKind(SyntaxKind.VariableDeclaration);
      expect(result).to.be.undefined;
    });

    it("should get the matching definition node when there are multiple definitions of different kinds", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const exportFile = project.createSourceFile("export.ts", "export default class { constructor() {} }\n");
      const mainFile = project.createSourceFile("main.ts", `import value from "./export";\nnew value();`);
      const ident = mainFile.getStatements()[1].getFirstDescendantByKindOrThrow(SyntaxKind.Identifier);

      const classDec = ident.getDefinitionNodeByKind(SyntaxKind.ClassDeclaration);
      assert<IsExact<typeof classDec, ClassDeclaration | undefined>>(true);
      expect(classDec).to.equal(exportFile.getClasses()[0]);

      const ctor = ident.getDefinitionNodeByKind(SyntaxKind.Constructor);
      assert<IsExact<typeof ctor, ConstructorDeclaration | undefined>>(true);
      expect(ctor).to.equal(exportFile.getClasses()[0].getConstructors()[0]);

      expect(ident.getDefinitionNodeByKind(SyntaxKind.InterfaceDeclaration)).to.be.undefined;
    });

    it("should get the matching definition node for merged class and interface declarations", () => {
      const { sourceFile } = getInfoFromText("class Merged {}\ninterface Merged { a: number; }\nlet value: Merged;");
      const ident = sourceFile.getVariableDeclarationOrThrow("value").getTypeNodeOrThrow().getFirstDescendantByKindOrThrow(SyntaxKind.Identifier);

      const classDec = ident.getDefinitionNodeByKind(SyntaxKind.ClassDeclaration);
      assert<IsExact<typeof classDec, ClassDeclaration | undefined>>(true);
      expect(classDec).to.equal(sourceFile.getClassOrThrow("Merged"));

      const interfaceDec = ident.getDefinitionNodeByKind(SyntaxKind.InterfaceDeclaration);
      assert<IsExact<typeof interfaceDec, InterfaceDeclaration | undefined>>(true);
      expect(interfaceDec).to.equal(sourceFile.getInterfaceOrThrow("Merged"));

      expect(ident.getDefinitionNodeByKind(SyntaxKind.FunctionDeclaration)).to.be.undefined;
    });

    it("should return the first matching definition node when there are multiple definitions of the same kind", () => {
      const { sourceFile } = getInfoFromText("interface Merged { a: string; }\ninterface Merged { b: number; }\nlet value: Merged;");
      const ident = sourceFile.getVariableDeclarationOrThrow("value").getTypeNodeOrThrow().getFirstDescendantByKindOrThrow(SyntaxKind.Identifier);

      const interfaceDec = ident.getDefinitionNodeByKind(SyntaxKind.InterfaceDeclaration);
      assert<IsExact<typeof interfaceDec, InterfaceDeclaration | undefined>>(true);
      expect(interfaceDec).to.equal(sourceFile.getInterfaces()[0]);
    });

    it("should get the source file definition node for a namespace import", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import * as ts from "./Test"; export { ts };`);
      const testSourceFile = project.createSourceFile("Test.ts", `// comment\nexport class Test {}`);

      const ident = mainSourceFile.getExportDeclarations()[0].getNamedExports()[0].getNameNode() as Identifier;
      const result = ident.getDefinitionNodeByKind(SyntaxKind.SourceFile);
      assert<IsExact<typeof result, SourceFile | undefined>>(true);
      expect(result).to.equal(testSourceFile);
    });
  });

  describe(nameof<Identifier>("getDefinitionNodeByKindOrThrow"), () => {
    it("should get the definition node matching the specified syntax kind", () => {
      const { sourceFile } = getInfoFromText("class MyClass {}\nconst reference = MyClass;");
      const ident = sourceFile.getVariableDeclarationOrThrow("reference").getInitializerIfKindOrThrow(SyntaxKind.Identifier);
      const result = ident.getDefinitionNodeByKindOrThrow(SyntaxKind.ClassDeclaration);
      assert<IsExact<typeof result, ClassDeclaration>>(true);
      expect(result).to.equal(sourceFile.getClassOrThrow("MyClass"));
    });

    it("should get the matching definition node when there are multiple definitions of different kinds", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const exportFile = project.createSourceFile("export.ts", "export default class { constructor() {} }\n");
      const mainFile = project.createSourceFile("main.ts", `import value from "./export";\nnew value();`);
      const ident = mainFile.getStatements()[1].getFirstDescendantByKindOrThrow(SyntaxKind.Identifier);

      const ctor = ident.getDefinitionNodeByKindOrThrow(SyntaxKind.Constructor);
      assert<IsExact<typeof ctor, ConstructorDeclaration>>(true);
      expect(ctor).to.equal(exportFile.getClasses()[0].getConstructors()[0]);
    });

    it("should not invoke the custom message function when a matching definition node is found", () => {
      const { sourceFile } = getInfoFromText("function myFunction() {}\nconst reference = myFunction;");
      const ident = sourceFile.getVariableDeclarationOrThrow("reference").getInitializerIfKindOrThrow(SyntaxKind.Identifier);
      let called = false;
      const result = ident.getDefinitionNodeByKindOrThrow(SyntaxKind.FunctionDeclaration, () => {
        called = true;
        return "Should not throw";
      });
      assert<IsExact<typeof result, FunctionDeclaration>>(true);
      expect(result).to.equal(sourceFile.getFunctionOrThrow("myFunction"));
      expect(called).to.be.false;
    });

    it("should throw with the default message when no definition node matches the specified syntax kind", () => {
      const { sourceFile } = getInfoFromText("function myFunction() {}\nconst reference = myFunction;");
      const ident = sourceFile.getVariableDeclarationOrThrow("reference").getInitializerIfKindOrThrow(SyntaxKind.Identifier);
      expect(() => ident.getDefinitionNodeByKindOrThrow(SyntaxKind.ClassDeclaration))
        .to.throw(errors.InvalidOperationError, /Expected to find a definition node with syntax kind ClassDeclaration\./);
    });

    it("should throw when the identifier has no definitions", () => {
      const { sourceFile } = getInfoFromText("const reference = unresolvedIdentifier;");
      const ident = sourceFile.getVariableDeclarationOrThrow("reference").getInitializerIfKindOrThrow(SyntaxKind.Identifier);
      expect(() => ident.getDefinitionNodeByKindOrThrow(SyntaxKind.VariableDeclaration))
        .to.throw(errors.InvalidOperationError, /Expected to find a definition node with syntax kind VariableDeclaration\./);
    });

    it("should throw with a custom string message when provided", () => {
      const { sourceFile } = getInfoFromText("function myFunction() {}\nconst reference = myFunction;");
      const ident = sourceFile.getVariableDeclarationOrThrow("reference").getInitializerIfKindOrThrow(SyntaxKind.Identifier);
      expect(() => ident.getDefinitionNodeByKindOrThrow(SyntaxKind.ClassDeclaration, "Custom error message"))
        .to.throw(errors.InvalidOperationError, /Custom error message/);
    });

    it("should throw with a custom message function when provided", () => {
      const { sourceFile } = getInfoFromText("function myFunction() {}\nconst reference = myFunction;");
      const ident = sourceFile.getVariableDeclarationOrThrow("reference").getInitializerIfKindOrThrow(SyntaxKind.Identifier);
      expect(() => ident.getDefinitionNodeByKindOrThrow(SyntaxKind.ClassDeclaration, () => "Custom lazy error message"))
        .to.throw(errors.InvalidOperationError, /Custom lazy error message/);
    });
  });

  describe(nameof<Identifier>("getType"), () => {
    function doTest(text: string, expectedTypes: string[]) {
      const { sourceFile } = getInfoFromText(text);
      const identifiers = sourceFile.getDescendantsOfKind(SyntaxKind.Identifier);
      expect(identifiers.map(i => i.getType().getText())).to.deep.equal(expectedTypes);
    }

    it("should get the identifier", () => {
      doTest("class Identifier {}\n var t = Identifier;", ["Identifier", "typeof Identifier", "typeof Identifier"]);
    });
  });
});
