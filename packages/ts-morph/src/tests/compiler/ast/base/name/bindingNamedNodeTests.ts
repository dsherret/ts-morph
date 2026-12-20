import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { AssertTrue, IsExact } from "conditional-type-checks";
import { BindingName, BindingNamedNode, FunctionDeclaration, Node, RenameOptions, VariableStatement } from "../../../../../compiler";
import { Project } from "../../../../../Project";
import { getInfoFromText } from "../../../testHelpers";

function getInfoFromTextWithFirstVariableDeclaration(text: string) {
  const obj = getInfoFromText<VariableStatement>(text);
  const firstDeclaration = obj.firstChild.getDeclarations()[0];
  return { ...obj, firstDeclaration };
}

describe("BindingNamedNode", () => {
  describe(nameof<BindingNamedNode>("getName"), () => {
    function doTest(text: string, expectedName: string) {
      const { sourceFile } = getInfoFromText(text);
      const node = sourceFile.getDescendants().find(Node.isBindingNamed)!;
      expect(node.getName()).to.equal(expectedName);
    }

    it("should get the name when an identifier", () => {
      doTest(`function test(p) {}`, "p");
    });

    it("should return the text when when an array binding pattern", () => {
      doTest(`function test([p]) {}`, "[p]");
    });

    it("should return the text when an object binding pattern", () => {
      doTest(`function test({p}) {}`, "{p}");
    });
  });

  describe(nameof<BindingNamedNode>("getNameNode"), () => {
    it("should get the name", () => {
      const { firstDeclaration } = getInfoFromTextWithFirstVariableDeclaration("const { a: b } = { a: 1 }");
      const nameNode = firstDeclaration.getNameNode();
      type typeTest = AssertTrue<IsExact<typeof nameNode, BindingName>>;
      expect(nameNode.getText()).to.equal("{ a: b }");
    });
  });

  describe(nameof<BindingNamedNode>("rename"), () => {
    function doRenameTest(text: string, renameText: string, expectedText: string, options?: RenameOptions) {
      const { firstDeclaration, sourceFile } = getInfoFromTextWithFirstVariableDeclaration(text);
      const result = firstDeclaration.rename(renameText, options);
      expect(result).to.equal(firstDeclaration);
      expect(firstDeclaration.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should rename when is an identifier", () => {
      doRenameTest("const a = 5;", "b", "const b = 5;");
    });

    describe("object binding pattern", () => {
      it("should rename shorthand and aliased properties", () => {
        doRenameTest(
          "const { a, b: c } = { a: 1, b: 2 };\n\nconsole.log(a);\nconsole.log(c);",
          "d",
          "const d = { a: 1, b: 2 };\n\nconsole.log(d.a);\nconsole.log(d.b);",
        );
      });

      it("should preserve the declaration node and allow subsequent renames", () => {
        const { firstDeclaration, sourceFile } = getInfoFromTextWithFirstVariableDeclaration(
          "const { a, b: c } = { a: 1, b: 2 };\nconsole.log(a, c);",
        );
        const oldNameNode = firstDeclaration.getNameNode();
        const initializer = firstDeclaration.getInitializerOrThrow();

        const returned = firstDeclaration.rename("d");
        expect(returned).to.equal(firstDeclaration);
        expect(firstDeclaration.wasForgotten()).to.be.false;
        expect(oldNameNode.wasForgotten()).to.be.true;
        expect(initializer.wasForgotten()).to.be.false;
        expect(firstDeclaration.getName()).to.equal("d");
        expect(Node.isIdentifier(firstDeclaration.getNameNode())).to.be.true;
        expect(sourceFile.getFullText()).to.equal("const d = { a: 1, b: 2 };\nconsole.log(d.a, d.b);");

        firstDeclaration.rename("e");
        expect(sourceFile.getFullText()).to.equal("const e = { a: 1, b: 2 };\nconsole.log(e.a, e.b);");
      });

      it("should rename when newName matches an existing destructured variable name", () => {
        doRenameTest(
          "const { a: b } = { a: 1 };\nconsole.log(b);",
          "b",
          "const b = { a: 1 };\nconsole.log(b.a);",
        );
        doRenameTest(
          "const { a } = { a: 1 };\nconst o = { a };",
          "a",
          "const a = { a: 1 };\nconst o = { a: a.a };",
        );
      });

      it("should rename empty object binding patterns and patterns with no references", () => {
        doRenameTest("const {} = obj;", "d", "const d = obj;");
        doRenameTest("const { a, b: c } = { a: 1, b: 2 };", "d", "const d = { a: 1, b: 2 };");
      });

      it("should preserve type annotations, comments, and surrounding syntax", () => {
        doRenameTest(
          "const /* lead */ {\n    a,\n    b: c,\n} /* trail */: { a: number; b: number } = { a: 1, b: 2 };\nconsole.log(a, c);",
          "d",
          "const /* lead */ d /* trail */: { a: number; b: number } = { a: 1, b: 2 };\nconsole.log(d.a, d.b);",
        );
      });

      it("should handle keyword property names", () => {
        doRenameTest(
          "const { default: a, class: b } = obj;\nconsole.log(a, b);",
          "d",
          "const d = obj;\nconsole.log(d.default, d.class);",
        );
      });

      it("should handle string literal, numeric literal, and bigint literal property names", () => {
        doRenameTest(
          `const { "foo-bar": x, 'baz': y, 0: z, 1.5: w, 0n: n } = obj;\nconsole.log(x, y, z, w, n);`,
          "d",
          `const d = obj;\nconsole.log(d["foo-bar"], d['baz'], d[0], d[1.5], d[0n]);`,
        );
      });

      it("should handle computed property names", () => {
        doRenameTest(
          "const { [key]: x, [a + b]: y, [Symbol.iterator]: iter } = obj;\nconsole.log(x, y, iter);",
          "d",
          "const d = obj;\nconsole.log(d[key], d[a + b], d[Symbol.iterator]);",
        );
      });

      it("should substitute earlier bindings referenced inside sibling computed property names", () => {
        doRenameTest(
          "const { a, [a]: b, [b]: c } = obj;\nconsole.log(a, b, c);",
          "d",
          "const d = obj;\nconsole.log(d.a, d[d.a], d[d[d.a]]);",
        );
        doRenameTest(
          "const { a, [fn({ a })]: b } = obj;\nconsole.log(b);",
          "d",
          "const d = obj;\nconsole.log(d[fn({ a: d.a })]);",
        );
      });

      it("should expand shorthand object property references regardless of usePrefixAndSuffixText", () => {
        doRenameTest(
          "const { a, b: c } = { a: 1, b: 2 };\nconst o = { a, c };",
          "d",
          "const d = { a: 1, b: 2 };\nconst o = { a: d.a, c: d.b };",
          { usePrefixAndSuffixText: false },
        );
        doRenameTest(
          "const { a, b: c } = { a: 1, b: 2 };\nconst o = { a, c };",
          "d",
          "const d = { a: 1, b: 2 };\nconst o = { a: d.a, c: d.b };",
          { usePrefixAndSuffixText: true },
        );
      });

      it("should expand shorthand property references in destructuring assignments", () => {
        doRenameTest(
          "let { a } = { a: 1 };\n({ a } = { a: 2 });\n({ a = 3 } = {});",
          "d",
          "let d = { a: 1 };\n({ a: d.a } = { a: 2 });\n({ a: d.a = 3 } = {});",
        );
      });

      it("should not rename source properties, interface properties, shadowed variables, or property accesses", () => {
        const { sourceFile } = getInfoFromText(
          [
            "interface Foo { a: number; }",
            "const src: Foo = { a: 1 };",
            "const { a } = src;",
            "const other = { a: a };",
            "function f() { const a = 2; return a; }",
            "class C { a = a; m() { return this.a + a; } }",
            "console.log(src.a, a);",
          ].join("\n"),
        );
        const decl = sourceFile.getVariableDeclarations()[1];
        decl.rename("d");
        expect(sourceFile.getFullText()).to.equal(
          [
            "interface Foo { a: number; }",
            "const src: Foo = { a: 1 };",
            "const d = src;",
            "const other = { a: d.a };",
            "function f() { const a = 2; return a; }",
            "class C { a = d.a; m() { return this.a + d.a; } }",
            "console.log(src.a, d.a);",
          ].join("\n"),
        );
      });

      it("should preserve sibling variable declarations in the same variable statement", () => {
        const { sourceFile } = getInfoFromText("const { a } = { a: 1 }, { b } = { b: 2 };\nconsole.log(a, b);");
        const [first, second] = sourceFile.getVariableDeclarations();
        first.rename("d1");
        expect(second.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal("const d1 = { a: 1 }, { b } = { b: 2 };\nconsole.log(d1.a, b);");

        second.rename("d2");
        expect(sourceFile.getFullText()).to.equal("const d1 = { a: 1 }, d2 = { b: 2 };\nconsole.log(d1.a, d2.b);");
      });

      it("should rename references inside another destructuring's initializer and computed property name", () => {
        doRenameTest(
          "const { a } = { a: 1 };\nconst { x = a, [a]: y } = other;\nconsole.log(x, y);",
          "d",
          "const d = { a: 1 };\nconst { x = d.a, [d.a]: y } = other;\nconsole.log(x, y);",
        );
      });

      it("should support contextual keywords as newName", () => {
        doRenameTest(
          "const { a } = { a: 1 };\nconsole.log(a);",
          "type",
          "const type = { a: 1 };\nconsole.log(type.a);",
        );
      });
    });

    describe("array binding pattern", () => {
      it("should rename array elements to indexed accesses", () => {
        doRenameTest(
          "const [a, b] = [1, 2];\nconsole.log(a, b);",
          "d",
          "const d = [1, 2];\nconsole.log(d[0], d[1]);",
        );
      });

      it("should account for omitted elements", () => {
        doRenameTest(
          "const [, b, , c] = arr;\nconsole.log(b, c);",
          "d",
          "const d = arr;\nconsole.log(d[1], d[3]);",
        );
      });

      it("should rename empty and hole-only array binding patterns", () => {
        doRenameTest("const [] = arr;", "d", "const d = arr;");
        doRenameTest("const [,] = arr;", "d", "const d = arr;");
      });

      it("should expand shorthand object property references", () => {
        doRenameTest(
          "const [a, , b] = arr;\nconst o = { a, b };",
          "d",
          "const d = arr;\nconst o = { a: d[0], b: d[2] };",
        );
      });

      it("should rename when newName matches an existing element name", () => {
        doRenameTest(
          "const [a, b] = [1, 2];\nconsole.log(a, b);",
          "b",
          "const b = [1, 2];\nconsole.log(b[0], b[1]);",
        );
      });
    });

    describe("nested binding patterns", () => {
      it("should rename nested object and array binding patterns", () => {
        doRenameTest(
          `const { a: { b, c: e }, f: [x, , y] } = obj;\nconsole.log(b, e, x, y);`,
          "d",
          `const d = obj;\nconsole.log(d.a.b, d.a.c, d.f[0], d.f[2]);`,
        );
        doRenameTest(
          `const [[a], { b, "c-d": e }] = arr;\nconsole.log(a, b, e);`,
          "d",
          `const d = arr;\nconsole.log(d[0][0], d[1].b, d[1]["c-d"]);`,
        );
        doRenameTest(
          `const { "a-b": [, [{ [key]: x }]] } = obj;\nconsole.log(x);`,
          "d",
          `const d = obj;\nconsole.log(d["a-b"][1][0][key]);`,
        );
      });

      it("should substitute earlier array elements referenced inside nested computed property names", () => {
        doRenameTest(
          "const [k, { [k]: v }] = arr;\nconsole.log(k, v);",
          "d",
          "const d = arr;\nconsole.log(d[0], d[1][d[0]]);",
        );
      });

      it("should rename a BindingElement whose name is a nested binding pattern", () => {
        {
          const { sourceFile } = getInfoFromText("const { a: { b, c: e } } = obj;\nconsole.log(b, e);");
          const outerEl = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.BindingElement);
          const propNameNode = outerEl.getPropertyNameNodeOrThrow();
          const oldNameNode = outerEl.getNameNode();

          outerEl.rename("d");
          expect(outerEl.wasForgotten()).to.be.false;
          expect(propNameNode.wasForgotten()).to.be.false;
          expect(oldNameNode.wasForgotten()).to.be.true;
          expect(outerEl.getName()).to.equal("d");
          expect(sourceFile.getFullText()).to.equal("const { a: d } = obj;\nconsole.log(d.b, d.c);");
        }
        {
          const { sourceFile } = getInfoFromText("const [[a, b], c] = arr;\nconsole.log(a, b, c);");
          const outerEl = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.BindingElement);
          outerEl.rename("d");
          expect(sourceFile.getFullText()).to.equal("const [d, c] = arr;\nconsole.log(d[0], d[1], c);");
        }
      });

      it("should preserve initializer and rest token on the renamed BindingElement itself", () => {
        {
          const { sourceFile } = getInfoFromText("const { a: { b } = defaultA, c = b } = obj;\nconsole.log(b, c);");
          const outerEl = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.BindingElement);
          outerEl.rename("d");
          expect(sourceFile.getFullText()).to.equal("const { a: d = defaultA, c = d.b } = obj;\nconsole.log(d.b, c);");
        }
        {
          const { sourceFile } = getInfoFromText("const [...[a, b]] = arr;\nconsole.log(a, b);");
          const restEl = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.BindingElement);
          restEl.rename("d");
          expect(sourceFile.getFullText()).to.equal("const [...d] = arr;\nconsole.log(d[0], d[1]);");
        }
      });
    });

    describe("parameters, loops, and catch clauses", () => {
      it("should rename destructured function parameters while preserving types, defaults, and rest tokens", () => {
        {
          const { firstChild, sourceFile } = getInfoFromText<FunctionDeclaration>(
            "function f({ a, b: c }: { a: number; b: number }) { return a + c; }",
          );
          const param = firstChild.getParameters()[0];
          const typeNode = param.getTypeNodeOrThrow();
          param.rename("d");
          expect(param.wasForgotten()).to.be.false;
          expect(typeNode.wasForgotten()).to.be.false;
          expect(param.getName()).to.equal("d");
          expect(sourceFile.getFullText()).to.equal("function f(d: { a: number; b: number }) { return d.a + d.b; }");
        }
        {
          const { firstChild, sourceFile } = getInfoFromText<FunctionDeclaration>(
            "function f([a, b]: [number, number] = [1, 2], c = a) { return a + b + c; }",
          );
          firstChild.getParameters()[0].rename("d");
          expect(sourceFile.getFullText()).to.equal("function f(d: [number, number] = [1, 2], c = d[0]) { return d[0] + d[1] + c; }");
        }
        {
          const { firstChild, sourceFile } = getInfoFromText<FunctionDeclaration>(
            "function f(...[a, b]: [number, string]) { return a + b; }",
          );
          firstChild.getParameters()[0].rename("d");
          expect(sourceFile.getFullText()).to.equal("function f(...d: [number, string]) { return d[0] + d[1]; }");
        }
        {
          const { sourceFile } = getInfoFromText("const f = ({ a, b }: Foo) => ({ a, b });");
          const param = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.Parameter);
          param.rename("d");
          expect(sourceFile.getFullText()).to.equal("const f = (d: Foo) => ({ a: d.a, b: d.b });");
        }
      });

      it("should rename destructured declarations in for-of loops and catch clauses", () => {
        {
          const { sourceFile } = getInfoFromText("for (const { a, b: c } of items) { console.log(a, c); }");
          const decl = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.VariableDeclaration);
          decl.rename("item");
          expect(sourceFile.getFullText()).to.equal("for (const item of items) { console.log(item.a, item.b); }");
        }
        {
          const { sourceFile } = getInfoFromText("try {} catch ({ message }: any) { console.log(message); }");
          const decl = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.VariableDeclaration);
          decl.rename("err");
          expect(sourceFile.getFullText()).to.equal("try {} catch (err: any) { console.log(err.message); }");
        }
      });
    });

    describe("multi-file, exports, namespaces, type queries, JSX, decorators, and options", () => {
      it("should rename references across multiple source files", () => {
        const project = new Project({ useInMemoryFileSystem: true });
        const file1 = project.createSourceFile("file1.ts", "const { a, b: c } = { a: 1, b: 2 };\nconsole.log(a);");
        const file2 = project.createSourceFile("file2.ts", "console.log(a, c);\nconst o = { a, c };");

        file1.getVariableDeclarations()[0].rename("d");

        expect(file1.getFullText()).to.equal("const d = { a: 1, b: 2 };\nconsole.log(d.a);");
        expect(file2.getFullText()).to.equal("console.log(d.a, d.b);\nconst o = { a: d.a, c: d.b };");
      });

      it("should rename exported declarations with local, default-export, and namespace references", () => {
        {
          const { sourceFile } = getInfoFromText("export const { a } = { a: 1 };\nconsole.log(a);\nexport default a;");
          sourceFile.getVariableDeclarations()[0].rename("d");
          expect(sourceFile.getFullText()).to.equal("export const d = { a: 1 };\nconsole.log(d.a);\nexport default d.a;");
        }
        {
          const project = new Project({ useInMemoryFileSystem: true });
          const fileA = project.createSourceFile("a.ts", "export const { a } = { a: 1 };");
          const fileB = project.createSourceFile("b.ts", "import * as m from \"./a\";\nconsole.log(m.a, m[\"a\"], m[`a`]);");

          fileA.getVariableDeclarations()[0].rename("d");

          expect(fileA.getFullText()).to.equal("export const d = { a: 1 };");
          expect(fileB.getFullText()).to.equal("import * as m from \"./a\";\nconsole.log(m.d.a, m[\"d\"].a, m[`d`].a);");
        }
        {
          const project = new Project({ useInMemoryFileSystem: true });
          const fileA = project.createSourceFile("a.ts", "export const [a] = [1];");
          const fileB = project.createSourceFile("b.ts", "import * as m from \"./a\";\nconsole.log(m.a, m['a'], m[`a`]);");

          fileA.getVariableDeclarations()[0].rename("d");

          expect(fileA.getFullText()).to.equal("export const d = [1];");
          expect(fileB.getFullText()).to.equal("import * as m from \"./a\";\nconsole.log(m.d[0], m['d'][0], m[`d`][0]);");
        }
        {
          const { sourceFile } = getInfoFromText("namespace N { export const { a } = { a: 1 }; }\nconsole.log(N.a);");
          sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.VariableDeclaration).rename("d");
          expect(sourceFile.getFullText()).to.equal("namespace N { export const d = { a: 1 }; }\nconsole.log(N.d.a);");
        }
      });

      it("should handle typeof type queries and import types", () => {
        doRenameTest(
          "const { a } = { a: { b: 1 } };\ntype T1 = typeof a;\ntype T2 = typeof a.b;",
          "d",
          "const d = { a: { b: 1 } };\ntype T1 = typeof d.a;\ntype T2 = typeof d.a.b;",
        );
        doRenameTest(
          "const [a] = [{ b: 1 }] as const;\ntype T1 = typeof a;\ntype T2 = typeof a.b;",
          "d",
          `const d = [{ b: 1 }] as const;\ntype T1 = typeof d[0];\ntype T2 = typeof d[0]["b"];`,
        );
        doRenameTest(
          "const [{ b }] = [{ b: 1 }] as const;\ntype T = typeof b;",
          "d",
          `const d = [{ b: 1 }] as const;\ntype T = typeof d[0]["b"];`,
        );
        {
          const { sourceFile } = getInfoFromText(`const key = "x" as const;\nconst { [key]: v } = { x: 1 } as const;\ntype T = typeof v;`);
          sourceFile.getVariableDeclarations()[1].rename("d");
          expect(sourceFile.getFullText()).to.equal(`const key = "x" as const;\nconst d = { x: 1 } as const;\ntype T = typeof d[typeof key];`);
        }
        {
          const project = new Project({ useInMemoryFileSystem: true });
          const fileA = project.createSourceFile("a.ts", "export const [a] = [{ b: 1 }] as const;");
          const fileB = project.createSourceFile("b.ts", `type T = typeof import("./a").a.b;`);
          fileA.getVariableDeclarations()[0].rename("d");
          expect(fileA.getFullText()).to.equal("export const d = [{ b: 1 }] as const;");
          expect(fileB.getFullText()).to.equal(`type T = typeof import("./a").d[0]["b"];`);
        }
        {
          const { sourceFile } = getInfoFromText(
            "namespace N { export const { a } = { a: 1 } as const; }\ntype M = typeof N;\ntype T1 = (typeof N)[\"a\"];\ntype T2 = M[\"a\"];\ntype T3 = M[`a`];",
          );
          sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.VariableDeclaration).rename("d");
          expect(sourceFile.getFullText()).to.equal(
            "namespace N { export const d = { a: 1 } as const; }\ntype M = typeof N;\ntype T1 = (typeof N)[\"d\"][\"a\"];\ntype T2 = M[\"d\"][\"a\"];\ntype T3 = M[`d`][\"a\"];",
          );
        }
        {
          const project = new Project({ useInMemoryFileSystem: true });
          const fileA = project.createSourceFile("a.ts", "export const [a] = [{ b: 1 }] as const;");
          const fileB = project.createSourceFile(
            "b.ts",
            `import * as m from "./a";\nconsole.log(m.a);\ntype T = (typeof m)["a"]["b"];`,
          );
          fileA.getVariableDeclarations()[0].rename("d");
          expect(fileA.getFullText()).to.equal("export const d = [{ b: 1 }] as const;");
          expect(fileB.getFullText()).to.equal(`import * as m from "./a";\nconsole.log(m.d[0]);\ntype T = (typeof m)["d"][0]["b"];`);
        }
      });

      it("should handle JSX tag names with property access", () => {
        const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { jsx: 1 } });
        const sourceFile = project.createSourceFile(
          "comp.tsx",
          [
            "const { Comp } = { Comp: Object.assign((p: any) => null, { Sub: (p: any) => null }) };",
            "const x = <Comp>hi</Comp>;",
            "const y = <Comp />;",
            "const z = <Comp.Sub>hi</Comp.Sub>;",
            "namespace N { export const { Inner } = { Inner: (p: any) => null }; }",
            "const w = <N.Inner />;",
          ].join("\n"),
        );
        sourceFile.getVariableDeclarations()[0].rename("d");
        sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ModuleDeclaration).getVariableDeclarations()[0].rename("d");
        expect(sourceFile.getFullText()).to.equal(
          [
            "const d = { Comp: Object.assign((p: any) => null, { Sub: (p: any) => null }) };",
            "const x = <d.Comp>hi</d.Comp>;",
            "const y = <d.Comp />;",
            "const z = <d.Comp.Sub>hi</d.Comp.Sub>;",
            "namespace N { export const d = { Inner: (p: any) => null }; }",
            "const w = <N.d.Inner />;",
          ].join("\n"),
        );
      });

      it("should handle decorators with property and element access", () => {
        doRenameTest(
          "const { dec } = { dec: (t: any) => t };\n@dec\nclass C {}",
          "d",
          "const d = { dec: (t: any) => t };\n@d.dec\nclass C {}",
        );
        doRenameTest(
          "const [dec] = [(t: any) => t];\n@dec\nclass C {}",
          "d",
          "const d = [(t: any) => t];\n@(d[0])\nclass C {}",
        );
        doRenameTest(
          "const [dec, arg] = [(x: any) => (t: any) => t, 1];\n@dec(arg)\nclass C {}",
          "d",
          "const d = [(x: any) => (t: any) => t, 1];\n@(d[0](d[1]))\nclass C {}",
        );
        doRenameTest(
          "const [dec] = [(t: any) => t];\n@dec!\nclass C1 {}\n@dec<number>\nclass C2 {}\n@dec!<number>()\nclass C3 {}",
          "d",
          "const d = [(t: any) => t];\n@(d[0]!)\nclass C1 {}\n@(d[0]<number>)\nclass C2 {}\n@(d[0]!<number>())\nclass C3 {}",
        );
        {
          const { sourceFile } = getInfoFromText(
            "namespace N { export const [dec] = [Object.assign((t: any) => t, { foo: (t: any) => t })]; }\n@N.dec\nclass C1 {}\n@N.dec.foo\nclass C2 {}",
          );
          sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.VariableDeclaration).rename("d");
          expect(sourceFile.getFullText()).to.equal(
            "namespace N { export const d = [Object.assign((t: any) => t, { foo: (t: any) => t })]; }\n@(N.d[0])\nclass C1 {}\n@(N.d[0].foo)\nclass C2 {}",
          );
        }
        {
          const project = new Project({ useInMemoryFileSystem: true });
          const fileA = project.createSourceFile("a.ts", "export const [dec] = [() => (t: any) => t];");
          const fileB = project.createSourceFile("b.ts", `import * as m from "./a";\n@m.dec()\nclass C {}`);
          fileA.getVariableDeclarations()[0].rename("d");
          expect(fileA.getFullText()).to.equal("export const d = [() => (t: any) => t];");
          expect(fileB.getFullText()).to.equal(`import * as m from "./a";\n@(m.d[0]())\nclass C {}`);
        }
      });

      it("should respect renameInComments and renameInStrings options", () => {
        doRenameTest(
          `// a\nconst { a } = { a: 1 };\nconst s = "a";\nconsole.log(a);`,
          "d",
          `// a\nconst d = { a: 1 };\nconst s = "a";\nconsole.log(d.a);`,
        );
        doRenameTest(
          `// a\nconst { a } = { a: 1 };\nconst s = "a";\nconst map: any = {};\nconsole.log(map["hello a"], a);`,
          "d",
          `// d.a\nconst d = { a: 1 };\nconst s = "d.a";\nconst map: any = {};\nconsole.log(map["hello d.a"], d.a);`,
          { renameInComments: true, renameInStrings: true },
        );
        doRenameTest(
          [
            "const { a } = { a: 1 };",
            "const /* a */ b = 2;",
            "const x = 1;",
            "const o = { /* a */ x };",
            "const other = { prop: 1 };",
            "type T = typeof /* a */ other.prop;",
            `const s = /* a */ "a";`,
            "export { /* a */ other };",
          ].join("\n"),
          "d",
          [
            "const d = { a: 1 };",
            "const /* d.a */ b = 2;",
            "const x = 1;",
            "const o = { /* d.a */ x };",
            "const other = { prop: 1 };",
            "type T = typeof /* d.a */ other.prop;",
            `const s = /* d.a */ "a";`,
            "export { /* d.a */ other };",
          ].join("\n"),
          { renameInComments: true, renameInStrings: false },
        );
        doRenameTest(
          "const { [/* a */ key]: b, a } = obj;\nconsole.log(a, b);",
          "d",
          "const d = obj;\nconsole.log(d.a, d[key]);",
          { renameInComments: true },
        );
      });
    });

    describe("validation and unsupported scenarios", () => {
      function throwTest(text: string, renameText: any, errorClass: new(...args: any[]) => Error) {
        const { firstDeclaration, sourceFile } = getInfoFromTextWithFirstVariableDeclaration(text);
        expect(() => firstDeclaration.rename(renameText)).to.throw(errorClass);
        expect(sourceFile.getFullText()).to.equal(text);
      }

      it("should throw for invalid newName values without modifying the file", () => {
        for (const invalidName of [null, "", "   ", 4, "{ b }", "[b]", "123", "a b", " d ", "const", "a.b"])
          throwTest("const { a } = obj;\nconsole.log(a);", invalidName, errors.ArgumentError);
      });

      it("should throw NotImplementedError for rest elements", () => {
        throwTest("const { a, ...rest } = obj;\nconsole.log(a, rest);", "d", errors.NotImplementedError);
        throwTest("const [a, ...rest] = arr;\nconsole.log(a, rest);", "d", errors.NotImplementedError);
        throwTest("const { a: { ...rest } } = obj;\nconsole.log(rest);", "d", errors.NotImplementedError);
      });

      it("should throw NotImplementedError for binding elements with initializers", () => {
        throwTest("const { a = 1 } = obj;\nconsole.log(a);", "d", errors.NotImplementedError);
        throwTest("const [a = 1] = arr;\nconsole.log(a);", "d", errors.NotImplementedError);
        throwTest("const { a: { b } = {} } = obj;\nconsole.log(b);", "d", errors.NotImplementedError);
      });

      it("should throw NotSupportedError for duplicate binding element names", () => {
        throwTest("var { a: x, b: x } = obj;\nconsole.log(x);", "d", errors.NotSupportedError);
      });

      it("should throw NotSupportedError when a bound identifier is referenced in an export specifier", () => {
        throwTest("const { a } = { a: 1 };\nexport { a };", "d", errors.NotSupportedError);
        throwTest("const { a } = { a: 1 };\nexport { a as x };", "d", errors.NotSupportedError);
      });

      it("should throw NotSupportedError when a bound identifier is referenced in an import specifier or re-export without modifying any file", () => {
        {
          const project = new Project({ useInMemoryFileSystem: true });
          const textA = "export const { a } = { a: 1 };\nconsole.log(a);";
          const textB = `import { a } from "./a";\nconsole.log(a);`;
          const fileA = project.createSourceFile("a.ts", textA);
          const fileB = project.createSourceFile("b.ts", textB);

          expect(() => fileA.getVariableDeclarations()[0].rename("d")).to.throw(errors.NotSupportedError);
          expect(fileA.getFullText()).to.equal(textA);
          expect(fileB.getFullText()).to.equal(textB);
        }
        {
          const project = new Project({ useInMemoryFileSystem: true });
          const textA = "export const { a } = { a: 1 };";
          const textB = `export { a } from "./a";`;
          const fileA = project.createSourceFile("a.ts", textA);
          const fileB = project.createSourceFile("b.ts", textB);

          expect(() => fileA.getVariableDeclarations()[0].rename("d")).to.throw(errors.NotSupportedError);
          expect(fileA.getFullText()).to.equal(textA);
          expect(fileB.getFullText()).to.equal(textB);
        }
      });

      it("should throw NotSupportedError for var redeclarations and external binding elements", () => {
        throwTest("var { a } = { a: 1 };\nvar a = 2;\nconsole.log(a);", "d", errors.NotSupportedError);
        const { sourceFile } = getInfoFromText("namespace N { export const { a } = { a: 1 }; }\nconst { a } = N;");
        const originalText = sourceFile.getFullText();
        const decl = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.VariableDeclaration);
        expect(() => decl.rename("d")).to.throw(errors.NotSupportedError);
        expect(sourceFile.getFullText()).to.equal(originalText);
      });

      it("should throw NotSupportedError for exported bindings referenced as property, member, specifier, or shorthand destructuring names", () => {
        function doExportedThrowTest(textA: string, textB: string) {
          const project = new Project({ useInMemoryFileSystem: true });
          const fileA = project.createSourceFile("a.ts", textA);
          const fileB = project.createSourceFile("b.ts", textB);

          expect(() => fileA.getVariableDeclarations()[0].rename("d")).to.throw(errors.NotSupportedError);
          expect(fileA.getFullText()).to.equal(textA);
          expect(fileB.getFullText()).to.equal(textB);
        }

        const exportA = "export const { a } = { a: 1 };";
        doExportedThrowTest(exportA, `import * as m from "./a";\nlet a = 0;\n({ a } = m);`);
        doExportedThrowTest(exportA, `import * as m from "./a";\nconst a = 1;\nconst o: typeof m = { a };`);
        doExportedThrowTest(exportA, `import * as m from "./a";\nlet x = 0;\n({ a: x } = m);`);
        doExportedThrowTest(exportA, `import * as m from "./a";\nconst o: typeof m = { a: 1 };`);
        doExportedThrowTest(exportA, `import * as m from "./a";\nconst o: typeof m = { a() {} as any };`);
        doExportedThrowTest(exportA, `import * as m from "./a";\ntype M = typeof m;\nconst o: M = { get a() { return 1; } };`);
        doExportedThrowTest(exportA, `import * as m from "./a";\ntype M = typeof m;\nconst o: M = { set a(v: number) {} };`);
        doExportedThrowTest(exportA, `import * as m from "./a";\ntype M = typeof m;\nclass C implements M { a = 1; }`);
        doExportedThrowTest(exportA, `import * as m from "./a";\ntype M = typeof m;\ninterface I extends M { a: number; }`);
        doExportedThrowTest(exportA, `import { "a" as x } from "./a";\nconsole.log(x);`);
        doExportedThrowTest(exportA, `export { "a" as y } from "./a";`);
        doExportedThrowTest(exportA, `import * as m from "./a";\nconst o: typeof m = { "a": 1 };`);
        doExportedThrowTest(exportA, `import * as m from "./a";\nconst o: typeof m = { ["a"]: 1 };`);
        {
          const project = new Project({ useInMemoryFileSystem: true });
          const textA = `const key = "x" as const;\nexport const { [key]: v } = { x: 1 } as const;`;
          const textB = `import * as m from "./a";\nvoid m.v;\ntype T = (typeof m)["v"];`;
          const fileA = project.createSourceFile("a.ts", textA);
          const fileB = project.createSourceFile("b.ts", textB);

          expect(() => fileA.getVariableDeclarations()[1].rename("d")).to.throw(errors.NotSupportedError);
          expect(fileA.getFullText()).to.equal(textA);
          expect(fileB.getFullText()).to.equal(textB);
        }
        {
          const { sourceFile } = getInfoFromText("namespace N { export const { [a + b]: x } = obj; }\ntype T = (typeof N)[\"x\"];");
          const originalText = sourceFile.getFullText();
          const decl = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.VariableDeclaration);
          expect(() => decl.rename("d")).to.throw(errors.NotSupportedError);
          expect(sourceFile.getFullText()).to.equal(originalText);
        }
      });

      it("should throw NotSupportedError for JSX tag names requiring element access", () => {
        for (
          const text of [
            "const [Comp] = [(p: any) => null];\nconst x = <Comp />;",
            "const [Comp] = [{ Sub: (p: any) => null }];\nconst x = <Comp.Sub />;",
            "const [Comp] = [{ Sub: (p: any) => null }];\nconst x = <Comp.Sub>hi</Comp.Sub>;",
            "const { \"foo-bar\": a } = { \"foo-bar\": { b: (p: any) => null } };\nconst x = <a.b />;",
          ]
        ) {
          const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { jsx: 1 } });
          const sourceFile = project.createSourceFile("comp.tsx", text);
          expect(() => sourceFile.getVariableDeclarations()[0].rename("d")).to.throw(errors.NotSupportedError);
          expect(sourceFile.getFullText()).to.equal(text);
        }
        {
          const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { jsx: 1 } });
          const text = "namespace N { export const [Comp] = [(p: any) => null]; }\nconst x = <N.Comp />;";
          const sourceFile = project.createSourceFile("comp.tsx", text);
          const decl = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.VariableDeclaration);
          expect(() => decl.rename("d")).to.throw(errors.NotSupportedError);
          expect(sourceFile.getFullText()).to.equal(text);
        }
      });

      it("should throw NotSupportedError for import equals, type references, and non-typeof import types", () => {
        {
          const { sourceFile } = getInfoFromText("namespace N { export const { a } = { a: 1 }; }\nimport x = N.a;");
          const originalText = sourceFile.getFullText();
          const decl = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.VariableDeclaration);
          expect(() => decl.rename("d")).to.throw(errors.NotSupportedError);
          expect(sourceFile.getFullText()).to.equal(originalText);
        }
        {
          const { sourceFile } = getInfoFromText("interface Foo { a: number; }\nconst { Foo } = { Foo: 1 };\nlet x: Foo;");
          const originalText = sourceFile.getFullText();
          const decl = sourceFile.getVariableDeclarations()[0];
          expect(() => decl.rename("d")).to.throw(errors.NotSupportedError);
          expect(sourceFile.getFullText()).to.equal(originalText);
        }
        {
          const project = new Project({ useInMemoryFileSystem: true });
          const textA = "export const { Foo } = { Foo: class {} };";
          const textB = `type T = import("./a").Foo;`;
          const fileA = project.createSourceFile("a.ts", textA);
          const fileB = project.createSourceFile("b.ts", textB);

          expect(() => fileA.getVariableDeclarations()[0].rename("d")).to.throw(errors.NotSupportedError);
          expect(fileA.getFullText()).to.equal(textA);
          expect(fileB.getFullText()).to.equal(textB);
        }
      });

      it("should throw NotSupportedError for unsupported type queries", () => {
        throwTest("const { [a + b]: x } = obj;\ntype T = typeof x;", "d", errors.NotSupportedError);
        throwTest("const [fn] = [(<T>(x: T) => x)] as const;\ntype T = typeof fn<number>;", "d", errors.NotSupportedError);
      });

      it("should throw NotSupportedError for forward references within computed property names", () => {
        throwTest("const { [a]: b, a } = obj;\nconsole.log(b);", "d", errors.NotSupportedError);
      });
    });
  });
});
