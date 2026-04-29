/**
 * HtmlReporter - Phase 2: Interactive HTML Execution Report
 */

import fs from 'fs';
import path from 'path';

export class HtmlReporter {
  constructor(outputDir) {
    this.outputDir = path.resolve(outputDir);
  }

  write(results, summary) {
    fs.mkdirSync(this.outputDir, { recursive: true });
    const html = this._buildHtml(results, summary);
    const reportPath = path.join(this.outputDir, 'execution-report.html');
    fs.writeFileSync(reportPath, html, 'utf-8');
    return reportPath;
  }

  _buildHtml(results, s) {
    const passRate = parseFloat(s.passRate);
    const gaugeColor = passRate >= 80 ? '#22c55e' : passRate >= 50 ? '#f59e0b' : '#ef4444';

    const categoryRows = Object.entries(s.breakdownByCategory)
      .map(([cat, d]) => `
        <tr>
          <td><span class="badge badge-${cat}">${cat.replace(/_/g, ' ')}</span></td>
          <td>${d.total}</td>
          <td class="text-green">${d.passed || 0}</td>
          <td class="text-red">${(d.failed || 0) + (d.error || 0)}</td>
          <td>${d.total > 0 ? (((d.passed || 0) / d.total) * 100).toFixed(0) : 0}%</td>
        </tr>`).join('');

    const methodRows = Object.entries(s.breakdownByMethod)
      .map(([method, d]) => `
        <tr>
          <td><span class="method method-${method}">${method}</span></td>
          <td>${d.total}</td>
          <td class="text-green">${d.passed || 0}</td>
          <td class="text-red">${(d.failed || 0) + (d.error || 0)}</td>
        </tr>`).join('');

    const testRows = results.map((r, i) => {
      const failedAssertions = (r.assertions || []).filter(a => !a.passed);
      const allAssertions = (r.assertions || []);
      const assertionHtml = allAssertions.map(a => `
        <div class="assertion ${a.passed ? 'assertion-pass' : 'assertion-fail'}">
          <span class="assertion-icon">${a.passed ? '✓' : '✗'}</span>
          <span class="assertion-desc">${a.description || a.type}</span>
          ${!a.passed ? `<span class="assertion-detail">Expected: <code>${JSON.stringify(a.expected)}</code> Got: <code>${JSON.stringify(a.actual)}</code></span>` : ''}
        </div>`).join('');

      const reqBody = r.requestBody ? `<pre class="code-block">${JSON.stringify(r.requestBody, null, 2)}</pre>` : '<span class="muted">No body</span>';
      const resBody = r.responseBody ? `<pre class="code-block">${typeof r.responseBody === 'string' ? r.responseBody : JSON.stringify(r.responseBody, null, 2)}</pre>` : '<span class="muted">No body</span>';

      return `
      <div class="test-card ${r.status}" id="test-${i}">
        <div class="test-header" onclick="toggleTest(${i})">
          <div class="test-status-badge status-${r.status}">${r.status.toUpperCase()}</div>
          <span class="method method-${r.method}">${r.method}</span>
          <span class="test-path">${r.path}</span>
          <span class="test-name">${r.name}</span>
          <div class="test-meta">
            <span class="chip">${r.statusCode || '—'}</span>
            <span class="chip">${r.durationMs}ms</span>
            <span class="chip badge-${r.category}">${r.category.replace(/_/g, ' ')}</span>
            <span class="chevron" id="chev-${i}">▼</span>
          </div>
        </div>
        <div class="test-body" id="body-${i}" style="display:none">
          <p class="test-desc">${r.description || ''}</p>
          ${r.errorMessage ? `<div class="error-box">⚠ ${r.errorMessage}</div>` : ''}
          <div class="detail-grid">
            <div>
              <h4>Request Body</h4>${reqBody}
            </div>
            <div>
              <h4>Response Body</h4>${resBody}
            </div>
          </div>
          <h4>Assertions (${allAssertions.length})</h4>
          <div class="assertions-list">${assertionHtml || '<span class="muted">No assertions</span>'}</div>
        </div>
      </div>`;
    }).join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${s.apiTitle} — Execution Report</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap');
  *{box-sizing:border-box;margin:0;padding:0}
  :root{
    --bg:#0f1117;--surface:#1a1d27;--surface2:#22263a;--border:#2e3349;
    --text:#e2e8f0;--muted:#64748b;--green:#22c55e;--red:#ef4444;
    --yellow:#f59e0b;--blue:#3b82f6;--purple:#a855f7;--cyan:#06b6d4;
    --radius:10px;--shadow:0 4px 24px rgba(0,0,0,0.4);
  }
  body{font-family:'Inter',sans-serif;background:var(--bg);color:var(--text);min-height:100vh}
  /* Header */
  .header{background:linear-gradient(135deg,#1e1b4b 0%,#0f172a 50%,#0c1a2e 100%);padding:36px 40px;border-bottom:1px solid var(--border)}
  .header-top{display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:16px}
  .header h1{font-size:1.8rem;font-weight:700;background:linear-gradient(90deg,#818cf8,#38bdf8);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
  .header .meta{color:var(--muted);font-size:0.85rem;margin-top:6px}
  .header .meta span{margin-right:20px}
  /* Summary cards */
  .summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:16px;padding:28px 40px;background:var(--surface)}
  .card{background:var(--surface2);border:1px solid var(--border);border-radius:var(--radius);padding:20px;text-align:center;transition:transform .2s}
  .card:hover{transform:translateY(-2px)}
  .card .val{font-size:2.2rem;font-weight:700;margin-bottom:4px}
  .card .lbl{font-size:0.8rem;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}
  .card.green .val{color:var(--green)}
  .card.red .val{color:var(--red)}
  .card.yellow .val{color:var(--yellow)}
  .card.blue .val{color:var(--blue)}
  .card.purple .val{color:var(--purple)}
  /* Pass rate gauge */
  .gauge-card{background:var(--surface2);border:1px solid var(--border);border-radius:var(--radius);padding:20px;display:flex;flex-direction:column;align-items:center;justify-content:center}
  .gauge-ring{width:90px;height:90px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:1.3rem;font-weight:700;margin-bottom:8px;background:conic-gradient(${gaugeColor} ${passRate * 3.6}deg,#2e3349 0deg);box-shadow:0 0 0 4px var(--surface2),0 0 0 8px ${gaugeColor}22}
  .gauge-inner{width:68px;height:68px;border-radius:50%;background:var(--surface2);display:flex;align-items:center;justify-content:center;font-size:1.1rem;font-weight:700;color:${gaugeColor}}
  /* Tables */
  .tables-section{display:grid;grid-template-columns:1fr 1fr;gap:20px;padding:0 40px 28px}
  .table-card{background:var(--surface2);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden}
  .table-card h3{padding:16px 20px;font-size:0.9rem;font-weight:600;border-bottom:1px solid var(--border);color:var(--muted);text-transform:uppercase;letter-spacing:.05em}
  table{width:100%;border-collapse:collapse}
  th,td{padding:10px 16px;text-align:left;font-size:0.85rem;border-bottom:1px solid var(--border)}
  th{color:var(--muted);font-weight:500;font-size:0.78rem;text-transform:uppercase}
  tr:last-child td{border-bottom:none}
  tr:hover td{background:#1e2235}
  .text-green{color:var(--green)}
  .text-red{color:var(--red)}
  .muted{color:var(--muted);font-size:0.85rem}
  /* Filters */
  .filters{padding:0 40px 20px;display:flex;gap:12px;flex-wrap:wrap;align-items:center}
  .filter-btn{background:var(--surface2);border:1px solid var(--border);border-radius:20px;padding:6px 16px;cursor:pointer;font-size:0.82rem;color:var(--muted);transition:all .2s;font-family:inherit}
  .filter-btn.active,.filter-btn:hover{background:var(--blue);border-color:var(--blue);color:#fff}
  .filter-btn.active-passed{background:var(--green);border-color:var(--green);color:#fff}
  .filter-btn.active-failed{background:var(--red);border-color:var(--red);color:#fff}
  .search-box{flex:1;max-width:320px;background:var(--surface2);border:1px solid var(--border);border-radius:20px;padding:6px 16px;color:var(--text);font-size:0.85rem;font-family:inherit;outline:none}
  .search-box:focus{border-color:var(--blue)}
  /* Test cards */
  .tests-section{padding:0 40px 40px}
  .tests-section h2{font-size:1.1rem;margin-bottom:16px;color:var(--muted);font-weight:500}
  .test-card{background:var(--surface2);border:1px solid var(--border);border-radius:var(--radius);margin-bottom:8px;overflow:hidden;transition:border-color .2s}
  .test-card.passed{border-left:3px solid var(--green)}
  .test-card.failed{border-left:3px solid var(--red)}
  .test-card.error{border-left:3px solid var(--yellow)}
  .test-card.skipped{border-left:3px solid var(--muted)}
  .test-header{display:flex;align-items:center;gap:10px;padding:12px 16px;cursor:pointer;flex-wrap:wrap;user-select:none}
  .test-header:hover{background:#1e2235}
  .test-status-badge{font-size:0.7rem;font-weight:700;padding:2px 8px;border-radius:4px;letter-spacing:.05em;flex-shrink:0}
  .status-passed{background:#14532d;color:var(--green)}
  .status-failed{background:#450a0a;color:var(--red)}
  .status-error{background:#451a03;color:var(--yellow)}
  .status-skipped{background:#1e293b;color:var(--muted)}
  .test-path{font-family:'JetBrains Mono',monospace;font-size:0.82rem;color:var(--cyan)}
  .test-name{flex:1;font-size:0.85rem;color:var(--muted);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .test-meta{display:flex;gap:8px;align-items:center;margin-left:auto;flex-shrink:0}
  .chip{background:var(--surface);border:1px solid var(--border);border-radius:4px;padding:2px 8px;font-size:0.75rem;color:var(--muted)}
  .chevron{color:var(--muted);transition:transform .2s;font-size:0.8rem}
  .test-body{padding:16px 20px;border-top:1px solid var(--border)}
  .test-desc{color:var(--muted);font-size:0.85rem;margin-bottom:14px}
  .error-box{background:#450a0a;border:1px solid #7f1d1d;border-radius:6px;padding:10px 14px;color:var(--red);font-size:0.84rem;margin-bottom:14px}
  .detail-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px}
  h4{font-size:0.82rem;color:var(--muted);margin-bottom:8px;text-transform:uppercase;letter-spacing:.05em;font-weight:600}
  .code-block{background:var(--bg);border:1px solid var(--border);border-radius:6px;padding:12px;font-family:'JetBrains Mono',monospace;font-size:0.78rem;color:#94a3b8;overflow:auto;max-height:200px;white-space:pre-wrap;word-break:break-word}
  .assertions-list{display:flex;flex-direction:column;gap:6px}
  .assertion{display:flex;align-items:flex-start;gap:10px;padding:8px 12px;border-radius:6px;font-size:0.83rem}
  .assertion-pass{background:#052e16;border:1px solid #14532d}
  .assertion-fail{background:#300a0a;border:1px solid #7f1d1d}
  .assertion-icon{font-size:0.9rem;flex-shrink:0;margin-top:1px}
  .assertion-pass .assertion-icon{color:var(--green)}
  .assertion-fail .assertion-icon{color:var(--red)}
  .assertion-desc{flex:1;color:var(--text)}
  .assertion-detail{color:var(--muted);font-size:0.78rem;display:block;margin-top:4px}
  .assertion-detail code{background:var(--bg);padding:1px 5px;border-radius:3px;color:var(--yellow)}
  /* Method badges */
  .method{font-family:'JetBrains Mono',monospace;font-size:0.72rem;font-weight:700;padding:2px 7px;border-radius:4px;flex-shrink:0}
  .method-GET{background:#0c2a4a;color:#38bdf8}
  .method-POST{background:#052e16;color:#4ade80}
  .method-PUT{background:#2a1a05;color:#fb923c}
  .method-PATCH{background:#2a1a05;color:#fbbf24}
  .method-DELETE{background:#300a0a;color:#f87171}
  /* Category badges */
  .badge{font-size:0.72rem;padding:2px 7px;border-radius:4px}
  .badge-positive{background:#052e16;color:#4ade80}
  .badge-negative_missing_field{background:#1e1040;color:#a78bfa}
  .badge-negative_invalid_type{background:#0c2a4a;color:#38bdf8}
  .badge-negative_boundary{background:#2a1a05;color:#fb923c}
  .badge-negative_auth{background:#300a0a;color:#f87171}
  .badge-negative_business_logic{background:#1a0a2e;color:#c084fc}
  /* Footer */
  .footer{text-align:center;padding:24px;color:var(--muted);font-size:0.8rem;border-top:1px solid var(--border)}
  @media(max-width:768px){
    .summary,.tables-section,.filters,.tests-section{padding-left:16px;padding-right:16px}
    .header{padding:24px 16px}
    .tables-section{grid-template-columns:1fr}
    .detail-grid{grid-template-columns:1fr}
  }
</style>
</head>
<body>
<div class="header">
  <div class="header-top">
    <div>
      <h1>🧪 API Test Execution Report</h1>
      <div class="meta">
        <span>📦 ${s.apiTitle} v${s.apiVersion}</span>
        <span>🌐 ${s.baseUrl}</span>
        <span>🕐 ${new Date(s.executedAt).toLocaleString()}</span>
      </div>
    </div>
  </div>
</div>

<div class="summary">
  <div class="gauge-card">
    <div class="gauge-ring"><div class="gauge-inner">${s.passRate}</div></div>
    <div class="lbl">Pass Rate</div>
  </div>
  <div class="card blue"><div class="val">${s.totals.total}</div><div class="lbl">Total Tests</div></div>
  <div class="card green"><div class="val">${s.totals.passed}</div><div class="lbl">Passed</div></div>
  <div class="card red"><div class="val">${s.totals.failed}</div><div class="lbl">Failed</div></div>
  <div class="card yellow"><div class="val">${s.totals.errors}</div><div class="lbl">Errors</div></div>
  <div class="card purple"><div class="val">${s.performance.avgDurationMs}ms</div><div class="lbl">Avg Duration</div></div>
</div>

<div class="tables-section">
  <div class="table-card">
    <h3>By Category</h3>
    <table><thead><tr><th>Category</th><th>Total</th><th>Passed</th><th>Failed</th><th>Rate</th></tr></thead>
    <tbody>${categoryRows}</tbody></table>
  </div>
  <div class="table-card">
    <h3>By HTTP Method</h3>
    <table><thead><tr><th>Method</th><th>Total</th><th>Passed</th><th>Failed</th></tr></thead>
    <tbody>${methodRows}</tbody></table>
  </div>
</div>

<div class="filters">
  <button class="filter-btn active" onclick="filterTests('all',this)">All (${results.length})</button>
  <button class="filter-btn" onclick="filterTests('passed',this)">✓ Passed (${s.totals.passed})</button>
  <button class="filter-btn" onclick="filterTests('failed',this)">✗ Failed (${s.totals.failed})</button>
  <button class="filter-btn" onclick="filterTests('error',this)">⚠ Errors (${s.totals.errors})</button>
  <input class="search-box" type="text" placeholder="Search tests…" oninput="searchTests(this.value)" />
</div>

<div class="tests-section">
  <h2>Test Results (${results.length})</h2>
  <div id="test-list">${testRows}</div>
</div>

<div class="footer">Generated by AI-Powered API Test Intelligence Platform · Phase 2 Execution Report</div>

<script>
  function toggleTest(i){
    const body=document.getElementById('body-'+i);
    const chev=document.getElementById('chev-'+i);
    const open=body.style.display==='block';
    body.style.display=open?'none':'block';
    chev.style.transform=open?'':'rotate(180deg)';
  }
  function filterTests(status,btn){
    document.querySelectorAll('.filter-btn').forEach(b=>b.classList.remove('active','active-passed','active-failed'));
    btn.classList.add('active');
    document.querySelectorAll('.test-card').forEach(card=>{
      card.style.display=(status==='all'||card.classList.contains(status))?'':'none';
    });
  }
  function searchTests(q){
    const lq=q.toLowerCase();
    document.querySelectorAll('.test-card').forEach(card=>{
      card.style.display=card.innerText.toLowerCase().includes(lq)?'':'none';
    });
  }
</script>
</body>
</html>`;
  }
}
