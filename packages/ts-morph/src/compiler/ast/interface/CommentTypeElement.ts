import { ChildOrderableNode } from "../base";
import { CompilerCommentTypeElement } from "../comment";
import { TypeElement } from "./TypeElement";

export const CommentTypeElementBase = ChildOrderableNode(TypeElement);
export class CommentTypeElement extends CommentTypeElementBase<CompilerCommentTypeElement> {
}
