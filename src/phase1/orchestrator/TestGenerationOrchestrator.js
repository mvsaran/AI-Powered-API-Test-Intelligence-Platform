/**
 * TestGenerationOrchestrator - Phase 1: Main Orchestration Layer
 *
 * Responsibility:
 *   - Coordinates the full Phase 1 pipeline:
 *       SwaggerParser → SchemaExtractor → AITestGenerator → TestDefinitionWriter
 *   - Handles per-endpoint progress tracking, error isolation, and logging
 *   - Supports filtering endpoints by tag, method, or path pattern
 *   - Produces a final generation report
 */

import { SwaggerParser } from '../parser/SwaggerParser.js';
import { SchemaExtractor } from '../extractor/SchemaExtractor.js';
import { AITestGenerator } from '../generator/AITestGenerator.js';
import { TestDefinitionWriter } from '../writer/TestDefinitionWriter.js';

export class TestGenerationOrchestrator {
  /**
   * @param {Object} config
   * @param {string} config.specPath - Path to OpenAPI spec file
   * @param {string} config.outputDir - Where to write test definitions
   * @param {string} config.openaiApiKey - OpenAI API key
   * @param {string} [config.openaiModel='gpt-4o'] - Model to use
   * @param {number} [config.openaiMaxTokens=4096]
   * @param {number} [config.openaiTemperature=0.3]
   * @param {Object} [config.filters={}] - Optional endpoint filters
   * @param {string[]} [config.filters.tags] - Include only these tags
   * @param {string[]} [config.filters.methods] - Include only these HTTP methods
   * @param {string} [config.filters.pathPattern] - Regex pattern for path matching
   * @param {Function} [config.onProgress] - Progress callback(current, total, endpoint)
   */
  constructor(config) {
    this.config = config;
    this.parser = new SwaggerParser(config.specPath);
    this.generator = new AITestGenerator({
      apiKey: config.openaiApiKey,
      model: config.openaiModel || 'gpt-4o',
      maxTokens: config.openaiMaxTokens || 4096,
      temperature: config.openaiTemperature ?? 0.3,
    });
    this.writer = new TestDefinitionWriter(config.outputDir);
  }

  /**
   * Run the complete Phase 1 pipeline.
   * @returns {Promise<GenerationReport>}
   */
  async run() {
    const startTime = Date.now();
    console.log('\n🚀 Phase 1: Swagger → Test Generator\n');

    // ── Step 1: Parse the spec ──────────────────────────────────────────────
    console.log(`📄 Loading spec: ${this.config.specPath}`);
    await this.parser.load();

    const metadata = this.parser.getMetadata();
    const securitySchemes = this.parser.getSecuritySchemes();
    console.log(`✅ Loaded: ${metadata.title} v${metadata.version} (${metadata.specVersion})`);
    console.log(`🔗 Base URL: ${metadata.baseUrl}`);

    // ── Step 2: Extract all endpoints ───────────────────────────────────────
    let endpoints = this.parser.extractEndpoints();
    console.log(`🔍 Found ${endpoints.length} endpoints`);

    // Apply filters
    endpoints = this._applyFilters(endpoints);
    console.log(`🎯 Processing ${endpoints.length} endpoints after filters\n`);

    if (endpoints.length === 0) {
      throw new Error('No endpoints matched the specified filters');
    }

    // ── Step 3: Generate test cases for each endpoint ───────────────────────
    const allTestCases = [];
    const report = {
      apiTitle: metadata.title,
      apiVersion: metadata.version,
      baseUrl: metadata.baseUrl,
      specFile: metadata.specFile,
      generatedAt: new Date().toISOString(),
      durationMs: 0,
      totalEndpoints: endpoints.length,
      processedEndpoints: 0,
      failedEndpoints: [],
      totalTestCases: 0,
      manifestPath: '',
      breakdownByCategory: {},
      breakdownByMethod: {},
    };

    for (let i = 0; i < endpoints.length; i++) {
      const endpoint = endpoints[i];
      const progress = `[${i + 1}/${endpoints.length}]`;

      if (endpoint.deprecated) {
        console.log(`${progress} ⏭️  SKIPPED (deprecated): ${endpoint.method} ${endpoint.path}`);
        continue;
      }

      console.log(`${progress} ⚙️  Generating: ${endpoint.method} ${endpoint.path} (${endpoint.operationId})`);

      if (this.config.onProgress) {
        this.config.onProgress(i + 1, endpoints.length, endpoint);
      }

      try {
        // Extract schema fields for this endpoint's request body
        const fields = endpoint.requestBody?.schema
          ? SchemaExtractor.extractFields(
              endpoint.requestBody.schema,
              '',
              endpoint.requestBody.schema.required || []
            )
          : [];

        // Generate test cases via AI
        const testCases = await this.generator.generateForEndpoint(
          endpoint,
          fields,
          { ...metadata, securitySchemes }
        );

        allTestCases.push(...testCases);
        report.processedEndpoints++;

        // Track method breakdown
        report.breakdownByMethod[endpoint.method] =
          (report.breakdownByMethod[endpoint.method] || 0) + testCases.length;

        console.log(`   ✅ Generated ${testCases.length} test cases`);
      } catch (err) {
        console.error(`   ❌ Failed: ${err.message}`);
        report.failedEndpoints.push({
          operationId: endpoint.operationId,
          path: endpoint.path,
          method: endpoint.method,
          error: err.message,
        });
      }

      // Respect rate limits — small delay between endpoints
      if (i < endpoints.length - 1) {
        await this._sleep(300);
      }
    }

    // ── Step 4: Write output ─────────────────────────────────────────────────
    console.log(`\n💾 Writing ${allTestCases.length} test cases to disk...`);
    const manifestPath = this.writer.write(allTestCases, metadata);

    // Finalize report
    report.totalTestCases = allTestCases.length;
    report.manifestPath = manifestPath;
    report.durationMs = Date.now() - startTime;

    // Compute category breakdown
    for (const tc of allTestCases) {
      report.breakdownByCategory[tc.category] =
        (report.breakdownByCategory[tc.category] || 0) + 1;
    }

    // Write report
    const reportPath = `${this.config.outputDir}/generation-report.json`;
    const { default: fs } = await import('fs');
    const { default: path } = await import('path');
    fs.mkdirSync(path.resolve(this.config.outputDir), { recursive: true });
    fs.writeFileSync(
      path.resolve(reportPath),
      JSON.stringify(report, null, 2),
      'utf-8'
    );

    console.log('\n📊 Generation Complete:');
    console.log(`   Total test cases : ${report.totalTestCases}`);
    console.log(`   Endpoints OK     : ${report.processedEndpoints}`);
    console.log(`   Endpoints failed : ${report.failedEndpoints.length}`);
    console.log(`   Duration         : ${(report.durationMs / 1000).toFixed(1)}s`);
    console.log(`   Manifest         : ${manifestPath}\n`);

    return report;
  }

  /**
   * Apply tag/method/path filters to reduce the endpoint list.
   * @private
   */
  _applyFilters(endpoints) {
    const filters = this.config.filters || {};
    let filtered = endpoints;

    if (filters.tags && filters.tags.length > 0) {
      filtered = filtered.filter(ep =>
        ep.tags.some(t => filters.tags.includes(t))
      );
    }

    if (filters.methods && filters.methods.length > 0) {
      const methods = filters.methods.map(m => m.toUpperCase());
      filtered = filtered.filter(ep => methods.includes(ep.method));
    }

    if (filters.pathPattern) {
      const regex = new RegExp(filters.pathPattern);
      filtered = filtered.filter(ep => regex.test(ep.path));
    }

    return filtered;
  }

  _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

/**
 * @typedef {Object} GenerationReport
 * @property {string} apiTitle
 * @property {string} apiVersion
 * @property {string} baseUrl
 * @property {string} specFile
 * @property {string} generatedAt
 * @property {number} durationMs
 * @property {number} totalEndpoints
 * @property {number} processedEndpoints
 * @property {Array} failedEndpoints
 * @property {number} totalTestCases
 * @property {string} manifestPath
 * @property {Object} breakdownByCategory
 * @property {Object} breakdownByMethod
 */
