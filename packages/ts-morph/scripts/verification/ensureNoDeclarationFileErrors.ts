/**
 * Code Verification: Ensure no declaration file errors
 * ---------------------------------------------------
 * Does what it says. Goes through and find declaration file errors.
 *
 * I had to implement this originally because I found the compiler wasn't always giving me emit errors
 * when creating the declaration file. Now it's especially useful because it will make sure the final manipulated
 * declaration file doesn't have errors.
 * ---------------------------------------------------
 */
import { getDeclarationProject } from "../common/mod.ts";
import { folders, path, printDiagnostics, tsMorph } from "../deps.ts";

const project = getDeclarationProject();

if (project.getSourceFiles().length === 0)
  throw new Error("Could not find any source files.");

const diagnostics = project.getPreEmitDiagnostics();

if (diagnostics.length > 0) {
  printDiagnostics(diagnostics);
  console.error("There were declaration file issues!");
  Deno.exit(1);
}

// verify declaration files also compile cleanly without esnext.disposable or ambient @types packages
const strictNoDisposableProject = new tsMorph.Project({
  compilerOptions: {
    target: tsMorph.ts.ScriptTarget.ES2022,
    lib: ["lib.es2022.d.ts"],
    moduleResolution: tsMorph.ts.ModuleResolutionKind.Bundler,
    strict: true,
    types: [],
  },
});
strictNoDisposableProject.addSourceFilesAtPaths(path.join(folders.tsMorph, "lib/**/*.d.ts"));
const noDisposableDiagnostics = strictNoDisposableProject.getPreEmitDiagnostics();

if (noDisposableDiagnostics.length > 0) {
  printDiagnostics(noDisposableDiagnostics);
  console.error("There were declaration file issues without esnext.disposable!");
  Deno.exit(1);
}
