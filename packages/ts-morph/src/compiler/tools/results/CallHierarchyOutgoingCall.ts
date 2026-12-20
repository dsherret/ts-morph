import { Memoize, ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { CallHierarchyItem } from "./CallHierarchyItem";
import { TextSpan } from "./TextSpan";

/**
 * Represents an outgoing call in a call hierarchy.
 */
export class CallHierarchyOutgoingCall {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.CallHierarchyOutgoingCall;

  /** @private */
  constructor(context: ProjectContext, compilerObject: ts.CallHierarchyOutgoingCall) {
    this.#context = context;
    this.#compilerObject = compilerObject;
  }

  /** Gets the compiler call hierarchy outgoing call. */
  get compilerObject(): ts.CallHierarchyOutgoingCall {
    return this.#compilerObject;
  }

  /**
   * Gets the item that is called.
   */
  @Memoize
  getTo(): CallHierarchyItem {
    return new CallHierarchyItem(this.#context, this.compilerObject.to);
  }

  /**
   * Gets the text spans where the calls appear within the caller.
   */
  @Memoize
  getFromSpans(): TextSpan[] {
    return this.compilerObject.fromSpans.map(span => new TextSpan(span));
  }
}
