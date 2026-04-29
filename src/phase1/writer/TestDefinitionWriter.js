/**
 * TestDefinitionWriter - Phase 1: Test Definition Serialization
 *
 * Responsibility:
 *   - Persist generated TestCase arrays to disk as structured JSON
 *   - Organize output by: all tests, per-tag, per-category
 *   - Write a manifest file that Phase 2 Executor reads to discover test suites
 *   - Validate output structure before writing
 */

import fs from 'fs';
import path from 'path';

/**
 * @typedef {Object} TestSuite
 * @property {string} id - Suite identifier
 * @property {string} name - Human-readable suite name
 * @property {string} apiTitle - API being tested
 * @property {string} apiVersion
 * @property {string} baseUrl
 * @property {string} specFile - Path to the source OpenAPI spec
 * @property {string} generatedAt - ISO timestamp
 * @property {Object} stats - Count by category
 * @property {import('../generator/AITestGenerator.js').TestCase[]} testCases
 */

export class TestDefinitionWriter {
  /**
   * @param {string} outputDir - Root directory for test definition output
   */
  constructor(outputDir) {
    this.outputDir = path.resolve(outputDir);
  }

  /**
   * Write all generated test cases to disk with full organization.
   *
   * @param {import('../generator/AITestGenerator.js').TestCase[]} testCases
   * @param {Object} apiMetadata - From SwaggerParser.getMetadata()
   * @returns {string} Path to the manifest file
   */
  write(testCases, apiMetadata) {
    // Ensure output directories exist
    this._ensureDir(this.outputDir);
    this._ensureDir(path.join(this.outputDir, 'by-tag'));
    this._ensureDir(path.join(this.outputDir, 'by-category'));
    this._ensureDir(path.join(this.outputDir, 'by-operation'));

    const suiteId = this._sanitizeName(apiMetadata.title);
    const generatedAt = new Date().toISOString();

    // Stats breakdown
    const stats = this._computeStats(testCases);

    // 1. Write the master suite file (all test cases)
    const masterSuite = {
      id: suiteId,
      name: `${apiMetadata.title} - Full Test Suite`,
      apiTitle: apiMetadata.title,
      apiVersion: apiMetadata.version,
      baseUrl: apiMetadata.baseUrl,
      specFile: apiMetadata.specFile,
      generatedAt,
      stats,
      testCases,
    };

    const masterPath = path.join(this.outputDir, `${suiteId}.test-suite.json`);
    this._writeJson(masterPath, masterSuite);

    // 2. Write by-operation files
    const byOperation = this._groupBy(testCases, tc => tc.operationId);
    for (const [opId, cases] of Object.entries(byOperation)) {
      const opPath = path.join(this.outputDir, 'by-operation', `${opId}.json`);
      this._writeJson(opPath, {
        operationId: opId,
        count: cases.length,
        testCases: cases,
      });
    }

    // 3. Write by-tag files
    const byTag = {};
    for (const tc of testCases) {
      for (const tag of (tc.tags || ['untagged'])) {
        if (!byTag[tag]) byTag[tag] = [];
        byTag[tag].push(tc);
      }
    }
    for (const [tag, cases] of Object.entries(byTag)) {
      const tagPath = path.join(this.outputDir, 'by-tag', `${this._sanitizeName(tag)}.json`);
      this._writeJson(tagPath, { tag, count: cases.length, testCases: cases });
    }

    // 4. Write by-category files
    const byCategory = this._groupBy(testCases, tc => tc.category);
    for (const [cat, cases] of Object.entries(byCategory)) {
      const catPath = path.join(this.outputDir, 'by-category', `${cat}.json`);
      this._writeJson(catPath, { category: cat, count: cases.length, testCases: cases });
    }

    // 5. Write the manifest (Phase 2 entry point)
    const manifest = {
      generatedAt,
      apiTitle: apiMetadata.title,
      apiVersion: apiMetadata.version,
      baseUrl: apiMetadata.baseUrl,
      specFile: apiMetadata.specFile,
      totalTests: testCases.length,
      stats,
      files: {
        masterSuite: masterPath,
        byOperation: Object.keys(byOperation).map(op =>
          path.join(this.outputDir, 'by-operation', `${op}.json`)
        ),
        byTag: Object.keys(byTag).map(tag =>
          path.join(this.outputDir, 'by-tag', `${this._sanitizeName(tag)}.json`)
        ),
        byCategory: Object.keys(byCategory).map(cat =>
          path.join(this.outputDir, 'by-category', `${cat}.json`)
        ),
      },
    };

    const manifestPath = path.join(this.outputDir, 'manifest.json');
    this._writeJson(manifestPath, manifest);

    return manifestPath;
  }

  /**
   * Compute stats breakdown by category and priority.
   * @private
   */
  _computeStats(testCases) {
    const byCategory = {};
    const byPriority = {};

    for (const tc of testCases) {
      byCategory[tc.category] = (byCategory[tc.category] || 0) + 1;
      byPriority[`P${tc.priority}`] = (byPriority[`P${tc.priority}`] || 0) + 1;
    }

    return {
      total: testCases.length,
      byCategory,
      byPriority,
    };
  }

  _groupBy(arr, keyFn) {
    return arr.reduce((acc, item) => {
      const key = keyFn(item);
      if (!acc[key]) acc[key] = [];
      acc[key].push(item);
      return acc;
    }, {});
  }

  _sanitizeName(name) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  _ensureDir(dirPath) {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  _writeJson(filePath, data) {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  }
}
