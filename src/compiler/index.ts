import type { CompileOptions, CompileResult, FigmaNodeInput } from './ir.js';
import { normalizeFigmaAstToIR } from './figma-ast.js';
import { compileIrToHtml } from './html-compiler.js';
import { compileIrToMjml } from './mjml-compiler.js';
import { compileIrToReactEmail } from './react-email-compiler.js';
import { runPreFlightLinter } from './linter.js';
import { utf8ByteLength } from './utils.js';

/**
 * End-to-end deterministic pipeline:
 * Figma Native Auto-Layout AST -> Email Layout IR -> Outlook MSO/VML HTML + MJML + React Email TSX + Pre-Flight Linter.
 */
export function compileFigmaToEmail(
  input: FigmaNodeInput | FigmaNodeInput[],
  options: CompileOptions = {}
): CompileResult {
  const ir = normalizeFigmaAstToIR(input, options);
  const html = compileIrToHtml(ir, options);
  const htmlBytes = utf8ByteLength(html);
  const mjml = compileIrToMjml(ir, options);
  const reactEmailTsx = compileIrToReactEmail(ir, options);
  const lint = runPreFlightLinter(ir, html);

  return {
    ir,
    html,
    htmlBytes,
    mjml,
    reactEmailTsx,
    lint,
  };
}

export * from './ir.js';
export * from './utils.js';
export * from './figma-ast.js';
export * from './html-compiler.js';
export * from './mjml-compiler.js';
export * from './react-email-compiler.js';
export * from './linter.js';
export * from './esp-export.js';
