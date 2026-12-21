import { ChildOrderableNode } from "../../base";
import { CompilerCommentObjectLiteralElement } from "../../comment";
import { ObjectLiteralElement } from "./ObjectLiteralElement";

export const CommentObjectLiteralElementBase = ChildOrderableNode(ObjectLiteralElement);
export class CommentObjectLiteralElement extends CommentObjectLiteralElementBase<CompilerCommentObjectLiteralElement> {
}
