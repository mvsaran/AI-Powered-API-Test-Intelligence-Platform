/**
 * JsonReporter - Phase 2: Structured JSON Execution Report
 *
 * Produces a machine-readable execution summary alongside detailed per-test results.
 */

import fs from 'fs';
import path from 'path';

export class JsonReporter {
  /**
   * @param {string} outputDir - Directory to write report files
   */
  constructor(outputDir) {
    this.outputDir = path.resolve(outputDir);
  }

  /**
   * Write JSON execution report.
   *
   * @param {import('../executor/TestExecutor.js').TestResult[]} results
   * @param {Object} meta - { apiTitle, apiVersion, baseUrl, specFile }
   * @returns {{ reportPath: string, summaryPath: string }}
   */
  write(results, meta = {}) {
    fs.mkdirSync(this.outputDir, { recursive: true });

    const summary = this._buildSummary(results, meta);
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

    // Full detailed report
    const reportPath = path.join(this.outputDir, `execution-report-${timestamp}.json`);
    fs.writeFileSync(
      reportPath,
      JSON.stringify({ summary, results }, null, 2),
      'utf-8'
    );

    // Latest summary (always overwritten, easy to script against)
    const summaryPath = path.join(this.outputDir, 'execution-summary.json');
    fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2), 'utf-8');

    return { reportPath, summaryPath };
  }

  /**
   * Build the execution summary object.
   * @private
   */
  _buildSummary(results, meta) {
    const total = results.length;
    const passed = results.filter(r => r.status === 'passed').length;
    const failed = results.filter(r => r.status === 'failed').length;
    const errors = results.filter(r => r.status === 'error').length;
    const skipped = results.filter(r => r.status === 'skipped').length;

    const durations = results.map(r => r.durationMs).filter(d => d > 0);
    const avgDuration = durations.length
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : 0;
    const maxDuration = durations.length ? Math.max(...durations) : 0;
    const minDuration = durations.length ? Math.min(...durations) : 0;

    // Breakdown by category
    const byCategory = {};
    const byMethod = {};
    const byStatus = {};
    const failedTests = [];

    for (const r of results) {
      byCategory[r.category] = byCategory[r.category] || { total: 0, passed: 0, failed: 0, error: 0 };
      byCategory[r.category].total++;
      byCategory[r.category][r.status] = (byCategory[r.category][r.status] || 0) + 1;

      byMethod[r.method] = byMethod[r.method] || { total: 0, passed: 0, failed: 0, error: 0 };
      byMethod[r.method].total++;
      byMethod[r.method][r.status] = (byMethod[r.method][r.status] || 0) + 1;

      byStatus[r.status] = (byStatus[r.status] || 0) + 1;

      if (r.status === 'failed' || r.status === 'error') {
        failedTests.push({
          id: r.id,
          name: r.name,
          category: r.category,
          method: r.method,
          path: r.path,
          status: r.status,
          statusCode: r.statusCode,
          errorMessage: r.errorMessage,
          failedAssertions: (r.assertions || []).filter(a => !a.passed),
        });
      }
    }

    return {
      executedAt: new Date().toISOString(),
      apiTitle: meta.apiTitle || 'Unknown API',
      apiVersion: meta.apiVersion || 'unknown',
      baseUrl: meta.baseUrl || '',
      specFile: meta.specFile || '',
      totals: { total, passed, failed, errors, skipped },
      passRate: total > 0 ? ((passed / total) * 100).toFixed(1) + '%' : '0%',
      performance: { avgDurationMs: avgDuration, maxDurationMs: maxDuration, minDurationMs: minDuration },
      breakdownByCategory: byCategory,
      breakdownByMethod: byMethod,
      breakdownByStatus: byStatus,
      failedTests,
    };
  }
}
