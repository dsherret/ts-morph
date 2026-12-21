import { Node, SyntaxList } from "../../compiler";
import { FormattingKind } from "../formatting";
import { NodeHandlerFactory } from "../nodeHandlers";
import { ChangingChildOrderTextManipulator, ChangingCommaSeparatedChildOrderTextManipulator } from "../textManipulators";
import { doManipulation } from "./doManipulation";

const nodeHandlerFactory = new NodeHandlerFactory();

export interface ChangeChildOrderOptions<TParentNode extends Node> {
  parent: TParentNode;
  getSiblingFormatting: (parent: TParentNode, sibling: Node) => FormattingKind;
  oldIndex: number;
  newIndex: number;
}

/**
 * Changes the child older of two nodes within a parent.
 * @param opts - Options.
 */
export function changeChildOrder<TParentNode extends Node>(opts: ChangeChildOrderOptions<TParentNode>) {
  const { parent } = opts;

  doManipulation(
    parent._sourceFile,
    new ChangingChildOrderTextManipulator(opts),
    nodeHandlerFactory.getForChangingChildOrder(opts),
  );
}

export interface ChangeCommaSeparatedChildOrderOptions {
  parent: SyntaxList;
  oldIndex: number;
  newIndex: number;
}

/**
 * Changes the child order of a node within a comma-separated syntax list.
 * @param opts - Options.
 */
export function changeCommaSeparatedChildOrder(opts: ChangeCommaSeparatedChildOrderOptions) {
  const { parent } = opts;

  doManipulation(
    parent._sourceFile,
    new ChangingCommaSeparatedChildOrderTextManipulator(opts),
    nodeHandlerFactory.getForChangingChildOrder({
      ...opts,
      isCommaSeparated: true,
    }),
  );
}
