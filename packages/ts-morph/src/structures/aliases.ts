import { WriterFunction } from "../types";
import { BindingElementStructure } from "./binding";
import {
  ClassDeclarationStructure,
  ClassStaticBlockDeclarationStructure,
  ConstructorDeclarationOverloadStructure,
  ConstructorDeclarationStructure,
  GetAccessorDeclarationStructure,
  MethodDeclarationOverloadStructure,
  MethodDeclarationStructure,
  PropertyDeclarationStructure,
  SetAccessorDeclarationStructure,
} from "./class";
import { DecoratorStructure } from "./decorator";
import { JSDocStructure, JSDocTagStructure } from "./doc";
import { EnumDeclarationStructure, EnumMemberStructure } from "./enum";
import { PropertyAssignmentStructure, ShorthandPropertyAssignmentStructure, SpreadAssignmentStructure } from "./expression";
import { FunctionDeclarationOverloadStructure, FunctionDeclarationStructure, ParameterDeclarationStructure } from "./function";
import {
  CallSignatureDeclarationStructure,
  ConstructSignatureDeclarationStructure,
  IndexSignatureDeclarationStructure,
  InterfaceDeclarationStructure,
  MethodSignatureStructure,
  PropertySignatureStructure,
} from "./interface";
import { JsxAttributeStructure, JsxElementStructure, JsxFragmentStructure, JsxSelfClosingElementStructure, JsxSpreadAttributeStructure } from "./jsx";
import {
  ExportAssignmentStructure,
  ExportDeclarationStructure,
  ExportSpecifierStructure,
  ImportAttributeStructure,
  ImportDeclarationStructure,
  ImportEqualsDeclarationStructure,
  ImportSpecifierStructure,
  ModuleDeclarationStructure,
  SourceFileStructure,
} from "./module";
import { CaseClauseStructure, DefaultClauseStructure, VariableDeclarationStructure, VariableStatementStructure } from "./statement";
import { TypeAliasDeclarationStructure, TypeParameterDeclarationStructure } from "./type";
import { OptionalKind } from "./types";

export type StatementStructures =
  | ClassDeclarationStructure
  | EnumDeclarationStructure
  | FunctionDeclarationStructure
  | InterfaceDeclarationStructure
  | ModuleDeclarationStructure
  | TypeAliasDeclarationStructure
  | ImportDeclarationStructure
  | ImportEqualsDeclarationStructure
  | ExportDeclarationStructure
  | ExportAssignmentStructure
  | VariableStatementStructure;

export type ClassMemberStructures =
  | ConstructorDeclarationStructure
  | GetAccessorDeclarationStructure
  | SetAccessorDeclarationStructure
  | MethodDeclarationStructure
  | PropertyDeclarationStructure
  | ClassStaticBlockDeclarationStructure
  | IndexSignatureDeclarationStructure;

export type TypeElementMemberStructures =
  | CallSignatureDeclarationStructure
  | ConstructSignatureDeclarationStructure
  | IndexSignatureDeclarationStructure
  | MethodSignatureStructure
  | PropertySignatureStructure;

export type InterfaceMemberStructures = TypeElementMemberStructures;

export type ObjectLiteralExpressionPropertyStructures =
  | PropertyAssignmentStructure
  | ShorthandPropertyAssignmentStructure
  | SpreadAssignmentStructure
  | GetAccessorDeclarationStructure
  | SetAccessorDeclarationStructure
  | MethodDeclarationStructure;

export type CaseOrDefaultClauseStructures = CaseClauseStructure | DefaultClauseStructure;

export type JsxChildStructure =
  | string
  | WriterFunction
  | OptionalKind<JsxElementStructure>
  | JsxSelfClosingElementStructure
  | JsxFragmentStructure;

export type JsxStructures =
  | JsxAttributeStructure
  | JsxSpreadAttributeStructure
  | JsxElementStructure
  | JsxSelfClosingElementStructure
  | JsxFragmentStructure;

export type Structures =
  | BindingElementStructure
  | ImportAttributeStructure
  | StatementStructures
  | CaseOrDefaultClauseStructures
  | ClassMemberStructures
  | EnumMemberStructure
  | InterfaceMemberStructures
  | ObjectLiteralExpressionPropertyStructures
  | JsxStructures
  | FunctionDeclarationOverloadStructure
  | MethodDeclarationOverloadStructure
  | ConstructorDeclarationOverloadStructure
  | ParameterDeclarationStructure
  | TypeParameterDeclarationStructure
  | SourceFileStructure
  | ExportSpecifierStructure
  | ImportSpecifierStructure
  | VariableDeclarationStructure
  | JSDocStructure
  | JSDocTagStructure
  | DecoratorStructure;
