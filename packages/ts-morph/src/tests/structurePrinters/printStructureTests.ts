import { errors } from "@ts-morph/common";
import { expect } from "chai";
import { printStructure, Project, Scope, StructureKind } from "../../main";

describe("printStructure", () => {
  it("should print a class declaration", () => {
    const result = printStructure({
      kind: StructureKind.Class,
      name: "MyClass",
      isExported: true,
      properties: [{ name: "myProp", type: "string" }],
    });
    expect(result).to.equal("export class MyClass {\n    myProp: string;\n}");
  });

  it("should print an interface declaration", () => {
    const result = printStructure({
      kind: StructureKind.Interface,
      name: "MyInterface",
      properties: [{ name: "value", type: "number" }],
    });
    expect(result).to.equal("interface MyInterface {\n    value: number;\n}");
  });

  it("should print a function declaration", () => {
    const result = printStructure({
      kind: StructureKind.Function,
      name: "myFunc",
      parameters: [{ name: "x", type: "number" }],
      returnType: "string",
    });
    expect(result).to.equal("function myFunc(x: number): string {\n}");
  });

  it("should print an enum declaration", () => {
    const result = printStructure({
      kind: StructureKind.Enum,
      name: "MyEnum",
      members: [{ name: "A", value: 0 }, { name: "B", value: 1 }],
    });
    expect(result).to.equal("enum MyEnum {\n    A = 0,\n    B = 1\n}");
  });

  it("should print a type alias", () => {
    const result = printStructure({
      kind: StructureKind.TypeAlias,
      name: "MyType",
      type: "string | number",
    });
    expect(result).to.equal("type MyType = string | number;");
  });

  it("should print a variable statement", () => {
    const result = printStructure({
      kind: StructureKind.VariableStatement,
      declarationKind: undefined,
      declarations: [{ name: "x", initializer: "5" }],
    });
    expect(result).to.equal("let x = 5;");
  });

  it("should print an import declaration", () => {
    const result = printStructure({
      kind: StructureKind.ImportDeclaration,
      moduleSpecifier: "./foo",
      namedImports: ["Bar", "Baz"],
    });
    expect(result).to.equal(`import { Bar, Baz } from "./foo";`);
  });

  it("should print an import equals declaration", () => {
    expect(printStructure({
      kind: StructureKind.ImportEquals,
      name: "foo",
      moduleReference: `require("./foo")`,
    })).to.equal(`import foo = require("./foo");`);

    expect(printStructure({
      kind: StructureKind.ImportEquals,
      docs: [{ description: "Doc" }],
      isExported: true,
      isTypeOnly: true,
      name: "Bar",
      moduleReference: "Namespace.Bar",
    })).to.equal("/** Doc */\nexport import type Bar = Namespace.Bar;");

    expect(printStructure({
      kind: StructureKind.ImportEquals,
      name: "foo",
      moduleReference: writer => writer.write("require(").quote("./foo").write(")"),
    }, { useSingleQuote: true })).to.equal(`import foo = require('./foo');`);

    expect(() =>
      printStructure({
        kind: StructureKind.ImportEquals,
        name: "foo",
        moduleReference: "A.B",
        isDefaultExport: true,
      })
    ).to.throw(errors.InvalidOperationError, "An import equals declaration cannot have a default export modifier.");
  });

  it("should print a deferred import declaration", () => {
    const result = printStructure({
      kind: StructureKind.ImportDeclaration,
      isDeferred: true,
      namespaceImport: "ns",
      moduleSpecifier: "./foo",
    });
    expect(result).to.equal(`import defer * as ns from "./foo";`);
  });

  it("should throw when printing an invalid deferred import declaration", () => {
    expect(() =>
      printStructure({
        kind: StructureKind.ImportDeclaration,
        isTypeOnly: true,
        isDeferred: true,
        namespaceImport: "ns",
        moduleSpecifier: "./foo",
      })
    ).to.throw(errors.InvalidOperationError, "An import declaration cannot be both type-only and deferred.");
    expect(() =>
      printStructure({
        kind: StructureKind.ImportDeclaration,
        isDeferred: true,
        moduleSpecifier: "./foo",
      })
    ).to.throw(errors.InvalidOperationError, "A deferred import declaration must have a namespace import.");
  });

  it("should print an export declaration", () => {
    const result = printStructure({
      kind: StructureKind.ExportDeclaration,
      moduleSpecifier: "./foo",
      namedExports: ["Bar"],
    });
    expect(result).to.equal(`export { Bar } from "./foo";`);
  });

  it("should round-trip string literal module export names and import attributes", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile(
      "test.ts",
      [
        `import { "a-b" as alias, default as def } from "./m" with { "my-attr": "val" };`,
        `export { "a-b" as "c-d", default as default } from "./m";`,
        `export * as "a-b" from "./m";`,
        `export * as "" from "./m";`,
        `export * as " " from "./m";`,
        `export * as "\\"a\\"" from "./m";`,
        `export * as 'a-b' from "./m";`,
      ].join("\n"),
    );

    const importDecl = sourceFile.getImportDeclarations()[0];
    expect(printStructure(importDecl.getNamedImports()[0].getStructure())).to.equal(`"a-b" as alias`);
    expect(printStructure(importDecl.getNamedImports()[0].getStructure(), { useSingleQuote: true })).to.equal(`'a-b' as alias`);
    expect(printStructure(importDecl.getNamedImports()[1].getStructure())).to.equal(`default as def`);
    expect(printStructure(importDecl.getStructure())).to.equal(
      `import { "a-b" as alias, default as def } from "./m" with {\n    "my-attr": "val"\n};`,
    );

    const [namedExportDecl, nsExportDecl, emptyNsExportDecl, spaceNsExportDecl, escapedQuoteNsExportDecl, singleQuoteNsExportDecl] = sourceFile
      .getExportDeclarations();
    expect(printStructure(namedExportDecl.getNamedExports()[0].getStructure())).to.equal(`"a-b" as "c-d"`);
    expect(printStructure(namedExportDecl.getNamedExports()[1].getStructure())).to.equal(`default as default`);
    expect(printStructure(namedExportDecl.getStructure())).to.equal(`export { "a-b" as "c-d", default as default } from "./m";`);
    expect(printStructure(nsExportDecl.getStructure())).to.equal(`export * as "a-b" from "./m";`);
    expect(printStructure(emptyNsExportDecl.getStructure())).to.equal(`export * as "" from "./m";`);
    expect(printStructure(spaceNsExportDecl.getStructure())).to.equal(`export * as " " from "./m";`);
    expect(printStructure(escapedQuoteNsExportDecl.getStructure())).to.equal(`export * as "\\"a\\"" from "./m";`);
    expect(printStructure(singleQuoteNsExportDecl.getStructure())).to.equal(`export * as 'a-b' from "./m";`);
    expect(printStructure({ kind: StructureKind.ExportDeclaration, namespaceExport: "a-b", moduleSpecifier: "./m" }, { useSingleQuote: true })).to.equal(
      `export * as 'a-b' from './m';`,
    );

    expect(printStructure({ kind: StructureKind.ImportAttribute, name: "my-attr", value: `"val"` })).to.equal(`"my-attr": "val"`);
    expect(printStructure({ kind: StructureKind.ImportAttribute, name: "my-attr", value: `'val'` }, { useSingleQuote: true })).to.equal(`'my-attr': 'val'`);
  });

  it("should print a source file structure", () => {
    const result = printStructure({
      kind: StructureKind.SourceFile,
      statements: [
        { kind: StructureKind.ImportDeclaration, moduleSpecifier: "./foo", defaultImport: "Foo" },
        { kind: StructureKind.ImportEquals, name: "bar", moduleReference: `require("./bar")` },
        { kind: StructureKind.Class, name: "MyClass" },
      ],
    });
    expect(result).to.equal(`import Foo from "./foo";\nimport bar = require("./bar");\n\nclass MyClass {\n}\n`);
  });

  it("should print a decorator", () => {
    const result = printStructure({
      kind: StructureKind.Decorator,
      name: "Injectable",
    });
    expect(result).to.equal("@Injectable");
  });

  it("should print get and set accessors with override modifier", () => {
    expect(printStructure({
      kind: StructureKind.GetAccessor,
      hasOverrideKeyword: true,
      name: "value",
      returnType: "string",
      statements: [`return "a";`],
    })).to.equal(`override get value(): string {\n    return "a";\n}`);

    expect(printStructure({
      kind: StructureKind.GetAccessor,
      scope: Scope.Public,
      isStatic: true,
      hasOverrideKeyword: true,
      name: "value",
      returnType: "string",
    })).to.equal("public static override get value(): string {\n}");

    expect(printStructure({
      kind: StructureKind.GetAccessor,
      scope: Scope.Protected,
      isAbstract: true,
      hasOverrideKeyword: true,
      name: "value",
      returnType: "string",
    })).to.equal("protected abstract override get value(): string;");

    expect(printStructure({
      kind: StructureKind.SetAccessor,
      hasOverrideKeyword: true,
      name: "value",
      parameters: [{ name: "v", type: "string" }],
    })).to.equal("override set value(v: string) {\n}");

    expect(printStructure({
      kind: StructureKind.SetAccessor,
      scope: Scope.Public,
      isStatic: true,
      hasOverrideKeyword: true,
      name: "value",
      parameters: [{ name: "v", type: "string" }],
    })).to.equal("public static override set value(v: string) {\n}");

    expect(printStructure({
      kind: StructureKind.SetAccessor,
      scope: Scope.Protected,
      isAbstract: true,
      hasOverrideKeyword: true,
      name: "value",
      parameters: [{ name: "v", type: "string" }],
    })).to.equal("protected abstract override set value(v: string);");
  });

  it("should print an index signature with a writer keyType", () => {
    const result = printStructure({
      kind: StructureKind.IndexSignature,
      keyName: "k",
      keyType: writer => writer.write("string | number"),
      returnType: writer => writer.write("boolean"),
    });
    expect(result).to.equal("[k: string | number]: boolean;");
  });

  it("should print a binding element", () => {
    expect(printStructure({
      kind: StructureKind.BindingElement,
      propertyName: "prop",
      name: "alias",
      initializer: "1",
    })).to.equal("prop: alias = 1");
    expect(printStructure({
      kind: StructureKind.BindingElement,
      name: "rest",
      isRest: true,
    })).to.equal("...rest");
  });

  it("should print a case clause", () => {
    const result = printStructure({
      kind: StructureKind.CaseClause,
      expression: "5",
      statements: ["console.log(5);", "break;"],
    });
    expect(result).to.equal("case 5:\n    console.log(5);\n    break;");
  });

  it("should print a default clause", () => {
    const result = printStructure({
      kind: StructureKind.DefaultClause,
      statements: ["break;"],
    }, { indentNumberOfSpaces: 2 });
    expect(result).to.equal("default:\n  break;");
  });

  it("should print a JSX element structure", () => {
    const result = printStructure({
      kind: StructureKind.JsxElement,
      name: "div",
      attributes: [
        { name: "className", initializer: `"card"` },
        { kind: StructureKind.JsxSpreadAttribute, expression: "props" },
      ],
      children: [
        { name: "h1", bodyText: "Title" },
        { kind: StructureKind.JsxSelfClosingElement, name: "hr" },
        "{content}",
        writer => writer.write("<span>footer</span>"),
      ],
    });
    expect(result).to.equal([
      `<div className="card" {...props}>`,
      `    <h1>`,
      `        Title`,
      `    </h1>`,
      `    <hr />`,
      `    {content}`,
      `    <span>footer</span>`,
      `</div>`,
    ].join("\n"));
  });

  it("should print a JSX self-closing element structure", () => {
    const result = printStructure({
      kind: StructureKind.JsxSelfClosingElement,
      name: "Input",
      attributes: [{ name: "type", initializer: `"text"` }],
    });
    expect(result).to.equal(`<Input type="text" />`);
  });

  it("should print JSX elements and self-closing elements with typeArguments", () => {
    expect(printStructure({
      kind: StructureKind.JsxElement,
      name: "Select",
      typeArguments: ["string", "number"],
      attributes: [{ name: "value", initializer: "{selected}" }],
      children: [{ kind: StructureKind.JsxSelfClosingElement, name: "Option", typeArguments: ["string"] }],
    })).to.equal("<Select<string, number> value={selected}>\n    <Option<string> />\n</Select>");

    expect(printStructure({
      kind: StructureKind.JsxSelfClosingElement,
      name: "Select",
      typeArguments: ["Item"],
      attributes: [{ name: "items", initializer: "{items}" }],
    })).to.equal("<Select<Item> items={items} />");
  });

  it("should print a JSX fragment structure", () => {
    expect(printStructure({ kind: StructureKind.JsxFragment })).to.equal("<></>");
    expect(printStructure({
      kind: StructureKind.JsxFragment,
      children: [
        { kind: StructureKind.JsxSelfClosingElement, name: "Header" },
        { name: "main", bodyText: "Body" },
      ],
    }, { indentNumberOfSpaces: 2 })).to.equal([
      "<>",
      "  <Header />",
      "  <main>",
      "    Body",
      "  </main>",
      "</>",
    ].join("\n"));
    expect(printStructure({
      kind: StructureKind.JsxFragment,
      children: [{ name: "div", children: ["hi"] }],
    }, { useTabs: true, newLine: "\r\n" })).to.equal("<>\r\n\t<div>\r\n\t\thi\r\n\t</div>\r\n</>");
  });

  it("should not leak comment or string state across JSX children or closing tags", () => {
    const result = printStructure({
      kind: StructureKind.JsxElement,
      name: "div",
      children: [
        {
          name: "section",
          children: [
            "src/*",
            { kind: StructureKind.JsxSelfClosingElement, name: "br" },
            "Press ` to toggle",
            "Don't use C:\\",
            { kind: StructureKind.JsxSelfClosingElement, name: "span" },
          ],
        },
        {
          kind: StructureKind.JsxFragment,
          bodyText: "Price: `10",
        },
      ],
    });
    expect(result).to.equal([
      "<div>",
      "    <section>",
      "        src/*",
      "        <br />",
      "        Press ` to toggle",
      "        Don't use C:\\",
      "        <span />",
      "    </section>",
      "    <>",
      "        Price: `10",
      "    </>",
      "</div>",
    ].join("\n"));

    const tabCrlfResult = printStructure({
      kind: StructureKind.JsxElement,
      name: "div",
      children: [
        "src/*",
        { kind: StructureKind.JsxSelfClosingElement, name: "br" },
        "Price: `10",
        { kind: StructureKind.JsxSelfClosingElement, name: "hr" },
      ],
    }, { useTabs: true, newLine: "\r\n" });
    expect(tabCrlfResult).to.equal("<div>\r\n\tsrc/*\r\n\t<br />\r\n\tPrice: `10\r\n\t<hr />\r\n</div>");
  });

  it("should handle newline-only JSX children and bodyText consistently", () => {
    expect(printStructure({ kind: StructureKind.JsxElement, name: "div", children: ["\n"] })).to.equal("<div>\n\n</div>");
    expect(printStructure({ kind: StructureKind.JsxElement, name: "div", children: [w => w.newLine()] })).to.equal("<div>\n\n</div>");
    expect(printStructure({ kind: StructureKind.JsxElement, name: "div", children: ["\n", "<span />"] })).to.equal("<div>\n\n    <span />\n</div>");
    expect(printStructure({ kind: StructureKind.JsxElement, name: "div", bodyText: "\n" })).to.equal("<div>\n\n</div>");
  });

  it("should respect indentation options", () => {
    const result = printStructure({
      kind: StructureKind.Class,
      name: "MyClass",
      properties: [{ name: "x", type: "number" }],
    }, { indentNumberOfSpaces: 2 });
    expect(result).to.equal("class MyClass {\n  x: number;\n}");
  });

  it("should respect useTabs option", () => {
    const result = printStructure({
      kind: StructureKind.Class,
      name: "MyClass",
      properties: [{ name: "x", type: "number" }],
    }, { useTabs: true });
    expect(result).to.equal("class MyClass {\n\tx: number;\n}");
  });

  it("should throw for function overload structures", () => {
    expect(() =>
      printStructure({
        kind: StructureKind.FunctionOverload,
      })
    ).to.throw(/cannot be printed standalone/i);
  });

  it("should throw for method overload structures", () => {
    expect(() =>
      printStructure({
        kind: StructureKind.MethodOverload,
        isStatic: false,
      })
    ).to.throw(/cannot be printed standalone/i);
  });

  it("should throw for constructor overload structures", () => {
    expect(() =>
      printStructure({
        kind: StructureKind.ConstructorOverload,
      })
    ).to.throw(/cannot be printed standalone/i);
  });
});
