#!/usr/bin/env node
/**
 * CLI Entry Point - Phase 1: Swagger → Test Generator
 *
 * Usage:
 *   node src/phase1/cli.js --spec ./samples/petstore.yaml --output ./output/test-definitions
 *   node src/phase1/cli.js --spec ./samples/petstore.yaml --tags pets,store --methods GET,POST
 *   node src/phase1/cli.js --help
 */

import { TestGenerationOrchestrator } from './orchestrator/TestGenerationOrchestrator.js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../..', '.env') });

// ── Argument Parsing ─────────────────────────────────────────────────────────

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
AI-Powered API Test Intelligence Platform — Phase 1: Test Generator

Usage:
  node src/phase1/cli.js [options]

Options:
  --spec <path>          Path to OpenAPI/Swagger spec file (JSON or YAML)  [REQUIRED]
  --output <path>        Output directory for test definitions              [default: ./output/test-definitions]
  --tags <tag1,tag2>     Only process endpoints with these tags
  --methods <GET,POST>   Only process these HTTP methods
  --path-pattern <regex> Only process paths matching this regex
  --model <name>         OpenAI model to use                               [default: gpt-4o]
  --max-tokens <n>       Max tokens per AI response                        [default: 4096]
  --temperature <n>      AI temperature (0.0 - 1.0)                       [default: 0.3]
  --help                 Show this help message

Environment:
  OPENAI_API_KEY         Required OpenAI API key (or set in .env)

Examples:
  node src/phase1/cli.js --spec samples/petstore.yaml
  node src/phase1/cli.js --spec samples/petstore.yaml --tags pets --methods GET,POST
  node src/phase1/cli.js --spec ./api-spec.json --output ./tests/generated
`);
}

async function main() {
  const args = parseArgs(process.argv);

  if (args.help) {
    printHelp();
    process.exit(0);
  }

  // Validate required arguments
  if (!args.spec) {
    console.error('❌ Error: --spec <path> is required');
    printHelp();
    process.exit(1);
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey === 'sk-your-openai-api-key-here') {
    console.error('❌ Error: OPENAI_API_KEY not set in environment or .env file');
    console.error('   Copy .env.example to .env and add your API key');
    process.exit(1);
  }

  // Build orchestrator config
  const config = {
    specPath: path.resolve(args.spec),
    outputDir: path.resolve(args.output || './output/test-definitions'),
    openaiApiKey: apiKey,
    openaiModel: args.model || process.env.OPENAI_MODEL || 'gpt-4o',
    openaiMaxTokens: parseInt(args['max-tokens'] || process.env.OPENAI_MAX_TOKENS || '4096'),
    openaiTemperature: parseFloat(args.temperature || process.env.OPENAI_TEMPERATURE || '0.3'),
    filters: {
      tags: args.tags ? args.tags.split(',').map(t => t.trim()) : [],
      methods: args.methods ? args.methods.split(',').map(m => m.trim().toUpperCase()) : [],
      pathPattern: args['path-pattern'] || null,
    },
  };

  try {
    const orchestrator = new TestGenerationOrchestrator(config);
    const report = await orchestrator.run();

    console.log('✅ Phase 1 complete. Test definitions ready for Phase 2 Executor.');
    console.log(`📁 Manifest: ${report.manifestPath}`);
    process.exit(0);
  } catch (err) {
    console.error('\n❌ Fatal error:', err.message);
    if (process.env.LOG_LEVEL === 'debug') {
      console.error(err.stack);
    }
    process.exit(1);
  }
}

main();
