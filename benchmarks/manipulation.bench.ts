import { Project, SyntaxKind } from "ts-morph";
import { createRichModuleText } from "./fixtures.ts";

const richText = createRichModuleText(4, 8, 20);

Deno.bench({
  name: "SourceFile insert & remove statements with wrapped siblings",
  group: "manipulation:statements",
  fn() {
    const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
    const sf = project.createSourceFile("/src/edit.ts", richText);
    const firstClass = sf.getClassOrThrow("Service0");
    const lastClass = sf.getClassOrThrow("Service3");

    for (let i = 0; i < 10; i++) {
      const added = sf.insertStatements(0, `const temp${i} = ${i};`);
      added[0].remove();
    }

    if (firstClass.wasForgotten() || lastClass.wasForgotten())
      throw new Error("unexpected forgotten node");
  },
});

Deno.bench({
  name: "ClassDeclaration add & remove methods (with pre-wrapped members)",
  group: "manipulation:class-members",
  fn() {
    const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
    const sf = project.createSourceFile("/src/edit.ts", richText);
    const cls = sf.getClassOrThrow("Service2");
    const existing = cls.getMethodOrThrow("runTask0");

    for (let i = 0; i < 10; i++) {
      const added = cls.addMethod({
        name: `extraMethod${i}`,
        parameters: [{ name: "x", type: "number" }],
        returnType: "number",
        statements: "return x + 1;",
      });
      added.remove();
    }

    if (existing.wasForgotten())
      throw new Error("unexpected forgotten method");
  },
});

Deno.bench({
  name: "Comma-separated add & remove (object properties & named imports)",
  group: "manipulation:comma-separated",
  fn() {
    const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
    const sf = project.createSourceFile("/src/edit.ts", richText);
    const obj = sf.getVariableDeclarationOrThrow("configObject").getInitializerIfKindOrThrow(SyntaxKind.ObjectLiteralExpression);
    const imp = sf.getImportDeclarationOrThrow("./module0");

    for (let i = 0; i < 10; i++) {
      const prop = obj.addPropertyAssignment({ name: `added${i}`, initializer: String(i) });
      prop.remove();
      const spec = imp.addNamedImport(`extra${i}`);
      spec.remove();
    }
  },
});

Deno.bench({
  name: "ChildOrderableNode#setOrder on statements and class members",
  group: "manipulation:reorder",
  fn() {
    const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
    const sf = project.createSourceFile("/src/edit.ts", richText);
    const cls = sf.getClassOrThrow("Service1");
    const methods = cls.getMethods();

    for (let i = 0; i < 8; i++) {
      methods[0].setOrder(methods.length - 1);
      methods[0].setOrder(0);
    }
  },
});

Deno.bench({
  name: "Identifier#rename across file",
  group: "manipulation:rename",
  fn() {
    const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
    const sf = project.createSourceFile("/src/edit.ts", richText);
    const iface = sf.getInterfaceOrThrow("LargeConfig");
    iface.rename("RenamedLargeConfig");
    iface.rename("LargeConfig");
  },
});

Deno.bench({
  name: "SourceFile#formatText",
  group: "manipulation:format",
  fn() {
    const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
    const sf = project.createSourceFile("/src/format.ts", "export class A{foo(x:number,y:string){const a={x:1,y:2};return a.x+x;}}\n".repeat(20));
    sf.formatText();
  },
});

Deno.bench({
  name: "Structure printers (addClasses + addInterfaces + addImportDeclarations)",
  group: "manipulation:structure-printers",
  fn() {
    const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
    const sf = project.createSourceFile("/src/generated.ts", "");

    sf.addImportDeclarations(
      Array.from({ length: 15 }, (_, i) => ({
        moduleSpecifier: `./dep${i}`,
        namedImports: [`alpha${i}`, `beta${i}`, { name: `gamma${i}`, alias: `g${i}` }],
      })),
    );

    sf.addInterfaces(
      Array.from({ length: 10 }, (_, i) => ({
        name: `Model${i}`,
        isExported: true,
        docs: [{ description: `Model ${i} description.`, tags: [{ tagName: "remarks", text: "Generated." }] }],
        properties: Array.from({ length: 8 }, (_, j) => ({
          name: `field${j}`,
          type: j % 2 === 0 ? "string" : "number",
          hasQuestionToken: j % 3 === 0,
        })),
      })),
    );

    sf.addClasses(
      Array.from({ length: 5 }, (_, i) => ({
        name: `Repo${i}`,
        isExported: true,
        properties: [{ name: "items", type: `Model${i}[]`, initializer: "[]" }],
        methods: Array.from({ length: 5 }, (_, j) => ({
          name: `handle${j}`,
          parameters: [
            { name: "id", type: "number" },
            { name: "item", type: `Model${i}` },
          ],
          returnType: "boolean",
          statements: `return id >= 0 && item != null;`,
        })),
      })),
    );

    if (sf.getFullText().length === 0)
      throw new Error("expected generated text");
  },
});

Deno.bench({
  name: "Project#forgetNodesCreatedInBlock + Node#forgetDescendants",
  group: "manipulation:forget",
  fn() {
    const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
    const sf = project.createSourceFile("/src/edit.ts", richText);
    for (let i = 0; i < 5; i++) {
      project.forgetNodesCreatedInBlock(() => {
        sf.getClasses().forEach(c => c.getMethods());
      });
    }
    sf.forgetDescendants();
  },
});
