import { errors, getSyntaxKindName, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoParentTextRange, removeChildren } from "../../../manipulation";
import { Constructor } from "../../../types";
import { Node } from "../common";
import { KindToNodeMappings } from "../kindToNodeMappings.generated";

export type ModifierableNodeExtensionType = Node;
export type ModifierTexts =
  | "export"
  | "default"
  | "declare"
  | "abstract"
  | "public"
  | "protected"
  | "private"
  | "readonly"
  | "static"
  | "async"
  | "const"
  | "override"
  | "in"
  | "out"
  | "accessor";

export interface ModifierableNode {
  /**
   * Gets the node's modifiers.
   */
  getModifiers(): Node<ts.Modifier>[];
  /**
   * Gets the first modifier of the specified syntax kind or throws if none found.
   * @param kind - Syntax kind.
   */
  getFirstModifierByKindOrThrow<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind];
  /**
   * Gets the first modifier of the specified syntax kind or undefined if none found.
   * @param kind - Syntax kind.
   */
  getFirstModifierByKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind] | undefined;
  /**
   * Gets if it has the specified modifier.
   * @param kind - Syntax kind to check for.
   */
  hasModifier(kind: SyntaxKind): boolean;
  /**
   * Gets if it has the specified modifier.
   * @param text - Text to check for.
   */
  hasModifier(text: ModifierTexts): boolean;
  /**
   * Toggles a modifier.
   * @param text - Text to toggle the modifier for.
   * @param value - Optional toggling value.
   */
  toggleModifier(text: ModifierTexts, value?: boolean): this;
  /**
   * Add a modifier with the specified text.
   * @param text - Modifier text to add.
   * @returns The added modifier.
   * @internal
   */
  addModifier(text: ModifierTexts): Node<ts.Modifier>;
  /**
   * Removes a modifier based on the specified text.
   * @param text - Modifier text to remove.
   * @returns If the modifier was removed
   * @internal
   */
  removeModifier(text: ModifierTexts): boolean;
}

export function ModifierableNode<T extends Constructor<ModifierableNodeExtensionType>>(Base: T): Constructor<ModifierableNode> & T {
  return class extends Base implements ModifierableNode {
    getModifiers() {
      const modifiers = getCompilerModifiers(this.compilerNode);
      if (modifiers == null || modifiers.length === 0)
        return [];
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const result = new Array<Node<ts.Modifier>>(modifiers.length);
      for (let i = 0; i < modifiers.length; i++)
        result[i] = compilerFactory.getNodeFromCompilerNode(modifiers[i], sourceFile) as Node<ts.Modifier>;
      return result;
    }

    getFirstModifierByKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind] {
      const modifier = this.getFirstModifierByKind(kind);
      if (modifier != null)
        return modifier;
      throw new errors.InvalidOperationError(
        typeof message === "function" ? message() : (message ?? `Expected a modifier of syntax kind: ${getSyntaxKindName(kind)}`),
        this,
      );
    }

    getFirstModifierByKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind] | undefined {
      const modifiers = getCompilerModifiers(this.compilerNode);
      if (modifiers != null) {
        for (let i = 0; i < modifiers.length; i++) {
          if (modifiers[i].kind === kind)
            return this._getNodeFromCompilerNode(modifiers[i]) as KindToNodeMappings[TKind];
        }
      }

      return undefined;
    }

    hasModifier(kind: SyntaxKind): boolean;
    hasModifier(text: ModifierTexts): boolean;
    hasModifier(textOrKind: ModifierTexts | SyntaxKind) {
      const modifiers = getCompilerModifiers(this.compilerNode);
      if (modifiers == null || modifiers.length === 0)
        return false;

      if (typeof textOrKind === "number") {
        for (let i = 0; i < modifiers.length; i++) {
          if (modifiers[i].kind === textOrKind)
            return true;
        }
        return false;
      }

      const kind = getModifierSyntaxKindFromText(textOrKind);
      if (kind != null) {
        for (let i = 0; i < modifiers.length; i++) {
          if (modifiers[i].kind === kind)
            return true;
        }
        return false;
      }
      const sourceFile = this._sourceFile.compilerNode;
      for (let i = 0; i < modifiers.length; i++) {
        const modifier = modifiers[i];
        if (sourceFile.text.substring(modifier.getStart(sourceFile), modifier.end) === textOrKind)
          return true;
      }
      return false;
    }

    toggleModifier(text: ModifierTexts, value?: boolean) {
      if (value == null)
        value = !this.hasModifier(text);

      if (value)
        this.addModifier(text);
      else
        this.removeModifier(text);

      return this;
    }

    addModifier(text: ModifierTexts): Node<ts.Modifier> {
      const rawCompilerModifiers = getCompilerModifiers(this.compilerNode);
      const targetKind = getModifierSyntaxKindFromText(text);
      const sourceFile = this._sourceFile.compilerNode;
      const compilerModifiers: ts.ModifierLike[] = [];

      if (rawCompilerModifiers != null) {
        for (let i = 0; i < rawCompilerModifiers.length; i++) {
          const modifier = rawCompilerModifiers[i];
          if (modifier.kind === SyntaxKind.Decorator)
            continue;
          if (targetKind != null ? modifier.kind === targetKind : modifier.getText(sourceFile) === text)
            return this._getNodeFromCompilerNode(modifier) as Node<ts.Modifier>;
          compilerModifiers.push(modifier);
        }
      }

      // get insert position
      const insertPos = getInsertPos(this, compilerModifiers, sourceFile);

      // insert setup
      let startPos: number;
      let newText: string;
      const isFirstModifier = compilerModifiers.length === 0 || insertPos === compilerModifiers[0].getStart(sourceFile);
      if (isFirstModifier) {
        newText = text + " ";
        startPos = insertPos;
      } else {
        newText = " " + text;
        startPos = insertPos + 1;
      }

      // insert
      const hasRawModifiers = rawCompilerModifiers != null && rawCompilerModifiers.length > 0;
      insertIntoParentTextRange({
        parent: !hasRawModifiers ? this : this._getNodeFromCompilerNode(rawCompilerModifiers[0]).getParentSyntaxListOrThrow(),
        insertPos,
        newText,
      });

      const updatedModifiers = getCompilerModifiers(this.compilerNode);
      const updatedSourceFile = this._sourceFile.compilerNode;
      if (updatedModifiers != null) {
        for (let i = 0; i < updatedModifiers.length; i++) {
          if (updatedModifiers[i].getStart(updatedSourceFile) === startPos)
            return this._getNodeFromCompilerNode(updatedModifiers[i]) as Node<ts.Modifier>;
        }
      }
      return undefined as any;

      function getInsertPos(node: ModifierableNode & Node, modifiers: ts.ModifierLike[], sf: ts.SourceFile) {
        let pos = getInitialInsertPos();
        const addAfterTexts = getAddAfterModifierTexts(text);
        for (let a = 0; a < addAfterTexts.length; a++) {
          const addAfterKind = getModifierSyntaxKindFromText(addAfterTexts[a]);
          for (let i = 0; i < modifiers.length; i++) {
            const modifier = modifiers[i];
            if (addAfterKind != null ? modifier.kind === addAfterKind : modifier.getText(sf) === addAfterTexts[a]) {
              if (pos < modifier.end)
                pos = modifier.end;
              break;
            }
          }
        }
        return pos;

        function getInitialInsertPos() {
          if (modifiers.length > 0)
            return modifiers[0].getStart(sf);
          if (node.getKind() === SyntaxKind.ArrowFunction)
            return node.getStart();
          const children = node._getCompilerChildren();
          for (let i = 0; i < children.length; i++) {
            const child = children[i];
            // skip over any initial syntax lists (ex. decorators) or js docs
            if (child.kind === SyntaxKind.SyntaxList || ts.isJSDocCommentContainingNode(child))
              continue;
            return child.getStart(sf);
          }
          return node.getStart();
        }
      }
    }

    removeModifier(text: ModifierTexts) {
      const modifiers = getCompilerModifiers(this.compilerNode);
      if (modifiers == null || modifiers.length === 0)
        return false;

      const targetKind = getModifierSyntaxKindFromText(text);
      let compilerModifier: ts.ModifierLike | undefined;
      if (targetKind != null) {
        for (let i = 0; i < modifiers.length; i++) {
          if (modifiers[i].kind === targetKind) {
            compilerModifier = modifiers[i];
            break;
          }
        }
      } else {
        const sourceFile = this._sourceFile.compilerNode;
        for (let i = 0; i < modifiers.length; i++) {
          if (modifiers[i].getText(sourceFile) === text) {
            compilerModifier = modifiers[i];
            break;
          }
        }
      }

      if (compilerModifier == null)
        return false;

      const modifier = this._getNodeFromCompilerNode(compilerModifier);
      removeChildren({
        children: [modifiers.length === 1 ? modifier.getParentSyntaxListOrThrow() : modifier],
        removeFollowingSpaces: true,
      });

      return true;
    }
  };
}

function getCompilerModifiers(node: ts.Node): ts.NodeArray<ts.ModifierLike> | undefined {
  return (node as ts.Node & { modifiers?: ts.NodeArray<ts.ModifierLike> }).modifiers;
}

function getModifierSyntaxKindFromText(text: string): SyntaxKind | undefined {
  switch (text) {
    case "export":
      return SyntaxKind.ExportKeyword;
    case "default":
      return SyntaxKind.DefaultKeyword;
    case "declare":
      return SyntaxKind.DeclareKeyword;
    case "abstract":
      return SyntaxKind.AbstractKeyword;
    case "public":
      return SyntaxKind.PublicKeyword;
    case "protected":
      return SyntaxKind.ProtectedKeyword;
    case "private":
      return SyntaxKind.PrivateKeyword;
    case "readonly":
      return SyntaxKind.ReadonlyKeyword;
    case "static":
      return SyntaxKind.StaticKeyword;
    case "async":
      return SyntaxKind.AsyncKeyword;
    case "const":
      return SyntaxKind.ConstKeyword;
    case "override":
      return SyntaxKind.OverrideKeyword;
    case "in":
      return SyntaxKind.InKeyword;
    case "out":
      return SyntaxKind.OutKeyword;
    case "accessor":
      return SyntaxKind.AccessorKeyword;
    default:
      return undefined;
  }
}

const emptyModifierTexts: readonly ModifierTexts[] = [];
const afterExport: readonly ModifierTexts[] = ["export"];
const afterExportDefault: readonly ModifierTexts[] = ["export", "default"];
const afterVisibility: readonly ModifierTexts[] = ["public", "protected", "private"];
const afterOverride: readonly ModifierTexts[] = ["public", "private", "protected", "static", "abstract"];
const afterAbstract: readonly ModifierTexts[] = ["export", "default", "declare", "public", "private", "protected", "static"];
const afterAsyncOrReadonly: readonly ModifierTexts[] = ["export", "default", "declare", "public", "private", "protected", "static", "override", "abstract"];
const afterOut: readonly ModifierTexts[] = ["const", "in"];
const afterIn: readonly ModifierTexts[] = ["const"];
const afterAccessor: readonly ModifierTexts[] = ["public", "private", "protected", "declare", "override", "static", "abstract", "readonly"];

/**
 * @returns The texts the specified text should appear after.
 */
function getAddAfterModifierTexts(text: ModifierTexts): readonly ModifierTexts[] {
  switch (text) {
    case "export":
    case "public":
    case "protected":
    case "private":
      return emptyModifierTexts;
    case "default":
    case "const":
      return afterExport;
    case "declare":
      return afterExportDefault;
    case "static":
      return afterVisibility;
    case "override":
      return afterOverride;
    case "abstract":
      return afterAbstract;
    case "async":
    case "readonly":
      return afterAsyncOrReadonly;
    case "out":
      return afterOut;
    case "in":
      return afterIn;
    case "accessor":
      return afterAccessor;
    /* istanbul ignore next */
    default:
      errors.throwNotImplementedForNeverValueError(text);
  }
}
