import { ts } from "@ts-morph/common";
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
  /** @internal */
  #from: CallHierarchyItem | undefined;
  /** @internal */
  #fromSpans: TextSpan[] | undefined;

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
  getFrom(): CallHierarchyItem {
    return this.#from ??= new CallHierarchyItem(this.#context, this.compilerObject.from);
  }

  /**
   * Gets the text spans where the calls appear within the caller.
   */
  getFromSpans(): TextSpan[] {
    if (this.#fromSpans == null) {
      const spans = this.compilerObject.fromSpans;
      const result = new Array<TextSpan>(spans.length);
      for (let i = 0; i < spans.length; i++)
        result[i] = new TextSpan(spans[i]);
      this.#fromSpans = result;
    }
    return this.#fromSpans;
  }
}
