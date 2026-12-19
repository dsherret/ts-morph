import { ts } from "@ts-morph/common";
import { removeChildren } from "../../../manipulation";
import { Node } from "./Node";

export class Modifier<T extends ts.Modifier = ts.Modifier> extends Node<T> {
  /**
   * Removes this modifier.
   */
  remove() {
    const parentSyntaxList = this.getParentSyntaxList();
    removeChildren({
      children: [parentSyntaxList != null && parentSyntaxList.getChildCount() === 1 ? parentSyntaxList : this],
      removeFollowingSpaces: true,
    });
  }
}
