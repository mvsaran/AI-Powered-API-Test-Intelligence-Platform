#!/usr/bin/env node
/**
 * CLI Entry Point - Phase 2: Test Executor + Reporter
 *
 * Usage:
 *   node src/phase2/cli.js --manifest output/test-definitions/manifest.json
 *   node src/phase2/cli.js --manifest output/test-definitions/manifest.json --base-url https://api.example.com
 *   node src/phase2/cli.js --suite output/test-definitions/petstore-api.test-suite.json
 *   node src/phase2/cli.js --help
 */

import { TestExecutor } from './executor/TestExecutor.js';
import { JsonReporter } from './reporter/JsonReporter.js';
import { HtmlReporter } from './reporter/HtmlReporter.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../..', '.env') });

// ── ANSI colours (no chalk dep needed) ──────────────────────────────────────
const C = {
  reset: '\x1b[0m', bold: '\x1b[1m',
  green: '\x1b[32m', red: '\x1b[31m', yellow: '\x1b[33m',
  cyan: '\x1b[36m', blue: '\x1b[34m', magenta: '\x1b[35m', gray: '\x1b[90m',
};
const col = (c, t) => `${C[c]}${t}${C.reset}`;

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      const value = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true;
      args[key] = value;
      if (value !== true) i++;
    }
  }
  return args;
}

function printHelp() {
  console.log(`
${col('bold', 'AI-Powered API Test Intelligence Platform')} — Phase 2: Test Executor

${col('bold', 'Usage:')}
  node src/phase2/cli.js [options]

${col('bold', 'Source (pick one):')}
  --manifest <path>     Path to manifest.json from Phase 1      [default: output/test-definitions/manifest.json]
  --suite <path>        Path to a specific .test-suite.json file

${col('bold', 'Execution Options:')}
  --base-url <url>      Override the API base URL from the spec
  --timeout <ms>        Request timeout in milliseconds          [default: 10000]
  --concurrency <n>     Max parallel requests                    [default: 3]
  --category <name>     Run only tests matching this category
  --method <GET,...>    Run only tests with these HTTP methods
  --tags <tag1,tag2>    Run only tests with these tags
  --priority <1-5>      Run only tests at this priority or higher

${col('bold', 'Report Options:')}
  --output <path>       Output directory for reports             [default: output/reports]
  --no-html             Skip HTML report generation
  --no-json             Skip JSON report generation
  --open                Open HTML report in browser after run

${col('bold', 'Examples:')}
  node src/phase2/cli.js
  node src/phase2/cli.js --base-url https://petstore3.swagger.io/api/v3
  node src/phase2/cli.js --category positive --output ./reports
  node src/phase2/cli.js --suite output/test-definitions/petstore-api.test-suite.json
`);
}

// ── Progress bar helper ──────────────────────────────────────────────────────
function progressLine(current, total, result) {
  const pct = Math.round((current / total) * 100);
  const bar = '█'.repeat(Math.round(pct / 5)) + '░'.repeat(20 - Math.round(pct / 5));
  const statusIcon = result.status === 'passed' ? col('green', '✓') :
                     result.status === 'failed' ? col('red',   '✗') :
                                                   col('yellow', '⚠');
  const method = col('cyan', result.method.padEnd(6));
  const name = result.name.length > 50 ? result.name.slice(0, 47) + '…' : result.name.padEnd(50);
  process.stdout.write(
    `\r  ${statusIcon} [${bar}] ${String(current).padStart(3)}/${total}  ${method} ${col('gray', name)}`
  );
  if (current === total) process.stdout.write('\n');
}

async function main() {
  const args = parseArgs(process.argv);

  if (args.help) { printHelp(); process.exit(0); }

  const manifestPath = path.resolve(
    args.manifest || 'output/test-definitions/manifest.json'
  );
  const outputDir = path.resolve(args.output || 'output/reports');
  const generateHtml = args['no-html'] !== true;
  const generateJson = args['no-json'] !== true;

  // ── Load test cases ────────────────────────────────────────────────────────
  let testCases = [];
  let meta = {};

  if (args.suite) {
    const suitePath = path.resolve(args.suite);
    if (!fs.existsSync(suitePath)) {
      console.error(col('red', `❌ Suite file not found: ${suitePath}`));
      process.exit(1);
    }
    const suite = JSON.parse(fs.readFileSync(suitePath, 'utf-8'));
    testCases = suite.testCases || [];
    meta = { apiTitle: suite.apiTitle, apiVersion: suite.apiVersion, baseUrl: suite.baseUrl, specFile: suite.specFile };
  } else {
    if (!fs.existsSync(manifestPath)) {
      console.error(col('red', `❌ Manifest not found: ${manifestPath}`));
      console.error(col('gray', '   Run Phase 1 first: npm run generate:sample'));
      process.exit(1);
    }
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
    meta = { apiTitle: manifest.apiTitle, apiVersion: manifest.apiVersion, baseUrl: manifest.baseUrl, specFile: manifest.specFile };

    // Load master suite from manifest
    const masterSuitePath = manifest.files?.masterSuite;
    if (masterSuitePath && fs.existsSync(masterSuitePath)) {
      const suite = JSON.parse(fs.readFileSync(masterSuitePath, 'utf-8'));
      testCases = suite.testCases || [];
    } else {
      console.error(col('red', '❌ Master suite file not found in manifest'));
      process.exit(1);
    }
  }

  // ── Apply filters ──────────────────────────────────────────────────────────
  if (args.category) {
    testCases = testCases.filter(tc => tc.category === args.category);
  }
  if (args.method) {
    const methods = args.method.split(',').map(m => m.trim().toUpperCase());
    testCases = testCases.filter(tc => methods.includes(tc.method));
  }
  if (args.tags) {
    const tags = args.tags.split(',').map(t => t.trim());
    testCases = testCases.filter(tc => (tc.tags || []).some(tag => tags.includes(tag)));
  }
  if (args.priority) {
    const maxPriority = parseInt(args.priority);
    testCases = testCases.filter(tc => (tc.priority || 5) <= maxPriority);
  }

  const baseUrl = args['base-url'] || meta.baseUrl || '';

  // ── Banner ─────────────────────────────────────────────────────────────────
  console.log(`\n${col('bold', '🚀 Phase 2: API Test Execution Engine')}\n`);
  console.log(`  ${col('cyan', '📦')} API   : ${col('bold', meta.apiTitle)} v${meta.apiVersion}`);
  console.log(`  ${col('cyan', '🌐')} Base  : ${col('yellow', baseUrl || '(no base URL set)')}`);
  console.log(`  ${col('cyan', '🧪')} Tests : ${col('bold', String(testCases.length))} loaded`);
  console.log(`  ${col('cyan', '📁')} Output: ${outputDir}\n`);

  if (testCases.length === 0) {
    console.warn(col('yellow', '⚠ No test cases to execute after filters.'));
    process.exit(0);
  }

  if (!baseUrl) {
    console.warn(col('yellow', '⚠  No base URL configured. Requests will fail unless --base-url is provided.'));
    console.warn(col('gray',   '   Example: --base-url https://petstore3.swagger.io/api/v3\n'));
  }

  // ── Execute ────────────────────────────────────────────────────────────────
  const executor = new TestExecutor({
    baseUrl,
    timeoutMs: parseInt(args.timeout || '10000'),
    concurrency: parseInt(args.concurrency || '3'),
    onTestComplete: (result, index, total) => progressLine(index, total, result),
  });

  const startTime = Date.now();
  console.log(col('bold', '  Running tests...\n'));
  const results = await executor.executeAll(testCases);
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  // ── Summary to console ─────────────────────────────────────────────────────
  const passed = results.filter(r => r.status === 'passed').length;
  const failed = results.filter(r => r.status === 'failed').length;
  const errors = results.filter(r => r.status === 'error').length;
  const passRate = ((passed / results.length) * 100).toFixed(1);

  console.log(`\n${col('bold', '📊 Execution Summary')}`);
  console.log('─'.repeat(48));
  console.log(`  Total   : ${col('bold', String(results.length))}`);
  console.log(`  Passed  : ${col('green',  String(passed))}`);
  console.log(`  Failed  : ${col('red',    String(failed))}`);
  console.log(`  Errors  : ${col('yellow', String(errors))}`);
  console.log(`  Pass Rate: ${parseFloat(passRate) >= 80 ? col('green', passRate + '%') : parseFloat(passRate) >= 50 ? col('yellow', passRate + '%') : col('red', passRate + '%')}`);
  console.log(`  Duration: ${elapsed}s`);

  if (failed > 0 || errors > 0) {
    console.log(`\n${col('bold', col('red', '  ✗ Failures:'))}`);
    results
      .filter(r => r.status !== 'passed' && r.status !== 'skipped')
      .slice(0, 10)
      .forEach(r => {
        const failedAssertions = (r.assertions || []).filter(a => !a.passed);
        console.log(`    ${col('red', '•')} ${col('gray', r.method.padEnd(6))} ${r.name}`);
        failedAssertions.slice(0, 2).forEach(a => {
          console.log(`         ${col('gray', `→ ${a.description} (expected: ${JSON.stringify(a.expected)}, got: ${JSON.stringify(a.actual)})`)}`);
        });
        if (r.errorMessage) {
          console.log(`         ${col('yellow', `→ ${r.errorMessage}`)}`);
        }
      });
  }

  // ── Write reports ──────────────────────────────────────────────────────────
  console.log('\n' + col('bold', '  📝 Writing reports...'));
  fs.mkdirSync(outputDir, { recursive: true });

  let htmlPath = null;
  let jsonPaths = null;

  if (generateJson) {
    const jsonReporter = new JsonReporter(outputDir);
    jsonPaths = jsonReporter.write(results, meta);
    console.log(`  ${col('green', '✓')} JSON report  : ${jsonPaths.reportPath}`);
    console.log(`  ${col('green', '✓')} JSON summary : ${jsonPaths.summaryPath}`);
  }

  if (generateHtml) {
    // Build summary for HTML reporter
    const summary = {
      executedAt: new Date().toISOString(),
      apiTitle: meta.apiTitle || 'Unknown API',
      apiVersion: meta.apiVersion || 'unknown',
      baseUrl,
      passRate: passRate + '%',
      totals: { total: results.length, passed, failed, errors, skipped: 0 },
      performance: {
        avgDurationMs: Math.round(results.reduce((s, r) => s + r.durationMs, 0) / results.length),
        maxDurationMs: Math.max(...results.map(r => r.durationMs)),
        minDurationMs: Math.min(...results.map(r => r.durationMs)),
      },
      breakdownByCategory: results.reduce((acc, r) => {
        acc[r.category] = acc[r.category] || { total: 0, passed: 0, failed: 0, error: 0 };
        acc[r.category].total++;
        acc[r.category][r.status] = (acc[r.category][r.status] || 0) + 1;
        return acc;
      }, {}),
      breakdownByMethod: results.reduce((acc, r) => {
        acc[r.method] = acc[r.method] || { total: 0, passed: 0, failed: 0, error: 0 };
        acc[r.method].total++;
        acc[r.method][r.status] = (acc[r.method][r.status] || 0) + 1;
        return acc;
      }, {}),
    };

    const htmlReporter = new HtmlReporter(outputDir);
    htmlPath = htmlReporter.write(results, summary);
    console.log(`  ${col('green', '✓')} HTML report  : ${htmlPath}`);
  }

  console.log(`\n${col('green', col('bold', '✅ Phase 2 complete!'))}\n`);

  // ── Exit code ──────────────────────────────────────────────────────────────
  process.exit(failed > 0 || errors > 0 ? 1 : 0);
}

main().catch(err => {
  console.error(col('red', `\n❌ Fatal: ${err.message}`));
  if (process.env.LOG_LEVEL === 'debug') console.error(err.stack);
  process.exit(1);
});
