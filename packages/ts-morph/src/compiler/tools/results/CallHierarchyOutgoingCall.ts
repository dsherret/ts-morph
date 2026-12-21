import { ts } from "@ts-morph/common";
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
  /** @internal */
  #to: CallHierarchyItem | undefined;
  /** @internal */
  #fromSpans: TextSpan[] | undefined;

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
  getTo(): CallHierarchyItem {
    return this.#to ??= new CallHierarchyItem(this.#context, this.compilerObject.to);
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
