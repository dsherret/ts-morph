import { Memoize, ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { CallHierarchyItem } from "./CallHierarchyItem";
import { TextSpan } from "./TextSpan";

/**
 * Represents an incoming call in a call hierarchy.
 */
export class CallHierarchyIncomingCall {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.CallHierarchyIncomingCall;

  /** @private */
  constructor(context: ProjectContext, compilerObject: ts.CallHierarchyIncomingCall) {
    this.#context = context;
    this.#compilerObject = compilerObject;
  }

  /** Gets the compiler call hierarchy incoming call. */
  get compilerObject(): ts.CallHierarchyIncomingCall {
    return this.#compilerObject;
  }

  /**
   * Gets the item that makes the call.
   */
  @Memoize
  getFrom(): CallHierarchyItem {
    return new CallHierarchyItem(this.#context, this.compilerObject.from);
  }

  /**
   * Gets the text spans where the calls appear within the caller.
   */
  @Memoize
  getFromSpans(): TextSpan[] {
    return this.compilerObject.fromSpans.map(span => new TextSpan(span));
  }
}
