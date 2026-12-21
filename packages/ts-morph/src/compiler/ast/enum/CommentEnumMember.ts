import { FormattingKind, removeChildrenWithFormatting } from "../../../manipulation";
import { ChildOrderableNode } from "../base";
import { CompilerCommentEnumMember } from "../comment";
import { Node } from "../common";

export const CommentEnumMemberBase = ChildOrderableNode(Node);
export class CommentEnumMember extends CommentEnumMemberBase<CompilerCommentEnumMember> {
  /**
   * Removes this enum member comment.
   */
  remove() {
    removeChildrenWithFormatting({
      children: [this],
      getSiblingFormatting: () => FormattingKind.Newline,
    });
  }
}
