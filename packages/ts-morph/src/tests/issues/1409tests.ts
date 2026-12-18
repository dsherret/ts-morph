import { SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { insertIntoParentTextRange } from "../../manipulation";
import { Project } from "../../Project";

describe("tests for issue #1409", () => {
  it("should replace a JsxSelfClosingElement between JsxText nodes with plain text", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile(
      "foo.tsx",
      `const F = () => {\n    return <div>\n      hello\n      <X />\n    </div>\n}\n`,
    );
    const jsxElement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxElement);
    const [leadingText, node, trailingText] = jsxElement.getJsxChildren();

    const replaced = node.replaceWithText("world");

    expect(sourceFile.getFullText()).to.equal(
      `const F = () => {\n    return <div>\n      hello\n      world\n    </div>\n}\n`,
    );
    expect(leadingText.wasForgotten()).to.be.true;
    expect(node.wasForgotten()).to.be.true;
    expect(trailingText.wasForgotten()).to.be.true;
    expect(replaced.getKind()).to.equal(SyntaxKind.JsxText);
    expect(replaced.getText()).to.equal("hello\n      world\n    ");
  });

  it("should preserve surrounding JSX elements when replacing merges adjacent JsxText siblings", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile(
      "foo.tsx",
      `const F = () => <div><A />hello<X />world<B /></div>;\n`,
    );
    const jsxElement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxElement);
    const [a, leadingText, x, trailingText, b] = jsxElement.getJsxChildren();

    const replaced = x.replaceWithText("mid");

    expect(sourceFile.getFullText()).to.equal(
      `const F = () => <div><A />hellomidworld<B /></div>;\n`,
    );
    expect(a.wasForgotten()).to.be.false;
    expect(a.getText()).to.equal("<A />");
    expect(leadingText.wasForgotten()).to.be.true;
    expect(x.wasForgotten()).to.be.true;
    expect(trailingText.wasForgotten()).to.be.true;
    expect(b.wasForgotten()).to.be.false;
    expect(b.getText()).to.equal("<B />");
    expect(replaced.getKind()).to.equal(SyntaxKind.JsxText);
    expect(replaced.getText()).to.equal("hellomidworld");
  });

  it("should merge with a preceding JsxText sibling only and return the merged JsxText", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile(
      "foo.tsx",
      `const F = () => <div>hello<X /><B /></div>;\n`,
    );
    const jsxElement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxElement);
    const [leadingText, x, b] = jsxElement.getJsxChildren();

    const replaced = x.replaceWithText("world");

    expect(sourceFile.getFullText()).to.equal(
      `const F = () => <div>helloworld<B /></div>;\n`,
    );
    expect(leadingText.wasForgotten()).to.be.true;
    expect(x.wasForgotten()).to.be.true;
    expect(b.wasForgotten()).to.be.false;
    expect(replaced.getKind()).to.equal(SyntaxKind.JsxText);
    expect(replaced.getText()).to.equal("helloworld");
  });

  it("should merge with a following JsxText sibling only and preserve trailing elements", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile(
      "foo.tsx",
      `const F = () => <div><X />world<B /></div>;\n`,
    );
    const jsxElement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxElement);
    const [x, trailingText, b] = jsxElement.getJsxChildren();

    const replaced = x.replaceWithText("hi");

    expect(sourceFile.getFullText()).to.equal(
      `const F = () => <div>hiworld<B /></div>;\n`,
    );
    expect(x.wasForgotten()).to.be.true;
    expect(trailingText.wasForgotten()).to.be.true;
    expect(b.wasForgotten()).to.be.false;
    expect(replaced.getKind()).to.equal(SyntaxKind.JsxText);
    expect(replaced.getText()).to.equal("hiworld");
  });

  it("should return the merged JsxText when preceded by whitespace-only JsxText", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile(
      "foo.tsx",
      `const F = () => <div>\n  <X />\n</div>;\n`,
    );
    const jsxElement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxElement);
    const [leadingWs, x, trailingWs] = jsxElement.getJsxChildren();

    const replaced = x.replaceWithText("world");

    expect(sourceFile.getFullText()).to.equal(
      `const F = () => <div>\n  world\n</div>;\n`,
    );
    expect(leadingWs.wasForgotten()).to.be.true;
    expect(x.wasForgotten()).to.be.true;
    expect(trailingWs.wasForgotten()).to.be.true;
    expect(replaced.getKind()).to.equal(SyntaxKind.JsxText);
    expect(replaced.getFullText()).to.equal("\n  world\n");
  });

  it("should return the merged JsxText instead of a following element when preceded by whitespace-only JsxText", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile(
      "foo.tsx",
      `const F = () => <div>\n  <X />\n  <B />\n</div>;\n`,
    );
    const jsxElement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxElement);
    const [leadingWs, x, middleWs, b] = jsxElement.getJsxChildren();

    const replaced = x.replaceWithText("world");

    expect(sourceFile.getFullText()).to.equal(
      `const F = () => <div>\n  world\n  <B />\n</div>;\n`,
    );
    expect(leadingWs.wasForgotten()).to.be.true;
    expect(x.wasForgotten()).to.be.true;
    expect(middleWs.wasForgotten()).to.be.true;
    expect(b.wasForgotten()).to.be.false;
    expect(replaced.getKind()).to.equal(SyntaxKind.JsxText);
    expect(replaced.getFullText()).to.equal("\n  world\n  ");
  });

  it("should handle empty, whitespace, and leading-whitespace replacements adjacent to whitespace-only JsxText", () => {
    const cases = [
      {
        input: `const F = () => <div><A />\n  <X />\n  hello<B /></div>;\n`,
        replacement: "",
        expected: `const F = () => <div><A />\n  \n  hello<B /></div>;\n`,
        expectedFullText: "\n  \n  hello",
      },
      {
        input: `const F = () => <div><A />   <X />   <B /></div>;\n`,
        replacement: "   ",
        expected: `const F = () => <div><A />         <B /></div>;\n`,
        expectedFullText: "         ",
      },
      {
        input: `const F = () => <div><A />  <X />  <B /></div>;\n`,
        replacement: "  world",
        expected: `const F = () => <div><A />    world  <B /></div>;\n`,
        expectedFullText: "    world  ",
      },
      {
        input: `const F = () => <div><A />/* a */<X />/* b */<B /></div>;\n`,
        replacement: "/* c */",
        expected: `const F = () => <div><A />/* a *//* c *//* b */<B /></div>;\n`,
        expectedFullText: "/* a *//* c *//* b */",
      },
    ];

    for (const { input, replacement, expected, expectedFullText } of cases) {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("foo.tsx", input);
      const jsxElement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxElement);
      const [a, leadingText, x, trailingText, b] = jsxElement.getJsxChildren();

      const replaced = x.replaceWithText(replacement);

      expect(sourceFile.getFullText()).to.equal(expected);
      expect(a.wasForgotten()).to.be.false;
      expect(leadingText.wasForgotten()).to.be.true;
      expect(x.wasForgotten()).to.be.true;
      expect(trailingText.wasForgotten()).to.be.true;
      expect(b.wasForgotten()).to.be.false;
      expect(replaced.getKind()).to.equal(SyntaxKind.JsxText);
      expect(replaced.getFullText()).to.equal(expectedFullText);
    }
  });

  it("should preserve unaffected leading whitespace-only JsxText when replacing with another element", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile(
      "foo.tsx",
      `const F = () => <div>\n  <X />\n</div>;\n`,
    );
    const jsxElement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxElement);
    const [leadingWs, x, trailingWs] = jsxElement.getJsxChildren();

    const replaced = x.replaceWithText("<span>hi</span>");

    expect(sourceFile.getFullText()).to.equal(
      `const F = () => <div>\n  <span>hi</span>\n</div>;\n`,
    );
    expect(leadingWs.wasForgotten()).to.be.false;
    expect(x.wasForgotten()).to.be.true;
    expect(trailingWs.wasForgotten()).to.be.false;
    expect(replaced.getKind()).to.equal(SyntaxKind.JsxElement);
    expect(replaced.getText()).to.equal("<span>hi</span>");
  });

  it("should handle pure insertions before and after whitespace-only JsxText", () => {
    // before whitespace-only JsxText
    {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile(
        "foo.tsx",
        `const F = () => <div><A />   <B /></div>;\n`,
      );
      const jsxElement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxElement);
      const [a, ws, b] = jsxElement.getJsxChildren();

      insertIntoParentTextRange({
        parent: a.getParentSyntaxListOrThrow(),
        insertPos: a.getEnd(),
        newText: "foo",
      });

      expect(sourceFile.getFullText()).to.equal(
        `const F = () => <div><A />foo   <B /></div>;\n`,
      );
      expect(a.wasForgotten()).to.be.false;
      expect(ws.wasForgotten()).to.be.false;
      expect(ws.getFullText()).to.equal("foo   ");
      expect(b.wasForgotten()).to.be.false;
    }

    // after whitespace-only JsxText
    {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile(
        "foo.tsx",
        `const F = () => <div>   <B /></div>;\n`,
      );
      const jsxElement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxElement);
      const [ws, b] = jsxElement.getJsxChildren();

      insertIntoParentTextRange({
        parent: b.getParentSyntaxListOrThrow(),
        insertPos: b.getStart(),
        newText: "foo",
      });

      expect(sourceFile.getFullText()).to.equal(
        `const F = () => <div>   foo<B /></div>;\n`,
      );
      expect(ws.wasForgotten()).to.be.false;
      expect(ws.getFullText()).to.equal("   foo");
      expect(b.wasForgotten()).to.be.false;
    }
  });

  it("should return the replaced JSDoc tag when replacing a second tag with leading whitespace", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile(
      "foo.ts",
      `/**\n * @param a\n * @param b\n */\nfunction f(a: number, b: number) {}\n`,
    );
    const tags = sourceFile.getFunctionOrThrow("f").getJsDocs()[0].getTags();

    const replaced = tags[1].replaceWithText("  @param c");

    const replacedTag = replaced.asKindOrThrow(SyntaxKind.JSDocParameterTag);
    expect(replacedTag.getName()).to.equal("c");
  });
});
