import { CompilerOptions, CompilerOptionsContainer, errors, RealFileSystemHost, SyntaxKind, TransactionalFileSystem, ts } from "@ts-morph/common";
import { CompilerNodeToWrappedType } from "../../compiler";
import { ProjectContext } from "../../ProjectContext";

export interface CreateWrappedNodeOptions {
  /**
   * Compiler options.
   */
  compilerOptions?: CompilerOptions;
  /**
   * Optional source file of the node. Will make it not bother going up the tree to find the source file.
   */
  sourceFile?: ts.SourceFile;
  /**
   * Type checker.
   */
  typeChecker?: ts.TypeChecker;
}

/**
 * Creates a wrapped node from a compiler node.
 * @param node - Node to create a wrapped node from.
 * @param info - Info for creating the wrapped node.
 */
export function createWrappedNode<T extends ts.Node = ts.Node>(node: T, opts: CreateWrappedNodeOptions = {}): CompilerNodeToWrappedType<T> {
  const { compilerOptions = {}, sourceFile, typeChecker } = opts;
  const compilerOptionsContainer = new CompilerOptionsContainer();
  compilerOptionsContainer.set(compilerOptions);
  const projectContext = new ProjectContext({
    project: undefined,
    fileSystemWrapper: new TransactionalFileSystem({
      fileSystem: new RealFileSystemHost(),
    }),
    compilerOptionsContainer,
    createLanguageService: false,
    typeChecker,
    configFileParsingDiagnostics: [],
    skipLoadingLibFiles: true,
    libFolderPath: undefined,
    // wrapped nodes never open a compiler program, so skip the 512 MiB heap reserve
    initialHeapSize: 0,
  });
  const wrappedSourceFile = projectContext.compilerFactory.getSourceFile(getSourceFileNode(), { markInProject: true });

  return projectContext.compilerFactory.getNodeFromCompilerNode(node, wrappedSourceFile);

  function getSourceFileNode() {
    return sourceFile ?? getSourceFileFromNode(node);
  }

  function getSourceFileFromNode(compilerNode: ts.Node) {
    if (compilerNode.kind === SyntaxKind.SourceFile)
      return compilerNode as ts.SourceFile;
    if (compilerNode.parent == null)
      throw new errors.InvalidOperationError("Please ensure the node is part of a source file. A node built by the factory has no parent to find one through.");

    let parent = compilerNode;
    while (parent.parent != null)
      parent = parent.parent;

    if (parent.kind !== SyntaxKind.SourceFile)
      throw new errors.NotImplementedError("For some reason the top parent was not a source file.");

    return parent as ts.SourceFile;
  }
}
