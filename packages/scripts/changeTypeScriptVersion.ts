import { path, tsMorph } from "./deps.ts";
import { folders } from "./folders.ts";
const { Project } = tsMorph;

export function changeTypeScriptVersion(version: string, commonFolderPath = folders.common) {
  setTypeScriptImport(commonFolderPath, `typescript-${version}`, true);
}

export function resetTypeScriptVersion(commonFolderPath = folders.common) {
  setTypeScriptImport(commonFolderPath, "./typescript.js", false);
}

function setTypeScriptImport(commonFolderPath: string, moduleSpecifier: string, useDefaultImport: boolean) {
  const project = new Project();
  const declarationFile = project.addSourceFileAtPath(path.join(commonFolderPath, "lib/ts-morph-common.d.ts"));
  const jsFile = project.addSourceFileAtPath(path.join(commonFolderPath, "dist/ts-morph-common.js"));

  for (const file of [declarationFile, jsFile]) {
    if (updateTypeScriptImport(file, moduleSpecifier, useDefaultImport))
      file.saveSync();
  }
}

function updateTypeScriptImport(file: tsMorph.SourceFile, moduleSpecifier: string, useDefaultImport: boolean) {
  let changed = false;
  const expectedText = useDefaultImport
    ? `import ts from "${moduleSpecifier}";`
    : `import { ts } from "${moduleSpecifier}";`;

  for (const importDec of file.getImportDeclarations()) {
    const currentSpecifier = importDec.getModuleSpecifierValue();
    if (!isTypeScriptSpecifier(currentSpecifier))
      continue;

    if (importDec.getText() !== expectedText) {
      importDec.replaceWithText(expectedText);
      changed = true;
    }
  }

  return changed;
}

function isTypeScriptSpecifier(moduleSpecifierValue: string) {
  return moduleSpecifierValue === "./typescript.js"
    || moduleSpecifierValue === "./typescript"
    || moduleSpecifierValue.startsWith("typescript");
}
