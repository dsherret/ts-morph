import { SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { Project } from "../../Project";

describe("tests for issue #1488", () => {
  it("should preserve sibling binding elements when renaming with usePrefixAndSuffixTextForRename", () => {
    const project = new Project({
      useInMemoryFileSystem: true,
      manipulationSettings: {
        usePrefixAndSuffixTextForRename: true,
      },
    });
    const sourceFile = project.createSourceFile(
      "foo.ts",
      `const fn = ({ p, baz }) => {\n  set({ p, baz });\n};\n`,
    );

    const fn = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ArrowFunction);
    const bindingElements = fn.getDescendantsOfKind(SyntaxKind.BindingElement);
    const firstNameNode = bindingElements[0].getNameNode();

    bindingElements.forEach(b => b.rename("inner" + b.getName()));

    expect(sourceFile.getFullText()).to.equal(
      `const fn = ({ p: innerp, baz: innerbaz }) => {\n  set({ p: innerp, baz: innerbaz });\n};\n`,
    );
    expect(bindingElements[0].wasForgotten()).to.be.false;
    expect(bindingElements[1].wasForgotten()).to.be.false;
    expect(firstNameNode.wasForgotten()).to.be.false;
    expect(firstNameNode.getText()).to.equal("innerp");
    expect(bindingElements[0].getPropertyNameNode()?.getText()).to.equal("p");
    expect(bindingElements[1].getName()).to.equal("innerbaz");
    expect(bindingElements[1].getPropertyNameNode()?.getText()).to.equal("baz");
  });

  it("should preserve initializers without parsed tokens when renaming binding elements with defaults", () => {
    const project = new Project({
      useInMemoryFileSystem: true,
      manipulationSettings: {
        usePrefixAndSuffixTextForRename: true,
      },
    });
    const sourceFile = project.createSourceFile(
      "foo.ts",
      `const d = 1;\nconst fn = ({ p = d, baz = 2 }) => p + baz;\n`,
    );

    const bindingElements = sourceFile.getDescendantsOfKind(SyntaxKind.BindingElement);
    const nameNode = bindingElements[0].getNameNode();
    const initializer = bindingElements[0].getInitializerOrThrow();

    bindingElements.forEach(b => b.rename("inner" + b.getName()));

    expect(sourceFile.getFullText()).to.equal(
      `const d = 1;\nconst fn = ({ p: innerp = d, baz: innerbaz = 2 }) => innerp + innerbaz;\n`,
    );
    expect(bindingElements[0].wasForgotten()).to.be.false;
    expect(bindingElements[1].wasForgotten()).to.be.false;
    expect(nameNode.wasForgotten()).to.be.false;
    expect(nameNode.getText()).to.equal("innerp");
    expect(initializer.wasForgotten()).to.be.false;
    expect(initializer.getText()).to.equal("d");
  });

  it("should preserve initializers and parsed tokens when renaming binding elements with defaults", () => {
    const project = new Project({
      useInMemoryFileSystem: true,
      manipulationSettings: {
        usePrefixAndSuffixTextForRename: true,
      },
    });
    const sourceFile = project.createSourceFile(
      "foo.ts",
      `const d = 1;\nconst fn = ({ p = d, baz = 2 }) => p + baz;\n`,
    );

    const bindingElements = sourceFile.getDescendantsOfKind(SyntaxKind.BindingElement);
    // force token parsing via getChildren() and hold references to the equals token and initializer
    const pChildren = bindingElements[0].getChildren();
    const equalsToken = pChildren[1];
    const initializer = bindingElements[0].getInitializerOrThrow();

    bindingElements.forEach(b => b.rename("inner" + b.getName()));

    expect(sourceFile.getFullText()).to.equal(
      `const d = 1;\nconst fn = ({ p: innerp = d, baz: innerbaz = 2 }) => innerp + innerbaz;\n`,
    );
    expect(bindingElements[0].wasForgotten()).to.be.false;
    expect(bindingElements[1].wasForgotten()).to.be.false;
    expect(equalsToken.wasForgotten()).to.be.false;
    expect(equalsToken.getKind()).to.equal(SyntaxKind.EqualsToken);
    expect(initializer.wasForgotten()).to.be.false;
    expect(initializer.getText()).to.equal("d");
  });

  it("should handle nested shorthand renames inside a binding element initializer", () => {
    const project = new Project({
      useInMemoryFileSystem: true,
      manipulationSettings: {
        usePrefixAndSuffixTextForRename: true,
      },
    });
    const sourceFile = project.createSourceFile(
      "foo.ts",
      `const fn = ({ p = { p }, baz }) => [p, baz];\n`,
    );

    const bindingElements = sourceFile.getDescendantsOfKind(SyntaxKind.BindingElement);
    const shorthand = bindingElements[0].getInitializerOrThrow().getFirstDescendantByKindOrThrow(SyntaxKind.ShorthandPropertyAssignment);
    const shorthandIdent = shorthand.getNameNode();

    bindingElements[0].rename("innerp");

    expect(sourceFile.getFullText()).to.equal(
      `const fn = ({ p: innerp = { p: innerp }, baz }) => [innerp, baz];\n`,
    );
    expect(bindingElements[0].wasForgotten()).to.be.false;
    expect(bindingElements[1].wasForgotten()).to.be.false;
    expect(shorthand.wasForgotten()).to.be.true;
    expect(shorthandIdent.wasForgotten()).to.be.false;
    expect(shorthandIdent.getText()).to.equal("innerp");
  });

  it("should preserve binding elements when renaming a destructured object property with usePrefixAndSuffixTextForRename", () => {
    const project = new Project({
      useInMemoryFileSystem: true,
      manipulationSettings: {
        usePrefixAndSuffixTextForRename: true,
      },
    });
    const sourceFile = project.createSourceFile(
      "foo.ts",
      `const obj = { p: 1, baz: 2 };\nconst { p, baz } = obj;\n`,
    );

    const prop = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PropertyAssignment);
    const bindingElements = sourceFile.getDescendantsOfKind(SyntaxKind.BindingElement);
    const localNameNode = bindingElements[0].getNameNode();

    prop.rename("q");

    expect(sourceFile.getFullText()).to.equal(
      `const obj = { q: 1, baz: 2 };\nconst { q: p, baz } = obj;\n`,
    );
    expect(bindingElements[0].wasForgotten()).to.be.false;
    expect(bindingElements[1].wasForgotten()).to.be.false;
    expect(localNameNode.wasForgotten()).to.be.false;
    expect(localNameNode.getText()).to.equal("p");
    expect(bindingElements[0].getPropertyNameNode()?.getText()).to.equal("q");
  });

  it("should forget nodes instead of corrupting wrappers when a malformed rename removes an initializer while adding propertyName", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile(
      "foo.ts",
      `const d = 1;\nconst { p = d /* */ } = { p: 2 };\n`,
    );

    const bindingElement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.BindingElement);
    const nameNode = bindingElement.getNameNode();
    const initNode = bindingElement.getInitializerOrThrow();

    bindingElement.rename("a: b /*");

    expect(bindingElement.wasForgotten()).to.be.true;
    expect(nameNode.wasForgotten()).to.be.true;
    expect(initNode.wasForgotten()).to.be.true;
  });
});
