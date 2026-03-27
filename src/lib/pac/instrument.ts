import generate from "@babel/generator";
import { parse } from "@babel/parser";
import traverse, { NodePath } from "@babel/traverse";
import * as t from "@babel/types";

function lineOf(path: NodePath<t.Node>): number {
  return path.node.loc?.start.line ?? 1;
}

function traceCall(line: number, label: string, expression: t.Expression) {
  return t.callExpression(t.identifier("__pacTraceCondition"), [
    t.numericLiteral(line),
    t.stringLiteral(label),
    expression,
  ]);
}

export function instrumentPacScript(source: string) {
  const ast = parse(source, {
    sourceType: "script",
  });

  traverse(ast, {
    IfStatement(path) {
      const original = path.node.test as t.Expression;
      const generated = generate(original).code;
      path.node.test = traceCall(lineOf(path), `if (${generated})`, original);
    },
    ConditionalExpression(path) {
      const original = path.node.test as t.Expression;
      const generated = generate(original).code;
      path.node.test = traceCall(lineOf(path), `condition (${generated})`, original);
    },
    ReturnStatement(path) {
      if (!path.node.argument) {
        return;
      }

      path.node.argument = t.callExpression(t.identifier("__pacTraceReturn"), [
        t.numericLiteral(lineOf(path)),
        t.stringLiteral(`return ${generate(path.node.argument).code}`),
        path.node.argument,
      ]);
    },
  });

  return generate(ast, { retainLines: true }).code;
}
