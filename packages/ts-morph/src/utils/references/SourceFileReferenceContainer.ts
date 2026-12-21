import { CallExpression, ExportDeclaration, ImportDeclaration, ImportEqualsDeclaration, JSDocImportTag, Node, SourceFile, StringLiteral } from "../../compiler";
import { ModuleUtils } from "../compiler";
export type SourceFileReferencingNodes = ImportDeclaration | ExportDeclaration | ImportEqualsDeclaration | CallExpression | JSDocImportTag;

const EMPTY_LITERALS: ReadonlyArray<StringLiteral> = [];

export class SourceFileReferenceContainer {
  readonly #sourceFile: SourceFile;
  #nodesInThis: Map<StringLiteral, SourceFile> | undefined;
  #nodesInOther: Map<StringLiteral, SourceFile> | undefined;
  #unresolvedLiterals: StringLiteral[] | undefined;

  constructor(sourceFile: SourceFile) {
    this.#sourceFile = sourceFile;
  }

  getDependentSourceFiles(): IterableIterator<SourceFile> {
    this.#sourceFile._context.lazyReferenceCoordinator.refreshDirtySourceFiles();
    if (this.#nodesInOther == null || this.#nodesInOther.size === 0)
      return emptyIterator();
    const hashSet = new Set<SourceFile>();
    for (const nodeInOther of this.#nodesInOther.keys())
      hashSet.add(nodeInOther._sourceFile);
    return hashSet.values();
  }

  getLiteralsReferencingOtherSourceFilesEntries(): IterableIterator<[StringLiteral, SourceFile]> {
    this.#sourceFile._context.lazyReferenceCoordinator.refreshSourceFileIfDirty(this.#sourceFile);
    if (this.#nodesInThis == null || this.#nodesInThis.size === 0)
      return emptyIterator();
    return this.#nodesInThis.entries();
  }

  getReferencingLiteralsInOtherSourceFiles(): IterableIterator<StringLiteral> {
    this.#sourceFile._context.lazyReferenceCoordinator.refreshDirtySourceFiles();
    if (this.#nodesInOther == null || this.#nodesInOther.size === 0)
      return emptyIterator();
    return this.#nodesInOther.keys();
  }

  refresh() {
    this.clear();
    this.#populateReferences();

    if (this.#unresolvedLiterals != null && this.#unresolvedLiterals.length > 0)
      this.#sourceFile._context.lazyReferenceCoordinator.registerUnresolvedSourceFile(this.#sourceFile);
  }

  clear() {
    if (this.#unresolvedLiterals != null && this.#unresolvedLiterals.length > 0) {
      this.#unresolvedLiterals.length = 0;
      this.#sourceFile._context.lazyReferenceCoordinator.unregisterUnresolvedSourceFile(this.#sourceFile);
    }
    if (this.#nodesInThis != null && this.#nodesInThis.size > 0) {
      for (const [node, sourceFile] of this.#nodesInThis)
        sourceFile._referenceContainer.#nodesInOther?.delete(node);
      this.#nodesInThis.clear();
    }
  }

  clearForRemoval() {
    this.clear();
    if (this.#nodesInOther != null && this.#nodesInOther.size > 0) {
      const coordinator = this.#sourceFile._context.lazyReferenceCoordinator;
      for (const nodeInOther of this.#nodesInOther.keys()) {
        const otherSourceFile = nodeInOther._sourceFile;
        if (!otherSourceFile.wasForgotten()) {
          otherSourceFile._referenceContainer.#nodesInThis?.delete(nodeInOther);
          coordinator.addDirtySourceFile(otherSourceFile);
        }
      }
      this.#nodesInOther.clear();
    }
  }

  dispose() {
    if (this.#unresolvedLiterals != null)
      this.#unresolvedLiterals.length = 0;
    this.#nodesInThis?.clear();
    this.#nodesInOther?.clear();
  }

  getUnresolvedLiterals(): ReadonlyArray<StringLiteral> {
    return this.#unresolvedLiterals ?? EMPTY_LITERALS;
  }

  hasAnyForgottenLiteral() {
    if (this.#nodesInThis != null) {
      for (const literal of this.#nodesInThis.keys()) {
        if (literal.wasForgotten())
          return true;
      }
    }
    if (this.#unresolvedLiterals != null) {
      for (let i = 0; i < this.#unresolvedLiterals.length; i++) {
        if (this.#unresolvedLiterals[i].wasForgotten())
          return true;
      }
    }
    return false;
  }

  hasDotOnlyResolvedLiteral() {
    if (this.#nodesInThis != null) {
      for (const literal of this.#nodesInThis.keys()) {
        const text = literal.getLiteralText();
        if (text === "." || text === "..")
          return true;
      }
    }
    return false;
  }

  hasNonRelativeLiterals() {
    if (this.#nodesInThis != null) {
      for (const literal of this.#nodesInThis.keys()) {
        const text = literal.getLiteralText();
        if (!ModuleUtils.isModuleSpecifierRelative(text) && text !== "." && text !== "..")
          return true;
      }
    }
    if (this.#unresolvedLiterals != null) {
      for (let i = 0; i < this.#unresolvedLiterals.length; i++) {
        const text = this.#unresolvedLiterals[i].getLiteralText();
        if (!ModuleUtils.isModuleSpecifierRelative(text) && text !== "." && text !== "..")
          return true;
      }
    }
    return false;
  }

  getUnresolvedRelativeLiterals() {
    const result: StringLiteral[] = [];
    if (this.#unresolvedLiterals != null) {
      for (let i = 0; i < this.#unresolvedLiterals.length; i++) {
        const literal = this.#unresolvedLiterals[i];
        if (literal.wasForgotten())
          continue;
        const text = literal.getLiteralText();
        if (ModuleUtils.isModuleSpecifierRelative(text) || text === "." || text === "..")
          result.push(literal);
      }
    }
    return result;
  }

  resolveUnresolved(literalsToCheck?: ReadonlySet<StringLiteral>) {
    if (this.#sourceFile.wasForgotten()) {
      this.clear();
      return;
    }

    const unresolved = this.#unresolvedLiterals;
    if (unresolved == null || unresolved.length === 0) {
      this.#sourceFile._context.lazyReferenceCoordinator.unregisterUnresolvedSourceFile(this.#sourceFile);
      return;
    }

    for (let i = unresolved.length - 1; i >= 0; i--) {
      const literal = unresolved[i];
      if (literal.wasForgotten()) {
        unresolved.splice(i, 1);
        this.#sourceFile._context.lazyReferenceCoordinator.addDirtySourceFile(this.#sourceFile);
        continue;
      }

      if (literalsToCheck != null && !literalsToCheck.has(literal))
        continue;

      const sourceFile = this.#getSourceFileForLiteral(literal);
      if (sourceFile != null) {
        unresolved.splice(i, 1);
        this.#addNodeInThis(literal, sourceFile);
      }
    }

    if (unresolved.length === 0)
      this.#sourceFile._context.lazyReferenceCoordinator.unregisterUnresolvedSourceFile(this.#sourceFile);
  }

  #populateReferences() {
    this.#sourceFile._context.compilerFactory.forgetNodesCreatedInBlock(remember => {
      for (const literal of this.#sourceFile.getImportStringLiterals()) {
        const sourceFile = this.#getSourceFileForLiteral(literal);
        remember(literal);

        if (sourceFile == null)
          (this.#unresolvedLiterals ??= []).push(literal);
        else
          this.#addNodeInThis(literal, sourceFile);
      }
    });
  }

  #getSourceFileForLiteral(literal: StringLiteral) {
    const parent = literal.getParentOrThrow();
    const grandParent = parent.getParent();

    if (Node.isImportDeclaration(parent) || Node.isExportDeclaration(parent) || Node.isJSDocImportTag(parent))
      return parent.getModuleSpecifierSourceFile();
    else if (grandParent != null && Node.isImportEqualsDeclaration(grandParent))
      return grandParent.getExternalModuleReferenceSourceFile();
    else if (grandParent != null && Node.isImportTypeNode(grandParent)) {
      const importTypeSymbol = grandParent.getSymbol();
      if (importTypeSymbol != null)
        return ModuleUtils.getReferencedSourceFileFromSymbol(importTypeSymbol);
      return ModuleUtils.getReferencedSourceFileFromResolvedModule(literal);
    } else if (Node.isCallExpression(parent)) {
      const literalSymbol = literal.getSymbol();
      if (literalSymbol != null)
        return ModuleUtils.getReferencedSourceFileFromSymbol(literalSymbol);
      return ModuleUtils.getReferencedSourceFileFromResolvedModule(literal);
    } else {
      this.#sourceFile._context.logger.warn(`Unknown import string literal parent: ${parent.getKindName()}`);
    }

    return undefined;
  }

  #addNodeInThis(literal: StringLiteral, sourceFile: SourceFile) {
    (this.#nodesInThis ??= new Map()).set(literal, sourceFile);
    (sourceFile._referenceContainer.#nodesInOther ??= new Map()).set(literal, sourceFile);
  }
}

function* emptyIterator<T>(): IterableIterator<T> {
}
