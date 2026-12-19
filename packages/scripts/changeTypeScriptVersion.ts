import { path, tsMorph } from "./deps.ts";
import { folders } from "./folders.ts";
const { Project } = tsMorph;

export function changeTypeScriptVersion(version: string) {
  setModuleSpecifierValue(`typescript-${version}`);
}

export function resetTypeScriptVersion() {
  setModuleSpecifierValue("./typescript.js");
}

function setModuleSpecifierValue(value: string) {
  const project = new Project();
  const declarationFile = project.addSourceFileAtPath(path.join(folders.common, "lib/ts-morph-common.d.ts"));
  const jsFile = project.addSourceFileAtPath(path.join(folders.common, "dist/ts-morph-common.js"));

  for (const file of [declarationFile, jsFile]) {
    let changed = false;
    for (const importDec of file.getImportDeclarations()) {
      const moduleSpecifierValue = importDec.getModuleSpecifierValue();
      if (isTypeScriptSpecifier(moduleSpecifierValue) && moduleSpecifierValue !== value) {
        importDec.setModuleSpecifier(value);
        changed = true;
      }
    }
    if (changed)
      file.saveSync();
  }
}

function isTypeScriptSpecifier(moduleSpecifierValue: string) {
  return moduleSpecifierValue === "./typescript.js"
    || moduleSpecifierValue === "./typescript"
    || moduleSpecifierValue.startsWith("typescript");
}
