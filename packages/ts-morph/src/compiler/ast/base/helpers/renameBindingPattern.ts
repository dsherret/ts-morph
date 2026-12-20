import { errors, KeyValueCache, SyntaxKind, ts } from "@ts-morph/common";
import { replaceSourceFileTextForForgetChanged } from "../../../../manipulation";
import { RenameLocation, RenameOptions } from "../../../tools";
import { ArrayBindingPattern, BindingElement, ObjectBindingPattern } from "../../binding";
import { Node } from "../../common";
import { Decorator } from "../../decorator";
import { NoSubstitutionTemplateLiteral, StringLiteral } from "../../literal";
import { SourceFile } from "../../module";
import { Identifier } from "../../name";
import { IndexedAccessTypeNode } from "../../type";

type BindingPatternNode = ObjectBindingPattern | ArrayBindingPattern;

type AccessStep =
  | { kind: "property"; name: string }
  | { kind: "element"; expressionText: string; typeIndexText?: string };

interface TextEdit {
  start: number;
  end: number;
  newText: string;
}

type EntityNameContext =
  | { kind: "typeQuery"; replaceEnd: number; trailingPropertyNames: string[]; hasTypeArguments: boolean }
  | { kind: "unsupported"; reason: string };

export function renameBindingPattern(pattern: BindingPatternNode, newName: string, options?: RenameOptions) {
  validateIdentifierName(newName);
  validateBindingPattern(pattern);

  const patternSourceFile = pattern._sourceFile;
  const patternStart = pattern.getStart();
  const patternEnd = pattern.getEnd();
  const editsBySourceFile = new KeyValueCache<SourceFile, TextEdit[]>();
  const inPatternEdits: TextEdit[] = [];
  const wrappedDecorators = new Set<Decorator>();
  // always enable prefix/suffix text so shorthand binding elements only rename the local binding, not the source property
  const leafRenameOptions: RenameOptions = {
    renameInStrings: options?.renameInStrings,
    renameInComments: options?.renameInComments,
    usePrefixAndSuffixText: true,
  };

  addEdit(patternSourceFile, {
    start: patternStart,
    end: patternEnd,
    newText: newName,
  });

  collectEditsForPattern(pattern, []);

  for (const [sourceFile, edits] of editsBySourceFile.getEntries()) {
    replaceSourceFileTextForForgetChanged({
      sourceFile,
      newText: applyEditsToText(sourceFile.getFullText(), edits),
    });
  }

  function addEdit(sourceFile: SourceFile, edit: TextEdit) {
    const edits = editsBySourceFile.getOrCreate<TextEdit[]>(sourceFile, () => []);
    edits.push(edit);
  }

  function collectEditsForPattern(currentPattern: BindingPatternNode, steps: AccessStep[]) {
    if (Node.isObjectBindingPattern(currentPattern)) {
      for (const element of currentPattern.getElements()) {
        const step = getObjectElementStep(element, inPatternEdits);
        const nextSteps = [...steps, step];
        const nameNode = element.getNameNode();
        if (Node.isIdentifier(nameNode))
          collectEditsForLeaf(nameNode, nextSteps);
        else
          collectEditsForPattern(nameNode, nextSteps);
      }
      return;
    }

    const elements = currentPattern.getElements();
    for (let i = 0; i < elements.length; i++) {
      const element = elements[i];
      if (Node.isOmittedExpression(element))
        continue;

      const indexText = String(i);
      const nextSteps: AccessStep[] = [...steps, { kind: "element", expressionText: indexText, typeIndexText: indexText }];
      const nameNode = element.getNameNode();
      if (Node.isIdentifier(nameNode))
        collectEditsForLeaf(nameNode, nextSteps);
      else
        collectEditsForPattern(nameNode, nextSteps);
    }
  }

  function collectEditsForLeaf(leafId: Identifier, steps: AccessStep[]) {
    const accessExpr = buildAccessExpression(newName, steps);
    const accessSuffix = buildAccessSuffix(steps);
    const hasElementStep = steps.some(s => s.kind === "element");
    const renameLocations = pattern._context.languageService.findRenameLocations(leafId, leafRenameOptions);
    const seenSpans = new Set<string>();

    for (const location of renameLocations) {
      const locSourceFile = location.getSourceFile();
      const textSpan = location.getTextSpan();
      const start = textSpan.getStart();
      const end = textSpan.getEnd();
      const spanKey = `${locSourceFile.getFilePath()}:${start}:${end}`;
      if (seenSpans.has(spanKey))
        continue;
      seenSpans.add(spanKey);

      const refNode = location.getNode();
      // leading comment trivia resolves to the following AST node, so require an exact span match for identifier references
      const isExactIdentifierNode = Node.isIdentifier(refNode) && refNode.getStart() === start && refNode.getEnd() === end;

      if (locSourceFile === patternSourceFile && start >= patternStart && end <= patternEnd) {
        if (start === leafId.getStart() && end === leafId.getEnd())
          continue;

        if (isExactIdentifierNode && isInsideComputedPropertyNameOfPattern(refNode, pattern)) {
          if (start < leafId.getEnd()) {
            throw new errors.NotSupportedError(
              `Cannot rename binding pattern to '${newName}' because bound identifier '${leafId.getText()}' is referenced before its declaration within the binding pattern.`,
            );
          }
          addIdentifierReferenceEdits(
            edit => inPatternEdits.push(edit),
            refNode,
            location,
            start,
            end,
            steps,
            accessExpr,
            hasElementStep,
          );
        }
        continue;
      }

      if (!isExactIdentifierNode) {
        addNonIdentifierReferenceEdits(locSourceFile, refNode, leafId, start, end, steps, accessExpr, accessSuffix);
        continue;
      }

      addIdentifierReferenceEdits(
        edit => addEdit(locSourceFile, edit),
        refNode,
        location,
        start,
        end,
        steps,
        accessExpr,
        hasElementStep,
      );
    }
  }

  function addNonIdentifierReferenceEdits(
    locSourceFile: SourceFile,
    refNode: Node,
    leafId: Identifier,
    start: number,
    end: number,
    steps: AccessStep[],
    accessExpr: string,
    accessSuffix: string,
  ) {
    if (isExactInnerStringOrTemplateLiteral(refNode, start, end)) {
      const parent = refNode.getParent();

      if (isExportedElementAccess(refNode, leafId)) {
        const elementAccess = parent!;
        const quote = refNode.getText()[0];
        addEdit(locSourceFile, { start: refNode.getStart(), end: refNode.getEnd(), newText: `${quote}${newName}${quote}` });
        addEdit(locSourceFile, { start: elementAccess.getEnd(), end: elementAccess.getEnd(), newText: accessSuffix });
        return;
      }

      if (parent != null && Node.isImportSpecifier(parent)) {
        throw new errors.NotSupportedError(
          `Cannot rename binding pattern to '${newName}' because bound identifier '${leafId.getText()}' is referenced in an import specifier.`,
        );
      }

      if (parent != null && Node.isExportSpecifier(parent)) {
        throw new errors.NotSupportedError(
          `Cannot rename binding pattern to '${newName}' because bound identifier '${leafId.getText()}' is referenced in an export specifier.`,
        );
      }

      if (parent != null && Node.isComputedPropertyName(parent)) {
        throw new errors.NotSupportedError(
          `Cannot rename binding pattern to '${newName}' because bound identifier '${leafId.getText()}' is referenced in a computed property name.`,
        );
      }

      if (isIncompatibleDeclarationName(refNode, parent)) {
        throw new errors.NotSupportedError(
          `Cannot rename binding pattern to '${newName}' because bound identifier '${leafId.getText()}' is referenced in a declaration name.`,
        );
      }

      if (parent != null && Node.isLiteralTypeNode(parent)) {
        const grandParent = parent.getParent();
        if (
          grandParent != null
          && Node.isIndexedAccessTypeNode(grandParent)
          && grandParent.getIndexTypeNode() === parent
          && isExportedIndexedAccessType(grandParent, leafId)
        ) {
          const indexedTypeSuffix = buildIndexedTypeSuffix(steps, locSourceFile === patternSourceFile);
          if (indexedTypeSuffix == null) {
            throw new errors.NotSupportedError(
              `Cannot rename binding pattern to '${newName}' because bound identifier '${leafId.getText()}' is referenced in an indexed access type with a computed property expression.`,
            );
          }
          const quote = refNode.getText()[0];
          addEdit(locSourceFile, { start: refNode.getStart(), end: refNode.getEnd(), newText: `${quote}${newName}${quote}` });
          addEdit(locSourceFile, { start: grandParent.getEnd(), end: grandParent.getEnd(), newText: indexedTypeSuffix });
          return;
        }
      }
    }

    addEdit(locSourceFile, { start, end, newText: accessExpr });
  }

  function addIdentifierReferenceEdits(
    emitEdit: (edit: TextEdit) => void,
    refNode: Identifier,
    location: RenameLocation,
    start: number,
    end: number,
    steps: AccessStep[],
    accessExpr: string,
    hasElementStep: boolean,
  ) {
    const parent = refNode.getParent();

    if (parent != null && Node.isShorthandPropertyAssignment(parent) && parent.getNameNode() === refNode) {
      if (location.getSuffixText() != null) {
        throw new errors.NotSupportedError(
          `Cannot rename binding pattern to '${newName}' because bound identifier '${refNode.getText()}' is referenced as a shorthand property name.`,
        );
      }
      emitEdit({ start, end, newText: `${refNode.getText()}: ${accessExpr}` });
      return;
    }

    if (parent != null && Node.isExportSpecifier(parent)) {
      throw new errors.NotSupportedError(
        `Cannot rename binding pattern to '${newName}' because bound identifier '${refNode.getText()}' is referenced in an export specifier.`,
      );
    }

    if (parent != null && Node.isImportSpecifier(parent)) {
      throw new errors.NotSupportedError(
        `Cannot rename binding pattern to '${newName}' because bound identifier '${refNode.getText()}' is referenced in an import specifier.`,
      );
    }

    if (isIncompatibleDeclarationName(refNode, parent)) {
      throw new errors.NotSupportedError(
        `Cannot rename binding pattern to '${newName}' because bound identifier '${refNode.getText()}' is referenced in a declaration name.`,
      );
    }

    if (isInJsxTagName(refNode)) {
      if (hasElementStep) {
        throw new errors.NotSupportedError(
          `Cannot rename binding pattern to '${newName}' because bound identifier '${refNode.getText()}' is used as a JSX tag name and requires element access '${accessExpr}'.`,
        );
      }
      emitEdit({ start, end, newText: accessExpr });
      return;
    }

    const entityNameContext = getEntityNameContext(refNode);
    if (entityNameContext != null) {
      if (entityNameContext.kind === "unsupported") {
        throw new errors.NotSupportedError(
          `Cannot rename binding pattern to '${newName}' because bound identifier '${refNode.getText()}' is referenced in ${entityNameContext.reason}.`,
        );
      }

      if (!hasElementStep) {
        emitEdit({ start, end, newText: accessExpr });
        return;
      }

      if (entityNameContext.hasTypeArguments) {
        throw new errors.NotSupportedError(
          `Cannot rename binding pattern to '${newName}' because bound identifier '${refNode.getText()}' is referenced in a type query with type arguments.`,
        );
      }

      const typeQueryExpr = buildTypeQueryAccessExpression(newName, steps, entityNameContext.trailingPropertyNames);
      if (typeQueryExpr == null) {
        throw new errors.NotSupportedError(
          `Cannot rename binding pattern to '${newName}' because bound identifier '${refNode.getText()}' is referenced in a type query with a computed property expression.`,
        );
      }

      emitEdit({ start, end: entityNameContext.replaceEnd, newText: typeQueryExpr });
      return;
    }

    if (hasElementStep) {
      const decorator = getEnclosingDecoratorNeedingParens(refNode);
      if (decorator != null) {
        const decoratorExpr = decorator.getExpression();
        if (decoratorExpr === refNode) {
          emitEdit({ start, end, newText: `(${accessExpr})` });
          return;
        }
        emitEdit({ start, end, newText: accessExpr });
        if (!wrappedDecorators.has(decorator)) {
          wrappedDecorators.add(decorator);
          emitEdit({ start: decoratorExpr.getStart(), end: decoratorExpr.getStart(), newText: "(" });
          emitEdit({ start: decoratorExpr.getEnd(), end: decoratorExpr.getEnd(), newText: ")" });
        }
        return;
      }
    }

    emitEdit({ start, end, newText: accessExpr });
  }
}

function validateIdentifierName(newName: string) {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, newName);
  const token = scanner.scan();
  if (
    scanner.getTokenPos() !== 0
    || scanner.getTextPos() !== newName.length
    || !isValidIdentifierToken(token)
  ) {
    throw new errors.ArgumentError("newName", `Expected a valid identifier when renaming a binding pattern, but got '${newName}'.`);
  }
}

function isValidIdentifierToken(token: SyntaxKind) {
  return token === SyntaxKind.Identifier || (token > SyntaxKind.LastReservedWord && token <= SyntaxKind.LastKeyword);
}

function validateBindingPattern(pattern: BindingPatternNode, seenNames = new Set<string>()) {
  if (Node.isObjectBindingPattern(pattern)) {
    for (const element of pattern.getElements()) {
      validateBindingElement(element, seenNames);

      const propertyNameNode = element.getPropertyNameNode();
      if (propertyNameNode == null) {
        if (!Node.isIdentifier(element.getNameNode()))
          throw new errors.InvalidOperationError("Expected an identifier name for an object binding element without a property name.", element);
      } else if (
        !Node.isIdentifier(propertyNameNode)
        && !Node.isStringLiteral(propertyNameNode)
        && !Node.isNumericLiteral(propertyNameNode)
        && !Node.isBigIntLiteral(propertyNameNode)
        && !Node.isComputedPropertyName(propertyNameNode)
      ) {
        errors.throwNotImplementedForSyntaxKindError(propertyNameNode.getKind(), propertyNameNode);
      }
    }
    return;
  }

  for (const element of pattern.getElements()) {
    if (Node.isOmittedExpression(element))
      continue;
    validateBindingElement(element, seenNames);
  }
}

function validateBindingElement(element: BindingElement, seenNames: Set<string>) {
  if (element.isRest())
    throw new errors.NotImplementedError("Not implemented renaming a binding pattern containing a rest element.", element);
  if (element.hasInitializer())
    throw new errors.NotImplementedError("Not implemented renaming a binding pattern containing a binding element with an initializer.", element);

  const nameNode = element.getNameNode();
  if (Node.isIdentifier(nameNode)) {
    const name = nameNode.getText();
    if (seenNames.has(name))
      throw new errors.NotSupportedError(`Cannot rename a binding pattern containing duplicate binding element name '${name}'.`);
    seenNames.add(name);
  } else {
    validateBindingPattern(nameNode, seenNames);
  }
}

function getObjectElementStep(element: BindingElement, inPatternEdits: TextEdit[]): AccessStep {
  const propertyNameNode = element.getPropertyNameNode();
  if (propertyNameNode == null)
    return { kind: "property", name: element.getNameNode().getText() };

  if (Node.isIdentifier(propertyNameNode))
    return { kind: "property", name: propertyNameNode.getText() };

  if (Node.isStringLiteral(propertyNameNode) || Node.isNumericLiteral(propertyNameNode) || Node.isBigIntLiteral(propertyNameNode)) {
    const text = propertyNameNode.getText();
    return { kind: "element", expressionText: text, typeIndexText: text };
  }

  if (Node.isComputedPropertyName(propertyNameNode)) {
    const expr = propertyNameNode.getExpression();
    const exprStart = expr.getStart();
    const exprEnd = expr.getEnd();
    const relevantEdits = inPatternEdits
      .filter(e => e.start >= exprStart && e.end <= exprEnd)
      .map(e => ({ start: e.start - exprStart, end: e.end - exprStart, newText: e.newText }));
    const expressionText = relevantEdits.length > 0 ? applyEditsToText(expr.getText(), relevantEdits) : expr.getText();
    return {
      kind: "element",
      expressionText,
      typeIndexText: getComputedTypeIndexText(expressionText),
    };
  }

  return errors.throwNotImplementedForSyntaxKindError(propertyNameNode.getKind(), propertyNameNode);
}

function getComputedTypeIndexText(expressionText: string): string | undefined {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, expressionText);
  const firstToken = scanner.scan();
  if (
    (firstToken === SyntaxKind.StringLiteral
      || firstToken === SyntaxKind.NumericLiteral
      || firstToken === SyntaxKind.BigIntLiteral
      || firstToken === SyntaxKind.NoSubstitutionTemplateLiteral)
    && scanner.scan() === SyntaxKind.EndOfFileToken
  ) {
    return expressionText;
  }

  if (isEntityNameText(expressionText))
    return `typeof ${expressionText}`;

  return undefined;
}

function isEntityNameText(text: string) {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, text);
  let token = scanner.scan();
  if (!isValidIdentifierToken(token))
    return false;

  while (true) {
    token = scanner.scan();
    if (token === SyntaxKind.EndOfFileToken)
      return true;
    if (token !== SyntaxKind.DotToken)
      return false;
    token = scanner.scan();
    if (token !== SyntaxKind.Identifier && !(token >= SyntaxKind.FirstKeyword && token <= SyntaxKind.LastKeyword))
      return false;
  }
}

function buildAccessExpression(baseName: string, steps: AccessStep[]) {
  return baseName + buildAccessSuffix(steps);
}

function buildAccessSuffix(steps: AccessStep[]) {
  let result = "";
  for (const step of steps) {
    if (step.kind === "property")
      result += `.${step.name}`;
    else
      result += `[${step.expressionText}]`;
  }
  return result;
}

function buildTypeQueryAccessExpression(baseName: string, steps: AccessStep[], trailingPropertyNames: string[]): string | undefined {
  let result = baseName;
  let hasIndexedAccess = false;

  for (const step of steps) {
    if (step.kind === "property") {
      if (hasIndexedAccess)
        result += `[${JSON.stringify(step.name)}]`;
      else
        result += `.${step.name}`;
    } else {
      if (step.typeIndexText == null)
        return undefined;
      result += `[${step.typeIndexText}]`;
      hasIndexedAccess = true;
    }
  }

  for (const propName of trailingPropertyNames)
    result += `[${JSON.stringify(propName)}]`;

  return result;
}

function buildIndexedTypeSuffix(steps: AccessStep[], allowEntityTypeOf: boolean): string | undefined {
  let result = "";
  for (const step of steps) {
    if (step.kind === "property")
      result += `[${JSON.stringify(step.name)}]`;
    else {
      if (step.typeIndexText == null)
        return undefined;
      if (!allowEntityTypeOf && step.typeIndexText.startsWith("typeof "))
        return undefined;
      result += `[${step.typeIndexText}]`;
    }
  }
  return result;
}

function isExactInnerStringOrTemplateLiteral(node: Node, start: number, end: number): node is StringLiteral | NoSubstitutionTemplateLiteral {
  return (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node))
    && start === node.getStart() + 1
    && end === node.getEnd() - 1;
}

function isExportedElementAccess(refNode: StringLiteral | NoSubstitutionTemplateLiteral, leafId: Identifier) {
  const parent = refNode.getParent();
  if (parent == null || !Node.isElementAccessExpression(parent) || parent.getArgumentExpression() !== refNode)
    return false;
  const bindingElement = leafId.getParent();
  if (bindingElement == null)
    return false;
  const prop = parent.getExpression().getType().getProperty(leafId.getText());
  return prop?.getDeclarations().includes(bindingElement) ?? false;
}

function isExportedIndexedAccessType(indexedAccess: IndexedAccessTypeNode, leafId: Identifier) {
  const bindingElement = leafId.getParent();
  if (bindingElement == null)
    return false;
  const prop = indexedAccess.getObjectTypeNode().getType().getProperty(leafId.getText());
  return prop?.getDeclarations().includes(bindingElement) ?? false;
}

function isInsideComputedPropertyNameOfPattern(node: Node, pattern: BindingPatternNode) {
  let current: Node | undefined = node.getParent();
  while (current != null && current !== pattern) {
    if (Node.isComputedPropertyName(current))
      return true;
    current = current.getParent();
  }
  return false;
}

function isIncompatibleDeclarationName(refNode: Node, parent: Node | undefined) {
  if (parent == null)
    return false;

  if (Node.isBindingElement(parent))
    return parent.getNameNode() === refNode || parent.getPropertyNameNode() === refNode;

  if (Node.isImportClause(parent))
    return parent.getDefaultImport() === refNode;

  if (
    Node.isVariableDeclaration(parent)
    || Node.isParameterDeclaration(parent)
    || Node.isFunctionDeclaration(parent)
    || Node.isClassDeclaration(parent)
    || Node.isInterfaceDeclaration(parent)
    || Node.isTypeAliasDeclaration(parent)
    || Node.isEnumDeclaration(parent)
    || Node.isModuleDeclaration(parent)
    || Node.isNamespaceImport(parent)
    || Node.isImportEqualsDeclaration(parent)
    || Node.isPropertyAssignment(parent)
    || Node.isPropertyDeclaration(parent)
    || Node.isPropertySignature(parent)
    || Node.isMethodDeclaration(parent)
    || Node.isMethodSignature(parent)
    || Node.isGetAccessorDeclaration(parent)
    || Node.isSetAccessorDeclaration(parent)
    || Node.isEnumMember(parent)
  ) {
    return parent.getNameNode() === refNode;
  }

  return false;
}

function isInJsxTagName(refNode: Identifier) {
  let current: Node = refNode;
  while (true) {
    const parent = current.getParent();
    if (parent == null)
      return false;

    if (
      (Node.isJsxOpeningElement(parent) || Node.isJsxClosingElement(parent) || Node.isJsxSelfClosingElement(parent))
      && parent.getTagNameNode() === current
    ) {
      return true;
    }

    if (
      Node.isPropertyAccessExpression(parent)
      && (parent.getExpression() === current || (current === refNode && parent.getNameNode() === current))
    ) {
      current = parent;
      continue;
    }

    return false;
  }
}

function getEntityNameContext(refNode: Identifier): EntityNameContext | undefined {
  let current: Node = refNode;
  const trailingPropertyNames: string[] = [];

  while (true) {
    const parent = current.getParent();
    if (parent == null)
      return undefined;

    if (Node.isQualifiedName(parent)) {
      if (parent.getLeft() === current)
        trailingPropertyNames.push(parent.getRight().getText());
      current = parent;
      continue;
    }

    if (Node.isTypeQuery(parent) && parent.getExprName() === current) {
      return {
        kind: "typeQuery",
        replaceEnd: current.getEnd(),
        trailingPropertyNames,
        hasTypeArguments: parent.getTypeArguments().length > 0,
      };
    }

    if (Node.isImportTypeNode(parent) && parent.getQualifier() === current) {
      if (!parent.compilerNode.isTypeOf)
        return { kind: "unsupported", reason: "a non-typeof import type" };
      return {
        kind: "typeQuery",
        replaceEnd: current.getEnd(),
        trailingPropertyNames,
        hasTypeArguments: parent.getTypeArguments().length > 0,
      };
    }

    if (Node.isImportEqualsDeclaration(parent) && parent.getModuleReference() === current)
      return { kind: "unsupported", reason: "an import equals declaration" };

    if (Node.isTypeReference(parent) && parent.getTypeName() === current)
      return { kind: "unsupported", reason: "a type reference" };

    return undefined;
  }
}

function getEnclosingDecoratorNeedingParens(node: Node): Decorator | undefined {
  let current: Node = node;
  while (true) {
    const parent = current.getParent();
    if (parent == null)
      return undefined;
    if (Node.isDecorator(parent) && parent.getExpression() === current)
      return parent;
    if (
      (Node.isPropertyAccessExpression(parent) && (parent.getExpression() === current || (current === node && parent.getNameNode() === current)))
      || (Node.isCallExpression(parent) && parent.getExpression() === current)
      || (Node.isElementAccessExpression(parent) && parent.getExpression() === current)
      || (Node.isNonNullExpression(parent) && parent.getExpression() === current)
      || (Node.isExpressionWithTypeArguments(parent) && parent.getExpression() === current)
    ) {
      current = parent;
      continue;
    }
    return undefined;
  }
}

function applyEditsToText(inputText: string, edits: TextEdit[]) {
  const sorted = [...edits].sort((a, b) => b.start - a.start || b.end - a.end);
  let currentPos = inputText.length;
  let result = "";
  let prevStart: number | undefined;
  let prevEnd: number | undefined;

  for (const edit of sorted) {
    if ((edit.start === prevStart && edit.end === prevEnd) || edit.end > currentPos)
      continue;

    result = edit.newText + inputText.substring(edit.end, currentPos) + result;
    currentPos = edit.start;
    prevStart = edit.start;
    prevEnd = edit.end;
  }

  return inputText.substring(0, currentPos) + result;
}
