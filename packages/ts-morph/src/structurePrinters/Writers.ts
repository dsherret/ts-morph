import { ArrayUtils, errors } from "@ts-morph/common";
import { CodeBlockWriter } from "../codeBlockWriter";
import { StructurePrinterFactory } from "../factories/StructurePrinterFactory";
import { TypeElementMemberedNodeStructure } from "../structures";
import { WriterFunction } from "../types";
import { WriterUtils } from "../utils";

export type WriterFunctionOrValue = string | number | WriterFunction;

const structurePrinterFactory = new StructurePrinterFactory(() => {
  throw new errors.NotImplementedError("Not implemented scenario for getting code format settings when using a writer function. Please open an issue.");
});

/**
 * Functions for writing code.
 */
export class Writers {
  private constructor() {
  }

  /**
   * Gets a writer function for writing the provided object as an object literal expression.
   * @param obj - Object to write.
   * @param options - Options.
   */
  static object(obj: { [key: string]: WriterFunctionOrValue | undefined }, options?: { useNewLines?: boolean }): WriterFunction {
    const useNewLines = options?.useNewLines ?? true;

    return (writer: CodeBlockWriter) => {
      const keyNames = Object.keys(obj);
      writer.write("{");
      if (keyNames.length > 0) {
        if (useNewLines) {
          writer.indent(() => {
            writeObject();
          });
        } else {
          writer.space();
          writeObject();
          if (!writer.isLastNewLine())
            writer.spaceIfLastNot();
        }
      }
      writer.write("}");

      function writeObject() {
        for (let i = 0; i < keyNames.length; i++) {
          if (i > 0) {
            writer.write(",");
            if (useNewLines)
              writer.newLine();
            else
              writer.space();
          }

          const keyName = keyNames[i];
          const value = obj[keyName];
          if (value != null) {
            WriterUtils.writePropertyName(writer, keyName);
            writer.write(": ");
            writeValue(writer, value);
          } else {
            writer.write(keyName);
          }
        }

        if (useNewLines)
          writer.newLine();
      }
    };
  }

  /**
   * Gets a writer function for writing an object type.
   * @param structure - Structure to write.
   * @param options - Options.
   */
  static objectType(structure: TypeElementMemberedNodeStructure, options?: { useNewLines?: boolean }): WriterFunction {
    const useNewLines = options?.useNewLines ?? true;

    return (writer: CodeBlockWriter) => {
      writer.write("{");
      if (hasTypeElementMembers(structure)) {
        if (useNewLines) {
          writer.indent(() => {
            structurePrinterFactory.forTypeElementMemberedNode().printText(writer, structure);
          });
        } else {
          writer.space();
          structurePrinterFactory.forTypeElementMemberedNode().printText(writer, structure, { useNewLines: false });
          writer.closeComment();
          if (!writer.isLastNewLine())
            writer.spaceIfLastNot();
        }
      }
      writer.write("}");
    };
  }

  /** Gets a writer function for writing a union type (ex. `FirstType | SecondType`). */
  static unionType(firstType: WriterFunctionOrValue, secondType: WriterFunctionOrValue, ...additionalTypes: WriterFunctionOrValue[]) {
    return getWriteFunctionForUnionOrIntersectionType("|", [firstType, secondType, ...additionalTypes]);
  }

  /** Gets a writer function for writing an intersection type (ex. `FirstType & SecondType`). */
  static intersectionType(firstType: WriterFunctionOrValue, secondType: WriterFunctionOrValue, ...additionalTypes: WriterFunctionOrValue[]) {
    return getWriteFunctionForUnionOrIntersectionType("&", [firstType, secondType, ...additionalTypes]);
  }

  /** Gets a writer function for writing a type assertion (ex. `type as assertionType`). */
  static assertion(type: WriterFunctionOrValue, assertionType: WriterFunctionOrValue) {
    return (writer: CodeBlockWriter) => {
      writeValue(writer, type);
      writer.spaceIfLastNot().write("as ");
      writeValue(writer, assertionType);
    };
  }

  /**
   * Gets a writer function for writing a return statement returning the provided value (ex. `return value;`).
   * @param value - Value to be returned.
   */
  static returnStatement(value: WriterFunctionOrValue): WriterFunction {
    return (writer: CodeBlockWriter) => {
      writer.write("return ");
      writer.hangingIndentUnlessBlock(() => {
        writeValue(writer, value);
        writer.write(";");
      });
    };
  }
}

function getWriteFunctionForUnionOrIntersectionType(separator: "|" | "&", args: WriterFunctionOrValue[]) {
  return (writer: CodeBlockWriter) => {
    writeSeparatedByString(writer, ` ${separator} `, args);
  };
}

function hasTypeElementMembers(structure: TypeElementMemberedNodeStructure) {
  return !ArrayUtils.isNullOrEmpty(structure.callSignatures)
    || !ArrayUtils.isNullOrEmpty(structure.constructSignatures)
    || !ArrayUtils.isNullOrEmpty(structure.indexSignatures)
    || !ArrayUtils.isNullOrEmpty(structure.getAccessors)
    || !ArrayUtils.isNullOrEmpty(structure.setAccessors)
    || !ArrayUtils.isNullOrEmpty(structure.properties)
    || !ArrayUtils.isNullOrEmpty(structure.methods);
}

function writeSeparatedByString(writer: CodeBlockWriter, separator: string, values: WriterFunctionOrValue[]) {
  for (let i = 0; i < values.length; i++) {
    writer.conditionalWrite(i > 0, separator);
    writeValue(writer, values[i]);
  }
}

function writeValue(writer: CodeBlockWriter, value: WriterFunctionOrValue) {
  if (value instanceof Function)
    value(writer);
  else
    writer.write(value.toString());
}
