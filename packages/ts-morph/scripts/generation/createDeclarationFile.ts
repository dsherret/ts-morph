/**
 * Code Manipulation - Create Declaration File
 * -------------------------------------------
 * This flattens the declaration file output of the TypeScript compiler into one ts-morph.d.ts file
 * and hides any declarations that should be internal.
 * -------------------------------------------
 */
import { createDeclarationProject } from "../common/mod.ts";
import { forEachTypeText, makeConstructorsPrivate, tsMorph } from "../deps.ts";
import { getCodeBlockWriterStatements, getDeclarationFileStatements } from "./declarationFile/mod.ts";

// todo: remove this once this code's performance is improved.
// Basic idea here is to change this code to modify the structures rather than the source file

// Original times:
// Emitting declaration files [43s]
// Flattening... [46.5s]
// Removing import types... [73.7s]
// Making constructors private... [28.9s]
// Hiding base declarations... [18.9s]
// Hiding specific structures... [5.5s]
// Hiding extension types... [8.7s]
// Hiding specific declarations... [0.3s]
// Removing @skipOrThrowCheck... [11.6s]
// Moving file... [0.1ss]
// Total time: 337.33s

export async function createDeclarationFile() {
  let lastDateTime: Date | undefined;
  log("Emitting declaration files...");
  const project = createDeclarationProject();
  const mainFile = project.getSourceFileOrThrow("main.d.ts");

  log("Getting statements...");
  const statements = [
    ...getDeclarationFileStatements(mainFile),
    ...getCodeBlockWriterStatements(project),
  ];
  log("Hiding specific structures...");
  hideSpecificStructures();
  log("Make JS docs one line if possible...");
  makeJsDocsOneLineIfPossible();
  log("Hiding extension types...");
  hideExtensionTypes();
  log("Hiding specific declarations...");
  hideSpecificDeclarations();
  log("Hiding base declarations...");
  hideBaseDeclarations();
  log("Normalizing dispose symbol names...");
  normalizeDisposeSymbolNames();
  log("Removing import types...");
  statements.forEach(statement =>
    forEachTypeText(
      statement,
      typeText =>
        typeText
          .replace(/compiler\.([A-Za-z]+)/g, "$1")
          .replace(/ts\.(SyntaxKind)/g, "$1")
          .replace(/import\([^\)]+\)\./g, ""),
    )
  );

  log("Printing...");
  mainFile.set({
    statements,
  });

  // todo: will work on improving the rest of this later
  log("Making constructors private...");
  makeConstructorsPrivate(mainFile);
  log("Removing @skipOrThrowCheck...");
  removeSkipOrThrowCheck();
  log("Adding getParent methods...");
  addGetParentMethods();
  log("Moving file...");
  mainFile.move("../lib/ts-morph.d.ts", { overwrite: true });
  finishLog(lastDateTime!);

  await Promise.all([mainFile.save()]);

  function hideSpecificStructures() {
    const specificStructures = statements
      .filter(s => s.kind === tsMorph.StructureKind.Interface && s.name.endsWith("SpecificStructure")) as tsMorph.InterfaceDeclarationStructure[];
    for (const structure of specificStructures)
      structure.isExported = false;
  }

  function makeJsDocsOneLineIfPossible() {
    statements.forEach(handleStructure);

    function handleStructure(structure: tsMorph.Structures) {
      if (tsMorph.Structure.isJSDocable(structure) && structure.docs) {
        for (const doc of structure.docs) {
          if (typeof doc === "string")
            continue;
          if (typeof doc.description === "string")
            doc.description = doc.description.trimLeft();
          if (doc.tags) {
            for (const tag of doc.tags) {
              if (typeof tag.text === "string")
                tag.text = tag.text.trimLeft();
            }
          }
        }
      }

      tsMorph.forEachStructureChild(structure, handleStructure);
    }
  }

  function hideExtensionTypes() {
    const extensionTypes = statements
      .filter(s => s.kind === tsMorph.StructureKind.TypeAlias && s.name.endsWith("ExtensionType")) as tsMorph.TypeAliasDeclarationStructure[];
    for (const extensionType of extensionTypes)
      extensionType.isExported = false;
  }

  function hideSpecificDeclarations() {
    for (const statement of statements) {
      if (tsMorph.Structure.isFunction(statement) || tsMorph.Structure.isInterface(statement)) {
        switch (statement.name) {
          case "ClassLikeDeclarationBaseSpecific":
          case "CommonIdentifierBase":
          case "ImportOrExportSpecifierBase":
            statement.isExported = false;
        }
      }
    }
  }

  function hideBaseDeclarations() {
    const baseStatements = statements
      .filter(s =>
        s.kind === tsMorph.StructureKind.VariableStatement
        && s.declarations.some(d => d.name.endsWith("Base"))
      ) as tsMorph.VariableStatementStructure[];

    for (const statement of baseStatements) {
      if (statement.declarations.length > 1)
        throw new Error(`Unexpected. Found more than one declaration for ${JSON.stringify(statement)}.`);

      // the trick is to mark these as not exported in the declaration file
      statement.isExported = false;
    }
  }

  function normalizeDisposeSymbolNames() {
    // expose [Symbol.dispose] conditionally so consumers without esnext.disposable type-check cleanly without triple-slash directives
    let hasDisposableClass = false;
    for (const statement of statements) {
      if (statement.kind === tsMorph.StructureKind.Class && statement.methods) {
        const disposeIndex = statement.methods.findIndex(m => m.name === "[disposeSymbol]");
        if (disposeIndex !== -1) {
          if (statement.extends != null)
            throw new Error(`Expected disposable class ${statement.name} not to extend another class.`);
          statement.methods.splice(disposeIndex, 1);
          statement.extends = "DisposableBase";
          hasDisposableClass = true;
        }
      }
    }
    if (hasDisposableClass) {
      let insertIndex = 0;
      while (insertIndex < statements.length && statements[insertIndex].kind === tsMorph.StructureKind.ImportDeclaration)
        insertIndex++;
      statements.splice(insertIndex, 0, {
        kind: tsMorph.StructureKind.VariableStatement,
        declarationKind: tsMorph.VariableDeclarationKind.Const,
        hasDeclareKeyword: true,
        isExported: false,
        declarations: [{
          name: "DisposableBase",
          type: "new () => (SymbolConstructor extends { readonly dispose: infer S extends symbol } ? { [K in S]: () => void } : {})",
        }],
      });
    }
  }

  function removeSkipOrThrowCheck() {
    // no real good support for jsdocs yet so doing this regex solution that I know will work
    mainFile.replaceWithText(mainFile.getFullText().replace(/\n\s+\*\s+@skipOrThrowCheck\r?\n/g, "\n"));
  }

  function addGetParentMethods() {
    for (const classDec of mainFile.getClasses()) {
      const type = classDec.getType();
      if (type.getProperty("compilerNode") == null)
        continue;
      const nodeType = type.getBaseTypes()[0];
      if (nodeType == null)
        continue;
      const typeArgName = getTypeScriptTypeName(nodeType, classDec);
      if (typeArgName == null)
        continue;

      classDec.addMembers(writer => {
        writer.writeLine("/** @inheritdoc **/");
        writer.writeLine(`getParent(): NodeParentType<${typeArgName}>;`);
        writer.writeLine("/** @inheritdoc **/");
        writer.writeLine(`getParentOrThrow(message?: string | (() => string)): NonNullable<NodeParentType<${typeArgName}>>;`);
      });
    }

    function getTypeScriptTypeName(nodeType: tsMorph.Type, classDec: tsMorph.ClassDeclaration) {
      const types = [nodeType, ...nodeType.getIntersectionTypes()];
      for (const type of types) {
        for (const typeArg of type.getTypeArguments()) {
          const typeArgName = typeArg.getText(classDec);
          if (typeArgName.startsWith("ts."))
            return typeArgName;
        }
      }

      return undefined;
    }
  }

  function log(message: string) {
    if (lastDateTime != null)
      finishLog(lastDateTime);
    console.log(`  * ${message}`);
    lastDateTime = new Date();
  }

  function finishLog(dateTime: Date) {
    const differenceMs = new Date().getTime() - dateTime.getTime();
    const differenceSeconds = Math.round(differenceMs / 100) / 10;
    console.log(`    [${differenceSeconds}s]`);
  }
}
