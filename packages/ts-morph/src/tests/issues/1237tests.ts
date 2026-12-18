import { expect } from "chai";
import { Project } from "../../Project";

describe("tests for issue #1237", () => {
  it("should rename an exported interface referenced via same-file import type without duplicating text", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile(
      "/morph.ts",
      `export interface Tom {}\nconst a: import('/morph').Tom = {};\n`,
    );
    const interfaceDec = sourceFile.getInterfaceOrThrow("Tom");
    const varDec = sourceFile.getVariableDeclarationOrThrow("a");

    interfaceDec.rename("Mike");

    expect(sourceFile.getFullText()).to.equal(`export interface Mike {}\nconst a: import('/morph').Mike = {};\n`);
    expect(interfaceDec.wasForgotten()).to.be.false;
    expect(varDec.wasForgotten()).to.be.false;
  });

  it("should rename an exported interface referenced via relative same-file import type", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile(
      "/morph.ts",
      `export interface Tom {}\nconst a: import('./morph').Tom = {};\n`,
    );

    sourceFile.getInterfaceOrThrow("Tom").rename("Mike");

    expect(sourceFile.getFullText()).to.equal(`export interface Mike {}\nconst a: import('./morph').Mike = {};\n`);
  });

  it("should rename a merged interface and value referenced via same-file import type", () => {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile(
      "/morph.ts",
      `export interface Tom { a: number }\nexport const Tom = { a: 1 };\nconst x: import('./morph').Tom = Tom;\n`,
    );

    sourceFile.getInterfaceOrThrow("Tom").rename("Mike");

    expect(sourceFile.getFullText()).to.equal(
      `export interface Mike { a: number }\nexport const Mike = { a: 1 };\nconst x: import('./morph').Mike = Mike;\n`,
    );
  });
});
