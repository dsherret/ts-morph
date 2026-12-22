import { nameof, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { DefinitionInfo, DocumentSpan } from "../../../../compiler";
import { Project } from "../../../../Project";

describe("DocumentSpan", () => {
  describe(nameof<DocumentSpan>("getNode"), () => {
    it("should match the node with width equal to the span length even when an ancestor width equals start + length", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      // `a` in `a.toString()` is at start 11 with length 1 (end 12), while `a.toString()` also starts at 11 with width 12
      const sourceFile = project.createSourceFile("test.ts", "let a = 1;\na.toString()");
      const refNodes = sourceFile.getVariableDeclarationOrThrow("a").findReferencesAsNodes();
      expect(refNodes.length).to.equal(1);
      expect(refNodes[0].getKind()).to.equal(SyntaxKind.Identifier);
      expect(refNodes[0].getText()).to.equal("a");
    });

    it("should return a multi-token node matching the span start and length", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("test.ts", "const x = { a: 1 };");
      const objLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectLiteralExpression);
      const docSpan = new DocumentSpan(project._context, {
        fileName: sourceFile.getFilePath(),
        textSpan: {
          start: objLiteral.getStart(),
          length: objLiteral.getWidth(),
        },
      });
      expect(docSpan.getNode()).to.equal(objLiteral);
    });

    it("should fall back to the deepest node when the span does not match a node's exact start and width", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("test.ts", "const x = 'hello';");
      const stringLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.StringLiteral);
      const docSpan = new DocumentSpan(project._context, {
        fileName: sourceFile.getFilePath(),
        textSpan: {
          start: stringLiteral.getStart() + 1,
          length: 5,
        },
      });
      expect(docSpan.getNode()).to.equal(stringLiteral);
    });

    it("should resolve the migrated node when the source file is modified before getNode is called", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("test.ts", "function myFunc() {}\nconst ref = myFunc;");
      const referencedSymbols = sourceFile.getFunctionOrThrow("myFunc").findReferences();
      const refEntry = referencedSymbols[0].getReferences()[1];
      const originalStart = refEntry.getTextSpan().getStart();

      sourceFile.insertStatements(0, "const insertedBefore = 12345;");

      const node = refEntry.getNode();
      expect(node.wasForgotten()).to.be.false;
      expect(node.getKind()).to.equal(SyntaxKind.Identifier);
      expect(node.getText()).to.equal("myFunc");
      expect(node.getStart()).to.be.greaterThan(originalStart);
      expect(node.getParentOrThrow().getText()).to.equal("ref = myFunc");
    });

    it("should resolve spans with the same start and different lengths across a modification", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("test.ts", "let a = 1;\na.toString();");
      const callExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
      const propAccess = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PropertyAccessExpression);
      const ident = propAccess.getExpression();

      const identSpan = new DocumentSpan(project._context, {
        fileName: sourceFile.getFilePath(),
        textSpan: { start: ident.getStart(), length: ident.getWidth() },
      });
      const propAccessSpan = new DocumentSpan(project._context, {
        fileName: sourceFile.getFilePath(),
        textSpan: { start: propAccess.getStart(), length: propAccess.getWidth() },
      });
      const callSpan = new DocumentSpan(project._context, {
        fileName: sourceFile.getFilePath(),
        textSpan: { start: callExpr.getStart(), length: callExpr.getWidth() },
      });

      sourceFile.insertStatements(0, "const prefix = 'hello world';");

      expect(identSpan.getNode()).to.equal(ident);
      expect(propAccessSpan.getNode()).to.equal(propAccess);
      expect(callSpan.getNode()).to.equal(callExpr);
      expect(identSpan.getNode().getText()).to.equal("a");
      expect(propAccessSpan.getNode().getText()).to.equal("a.toString");
      expect(callSpan.getNode().getText()).to.equal("a.toString()");
    });

    it("should resolve spans across multiple modifications and separate modification epochs", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("test.ts", "const a = 1;\nconst b = a;");
      const firstRef = sourceFile.getVariableDeclarationOrThrow("a").findReferences()[0].getReferences()[1];

      sourceFile.insertStatements(0, "const firstInsert = 1;");
      const secondRef = sourceFile.getVariableDeclarationOrThrow("a").findReferences()[0].getReferences()[1];

      sourceFile.insertStatements(0, "const secondInsert = 2;");

      expect(firstRef.getNode().wasForgotten()).to.be.false;
      expect(firstRef.getNode().getText()).to.equal("a");
      expect(firstRef.getNode().getParentOrThrow().getText()).to.equal("b = a");
      expect(secondRef.getNode()).to.equal(firstRef.getNode());
    });

    it("should keep returning the migrated node when getNode was called before modification", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("test.ts", "const a = 1;\nconst b = a;");
      const refEntry = sourceFile.getVariableDeclarationOrThrow("a").findReferences()[0].getReferences()[1];
      const nodeBefore = refEntry.getNode();
      const startBefore = nodeBefore.getStart();

      sourceFile.insertStatements(0, "const inserted = 1;");

      const nodeAfter = refEntry.getNode();
      expect(nodeAfter).to.equal(nodeBefore);
      expect(nodeAfter.wasForgotten()).to.be.false;
      expect(nodeAfter.getStart()).to.be.greaterThan(startBefore);
      expect(nodeAfter.getText()).to.equal("a");
    });

    it("should return a non-forgotten node for an unresolved span even if an earlier span's node was forgotten before modification", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("test.ts", "const a = 1;\nconst b = a;");
      const firstRef = sourceFile.getVariableDeclarationOrThrow("a").findReferences()[0].getReferences()[1];
      const secondRef = sourceFile.getVariableDeclarationOrThrow("a").findReferences()[0].getReferences()[1];

      const forgottenNode = firstRef.getNode();
      forgottenNode.forget();
      expect(forgottenNode.wasForgotten()).to.be.true;

      sourceFile.insertStatements(0, "const inserted = 1;");

      const resolvedNode = secondRef.getNode();
      expect(resolvedNode.wasForgotten()).to.be.false;
      expect(resolvedNode.getText()).to.equal("a");
      expect(resolvedNode.getParentOrThrow().getText()).to.equal("b = a");
    });

    it("should return the forgotten node when the referenced node is removed before getNode is called", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("test.ts", "const a = 1;\nconst b = a;");
      const refEntry = sourceFile.getVariableDeclarationOrThrow("a").findReferences()[0].getReferences()[1];

      sourceFile.getVariableStatementOrThrow("b").remove();

      expect(refEntry.getNode().wasForgotten()).to.be.true;
    });

    it("should resolve DefinitionInfo node and declaration node across source file modifications", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("test.ts", "function myFunc() {}\nconst ref = myFunc;");
      const funcDecl = sourceFile.getFunctionOrThrow("myFunc");
      const refIdent = sourceFile.getVariableDeclarationOrThrow("ref").getInitializerIfKindOrThrow(SyntaxKind.Identifier);

      // case 1: neither getNode nor getDeclarationNode called before modification
      const defBothAfter = refIdent.getDefinitions()[0];
      // case 2: getNode called before modification, getDeclarationNode called after
      const defDeclAfter = new DefinitionInfo(project._context, { ...defBothAfter.compilerObject });
      defDeclAfter.getNode();
      // case 3: getDeclarationNode called before modification, getNode called after
      const defNodeAfter = new DefinitionInfo(project._context, { ...defBothAfter.compilerObject });
      defNodeAfter.getDeclarationNode();

      sourceFile.insertStatements(0, "const before = 123;");

      expect(defBothAfter.getNode().getText()).to.equal("myFunc");
      expect(defBothAfter.getDeclarationNode()).to.equal(funcDecl);
      expect(defDeclAfter.getDeclarationNode()).to.equal(funcDecl);
      expect(defNodeAfter.getNode().getText()).to.equal("myFunc");
      expect(defNodeAfter.getNode().getParentOrThrow()).to.equal(funcDecl);
    });

    it("should distinguish module definitions from non-module definitions and handle empty spans across modifications", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("mod.ts", "export const value = 1;");
      const fullSpan = { start: sourceFile.getStart(), length: sourceFile.getEnd() - sourceFile.getStart() };

      const moduleDef = new DefinitionInfo(project._context, {
        fileName: sourceFile.getFilePath(),
        textSpan: fullSpan,
        kind: ts.ScriptElementKind.moduleElement,
        name: "mod",
        containerKind: ts.ScriptElementKind.unknown,
        containerName: "",
      });
      const nonModuleDef = new DefinitionInfo(project._context, {
        fileName: sourceFile.getFilePath(),
        textSpan: fullSpan,
        kind: ts.ScriptElementKind.constElement,
        name: "value",
        containerKind: ts.ScriptElementKind.unknown,
        containerName: "",
      });
      const emptyDef = new DefinitionInfo(project._context, {
        fileName: sourceFile.getFilePath(),
        textSpan: { start: 0, length: 0 },
        kind: ts.ScriptElementKind.constElement,
        name: "",
        containerKind: ts.ScriptElementKind.unknown,
        containerName: "",
      });

      sourceFile.insertStatements(0, "const inserted = 0;");

      expect(moduleDef.getDeclarationNode()).to.equal(sourceFile);
      expect(nonModuleDef.getDeclarationNode()).to.equal(sourceFile.getVariableStatements()[1]);
      expect(emptyDef.getDeclarationNode()).to.be.undefined;
    });

    it("should resolve ImplementationLocation and RenameLocation nodes across modifications", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile(
        "test.ts",
        "interface MyInterface {}\nclass MyClass implements MyInterface {}\nconst x: MyInterface = new MyClass();",
      );
      const iface = sourceFile.getInterfaceOrThrow("MyInterface");
      const implLocations = iface.getImplementations();
      const renameLocations = project.getLanguageService().findRenameLocations(iface.getNameNode(), "NewName");

      sourceFile.insertStatements(0, "const before = 1;");

      expect(implLocations.map(l => l.getNode().getText())).to.deep.equal(["MyClass"]);
      expect(renameLocations.map(l => l.getNode().getText())).to.deep.equal(["MyInterface", "MyInterface", "MyInterface"]);
    });

    it("should not accumulate pre-modification callbacks on repeated findReferences calls", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("test.ts", "const shared = 1;\nconst a = shared;\nconst b = shared;");
      const sharedDecl = sourceFile.getVariableDeclarationOrThrow("shared");

      let preNextModificationCalls = 0;
      const originalDoAction = sourceFile._doActionPreNextModification.bind(sourceFile);
      sourceFile._doActionPreNextModification = action => {
        preNextModificationCalls++;
        return originalDoAction(action);
      };

      const initialCache = sourceFile._getPreModificationSpanCache();
      for (let i = 0; i < 50; i++) {
        const refs = sharedDecl.findReferences();
        for (const ref of refs)
          ref.getDefinition();
      }

      expect(preNextModificationCalls).to.equal(0);

      // count how many document span node lookups happen when the file is modified once
      let spanLookupCalls = 0;
      const originalResolve = initialCache.resolve.bind(initialCache);
      const originalGetNode = sourceFile._getNodeFromCompilerNode.bind(sourceFile);
      initialCache.resolve = sf => {
        sourceFile._getNodeFromCompilerNode = ((compilerNode: any) => {
          spanLookupCalls++;
          return originalGetNode(compilerNode);
        }) as typeof sourceFile._getNodeFromCompilerNode;
        try {
          return originalResolve(sf);
        } finally {
          sourceFile._getNodeFromCompilerNode = originalGetNode;
        }
      };

      try {
        sourceFile.insertStatements(0, "const inserted = 0;");
      } finally {
        initialCache.resolve = originalResolve;
      }

      // 3 distinct node spans (`shared` declaration + 2 references) + 1 definition declaration span, deduplicated across all 50 calls
      expect(spanLookupCalls).to.equal(4);
      expect(initialCache.isResolved()).to.be.true;
      expect(sourceFile._getPreModificationSpanCache()).to.not.equal(initialCache);
    });

    it("should resolve references and definitions in large files with comments and JSDoc nodes", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const lines = ["/** Shared target doc. */", "export const target = 1;"];
      for (let i = 0; i < 30; i++) {
        lines.push(`// line comment ${i}`);
        lines.push(`/* block comment ${i} */`);
        lines.push(`/** jsdoc ${i} */`);
        lines.push(`export const ref${i} = target + ${i};`);
      }
      const sourceFile = project.createSourceFile("large.ts", lines.join("\n"));
      const targetDecl = sourceFile.getVariableDeclarationOrThrow("target");

      const refNodes = targetDecl.findReferencesAsNodes();
      expect(refNodes.length).to.equal(30);
      expect(refNodes.every(n => n.getKind() === SyntaxKind.Identifier && n.getText() === "target")).to.be.true;

      const lastRef = refNodes[refNodes.length - 1];
      const defs = project.getLanguageService().getDefinitions(lastRef);
      expect(defs.length).to.equal(1);
      expect(defs[0].getDeclarationNode()).to.equal(targetDecl);
    });
  });
});
