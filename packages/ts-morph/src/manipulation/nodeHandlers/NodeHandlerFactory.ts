import { errors, ts } from "@ts-morph/common";
import { Node, SourceFile } from "../../compiler";
import { CompilerFactory } from "../../factories";
import { CaseBlockClauseInsertionHandler, CaseBlockClauseInsertionHandlerOptions } from "./CaseBlockClauseInsertionHandler";
import { ChangeChildOrderParentHandler } from "./ChangeChildOrderParentHandler";
import { DefaultParentHandler } from "./DefaultParentHandler";
import { ForgetChangedNodeHandler } from "./ForgetChangedNodeHandler";
import { NodeHandler } from "./NodeHandler";
import { ParentFinderReplacementNodeHandler } from "./ParentFinderReplacementNodeHandler";
import { RangeHandler } from "./RangeHandler";
import { RangeParentHandler } from "./RangeParentHandler";
import { RenameNodeHandler } from "./RenameNodeHandler";
import { StraightReplacementNodeHandler } from "./StraightReplacementNodeHandler";
import { TryOrForgetNodeHandler } from "./TryOrForgetNodeHandler";
import { UnwrapParentHandler } from "./UnwrapParentHandler";

export interface DefaultReplaceTreeOptions {
  parent: Node;
  isFirstChild: (currentNode: ts.Node, newNode: ts.Node) => boolean;
  childCount: number;
  replacingNodes?: Node[];
  customMappings?: (newParentNode: ts.Node) => { currentNode: Node; newNode: ts.Node }[];
}

export interface ReplaceTreeCreatingSyntaxListOptions {
  parent: Node;
  insertPos: number;
}

export interface ReplaceTreeWithParentRangeOptions {
  parent: Node;
  start: number;
  end: number;
  replacingLength?: number;
  replacingNodes?: Node[];
  customMappings?: (newParentNode: ts.Node, newSourceFile: ts.SourceFile) => { currentNode: Node; newNode: ts.Node }[];
  recurseAncestors?: ReadonlySet<ts.Node>;
}

export interface ReplaceTreeWithRangeOptions {
  sourceFile: SourceFile;
  start: number;
  end: number;
}

export interface ReplaceTreeWithChildIndexOptions {
  parent: Node;
  childIndex: number;
  childCount: number;
  parentChildCount?: number;
  replacingNodes?: Node[];
  customMappings?: (newParentNode: ts.Node) => { currentNode: Node; newNode: ts.Node }[];
}

export interface ReplaceTreeChangingChildOrderOptions {
  parent: Node;
  oldIndex: number;
  newIndex: number;
  isCommaSeparated?: boolean;
}

export interface ReplaceTreeUnwrappingNodeOptions {
  parent: Node;
  childIndex: number;
}

export class NodeHandlerFactory {
  getDefault(opts: DefaultReplaceTreeOptions) {
    const { parent: changingParent, isFirstChild, childCount, replacingNodes, customMappings } = opts;
    const sourceFile = changingParent._sourceFile;
    const compilerFactory = sourceFile._context.compilerFactory;

    const parentHandler = new DefaultParentHandler(compilerFactory, { childCount, isFirstChild, replacingNodes, customMappings });

    if (changingParent === sourceFile)
      return parentHandler;
    else
      return new ParentFinderReplacementNodeHandler(compilerFactory, parentHandler, changingParent);
  }

  getForParentRange(opts: ReplaceTreeWithParentRangeOptions) {
    const { parent: changingParent, start, end, replacingLength, replacingNodes, customMappings, recurseAncestors } = opts;
    const sourceFile = changingParent._sourceFile;
    const compilerFactory = sourceFile._context.compilerFactory;

    const parentHandler = new RangeParentHandler(compilerFactory, { start, end, replacingLength, replacingNodes, customMappings, recurseAncestors });
    if (changingParent === sourceFile)
      return parentHandler;
    else
      return new ParentFinderReplacementNodeHandler(compilerFactory, parentHandler, changingParent);
  }

  getForRange(opts: ReplaceTreeWithRangeOptions) {
    const { sourceFile, start, end } = opts;
    const compilerFactory = sourceFile._context.compilerFactory;

    return new RangeHandler(compilerFactory, { start, end });
  }

  getForChildIndex(opts: ReplaceTreeWithChildIndexOptions) {
    const { parent, childIndex, childCount, replacingNodes, customMappings } = opts;
    const parentChildCount = opts.parentChildCount ?? parent.getChildCount();
    errors.throwIfOutOfRange(childIndex, [0, parentChildCount], "opts.childIndex");
    if (childCount < 0)
      errors.throwIfOutOfRange(childCount, [childIndex - parentChildCount, 0], "opts.childCount");

    const sourceFile = parent._sourceFile;
    const compilerFactory = sourceFile._context.compilerFactory;
    const parentHandler = new DefaultParentHandler(compilerFactory, { childCount, childIndex, replacingNodes, customMappings });

    if (parent === sourceFile)
      return parentHandler;
    else
      return new ParentFinderReplacementNodeHandler(compilerFactory, parentHandler, parent);
  }

  getForStraightReplacement(compilerFactory: CompilerFactory) {
    return new StraightReplacementNodeHandler(compilerFactory);
  }

  getForForgetChanged(compilerFactory: CompilerFactory) {
    return new ForgetChangedNodeHandler(compilerFactory);
  }

  getForRename(compilerFactory: CompilerFactory) {
    return new RenameNodeHandler(compilerFactory);
  }

  getForTryOrForget(handler: NodeHandler) {
    return new TryOrForgetNodeHandler(handler);
  }

  getForCaseBlockClauseInsertion(parent: Node, opts: CaseBlockClauseInsertionHandlerOptions) {
    const sourceFile = parent._sourceFile;
    const compilerFactory = sourceFile._context.compilerFactory;
    const parentHandler = new CaseBlockClauseInsertionHandler(compilerFactory, opts);
    return new ParentFinderReplacementNodeHandler(compilerFactory, parentHandler, parent);
  }

  getForChangingChildOrder(opts: ReplaceTreeChangingChildOrderOptions) {
    const { parent: changingParent, oldIndex, newIndex, isCommaSeparated } = opts;
    const sourceFile = changingParent._sourceFile;
    const compilerFactory = sourceFile._context.compilerFactory;
    const changeChildOrderParentHandler = new ChangeChildOrderParentHandler(compilerFactory, { oldIndex, newIndex, isCommaSeparated });

    if (changingParent === sourceFile)
      return changeChildOrderParentHandler;
    else
      return new ParentFinderReplacementNodeHandler(compilerFactory, changeChildOrderParentHandler, changingParent);
  }

  getForUnwrappingNode(unwrappingNode: Node) {
    const changingParent: Node = unwrappingNode.getParentSyntaxList() || unwrappingNode.getParentOrThrow();
    const childIndex = unwrappingNode.getChildIndex();
    const sourceFile = changingParent._sourceFile;
    const compilerFactory = sourceFile._context.compilerFactory;
    const unwrapParentHandler = new UnwrapParentHandler(compilerFactory, childIndex);

    if (changingParent === sourceFile)
      return unwrapParentHandler;
    else
      return new ParentFinderReplacementNodeHandler(compilerFactory, unwrapParentHandler, changingParent);
  }
}
