import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileFigmaToEmail, formatKilobytes } from './compiler/index.js';
import type { FigmaNodeInput } from './compiler/ir.js';
import { SAMPLE_FIXTURES } from './fixtures/samples.js';

function printSummary(label: string, node: FigmaNodeInput): void {
  const result = compileFigmaToEmail(node);
  const { lint, htmlBytes, mjml, reactEmailTsx } = result;
  console.log(`\n=== ${label} ===`);
  console.log(`  Score: ${lint.score}/100 (Grade ${lint.grade}) | Passed: ${lint.passed}`);
  console.log(
    `  HTML: ${htmlBytes.toLocaleString('en-US')} bytes (${formatKilobytes(htmlBytes)}) | MJML: ${mjml.length} chars | React Email TSX: ${reactEmailTsx.length} chars`
  );
  console.log(
    `  Issues: ${lint.summary.errors} errors, ${lint.summary.warnings} warnings, ${lint.summary.passes} passes`
  );
  for (const issue of lint.issues.filter((i) => i.severity === 'error' || i.severity === 'warning').slice(0, 6)) {
    console.log(`    [${issue.severity.toUpperCase()}] ${issue.ruleId}: ${issue.title}`);
  }
}

function main(): void {
  const argPath = process.argv[2];
  if (argPath) {
    const abs = resolve(process.cwd(), argPath);
    const parsed = JSON.parse(readFileSync(abs, 'utf8')) as FigmaNodeInput;
    printSummary(`Custom AST: ${argPath}`, parsed);
    return;
  }

  console.log('LayoutMail Compiler CLI — Running 3 built-in Figma Auto-Layout fixtures...');
  for (const sample of SAMPLE_FIXTURES) {
    printSummary(sample.label, sample.node);
  }
}

main();
