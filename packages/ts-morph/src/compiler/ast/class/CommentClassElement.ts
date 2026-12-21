import { ChildOrderableNode } from "../base";
import { CompilerCommentClassElement } from "../comment";
import { ClassElement } from "./ClassElement";

export const CommentClassElementBase = ChildOrderableNode(ClassElement);
export class CommentClassElement extends CommentClassElementBase<CompilerCommentClassElement> {
}
