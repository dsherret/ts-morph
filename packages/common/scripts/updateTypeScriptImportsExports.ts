import { tsMorph } from "./deps.ts";
const { Node } = tsMorph;

export interface UpdateTypeScriptImportsExportsOptions {
  includeDenoTypes?: boolean;
}

export function updateTypeScriptImportsExports(file: tsMorph.SourceFile, options?: UpdateTypeScriptImportsExportsOptions) {
  const localNames = new Set<string>();
  for (const statement of file.getStatements()) {
    if (!Node.isExportDeclaration(statement) && !Node.isImportDeclaration(statement))
      continue;
    const moduleSpecifierValue = statement.getModuleSpecifierValue();
    if (moduleSpecifierValue === "typescript" || moduleSpecifierValue === "./typescript") {
      statement.setModuleSpecifier("./typescript.js");

      if (Node.isImportDeclaration(statement)) {
        if (statement.getNamespaceImport() != null) {
          const denoTypesDirective = options?.includeDenoTypes ? `// @deno-types="./typescript.d.ts"\n` : "";
          file.insertStatements(0, `${denoTypesDirective}import { ts } from "./typescript.js";`);
          statement.remove();
          continue;
        }

        const namedImports = statement.getNamedImports();
        file.insertStatements(statement.getChildIndex(), writer => {
          for (const namedImport of namedImports) {
            writeImportAsVarStmt(writer, {
              localName: namedImport.getAliasNode()?.getText() ?? namedImport.getName(),
              name: namedImport.getName(),
            });
          }
        });
        statement.remove();
      } else {
        const namedExports = statement.getNamedExports();
        file.insertStatements(statement.getChildIndex(), writer => {
          for (const namedExport of namedExports) {
            writeImportAsVarStmt(writer, {
              localName: namedExport.getName(),
              name: namedExport.getName(),
            });
          }
        });
        statement.removeModuleSpecifier();
      }
    }
  }

  function writeImportAsVarStmt(writer: tsMorph.CodeBlockWriter, importDecl: { localName: string; name: string }) {
    if (localNames.has(importDecl.localName))
      return;

    localNames.add(importDecl.localName);
    writer.writeLine(`const ${importDecl.localName} = ts.${importDecl.name};`);
  }
}
