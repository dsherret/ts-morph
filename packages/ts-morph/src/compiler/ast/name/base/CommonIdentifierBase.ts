import { errors, getSyntaxKindName, SyntaxKind, ts } from "@ts-morph/common";
import { Constructor } from "../../../../types";
import { DefinitionInfo } from "../../../tools";
import { Node } from "../../common";
import { KindToNodeMappings } from "../../kindToNodeMappings.generated";

export type CommonIdentifierBaseExtensionType = Node<ts.Node & { text: string }>;

export interface CommonIdentifierBase {
  /**
   * Gets the text for the identifier.
   */
  getText(): string;

  /**
   * Gets the definition nodes of the identifier.
   * @remarks This is similar to "go to definition" and `.getDefinitions()`, but only returns the nodes.
   */
  getDefinitionNodes(): Node[];

  /**
   * Gets the first definition node of the identifier that matches the provided syntax kind or returns undefined if it doesn't exist.
   * @param kind - Syntax kind to find the definition node by.
   */
  getDefinitionNodeByKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind] | undefined;

  /**
   * Gets the first definition node of the identifier that matches the provided syntax kind or throws if it doesn't exist.
   * @param kind - Syntax kind to find the definition node by.
   * @param message - Optional custom error message.
   */
  getDefinitionNodeByKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind];

  /**
   * Gets the definitions of the identifier.
   * @remarks This is similar to "go to definition." Use `.getDefinitionNodes()` if you only care about the nodes.
   */
  getDefinitions(): DefinitionInfo[];
}

export function CommonIdentifierBase<T extends Constructor<CommonIdentifierBaseExtensionType>>(Base: T): Constructor<CommonIdentifierBase> & T {
  return class extends Base implements CommonIdentifierBase {
    getText() {
      return this.compilerNode.text;
    }

    getDefinitionNodes(): Node[] {
      const definitions = this.getDefinitions();
      const result: Node[] = [];
      for (let i = 0; i < definitions.length; i++) {
        const declarationNode = definitions[i].getDeclarationNode();
        if (declarationNode != null)
          result.push(declarationNode);
      }
      return result;
    }

    getDefinitionNodeByKind<TKind extends SyntaxKind>(kind: TKind): KindToNodeMappings[TKind] | undefined {
      for (const definition of this.getDefinitions()) {
        const declarationNode = definition.getDeclarationNode();
        if (declarationNode != null && declarationNode.getKind() === kind)
          return declarationNode as KindToNodeMappings[TKind];
      }
      return undefined;
    }

    getDefinitionNodeByKindOrThrow<TKind extends SyntaxKind>(kind: TKind, message?: string | (() => string)): KindToNodeMappings[TKind] {
      return errors.throwIfNullOrUndefined(
        this.getDefinitionNodeByKind(kind),
        message ?? (() => `Expected to find a definition node with syntax kind ${getSyntaxKindName(kind)}.`),
        this,
      );
    }

    getDefinitions(): DefinitionInfo[] {
      return this._context.languageService.getDefinitions(this);
    }
  };
}
