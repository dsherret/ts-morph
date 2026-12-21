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

    // tsgo answers a position with every declaration the symbol there has, in
    // source order, which puts an overload signature ahead of the implementation
    function getDefinitionTextsOf(sourceFile: SourceFile, name: string) {
      return sourceFile.getDescendantsOfKind(SyntaxKind.Identifier)
        .filter(identifier => identifier.getText() === name)
        .map(identifier => identifier.getDefinitions().map(d => d.getDeclarationNode()!.getText()));
    }

    it("should get only the implementation from the name of an overloaded declaration", () => {
      const { sourceFile } = getInfoFromText(
        "function f(a: number): void;\nfunction f(a: string): void;\nfunction f(a: any) {}\n"
          + "class C {\n  m(a: number): void;\n  m(a: string): void;\n  m(a: any) {}\n}\n",
      );

      expect(getDefinitionTextsOf(sourceFile, "f")).to.deep.equal([
        ["function f(a: any) {}"],
        ["function f(a: any) {}"],
        ["function f(a: any) {}"],
      ]);
      expect(getDefinitionTextsOf(sourceFile, "m")).to.deep.equal([["m(a: any) {}"], ["m(a: any) {}"], ["m(a: any) {}"]]);
    });

    it("should get the last signature from the name of an overloaded declaration with no implementation", () => {
      const { sourceFile } = getInfoFromText(
        "declare function amb(a: number): void;\ndeclare function amb(a: string): void;\n"
          + "interface I {\n  n(a: number): void;\n  n(a: string): void;\n}\n",
      );

      expect(getDefinitionTextsOf(sourceFile, "amb")).to.deep.equal([
        ["declare function amb(a: string): void;"],
        ["declare function amb(a: string): void;"],
      ]);
      expect(getDefinitionTextsOf(sourceFile, "n")).to.deep.equal([["n(a: string): void;"], ["n(a: string): void;"]]);
    });

    it("should get every declaration when the position is not the name of a function-like declaration", () => {
      const { sourceFile } = getInfoFromText(
        "function f(a: number): void;\nfunction f(a: string): void;\nfunction f(a: any) {}\nf(1);\nconst g = f;\n",
      );
      const [call, reference] = getDefinitionTextsOf(sourceFile, "f").slice(3);

      // a call site is answered by the overload it resolves to
      expect(call).to.deep.equal(["function f(a: number): void;"]);
      expect(reference).to.deep.equal(["function f(a: number): void;", "function f(a: string): void;", "function f(a: any) {}"]);
    });

    it("should get the container name of what declares the definition", () => {
      const { sourceFile } = getInfoFromText(
        "class C { m() {} }\nnew C().m();\n"
          + "interface I { p: number }\ndeclare const i: I;\ni.p;\n"
          + "enum E { A }\nE.A;\n"
          + "namespace N { export const v = 1; }\nN.v;\n"
          + "namespace Outer { export namespace Inner { export class IC { icm() {} } export enum IE { X } } }\n"
          + "new Outer.Inner.IC().icm();\nOuter.Inner.IE.X;\n"
          + "const obj = { om() {} };\nobj.om();\n"
          + "function topFn() {}\ntopFn();\n",
      );
      const containerNameOf = (name: string) => {
        const identifiers = sourceFile.getDescendantsOfKind(SyntaxKind.Identifier).filter(i => i.getText() === name);
        return identifiers[identifiers.length - 1].getDefinitions().map(d => d.getContainerName());
      };

      expect(containerNameOf("m")).to.deep.equal(["C"]);
      expect(containerNameOf("p")).to.deep.equal(["I"]);
      expect(containerNameOf("A")).to.deep.equal(["E"]);
      expect(containerNameOf("v")).to.deep.equal(["N"]);
      expect(containerNameOf("om")).to.deep.equal(["obj"]);
      // a class container is not qualified by the namespaces around it, while an
      // enum or interface container is — the `typescript` package did the same
      expect(containerNameOf("icm")).to.deep.equal(["IC"]);
      expect(containerNameOf("IC")).to.deep.equal(["Outer.Inner"]);
      expect(containerNameOf("X")).to.deep.equal(["Outer.Inner.IE"]);
      // what a file declares has no container
      expect(containerNameOf("topFn")).to.deep.equal([""]);
    });

    it("should get the container name of a definition that has no name of its own", () => {
      const { sourceFile } = getInfoFromText(
        "namespace NN { export class NC { constructor(a: number) {} } }\nnew NN.NC(1);\n"
          + "interface CY { (): void }\ndeclare const cy: CY;\ncy();\n"
          + "declare function Inject(): any;\nclass DEC { constructor(@Inject() dp: number) {} }\n"
          + "class SB { static { const inBlock = 1; inBlock; } }\n"
          + "const CE = class { cm() {} };\nnew CE().cm();\n",
      );
      const containerNameOf = (name: string) => {
        const identifiers = sourceFile.getDescendantsOfKind(SyntaxKind.Identifier).filter(i => i.getText() === name);
        return identifiers[identifiers.length - 1].getDefinitions().map(d => d.getContainerName());
      };

      // a constructor and a call signature have no name, so they must not be
      // mistaken for the name of what declares them
      expect(containerNameOf("NC")).to.deep.equal(["NN", "NC"]);
      expect(containerNameOf("cy")).to.deep.equal(["", "CY"]);
      // a decorator is not what makes a parameter a property
      expect(containerNameOf("dp")).to.deep.equal([""]);
      expect(containerNameOf("inBlock")).to.deep.equal([""]);
      // an unnamed class is named after the variable it is written in
      expect(containerNameOf("cm")).to.deep.equal(["CE"]);
    });

    it("should get the container name of a definition in an ambient module or a global augmentation", () => {
      const { sourceFile } = getInfoFromText(
        "declare module \"bar\" {\n  interface BI { bp: number }\n  enum BE { M }\n  class BC { bcm(): void }\n}\n"
          + "declare module 'sq' { export const sqv: number }\n"
          + "declare global {\n  class GCl { gclm(): void }\n  interface GI { gm(): void }\n}\nexport {};\n",
      );
      const containerNameOf = (name: string) => {
        const identifiers = sourceFile.getDescendantsOfKind(SyntaxKind.Identifier).filter(i => i.getText() === name);
        return identifiers[identifiers.length - 1].getDefinitions().map(d => d.getContainerName());
      };

      // an ambient module ends the namespace chain rather than joining it
      expect(containerNameOf("bp")).to.deep.equal(["BI"]);
      expect(containerNameOf("M")).to.deep.equal(["BE"]);
      expect(containerNameOf("bcm")).to.deep.equal(["BC"]);
      expect(containerNameOf("BI")).to.deep.equal([`"bar"`]);
      // a single quoted module name is reported double quoted, as it always was
      expect(containerNameOf("sqv")).to.deep.equal([`"sq"`]);
      // so does `declare global`, but it names itself when it is the container
      expect(containerNameOf("gm")).to.deep.equal(["GI"]);
      expect(containerNameOf("GCl")).to.deep.equal(["global"]);
    });

    it("should name the module container of a definition its own file declares", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("/mod.ts", "export function fn() {}\nexport class Cls { m() {} }\n");
      project.createSourceFile("/dir/sub.ts", "export function deep() {}\n");
      project.createSourceFile("/node_modules/pkg/package.json", `{ "name": "pkg", "types": "index.d.ts" }`);
      project.createSourceFile("/node_modules/pkg/index.d.ts", "export declare function pkgFn(): void;\n");
      const sourceFile = project.createSourceFile(
        "/dir/main.ts",
        `import { fn, Cls } from "../mod";\nimport { deep } from "./sub";\nimport { pkgFn } from "pkg";\n`
          + "fn();\nnew Cls().m();\ndeep();\npkgFn();\nfunction local() {}\nlocal();\n",
      );
      const containerNameOf = (name: string) => {
        const identifiers = sourceFile.getDescendantsOfKind(SyntaxKind.Identifier).filter(i => i.getText() === name);
        return identifiers[identifiers.length - 1].getDefinitions().map(d => d.getContainerName());
      };

      // a declaration a file holds directly is contained by that file's module,
      // which is named as the asking file would import it
      expect(containerNameOf("fn")).to.deep.equal([`"../mod"`]);
      expect(containerNameOf("deep")).to.deep.equal([`"./sub"`]);
      // a package under node_modules is named rather than pathed
      expect(containerNameOf("pkgFn")).to.deep.equal([`"pkg"`]);
      // a member is still contained by what declares it, not by the file
      expect(containerNameOf("m")).to.deep.equal(["Cls"]);
      // and a local declaration has no container at all
      expect(containerNameOf("local")).to.deep.equal([""]);
    });

    it("should qualify a namespace container only as far as the asking position needs", () => {
      const { sourceFile, project } = getInfoFromText(
        "namespace Outer {\n"
          + "  export namespace Inner { export const iv = 1; export enum IE { X } }\n"
          + "  export function useInner() { Inner.iv; Inner.IE.X; }\n"
          + "  export namespace Deep { export function fromDeep() { Inner.iv; } }\n"
          + "}\n"
          + "namespace Other { export function fromOther() { Outer.Inner.iv; } }\n"
          + "Outer.Inner.iv;\nOuter.Inner.IE.X;\n",
        { filePath: "/a.ts" },
      );
      const otherFile = project.createSourceFile("/b.ts", "Outer.Inner.iv;\nnamespace Outer { export function inB() { Inner.iv; } }\n");
      const containerNamesOf = (file: typeof sourceFile, name: string) =>
        file.getDescendantsOfKind(SyntaxKind.Identifier)
          .filter(identifier => identifier.getText() === name)
          .map(identifier => identifier.getDefinitions().map(d => d.getContainerName()).join("|"));

      // the declaration itself, then from `Outer`, from `Outer.Deep`, from
      // `Other`, and from the file's top level
      expect(containerNamesOf(sourceFile, "iv")).to.deep.equal(["Inner", "Inner", "Inner", "Outer.Inner", "Outer.Inner"]);
      expect(containerNamesOf(sourceFile, "X")).to.deep.equal(["IE", "Inner.IE", "Outer.Inner.IE"]);
      // namespaces merge across files, so being inside `Outer` in another file counts
      expect(containerNamesOf(otherFile, "iv")).to.deep.equal(["Outer.Inner", "Inner"]);
    });

    // every expectation below was measured against ts-morph 28.0.0
    function getDefinitionKindsOf(sourceFile: SourceFile, name: string) {
      const identifiers = sourceFile.getDescendantsOfKind(SyntaxKind.Identifier).filter(identifier => identifier.getText() === name);
      return identifiers[identifiers.length - 1].getDefinitions().map(definition => definition.getKind());
    }

    it("should say which keyword declares a variable definition", () => {
      const { sourceFile } = getInfoFromText(
        "const cv = 1;\ncv;\nlet lv = 1;\nlv;\nvar vv = 1;\nvv;\n"
          + "export const ecv = 1;\necv;\nexport let elv = 1;\nelv;\nexport var evv = 1;\nevv;\n"
          + "declare const dcv: number;\ndcv;\ndeclare var dvv: number;\ndvv;\n"
          + "const { dp } = { dp: 1 };\ndp;\nfor (const fc of [1]) { fc; }\ntry {} catch (ce) { ce; }\n"
          + "const CE = class {};\nconst ceRef = CE;\nfunction body() { const bc = 1; var bv = 1; return bc + bv; }\n",
      );

      expect(getDefinitionKindsOf(sourceFile, "cv")).to.deep.equal([ts.ScriptElementKind.constElement]);
      expect(getDefinitionKindsOf(sourceFile, "lv")).to.deep.equal([ts.ScriptElementKind.letElement]);
      expect(getDefinitionKindsOf(sourceFile, "vv")).to.deep.equal([ts.ScriptElementKind.variableElement]);
      expect(getDefinitionKindsOf(sourceFile, "ecv")).to.deep.equal([ts.ScriptElementKind.constElement]);
      expect(getDefinitionKindsOf(sourceFile, "elv")).to.deep.equal([ts.ScriptElementKind.letElement]);
      expect(getDefinitionKindsOf(sourceFile, "evv")).to.deep.equal([ts.ScriptElementKind.variableElement]);
      expect(getDefinitionKindsOf(sourceFile, "dcv")).to.deep.equal([ts.ScriptElementKind.constElement]);
      expect(getDefinitionKindsOf(sourceFile, "dvv")).to.deep.equal([ts.ScriptElementKind.variableElement]);
      // the keyword belongs to the declaration list, so a destructured name and a
      // name bound by a `for` both read it from further up
      expect(getDefinitionKindsOf(sourceFile, "dp")).to.deep.equal([ts.ScriptElementKind.constElement]);
      expect(getDefinitionKindsOf(sourceFile, "fc")).to.deep.equal([ts.ScriptElementKind.constElement]);
      // a catch clause variable has no keyword of its own
      expect(getDefinitionKindsOf(sourceFile, "ce")).to.deep.equal([ts.ScriptElementKind.variableElement]);
      expect(getDefinitionKindsOf(sourceFile, "CE")).to.deep.equal([ts.ScriptElementKind.constElement]);
      // 28.0.0 said "local var" for a variable written in a function body, which
      // is not a kind that survived; see tsgo-wasm/BREAKING-CHANGES.md
      expect(getDefinitionKindsOf(sourceFile, "bc")).to.deep.equal([ts.ScriptElementKind.constElement]);
      expect(getDefinitionKindsOf(sourceFile, "bv")).to.deep.equal([ts.ScriptElementKind.variableElement]);
    });

    it("should say a definition is a parameter rather than a variable", () => {
      const { sourceFile } = getInfoFromText(
        "function f(p: number) { return p; }\n"
          + "function g({ op }: { op: number }) { return op; }\nfunction h([ap]: number[]) { return ap; }\n",
      );

      expect(getDefinitionKindsOf(sourceFile, "p")).to.deep.equal([ts.ScriptElementKind.parameterElement]);
      // a name destructured out of a parameter is still a parameter
      expect(getDefinitionKindsOf(sourceFile, "op")).to.deep.equal([ts.ScriptElementKind.parameterElement]);
      expect(getDefinitionKindsOf(sourceFile, "ap")).to.deep.equal([ts.ScriptElementKind.parameterElement]);
    });

    it("should say what a merged declaration is as a value before what it is as a type", () => {
      const { sourceFile } = getInfoFromText(
        "function fn() {}\nnamespace fn { export const a = 1; }\nconst fnRef = fn;\n"
          + "namespace nf { export const a = 1; }\nfunction nf() {}\nconst nfRef = nf;\n"
          + "interface I { x: number }\nfunction I() {}\nconst iRef = I;\n"
          + "class C {}\nnamespace C { export const a = 1; }\nconst cRef = C;\n"
          + "enum E { A }\nnamespace E { export const a = 1; }\nconst eRef = E;\n"
          + "namespace ns { export const a = 1; }\nconst nsRef = ns;\n",
      );

      // a function merged with a namespace is a function whichever is written first
      expect(getDefinitionKindsOf(sourceFile, "fn")).to.deep.equal([ts.ScriptElementKind.functionElement, ts.ScriptElementKind.functionElement]);
      expect(getDefinitionKindsOf(sourceFile, "nf")).to.deep.equal([ts.ScriptElementKind.functionElement, ts.ScriptElementKind.functionElement]);
      expect(getDefinitionKindsOf(sourceFile, "I")).to.deep.equal([ts.ScriptElementKind.functionElement, ts.ScriptElementKind.functionElement]);
      expect(getDefinitionKindsOf(sourceFile, "C")).to.deep.equal([ts.ScriptElementKind.class, ts.ScriptElementKind.class]);
      expect(getDefinitionKindsOf(sourceFile, "E")).to.deep.equal([ts.ScriptElementKind.enumElement, ts.ScriptElementKind.enumElement]);
      // and a namespace that is nothing else is still a module
      expect(getDefinitionKindsOf(sourceFile, "ns")).to.deep.equal([ts.ScriptElementKind.moduleElement]);
    });

    it("should say what kind of element every other definition is", () => {
      const { sourceFile } = getInfoFromText(
        "type T = number;\nlet t: T;\ninterface I { ip: number }\nlet i: I;\ni.ip;\n"
          + "enum E { A }\nE.A;\nclass C { m() {} p = 1; get g() { return 1; } set s(v: number) {} }\n"
          + "declare const c: C;\nc.m();\nc.p;\nc.g;\nc.s = 1;\n"
          + "function tp<TP>(a: TP) { return a; }\nfunction fn() {}\nconst fnRef = fn;\nconst obj = { op: 1 };\nobj.op;\n",
      );

      expect(getDefinitionKindsOf(sourceFile, "T")).to.deep.equal([ts.ScriptElementKind.typeElement]);
      expect(getDefinitionKindsOf(sourceFile, "I")).to.deep.equal([ts.ScriptElementKind.interfaceElement]);
      expect(getDefinitionKindsOf(sourceFile, "E")).to.deep.equal([ts.ScriptElementKind.enumElement]);
      expect(getDefinitionKindsOf(sourceFile, "A")).to.deep.equal([ts.ScriptElementKind.enumMemberElement]);
      expect(getDefinitionKindsOf(sourceFile, "C")).to.deep.equal([ts.ScriptElementKind.class]);
      expect(getDefinitionKindsOf(sourceFile, "m")).to.deep.equal([ts.ScriptElementKind.memberFunctionElement]);
      expect(getDefinitionKindsOf(sourceFile, "p")).to.deep.equal([ts.ScriptElementKind.memberVariableElement]);
      expect(getDefinitionKindsOf(sourceFile, "ip")).to.deep.equal([ts.ScriptElementKind.memberVariableElement]);
      expect(getDefinitionKindsOf(sourceFile, "op")).to.deep.equal([ts.ScriptElementKind.memberVariableElement]);
      expect(getDefinitionKindsOf(sourceFile, "g")).to.deep.equal([ts.ScriptElementKind.memberGetAccessorElement]);
      expect(getDefinitionKindsOf(sourceFile, "s")).to.deep.equal([ts.ScriptElementKind.memberSetAccessorElement]);
      expect(getDefinitionKindsOf(sourceFile, "TP")).to.deep.equal([ts.ScriptElementKind.typeParameterElement]);
      expect(getDefinitionKindsOf(sourceFile, "fn")).to.deep.equal([ts.ScriptElementKind.functionElement]);
    });

    it("should say what kind of element a definition reached through an import is", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("/kinds.ts", "export const ec = 1;\nexport function ef() {}\nexport class EC {}\n");
      project.createSourceFile("/reexport.ts", `export { ec } from "./kinds";\n`);
      const sourceFile = project.createSourceFile(
        "/importer.ts",
        `import { ec, ef, EC } from "./kinds";\nimport { ec as rc } from "./reexport";\nec;\nef;\nEC;\nrc;\n`,
      );

      // a definition is what the import resolves to, so it is never an alias
      expect(getDefinitionKindsOf(sourceFile, "ec")).to.deep.equal([ts.ScriptElementKind.constElement]);
      expect(getDefinitionKindsOf(sourceFile, "ef")).to.deep.equal([ts.ScriptElementKind.functionElement]);
      expect(getDefinitionKindsOf(sourceFile, "EC")).to.deep.equal([ts.ScriptElementKind.class]);
      expect(getDefinitionKindsOf(sourceFile, "rc")).to.deep.equal([ts.ScriptElementKind.constElement]);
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

    it("should get what kind of element each implementation is", () => {
      const { sourceFile } = getInfoFromText(
        "interface I { m(): void; }\nclass A implements I { m(): void {} }\nconst obj: I = { m() {} };\n",
      );
      const implementationKindsOf = (name: string) =>
        sourceFile.getDescendantsOfKind(SyntaxKind.Identifier)
          .filter(identifier => identifier.getText() === name)[0]
          .getImplementations().map(implementation => implementation.getKind());

      // an object literal implements an interface without declaring a symbol that says so
      expect(implementationKindsOf("I")).to.deep.equal(["class", "interface"]);
      expect(implementationKindsOf("m")).to.deep.equal(["method", "method"]);
    });

    it("should get display parts for each implementation", () => {
      const { sourceFile } = getInfoFromText(
        "interface I { m(): void; }\nclass A implements I { m(): void {} }\n",
      );
      const methodIdent = sourceFile.getInterfaceOrThrow("I").getMethodOrThrow("m").getNameNode().asKindOrThrow(SyntaxKind.Identifier);
      const implementations = methodIdent.getImplementations();

      expect(implementations.length).to.equal(1);
      const displayText = implementations[0].getDisplayParts().map(p => p.getText()).join("");
      expect(displayText).to.contain("A.m");
      expect(implementations[0].getDisplayParts().some(p => p.getKind() === "method name")).to.be.true;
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
      // tsgo splits the display text into fewer runs than the `typescript` package
      // did: the keyword carries the space that followed it rather than the space
      // being a run of its own
      expect(definition.getDisplayParts()[0].getText()).to.equal("function "); // only bother testing the first one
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
      // tsgo reports both the export assignment and the called arrow function signature
      doAnonymousDefaultExportTest("export default () => 5;", "value();", [
        { kind: SyntaxKind.ExportAssignment, text: "export default () => 5;" },
        { kind: SyntaxKind.ArrowFunction, text: "() => 5" },
      ]);
      doAnonymousDefaultExportTest("export default (x: number) => x;", "value(1);", [
        { kind: SyntaxKind.ExportAssignment, text: "export default (x: number) => x;" },
        { kind: SyntaxKind.ArrowFunction, text: "(x: number) => x" },
      ]);
      doAnonymousDefaultExportTest("export default x => x;", "value(1);", [
        { kind: SyntaxKind.ExportAssignment, text: "export default x => x;" },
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
