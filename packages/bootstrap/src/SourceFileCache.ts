import {
  CompilerOptionsContainer,
  DocumentRegistry,
  FileUtils,
  ScriptKind,
  StandardizedFilePath,
  StringUtils,
  TransactionalFileSystem,
  ts,
  TsSourceFileContainer,
} from "@ts-morph/common";

export class SourceFileCache implements TsSourceFileContainer {
  readonly #sourceFilesByFilePath = new Map<StandardizedFilePath, ts.SourceFile>();
  #projectVersion = 0;
  #fileSystemWrapper: TransactionalFileSystem;
  #compilerOptions: CompilerOptionsContainer;
  readonly #onCompilerOptionsModified: () => void;

  readonly documentRegistry: DocumentRegistry;

  constructor(
    fileSystemWrapper: TransactionalFileSystem,
    compilerOptions: CompilerOptionsContainer,
  ) {
    this.documentRegistry = new DocumentRegistry(fileSystemWrapper);
    this.#fileSystemWrapper = fileSystemWrapper;
    this.#compilerOptions = compilerOptions;
    this.#onCompilerOptionsModified = () => {
      const options = this.#compilerOptions.get();
      for (const [filePath, sourceFile] of this.#sourceFilesByFilePath) {
        const updatedSourceFile = this.documentRegistry.createOrUpdateSourceFile(
          filePath,
          options,
          ts.ScriptSnapshot.fromString(sourceFile.text),
          (sourceFile as any)["scriptKind"] as ts.ScriptKind,
        );
        this.#sourceFilesByFilePath.set(filePath, updatedSourceFile);
      }
      this.#projectVersion++;
    };
    compilerOptions.onModified(this.#onCompilerOptionsModified);
  }

  containsSourceFileAtPath(filePath: StandardizedFilePath) {
    return this.#sourceFilesByFilePath.has(filePath);
  }

  getSourceFilePaths() {
    return this.#sourceFilesByFilePath.keys();
  }

  getSourceFiles() {
    return this.#sourceFilesByFilePath.values();
  }

  getProjectVersion() {
    return this.#projectVersion;
  }

  getSourceFileVersion(sourceFile: ts.SourceFile) {
    return this.documentRegistry.getSourceFileVersion(sourceFile);
  }

  getSourceFileFromCacheFromFilePath(filePath: StandardizedFilePath) {
    return this.#sourceFilesByFilePath.get(filePath);
  }

  async addOrGetSourceFileFromFilePath(
    filePath: StandardizedFilePath,
    options: { scriptKind: ScriptKind | undefined; sourceFileOptions?: ts.CreateSourceFileOptions | ts.ScriptTarget },
  ): Promise<ts.SourceFile | undefined> {
    const impliedNodeFormatOption = getImpliedNodeFormatOption(options.sourceFileOptions, this.#compilerOptions);
    let sourceFile = this.#sourceFilesByFilePath.get(filePath);
    if (sourceFile == null) {
      const fileText = await this.#fileSystemWrapper.readFileIfExists(filePath, this.#compilerOptions.getEncoding());
      if (fileText != null) {
        sourceFile = this.#createSourceFileFromTextInternal(
          filePath,
          fileText,
          { scriptKind: options.scriptKind, sourceFileOptions: impliedNodeFormatOption },
          false,
        );
      }
    } else if (impliedNodeFormatOption != null && sourceFile.impliedNodeFormat !== impliedNodeFormatOption.impliedNodeFormat) {
      sourceFile = this.#refreshSourceFile(filePath, sourceFile, impliedNodeFormatOption);
    }

    return sourceFile;
  }

  addOrGetSourceFileFromFilePathSync(
    filePath: StandardizedFilePath,
    options: { scriptKind: ScriptKind | undefined; sourceFileOptions?: ts.CreateSourceFileOptions | ts.ScriptTarget },
  ): ts.SourceFile | undefined {
    const impliedNodeFormatOption = getImpliedNodeFormatOption(options.sourceFileOptions, this.#compilerOptions);
    let sourceFile = this.#sourceFilesByFilePath.get(filePath);
    if (sourceFile == null) {
      const fileText = this.#fileSystemWrapper.readFileIfExistsSync(filePath, this.#compilerOptions.getEncoding());
      if (fileText != null) {
        sourceFile = this.#createSourceFileFromTextInternal(
          filePath,
          fileText,
          { scriptKind: options.scriptKind, sourceFileOptions: impliedNodeFormatOption },
          false,
        );
      }
    } else if (impliedNodeFormatOption != null && sourceFile.impliedNodeFormat !== impliedNodeFormatOption.impliedNodeFormat) {
      sourceFile = this.#refreshSourceFile(filePath, sourceFile, impliedNodeFormatOption);
    }

    return sourceFile;
  }

  createSourceFileFromText(
    filePath: StandardizedFilePath,
    text: string,
    options: { scriptKind: ScriptKind | undefined; sourceFileOptions?: ts.CreateSourceFileOptions | ts.ScriptTarget },
  ): ts.SourceFile {
    return this.#createSourceFileFromTextInternal(filePath, text, options, true);
  }

  setSourceFile(sourceFile: ts.SourceFile) {
    const standardizedFilePath = this.#fileSystemWrapper.getStandardizedAbsolutePath(sourceFile.fileName);
    sourceFile.fileName = standardizedFilePath;
    this.#setSourceFileInternal(standardizedFilePath, sourceFile, true, true);
  }

  removeSourceFile(filePath: StandardizedFilePath) {
    if (this.#sourceFilesByFilePath.delete(filePath)) {
      this.documentRegistry.removeSourceFile(filePath);
      this.#projectVersion++;
      this.#refreshImpliedNodeFormatsIfPackageJson(filePath);
    }
  }

  clear() {
    this.#sourceFilesByFilePath.clear();
    this.documentRegistry.clear();
  }

  dispose() {
    this.#compilerOptions.onModified(this.#onCompilerOptionsModified, false);
    this.clear();
  }

  containsDirectoryAtPath(dirPath: StandardizedFilePath) {
    return this.#fileSystemWrapper.directoryExistsSync(dirPath);
  }

  getChildDirectoriesOfDirectory(dirPath: StandardizedFilePath) {
    try {
      return this.#fileSystemWrapper.getDirectories(dirPath);
    } catch (err) {
      if (FileUtils.isNotExistsError(err))
        return [];
      throw err;
    }
  }

  #createSourceFileFromTextInternal(
    filePath: StandardizedFilePath,
    text: string,
    options: { scriptKind: ScriptKind | undefined; sourceFileOptions?: ts.CreateSourceFileOptions | ts.ScriptTarget },
    queueMkdir: boolean,
  ): ts.SourceFile {
    filePath = this.#fileSystemWrapper.getStandardizedAbsolutePath(filePath);
    const hasBom = StringUtils.hasBom(text);
    if (hasBom)
      text = StringUtils.stripBom(text);
    const sourceFile = this.documentRegistry.createOrUpdateSourceFile(
      filePath,
      this.#compilerOptions.get(),
      ts.ScriptSnapshot.fromString(text),
      options.scriptKind,
      options.sourceFileOptions,
    );
    this.#setSourceFileInternal(filePath, sourceFile, false, queueMkdir);
    return sourceFile;
  }

  #setSourceFileInternal(
    standardizedFilePath: StandardizedFilePath,
    sourceFile: ts.SourceFile,
    updateDocumentRegistry: boolean,
    queueMkdir: boolean,
  ) {
    if (updateDocumentRegistry) {
      this.documentRegistry.updateDocument(
        standardizedFilePath,
        this.#compilerOptions.get(),
        ts.ScriptSnapshot.fromString(sourceFile.text),
        this.getSourceFileVersion(sourceFile),
        (sourceFile as any)["scriptKind"] as ts.ScriptKind,
      );
    }

    if (queueMkdir) {
      const dirPath = FileUtils.getDirPath(standardizedFilePath);
      if (!this.#fileSystemWrapper.directoryExistsSync(dirPath))
        this.#fileSystemWrapper.queueMkdir(dirPath);
    }

    this.#sourceFilesByFilePath.set(standardizedFilePath, sourceFile);
    this.#projectVersion++;
    this.#refreshImpliedNodeFormatsIfPackageJson(standardizedFilePath);
  }

  #refreshSourceFile(filePath: StandardizedFilePath, sourceFile: ts.SourceFile, sourceFileOptions: ts.CreateSourceFileOptions) {
    const updatedSourceFile = this.documentRegistry.createOrUpdateSourceFile(
      filePath,
      this.#compilerOptions.get(),
      ts.ScriptSnapshot.fromString(sourceFile.text),
      (sourceFile as any)["scriptKind"] as ts.ScriptKind,
      sourceFileOptions,
    );
    this.#sourceFilesByFilePath.set(filePath, updatedSourceFile);
    this.#projectVersion++;
    return updatedSourceFile;
  }

  #refreshImpliedNodeFormatsIfPackageJson(filePath: StandardizedFilePath) {
    const isCaseSensitive = this.#fileSystemWrapper.getFileSystem().isCaseSensitive?.() ?? true;
    if (!isPackageJsonFilePath(filePath, isCaseSensitive))
      return;

    const dirPath = FileUtils.getDirPath(filePath);
    const compilerOptions = this.#compilerOptions.get();
    for (const [sfPath, sourceFile] of this.#sourceFilesByFilePath) {
      if (sfPath === filePath || !FileUtils.pathStartsWith(sfPath, dirPath))
        continue;
      const impliedNodeFormat = this.documentRegistry.getImpliedNodeFormat(sfPath, compilerOptions);
      if (sourceFile.impliedNodeFormat !== impliedNodeFormat) {
        this.#refreshSourceFile(sfPath, sourceFile, {
          languageVersion: sourceFile.languageVersion,
          impliedNodeFormat,
        });
      }
    }
  }
}

function getImpliedNodeFormatOption(
  sourceFileOptions: ts.CreateSourceFileOptions | ts.ScriptTarget | undefined,
  compilerOptionsContainer: CompilerOptionsContainer,
): ts.CreateSourceFileOptions | undefined {
  if (sourceFileOptions != null && typeof sourceFileOptions === "object" && "impliedNodeFormat" in sourceFileOptions) {
    return {
      languageVersion: compilerOptionsContainer.get().target ?? ts.ScriptTarget.Latest,
      impliedNodeFormat: sourceFileOptions.impliedNodeFormat,
    };
  }
  return undefined;
}

function isPackageJsonFilePath(filePath: StandardizedFilePath, isCaseSensitive: boolean) {
  const len = filePath.length;
  if (len < 12)
    return false;
  const lastChar = filePath.charCodeAt(len - 1);
  if (lastChar !== 110 && lastChar !== 78) // 'n' or 'N'
    return false;
  const baseName = FileUtils.getBaseName(filePath);
  return isCaseSensitive ? baseName === "package.json" : baseName.toLowerCase() === "package.json";
}
