'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT_DIR, 'public', 'data', 'climate.json');
const HTML_PATH = path.join(__dirname, 'report.html');

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toDataUri(relPath) {
  const full = path.join(ROOT_DIR, relPath);
  const buf = fs.readFileSync(full);
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const mime = isPng ? 'image/png' : 'image/jpeg';
  return `data:${mime};base64,${buf.toString('base64')}`;
}

function loadProjectData() {
  const raw = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const nat = raw.station_data.National;
  const hist = nat.historical;

  const baseMaxRows = hist.filter((h) => h.year >= 1961 && h.year <= 1990 && h.maxTemp != null);
  const baselineMax = parseFloat((baseMaxRows.reduce((s, r) => s + r.maxTemp, 0) / baseMaxRows.length).toFixed(2));
  const baseMinRows = hist.filter((h) => h.year >= 1961 && h.year <= 1990 && h.minTemp != null);
  const baselineMin = parseFloat((baseMinRows.reduce((s, r) => s + r.minTemp, 0) / baseMinRows.length).toFixed(2));

  const decLabels = ['1960s', '1970s', '1980s', '1990s', '2000s', '2010s'];
  const decStats = decLabels.map((dl) => {
    const startY = parseInt(dl.slice(0, 4), 10);
    const rows = hist.filter((h) => h.year >= startY && h.year < startY + 10);
    const avg = (key) => {
      const vals = rows.map((r) => r[key]).filter((v) => v != null);
      return parseFloat((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2));
    };
    return {
      decade: dl,
      maxTemp: avg('maxTemp'),
      minTemp: avg('minTemp'),
      peakMax: avg('peakMaxTemp'),
      anomaly: avg('anomaly'),
    };
  });

  const stationKeys = Object.keys(raw.station_data).filter((k) => k !== 'National');
  const modelCounts = { LGB: 0, ENSEMBLE: 0, RF: 0, XGB: 0 };
  for (const s of stationKeys) {
    const m = raw.station_data[s].metrics?.selectedModelMax || 'ENSEMBLE';
    modelCounts[m] = (modelCounts[m] || 0) + 1;
  }

  const peakList = stationKeys
    .map((s) => {
      let best = -Infinity;
      let yr = 1961;
      for (const h of raw.station_data[s].historical) {
        if (h.peakMaxTemp != null && h.peakMaxTemp > best) {
          best = h.peakMaxTemp;
          yr = h.year;
        }
      }
      return { station: s === 'Jaccobabad' ? 'Jacobabad' : s, peak: parseFloat(best.toFixed(1)), year: yr };
    })
    .sort((a, b) => b.peak - a.peak)
    .slice(0, 5);

  const keyCities = ['Dalbandin', 'Murree', 'Quetta', 'Karachi', 'Skardu', 'Islamabad', 'Gilgit', 'Jaccobabad'].map((c) => {
    const st = raw.station_data[c];
    const f37 = st.forecast.find((x) => x.year === 2037) || {};
    return {
      city: c === 'Jaccobabad' ? 'Jacobabad' : c,
      trend: st.metrics.maxTrendPerDecade,
      model: st.metrics.selectedModelMax,
      rmse: st.metrics.cvRmseMax,
      fMax37: f37.forecastMax,
      fPeak37: f37.forecastPeak,
    };
  });

  const f2037 = nat.forecast.find((x) => x.year === 2037) || {};

  return {
    stationCount: stationKeys.length,
    totalLocations: raw.locations.length,
    histCount: hist.length,
    baselineMax,
    baselineMin,
    decStats,
    modelCounts,
    peakList,
    keyCities,
    natMetrics: nat.metrics,
    f2037,
  };
}

// ============================================================================
// CLEAN ACADEMIC SVG DIAGRAMS & TITLE LOGO
// ============================================================================

function svgTitleLogo() {
  return `
  <div style="text-align:center; margin-bottom:18pt;">
    <svg width="470" height="128" viewBox="0 0 470 128" xmlns="http://www.w3.org/2000/svg">
      <!-- Classic Academic Crest & Wordmark (modeled cleanly on SHU Title Page) -->
      <g transform="translate(8, 12)">
        <circle cx="28" cy="28" r="24" fill="#ffffff" stroke="#b91c1c" stroke-width="2.2"/>
        <circle cx="28" cy="28" r="19" fill="none" stroke="#111111" stroke-width="0.9"/>
        <!-- Open Book / Crest Emblem -->
        <path d="M16 22 Q22 19 28 24 Q34 19 40 22 L40 36 Q34 33 28 37 Q22 33 16 36 Z" fill="#fef2f2" stroke="#b91c1c" stroke-width="1.3"/>
        <line x1="28" y1="24" x2="28" y2="37" stroke="#b91c1c" stroke-width="1.2"/>
        <text x="28" y="17" text-anchor="middle" font-family="Times New Roman, serif" font-size="7" font-weight="bold" fill="#111111">SHU</text>
      </g>
      <text x="262" y="34" text-anchor="middle" font-family="Times New Roman, serif" font-size="21.5" font-weight="bold" fill="#111111" letter-spacing="0.8">SALIM HABIB UNIVERSITY</text>
      <text x="262" y="52" text-anchor="middle" font-family="Times New Roman, serif" font-size="11.5" font-weight="bold" fill="#333333" letter-spacing="1.2">FACULTY OF INFORMATION TECHNOLOGY</text>
      <line x1="92" y1="62" x2="432" y2="62" stroke="#b91c1c" stroke-width="1.5"/>
      <text x="262" y="79" text-anchor="middle" font-family="Times New Roman, serif" font-size="11" font-weight="bold" fill="#111111" letter-spacing="0.6">DEPARTMENT OF SOFTWARE ENGINEERING</text>

      <!-- Department Program Badge -->
      <g transform="translate(106, 90)">
        <circle cx="16" cy="16" r="13" fill="#b91c1c"/>
        <text x="16" y="20" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5" font-weight="bold" fill="#ffffff">SE</text>
        <text x="155" y="21" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="bold" fill="#b91c1c" letter-spacing="0.6">BS SOFTWARE ENGINEERING</text>
      </g>
    </svg>
  </div>`;
}

function svgSystemArchitecture() {
  return `
  <svg width="600" height="295" viewBox="0 0 600 295" xmlns="http://www.w3.org/2000/svg" style="display:block; margin:8pt auto;">
    <defs>
      <marker id="arr" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
        <path d="M0,0 L7,3.5 L0,7 z" fill="#111111"/>
      </marker>
    </defs>

    <!-- Layer 1: Presentation Layer -->
    <rect x="12" y="10" width="576" height="82" rx="6" fill="#ecfeff" stroke="#0f766e" stroke-width="1.3"/>
    <text x="300" y="26" text-anchor="middle" font-family="Times New Roman, serif" font-size="11" font-weight="bold" fill="#0f766e">Presentation Layer (Next.js App Router + React + Recharts + MapTiler)</text>
    <rect x="28" y="36" width="122" height="44" rx="4" fill="#ffffff" stroke="#334155" stroke-width="1"/>
    <text x="89" y="55" text-anchor="middle" font-family="Times New Roman, serif" font-size="10" font-weight="bold">Home &amp; About</text>
    <text x="89" y="69" text-anchor="middle" font-family="Times New Roman, serif" font-size="9">(Overview UI)</text>

    <rect x="168" y="36" width="122" height="44" rx="4" fill="#ffffff" stroke="#334155" stroke-width="1"/>
    <text x="229" y="55" text-anchor="middle" font-family="Times New Roman, serif" font-size="10" font-weight="bold">DashboardPage</text>
    <text x="229" y="69" text-anchor="middle" font-family="Times New Roman, serif" font-size="9">(Charts &amp; Controls)</text>

    <rect x="308" y="36" width="122" height="44" rx="4" fill="#ffffff" stroke="#334155" stroke-width="1"/>
    <text x="369" y="55" text-anchor="middle" font-family="Times New Roman, serif" font-size="10" font-weight="bold">PakistanMap</text>
    <text x="369" y="69" text-anchor="middle" font-family="Times New Roman, serif" font-size="9">(34 Station GIS)</text>

    <rect x="448" y="36" width="122" height="44" rx="4" fill="#ffffff" stroke="#334155" stroke-width="1"/>
    <text x="509" y="55" text-anchor="middle" font-family="Times New Roman, serif" font-size="10" font-weight="bold">/api/climate</text>
    <text x="509" y="69" text-anchor="middle" font-family="Times New Roman, serif" font-size="9">(JSON API Route)</text>

    <!-- Arrows Layer 1 <-> Layer 2 -->
    <line x1="229" y1="92" x2="229" y2="112" stroke="#111111" stroke-width="1.2" marker-end="url(#arr)"/>
    <line x1="369" y1="92" x2="369" y2="112" stroke="#111111" stroke-width="1.2" marker-end="url(#arr)"/>
    <line x1="509" y1="92" x2="509" y2="112" stroke="#111111" stroke-width="1.2" marker-end="url(#arr)"/>

    <!-- Layer 2: Data Structures, Cleaning & ML Engine -->
    <rect x="12" y="114" width="576" height="86" rx="6" fill="#fffbeb" stroke="#b45309" stroke-width="1.3"/>
    <text x="300" y="130" text-anchor="middle" font-family="Times New Roman, serif" font-size="11" font-weight="bold" fill="#92400e">DSA &amp; Machine Learning Processing Layer (Python Pipeline)</text>

    <rect x="28" y="140" width="125" height="48" rx="4" fill="#ffffff" stroke="#334155" stroke-width="1"/>
    <text x="90" y="159" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5" font-weight="bold">Cleaning &amp; Filter</text>
    <text x="90" y="173" text-anchor="middle" font-family="Times New Roman, serif" font-size="8.5">(Hash Set, Z-Score)</text>

    <rect x="169" y="140" width="125" height="48" rx="4" fill="#ffffff" stroke="#334155" stroke-width="1"/>
    <text x="231" y="159" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5" font-weight="bold">data_prep.py</text>
    <text x="231" y="173" text-anchor="middle" font-family="Times New Roman, serif" font-size="8.5">(Lags, 27x34 Grid)</text>

    <rect x="310" y="140" width="125" height="48" rx="4" fill="#ffffff" stroke="#334155" stroke-width="1"/>
    <text x="372" y="159" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5" font-weight="bold">ml_analysis.py</text>
    <text x="372" y="173" text-anchor="middle" font-family="Times New Roman, serif" font-size="8.5">(LGB/XGB/RF + MC)</text>

    <rect x="451" y="140" width="122" height="48" rx="4" fill="#ffffff" stroke="#334155" stroke-width="1"/>
    <text x="512" y="159" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5" font-weight="bold">convert_to_json</text>
    <text x="512" y="173" text-anchor="middle" font-family="Times New Roman, serif" font-size="8.5">(Depth-4 JSON Tree)</text>

    <!-- Arrows Layer 2 <-> Layer 3 -->
    <line x1="90" y1="200" x2="90" y2="222" stroke="#111111" stroke-width="1.2" marker-end="url(#arr)"/>
    <line x1="231" y1="200" x2="231" y2="222" stroke="#111111" stroke-width="1.2" marker-end="url(#arr)"/>
    <line x1="372" y1="200" x2="372" y2="222" stroke="#111111" stroke-width="1.2" marker-end="url(#arr)"/>
    <line x1="512" y1="200" x2="512" y2="222" stroke="#111111" stroke-width="1.2" marker-end="url(#arr)"/>

    <!-- Layer 3: Data & Resource Layer -->
    <rect x="12" y="224" width="576" height="62" rx="6" fill="#f5f3ff" stroke="#5b21b6" stroke-width="1.3"/>
    <text x="300" y="240" text-anchor="middle" font-family="Times New Roman, serif" font-size="11" font-weight="bold" fill="#4c1d95">Data &amp; Artifact Storage Layer</text>

    <rect x="28" y="247" width="170" height="30" rx="4" fill="#ffffff" stroke="#334155" stroke-width="1"/>
    <text x="113" y="266" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5">Raw Excel (22.08 MB, 5 Sheets)</text>

    <rect x="215" y="247" width="170" height="30" rx="4" fill="#ffffff" stroke="#334155" stroke-width="1"/>
    <text x="300" y="266" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5">Cleaned &amp; Annual CSVs</text>

    <rect x="402" y="247" width="170" height="30" rx="4" fill="#ffffff" stroke="#334155" stroke-width="1"/>
    <text x="487" y="266" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5">climate.json (1.83 MB) &amp; PNGs</text>
  </svg>`;
}

function svgUseCaseDiagram() {
  return `
  <svg width="560" height="270" viewBox="0 0 560 270" xmlns="http://www.w3.org/2000/svg" style="display:block; margin:8pt auto;">
    <!-- System Boundary -->
    <rect x="135" y="10" width="390" height="250" fill="#ffffff" stroke="#111111" stroke-width="1.3"/>
    <text x="330" y="27" text-anchor="middle" font-family="Times New Roman, serif" font-size="11.5" font-weight="bold">Pakistan Climate Observatory System</text>

    <!-- Actor 1: Visitor / Researcher -->
    <circle cx="52" cy="64" r="11" fill="none" stroke="#111111" stroke-width="1.3"/>
    <line x1="52" y1="75" x2="52" y2="108" stroke="#111111" stroke-width="1.3"/>
    <line x1="34" y1="88" x2="70" y2="88" stroke="#111111" stroke-width="1.3"/>
    <line x1="52" y1="108" x2="36" y2="130" stroke="#111111" stroke-width="1.3"/>
    <line x1="52" y1="108" x2="68" y2="130" stroke="#111111" stroke-width="1.3"/>
    <text x="52" y="146" text-anchor="middle" font-family="Times New Roman, serif" font-size="10" font-weight="bold">Student /</text>
    <text x="52" y="158" text-anchor="middle" font-family="Times New Roman, serif" font-size="10" font-weight="bold">Researcher</text>

    <!-- Actor 2: System Maintainer -->
    <circle cx="52" cy="192" r="11" fill="none" stroke="#111111" stroke-width="1.3"/>
    <line x1="52" y1="203" x2="52" y2="232" stroke="#111111" stroke-width="1.3"/>
    <line x1="34" y1="214" x2="70" y2="214" stroke="#111111" stroke-width="1.3"/>
    <line x1="52" y1="232" x2="36" y2="250" stroke="#111111" stroke-width="1.3"/>
    <line x1="52" y1="232" x2="68" y2="250" stroke="#111111" stroke-width="1.3"/>
    <text x="52" y="264" text-anchor="middle" font-family="Times New Roman, serif" font-size="10" font-weight="bold">Maintainer</text>

    <!-- Use Case Ovals (Left Column inside box) -->
    <g font-family="Times New Roman, serif" font-size="9.5" text-anchor="middle">
      <ellipse cx="235" cy="54" rx="76" ry="16" fill="#f0fdf4" stroke="#166534" stroke-width="1"/>
      <text x="235" y="57">Select City on GIS Map</text>

      <ellipse cx="235" cy="96" rx="76" ry="16" fill="#f0fdf4" stroke="#166534" stroke-width="1"/>
      <text x="235" y="99">View Historical &amp; 10-Yr Trend</text>

      <ellipse cx="235" cy="138" rx="76" ry="16" fill="#f0fdf4" stroke="#166534" stroke-width="1"/>
      <text x="235" y="141">Inspect Anomaly Bars</text>

      <ellipse cx="235" cy="180" rx="76" ry="16" fill="#f0fdf4" stroke="#166534" stroke-width="1"/>
      <text x="235" y="183">Run Cleaning Pipeline</text>

      <ellipse cx="235" cy="224" rx="76" ry="16" fill="#f0fdf4" stroke="#166534" stroke-width="1"/>
      <text x="235" y="227">Train ML &amp; Export JSON</text>

      <!-- Right Column inside box -->
      <ellipse cx="425" cy="75" rx="76" ry="16" fill="#f0fdf4" stroke="#166534" stroke-width="1"/>
      <text x="425" y="78">View 2037 ML Forecasts</text>

      <ellipse cx="425" cy="122" rx="76" ry="16" fill="#f0fdf4" stroke="#166534" stroke-width="1"/>
      <text x="425" y="125">Inspect Top-3 Temp Jumps</text>

      <ellipse cx="425" cy="168" rx="76" ry="16" fill="#f0fdf4" stroke="#166534" stroke-width="1"/>
      <text x="425" y="171">Toggle Theme &amp; Records</text>
    </g>

    <!-- Association Lines -->
    <g stroke="#333333" stroke-width="0.9">
      <line x1="72" y1="88" x2="159" y2="54"/>
      <line x1="72" y1="88" x2="159" y2="96"/>
      <line x1="72" y1="88" x2="159" y2="138"/>
      <line x1="72" y1="88" x2="349" y2="75"/>
      <line x1="72" y1="88" x2="349" y2="122"/>
      <line x1="72" y1="88" x2="349" y2="168"/>
      <line x1="72" y1="214" x2="159" y2="180"/>
      <line x1="72" y1="214" x2="159" y2="224"/>
    </g>
  </svg>`;
}

function svgFlowchart() {
  return `
  <svg width="520" height="310" viewBox="0 0 520 310" xmlns="http://www.w3.org/2000/svg" style="display:block; margin:8pt auto;">
    <defs>
      <marker id="farr" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
        <path d="M0,0 L7,3.5 L0,7 z" fill="#111111"/>
      </marker>
    </defs>

    <!-- Start -->
    <rect x="200" y="8" width="120" height="28" rx="14" fill="#f0fdf4" stroke="#166534" stroke-width="1.2"/>
    <text x="260" y="26" text-anchor="middle" font-family="Times New Roman, serif" font-size="10.5">Start Pipeline / Query</text>
    <line x1="260" y1="36" x2="260" y2="52" stroke="#111111" stroke-width="1.1" marker-end="url(#farr)"/>

    <!-- Step 1 -->
    <rect x="145" y="54" width="230" height="32" rx="4" fill="#f0fdfa" stroke="#0f766e" stroke-width="1.1"/>
    <text x="260" y="74" text-anchor="middle" font-family="Times New Roman, serif" font-size="10">1. Ingest 5 Excel Sheets &amp; Filter Hash Set (22)</text>
    <line x1="260" y1="86" x2="260" y2="102" stroke="#111111" stroke-width="1.1" marker-end="url(#farr)"/>

    <!-- Step 2 -->
    <rect x="145" y="104" width="230" height="32" rx="4" fill="#f0fdfa" stroke="#0f766e" stroke-width="1.1"/>
    <text x="260" y="124" text-anchor="middle" font-family="Times New Roman, serif" font-size="10">2. Clean Outliers (|Z| &gt; 3.8) &amp; 14-Day Interpolate</text>
    <line x1="260" y1="136" x2="260" y2="152" stroke="#111111" stroke-width="1.1" marker-end="url(#farr)"/>

    <!-- Decision Diamond -->
    <polygon points="260,154 345,184 260,214 175,184" fill="#fffbeb" stroke="#b45309" stroke-width="1.2"/>
    <text x="260" y="182" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5">Complete Year</text>
    <text x="260" y="194" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5">(&gt;= 10 Months)?</text>

    <!-- Yes branch (left) -->
    <line x1="175" y1="184" x2="105" y2="184" stroke="#111111" stroke-width="1.1"/>
    <line x1="105" y1="184" x2="105" y2="218" stroke="#111111" stroke-width="1.1" marker-end="url(#farr)"/>
    <text x="142" y="178" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5">Yes</text>

    <rect x="20" y="220" width="185" height="36" rx="4" fill="#f8fafc" stroke="#334155" stroke-width="1.1"/>
    <text x="112" y="236" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5">Train LGB/XGB/RF on ΔT</text>
    <text x="112" y="249" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5">&amp; 200 Monte Carlo Runs</text>

    <!-- No branch (right) -->
    <line x1="345" y1="184" x2="415" y2="184" stroke="#111111" stroke-width="1.1"/>
    <line x1="415" y1="184" x2="415" y2="218" stroke="#111111" stroke-width="1.1" marker-end="url(#farr)"/>
    <text x="378" y="178" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5">No</text>

    <rect x="330" y="220" width="170" height="36" rx="4" fill="#fef2f2" stroke="#991b1b" stroke-width="1.1"/>
    <text x="415" y="242" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5">Drop Incomplete Final Year</text>

    <!-- Merge to End -->
    <line x1="112" y1="256" x2="112" y2="270" stroke="#111111" stroke-width="1.1"/>
    <line x1="112" y1="270" x2="260" y2="270" stroke="#111111" stroke-width="1.1"/>
    <line x1="260" y1="270" x2="260" y2="276" stroke="#111111" stroke-width="1.1" marker-end="url(#farr)"/>

    <rect x="150" y="278" width="220" height="26" rx="13" fill="#f0fdf4" stroke="#166534" stroke-width="1.2"/>
    <text x="260" y="295" text-anchor="middle" font-family="Times New Roman, serif" font-size="10">Export climate.json → O(1) Dashboard</text>
  </svg>`;
}

function svgDagAndDsaDiagram() {
  return `
  <svg width="580" height="195" viewBox="0 0 580 195" xmlns="http://www.w3.org/2000/svg" style="display:block; margin:8pt auto;">
    <defs>
      <marker id="darr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
        <path d="M0,0 L6,3 L0,6 z" fill="#0f766e"/>
      </marker>
    </defs>
    <!-- 5 DAG Nodes Left to Right -->
    <rect x="10" y="28" width="96" height="62" rx="4" fill="#fef2f2" stroke="#991b1b" stroke-width="1.1"/>
    <text x="58" y="46" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5" font-weight="bold">1. Raw Excel</text>
    <text x="58" y="61" text-anchor="middle" font-family="Times New Roman, serif" font-size="8.5">5 Zone Sheets</text>
    <text x="58" y="76" text-anchor="middle" font-family="Courier New, monospace" font-size="8" fill="#991b1b">22.08 MB</text>

    <line x1="106" y1="59" x2="125" y2="59" stroke="#0f766e" stroke-width="1.3" marker-end="url(#darr)"/>

    <rect x="127" y="28" width="96" height="62" rx="4" fill="#fff7ed" stroke="#c2410c" stroke-width="1.1"/>
    <text x="175" y="46" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5" font-weight="bold">2. Clean CSV</text>
    <text x="175" y="61" text-anchor="middle" font-family="Times New Roman, serif" font-size="8.5">Hash Set + Timsort</text>
    <text x="175" y="76" text-anchor="middle" font-family="Courier New, monospace" font-size="8" fill="#c2410c">O(N log N)</text>

    <line x1="223" y1="59" x2="242" y2="59" stroke="#0f766e" stroke-width="1.3" marker-end="url(#darr)"/>

    <rect x="244" y="28" width="96" height="62" rx="4" fill="#fffbeb" stroke="#b45309" stroke-width="1.1"/>
    <text x="292" y="46" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5" font-weight="bold">3. Annual Matrix</text>
    <text x="292" y="61" text-anchor="middle" font-family="Times New Roman, serif" font-size="8.5">2D Array + Lags</text>
    <text x="292" y="76" text-anchor="middle" font-family="Courier New, monospace" font-size="8" fill="#b45309">O(N)</text>

    <line x1="340" y1="59" x2="359" y2="59" stroke="#0f766e" stroke-width="1.3" marker-end="url(#darr)"/>

    <rect x="361" y="28" width="96" height="62" rx="4" fill="#ecfeff" stroke="#0e7490" stroke-width="1.1"/>
    <text x="409" y="46" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5" font-weight="bold">4. ML Trees</text>
    <text x="409" y="61" text-anchor="middle" font-family="Times New Roman, serif" font-size="8.5">LGB/XGB/RF + MC</text>
    <text x="409" y="76" text-anchor="middle" font-family="Courier New, monospace" font-size="8" fill="#0e7490">Quickselect O(S)</text>

    <line x1="457" y1="59" x2="476" y2="59" stroke="#0f766e" stroke-width="1.3" marker-end="url(#darr)"/>

    <rect x="478" y="28" width="92" height="62" rx="4" fill="#f0fdf4" stroke="#166534" stroke-width="1.1"/>
    <text x="524" y="46" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5" font-weight="bold">5. Web JSON</text>
    <text x="524" y="61" text-anchor="middle" font-family="Times New Roman, serif" font-size="8.5">Hash Map Lookup</text>
    <text x="524" y="76" text-anchor="middle" font-family="Courier New, monospace" font-size="8" fill="#166534">O(1) &lt;1 ms</text>

    <!-- Bottom Complexity Bridge Box -->
    <rect x="40" y="114" width="500" height="66" rx="4" fill="#f8fafc" stroke="#334155" stroke-width="1"/>
    <text x="290" y="133" text-anchor="middle" font-family="Times New Roman, serif" font-size="10.5" font-weight="bold">Frontend Browser DSA Operations (In-Memory)</text>
    <text x="290" y="150" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5">• 10-Year Rolling Mean: Sliding Window O(Y)    • Top-3 Sudden Jumps: Comparator Sort O(Y log Y)</text>
    <text x="290" y="166" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5">• Station Switching: Hash Map O(1)             • Spatial Interpolation Grid: 27 × 34 Mesh (918 cells)</text>
  </svg>`;
}

function svgResultsSummaryCharts(m) {
  // Two side-by-side clean academic SVG charts: (Left) Decade Mean Max °C, (Right) Winning ML Models across 34 stations
  const decs = m.decStats;
  const maxY = 29.6;
  const minY = 27.0;
  const barW = 24;
  const gap = 14;
  const chartL = 42;
  const chartB = 155;
  const chartH = 115;

  const decBars = decs
    .map((d, i) => {
      const bx = chartL + 10 + i * (barW + gap);
      const ratio = (d.maxTemp - minY) / (maxY - minY);
      const bh = Math.max(8, ratio * chartH);
      const by = chartB - bh;
      return `
        <rect x="${bx}" y="${by.toFixed(1)}" width="${barW}" height="${bh.toFixed(1)}" fill="#c2410c" stroke="#111111" stroke-width="0.6"/>
        <text x="${bx + barW / 2}" y="${(by - 4).toFixed(1)}" text-anchor="middle" font-family="Times New Roman, serif" font-size="8.5" font-weight="bold">${d.maxTemp.toFixed(2)}</text>
        <text x="${bx + barW / 2}" y="${chartB + 13}" text-anchor="middle" font-family="Times New Roman, serif" font-size="8.5">${d.decade}</text>
      `;
    })
    .join('');

  const models = [
    { name: 'LightGBM', count: m.modelCounts.LGB, color: '#0e7490' },
    { name: 'Ensemble', count: m.modelCounts.ENSEMBLE, color: '#0f766e' },
    { name: 'Random Forest', count: m.modelCounts.RF, color: '#b45309' },
    { name: 'XGBoost', count: m.modelCounts.XGB, color: '#991b1b' },
  ];
  const mChartL = 330;
  const mBarW = 36;
  const mGap = 20;
  const maxC = 20;
  const mBars = models
    .map((md, i) => {
      const bx = mChartL + 16 + i * (mBarW + mGap);
      const bh = Math.max(4, (md.count / maxC) * chartH);
      const by = chartB - bh;
      return `
        <rect x="${bx}" y="${by.toFixed(1)}" width="${mBarW}" height="${bh.toFixed(1)}" fill="${md.color}" stroke="#111111" stroke-width="0.6"/>
        <text x="${bx + mBarW / 2}" y="${(by - 4).toFixed(1)}" text-anchor="middle" font-family="Times New Roman, serif" font-size="9" font-weight="bold">${md.count}</text>
        <text x="${bx + mBarW / 2}" y="${chartB + 13}" text-anchor="middle" font-family="Times New Roman, serif" font-size="8">${md.name}</text>
      `;
    })
    .join('');

  return `
  <svg width="585" height="195" viewBox="0 0 585 195" xmlns="http://www.w3.org/2000/svg" style="display:block; margin:8pt auto; border:1px solid #cccccc; background:#ffffff;">
    <!-- Left Chart Title -->
    <text x="155" y="18" text-anchor="middle" font-family="Times New Roman, serif" font-size="10" font-weight="bold">(a) National Mean Max Temp by Decade (°C)</text>
    <line x1="${chartL}" y1="36" x2="${chartL}" y2="${chartB}" stroke="#111111" stroke-width="1"/>
    <line x1="${chartL}" y1="${chartB}" x2="278" y2="${chartB}" stroke="#111111" stroke-width="1"/>
    <text x="36" y="42" text-anchor="end" font-family="Times New Roman, serif" font-size="8">29.6</text>
    <text x="36" y="99" text-anchor="end" font-family="Times New Roman, serif" font-size="8">28.3</text>
    <text x="36" y="157" text-anchor="end" font-family="Times New Roman, serif" font-size="8">27.0</text>
    ${decBars}

    <!-- Divider -->
    <line x1="292" y1="15" x2="292" y2="180" stroke="#dddddd" stroke-width="1"/>

    <!-- Right Chart Title -->
    <text x="442" y="18" text-anchor="middle" font-family="Times New Roman, serif" font-size="10" font-weight="bold">(b) Winning Max-Temp Models (34 Stations)</text>
    <line x1="${mChartL}" y1="36" x2="${mChartL}" y2="${chartB}" stroke="#111111" stroke-width="1"/>
    <line x1="${mChartL}" y1="${chartB}" x2="568" y2="${chartB}" stroke="#111111" stroke-width="1"/>
    <text x="324" y="42" text-anchor="end" font-family="Times New Roman, serif" font-size="8">20</text>
    <text x="324" y="99" text-anchor="end" font-family="Times New Roman, serif" font-size="8">10</text>
    <text x="324" y="157" text-anchor="end" font-family="Times New Roman, serif" font-size="8">0</text>
    ${mBars}
  </svg>`;
}

// ============================================================================
// HTML DOCUMENT GENERATOR
// ============================================================================

function buildHtml(m) {
  const imgEval = toDataUri('ml_forecast_evaluation.png');
  const imgIsb = toDataUri('ml_forecast_Islamabad.png');
  const imgMap = toDataUri('public/images/pakistan_climate_map_preview.png');
  const imgStation = toDataUri('public/images/pmd_weather_station.png');
  const imgGlacier = toDataUri('public/images/pakistan_glacier_heatwave.png');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>Pakistan Climate Change &amp; Heatwave Research Observatory - DSA Project Report</title>
<style>
  @page {
    size: letter;
    margin: 0.85in 0.90in 0.85in 0.90in;
    @bottom-center {
      content: counter(page);
      font-family: "Times New Roman", Times, serif;
      font-size: 10.5pt;
      color: #000000;
    }
  }
  @page :first {
    @bottom-center { content: none; }
  }
  body {
    font-family: "Times New Roman", Times, serif;
    font-size: 12pt;
    line-height: 1.5;
    color: #000000;
    background: #ffffff;
    margin: 0;
    padding: 0;
  }
  .page-break {
    page-break-before: always;
    break-before: page;
  }
  .center { text-align: center; }
  .left { text-align: left; }
  .justify { text-align: justify; }
  .bold { font-weight: bold; }
  .italic { font-style: italic; }
  .underline { text-decoration: underline; }

  h1.front-title {
    font-size: 14pt;
    font-weight: bold;
    text-align: center;
    text-transform: uppercase;
    margin: 0 0 18pt 0;
  }
  .chapter-hdr {
    text-align: center;
    margin: 0 0 18pt 0;
    padding-bottom: 6pt;
    border-bottom: 1px solid #000000;
  }
  .chapter-hdr .ch-num {
    font-size: 14pt;
    font-weight: bold;
    display: block;
    margin-bottom: 3pt;
  }
  .chapter-hdr .ch-name {
    font-size: 14pt;
    font-weight: bold;
    text-transform: uppercase;
    display: block;
  }
  h2.sec-hdr {
    font-size: 12.5pt;
    font-weight: bold;
    margin: 16pt 0 7pt 0;
    page-break-after: avoid;
    break-after: avoid;
  }
  h3.sub-hdr {
    font-size: 12pt;
    font-weight: bold;
    margin: 12pt 0 5pt 0;
    page-break-after: avoid;
    break-after: avoid;
  }
  p {
    margin: 0 0 8.5pt 0;
    text-align: justify;
  }
  ul {
    margin: 4pt 0 8.5pt 0;
    padding-left: 24pt;
  }
  li {
    margin-bottom: 4pt;
    text-align: justify;
  }
  .eq-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin: 8pt 0 10pt 0;
  }
  .eq-row .eq-spacer { width: 48pt; }
  .eq-row .eq-formula { font-style: italic; text-align: center; flex: 1; }
  .eq-row .eq-num { width: 48pt; text-align: right; }

  /* Classic Academic Tables */
  .table-caption {
    font-style: italic;
    font-size: 11pt;
    text-align: center;
    margin: 12pt 0 5pt 0;
    page-break-after: avoid;
    break-after: avoid;
  }
  table.academic {
    width: 100%;
    border-collapse: collapse;
    margin: 0 0 14pt 0;
    font-size: 10.5pt;
    line-height: 1.35;
  }
  table.academic th, table.academic td {
    border: 1px solid #000000;
    padding: 4pt 6pt;
    vertical-align: top;
    text-align: left;
  }
  table.academic th {
    background-color: #efefef;
    font-weight: bold;
    text-align: center;
  }
  table.academic tr {
    page-break-inside: avoid;
    break-inside: avoid;
  }

  /* Signature Tables */
  table.sig-table {
    width: 100%;
    border-collapse: collapse;
    margin: 18pt 0 22pt 0;
    font-size: 11.5pt;
  }
  table.sig-table td {
    border: 1px solid #000000;
    padding: 10pt 8pt;
    vertical-align: middle;
  }

  /* Figures & Captions */
  .figure-block {
    text-align: center;
    margin: 12pt 0 14pt 0;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .figure-block img.real-img {
    max-width: 96%;
    height: auto;
    border: 1px solid #999999;
    display: block;
    margin: 0 auto 6pt auto;
  }
  .figure-block img.square-img {
    width: 310pt;
    height: 310pt;
    object-fit: contain;
    border: 1px solid #999999;
    display: block;
    margin: 0 auto 6pt auto;
  }
  .figure-caption {
    font-style: italic;
    font-size: 11pt;
    text-align: center;
    margin-top: 4pt;
  }

  /* Code / Pseudocode Blocks */
  pre.code-box {
    font-family: "Courier New", Courier, monospace;
    font-size: 9.5pt;
    line-height: 1.35;
    background: #fafafa;
    border: 1px solid #cccccc;
    padding: 8pt 10pt;
    margin: 6pt 0 12pt 0;
    white-space: pre-wrap;
    page-break-inside: avoid;
    break-inside: avoid;
  }

  /* TOC, Lists & Symbols */
  .toc-line {
    display: flex;
    align-items: baseline;
    margin: 2pt 0;
    font-size: 11.5pt;
    line-height: 1.45;
  }
  .toc-line.major { font-weight: bold; margin-top: 5pt; }
  .toc-line.sub { padding-left: 24pt; }
  .toc-line .toc-dots {
    flex: 1;
    border-bottom: 1px dotted #444444;
    margin: 0 6pt;
  }
  .sym-row {
    display: flex;
    margin: 3pt 0;
    font-size: 11.5pt;
    line-height: 1.4;
  }
  .sym-row .sym-k {
    width: 115pt;
    font-weight: bold;
    flex-shrink: 0;
  }
  .ref-item {
    display: flex;
    margin: 0 0 8pt 0;
    font-size: 11.5pt;
    line-height: 1.45;
    text-align: justify;
  }
  .ref-item .ref-n {
    width: 30pt;
    font-weight: bold;
    flex-shrink: 0;
  }
</style>
</head>
<body>

<!-- ==================== PAGE 1: TITLE PAGE ==================== -->
<div class="title-page">
  <div style="height:18pt;"></div>
  ${svgTitleLogo()}

  <div style="text-align:center; margin:24pt 0 16pt 0;">
    <div style="font-size:18pt; font-weight:bold; letter-spacing:0.5pt;">COURSE PROJECT REPORT</div>
    <div style="font-size:14pt; font-weight:bold; margin-top:6pt;">Fall 2026</div>
  </div>

  <div style="border-top:1px solid #000000; border-bottom:1px solid #000000; padding:14pt 10pt; margin:18pt 0 26pt 0; text-align:center;">
    <div style="font-size:14.5pt; font-weight:bold; line-height:1.4;">
      PAKISTAN CLIMATE CHANGE &amp; HEATWAVE RESEARCH OBSERVATORY:<br/>
      A DSA-BASED CLIMATE DATA ANALYSIS AND MACHINE LEARNING FORECASTING SYSTEM
    </div>
  </div>

  <div style="text-align:center; margin:20pt 0 22pt 0;">
    <div style="font-size:12pt; font-weight:bold; text-decoration:underline; margin-bottom:10pt;">SUBMITTED BY:</div>
    <table style="margin:0 auto; border-collapse:collapse; font-size:12pt; font-weight:bold;">
      <tr><td style="padding:3pt 18pt 3pt 0; text-align:left;">MUHAMMAD SOHAIB</td><td style="padding:3pt 0; text-align:left;">F25BSE044</td></tr>
      <tr><td style="padding:3pt 18pt 3pt 0; text-align:left;">SYEDA FOZIA FAWAD</td><td style="padding:3pt 0; text-align:left;">F25BSE019</td></tr>
      <tr><td style="padding:3pt 18pt 3pt 0; text-align:left;">MAHNOOR KHALID</td><td style="padding:3pt 0; text-align:left;">F25BSE015</td></tr>
    </table>
  </div>

  <div style="text-align:center; margin:18pt 0 34pt 0;">
    <div style="font-size:12pt; font-weight:bold; text-decoration:underline; margin-bottom:8pt;">FACULTY / SUPERVISORS:</div>
    <div style="font-size:12pt; font-weight:bold; line-height:1.6;">
      MAM KOMAL NAZIR<br/>
      SIR SALMAN
    </div>
  </div>

  <div style="text-align:center; margin-top:34pt; font-size:11.5pt; font-weight:bold; line-height:1.55;">
    A project report submitted in partial fulfillment of the requirements for the award of the<br/>
    degree of Bachelor of Software Engineering<br/>
    <span style="font-size:12pt;">DATA STRUCTURE &amp; ALGORITHM (SEMESTER 3)</span>
  </div>
</div>

<!-- ==================== DECLARATION ==================== -->
<div class="page-break"></div>
<div class="center bold" style="line-height:1.45; margin-bottom:16pt;">
  DEPARTMENT OF SOFTWARE ENGINEERING<br/>
  FACULTY OF INFORMATION TECHNOLOGY<br/>
  SALIM HABIB UNIVERSITY, KARACHI<br/>
  17-December-2026
</div>
<h1 class="front-title">DECLARATION</h1>
<p>
  We hereby declare that this project report is based on our original work except for citations and quotations which have been duly acknowledged. We also declare that it has not been previously and concurrently submitted for any other degree or award at Salim Habib University or other institutions.
</p>

<table class="sig-table">
  <tr>
    <td><strong>Name:</strong> Muhammad Sohaib</td>
    <td><strong>Name:</strong> Syeda Fozia Fawad</td>
    <td><strong>Name:</strong> Mahnoor Khalid</td>
  </tr>
  <tr>
    <td>Reg No.: F25BSE044</td>
    <td>Reg No.: F25BSE019</td>
    <td>Reg No.: F25BSE015</td>
  </tr>
  <tr>
    <td>Date: 17-12-26</td>
    <td>Date: 17-12-26</td>
    <td>Date: 17-12-26</td>
  </tr>
  <tr>
    <td style="height:30pt;">Signature: _______________</td>
    <td style="height:30pt;">Signature: _______________</td>
    <td style="height:30pt;">Signature: _______________</td>
  </tr>
</table>

<div class="page-break"></div>
<div>
  <h1 class="front-title">APPROVAL FOR SUBMISSION</h1>
  <p>
    We certify that this project report entitled <strong>&ldquo;PAKISTAN CLIMATE CHANGE &amp; HEATWAVE RESEARCH OBSERVATORY: A DSA-BASED CLIMATE DATA ANALYSIS AND MACHINE LEARNING FORECASTING SYSTEM&rdquo;</strong> was prepared by <strong>MUHAMMAD SOHAIB, SYEDA FOZIA FAWAD AND MAHNOOR KHALID</strong> has met the required standard for submission in partial fulfillment of the requirements for the award of Bachelor of Software Engineering at Salim Habib University.
  </p>
  <p style="margin-top:16pt;">Approved by,</p>

  <table class="sig-table">
    <tr>
      <td style="width:50%;">
        <strong>Supervisor:</strong> MAM KOMAL NAZIR<br/><br/>
        Date : ______________________<br/><br/>
        Signature : __________________
      </td>
      <td style="width:50%;">
        <strong>Co-Supervisor:</strong> SIR SALMAN<br/><br/>
        Date : ______________________<br/><br/>
        Signature : __________________
      </td>
    </tr>
  </table>

  <p style="margin-top:32pt; font-size:11pt;">
    The copyright of this report belongs to Salim Habib University according to the Intellectual Property Policy of Salim Habib University amended on July 2nd 2021. Due acknowledgement shall always be made of the use of any material contained in, or derived from, this report.
  </p>
  <p class="center" style="font-size:11pt; margin-top:12pt;">&copy; 2026 Salim Habib University. All rights reserved.</p>
</div>

<!-- ==================== ACKNOWLEDGEMENTS ==================== -->
<div class="page-break"></div>
<h1 class="front-title">ACKNOWLEDGEMENTS</h1>
<p>
  We would like to thank everyone who contributed to the successful completion of this project. We express our sincere gratitude to our course instructors, <strong>Mam Komal Nazir</strong> and <strong>Sir Salman</strong>, for their invaluable advice, guidance, and patience throughout the design and implementation of this Data Structures and Algorithms project.
</p>
<p>
  In addition, we would also like to express our gratitude to our loving parents, families, and friends who supported and encouraged us during the research, development, and documentation phases.
</p>
<p class="left" style="margin-top:24pt;">Yours Sincerely,</p>
<p class="left" style="margin-top:14pt; line-height:1.6;">
  Muhammad Sohaib (F25BSE044)<br/>
  Syeda Fozia Fawad (F25BSE019)<br/>
  Mahnoor Khalid (F25BSE015)
</p>

<!-- ==================== ABSTRACT ==================== -->
<div class="page-break"></div>
<h1 class="front-title">ABSTRACT</h1>
<p>
  Analyzing long-term climate change and forecasting future heatwave hazards across Pakistan requires processing decades of noisy, incomplete meteorological records. Raw daily observations from Pakistan Meteorological Department (PMD) weather stations span over 3.5 million spreadsheet cells containing invalid sentinel symbols, corrupted calendar dates, and incomplete station histories. This project solves these challenges through a structured Data Structures and Algorithms (DSA) pipeline combined with Machine Learning forecasting and an interactive Next.js web observatory.
</p>
<p>
  The system organizes 21,184 daily records across ${m.stationCount} verified weather stations and the National Average (${m.totalLocations} selectable locations) into 2D NumPy matrices, filters 22 unreliable stations in O(1) time using a Hash Set, aligns five regional Excel sheets via k-way merge joins, detects sensor spikes using monthly Z-score filtering (|Z| &gt; 3.8), and fills short gaps with bounded two-pointer interpolation. Chronological sorting with Timsort enables O(log N) date slicing against the 1961&ndash;1990 baseline (${m.baselineMax} &deg;C), while a 10-year sliding window and comparator sorting quantify decadal warming (+${m.natMetrics.maxTrendPerDecade} &deg;C/decade) and top temperature jumps. Differenced LightGBM, XGBoost, and Random Forest models evaluated with 5-Fold TimeSeriesSplit cross-validation and 200 Monte Carlo runs project temperatures through 2037, stored inside a depth-4 JSON tree for sub-millisecond O(1) browser lookup.
</p>
<p class="left italic" style="margin-top:12pt;">
  <strong>Keywords &ndash;</strong> Climate data analysis, Pakistan heatwaves, Hash Map, Hash Set, Sliding Window, Timsort, Quickselect, Decision Trees, LightGBM, XGBoost, Next.js
</p>

<!-- ==================== TABLE OF CONTENTS ==================== -->
<div class="page-break"></div>
<h1 class="front-title">TABLE OF CONTENTS</h1>
<div class="toc-line major"><span>DECLARATION</span><span class="toc-dots"></span><span>2</span></div>
<div class="toc-line major"><span>APPROVAL FOR SUBMISSION</span><span class="toc-dots"></span><span>3</span></div>
<div class="toc-line major"><span>ACKNOWLEDGEMENTS</span><span class="toc-dots"></span><span>4</span></div>
<div class="toc-line major"><span>ABSTRACT</span><span class="toc-dots"></span><span>5</span></div>
<div class="toc-line major"><span>TABLE OF CONTENTS</span><span class="toc-dots"></span><span>6</span></div>
<div class="toc-line major"><span>LIST OF TABLES</span><span class="toc-dots"></span><span>8</span></div>
<div class="toc-line major"><span>LIST OF FIGURES</span><span class="toc-dots"></span><span>8</span></div>
<div class="toc-line major"><span>LIST OF SYMBOLS / ABBREVIATIONS</span><span class="toc-dots"></span><span>9</span></div>
<div class="toc-line major"><span>LIST OF APPENDICES</span><span class="toc-dots"></span><span>9</span></div>

<div class="bold" style="margin:12pt 0 4pt 0;">CHAPTER</div>
<div class="toc-line major"><span>1. &nbsp;&nbsp; INTRODUCTION</span><span class="toc-dots"></span><span>10</span></div>
<div class="toc-line sub"><span>1.1 &nbsp; Background</span><span class="toc-dots"></span><span>10</span></div>
<div class="toc-line sub"><span>1.2 &nbsp; Problem Statements</span><span class="toc-dots"></span><span>10</span></div>
<div class="toc-line sub"><span>1.3 &nbsp; Aims and Objectives</span><span class="toc-dots"></span><span>11</span></div>
<div class="toc-line sub"><span>1.4 &nbsp; Scope of Project</span><span class="toc-dots"></span><span>11</span></div>

<div class="toc-line major"><span>2. &nbsp;&nbsp; LITERATURE REVIEW</span><span class="toc-dots"></span><span>12</span></div>
<div class="toc-line sub"><span>2.1 &nbsp; Climate Data Analytics and Time-Series Systems</span><span class="toc-dots"></span><span>12</span></div>
<div class="toc-line sub"><span>2.2 &nbsp; Data Structures for Meteorological Processing</span><span class="toc-dots"></span><span>12</span></div>
<div class="toc-line sub"><span>2.3 &nbsp; Sorting and Selection Algorithms in Data Pipelines</span><span class="toc-dots"></span><span>13</span></div>
<div class="toc-line sub"><span>2.4 &nbsp; Machine Learning Tree Ensembles for Climate Forecasting</span><span class="toc-dots"></span><span>13</span></div>
<div class="toc-line sub"><span>2.5 &nbsp; Summary of the Review</span><span class="toc-dots"></span><span>13</span></div>

<div class="toc-line major"><span>3. &nbsp;&nbsp; PROJECT METHODOLOGY</span><span class="toc-dots"></span><span>14</span></div>
<div class="toc-line sub"><span>3.1 &nbsp; Development Approach</span><span class="toc-dots"></span><span>14</span></div>
<div class="toc-line sub"><span>3.2 &nbsp; Tools and Technologies</span><span class="toc-dots"></span><span>14</span></div>
<div class="toc-line sub"><span>3.3 &nbsp; Dataset Acquisition and Climate Modelling</span><span class="toc-dots"></span><span>14</span></div>
<div class="toc-line sub"><span>3.4 &nbsp; System Architecture</span><span class="toc-dots"></span><span>15</span></div>
<div class="toc-line sub"><span>3.5 &nbsp; Testing and Validation Method</span><span class="toc-dots"></span><span>15</span></div>

<div class="toc-line major"><span>4. &nbsp;&nbsp; SOFTWARE REQUIREMENT SPECIFICATIONS</span><span class="toc-dots"></span><span>16</span></div>
<div class="toc-line sub"><span>4.1 &nbsp; Overall Description</span><span class="toc-dots"></span><span>16</span></div>
<div class="toc-line sub"><span>4.2 &nbsp; Functional Requirements</span><span class="toc-dots"></span><span>16</span></div>
<div class="toc-line sub"><span>4.3 &nbsp; Non-Functional Requirements</span><span class="toc-dots"></span><span>17</span></div>
<div class="toc-line sub"><span>4.4 &nbsp; External Interface Requirements</span><span class="toc-dots"></span><span>17</span></div>
<div class="toc-line sub"><span>4.5 &nbsp; Use Cases</span><span class="toc-dots"></span><span>17</span></div>

<div class="toc-line major"><span>5. &nbsp;&nbsp; SOFTWARE DESIGN SPECIFICATION</span><span class="toc-dots"></span><span>19</span></div>
<div class="toc-line sub"><span>5.1 &nbsp; Architectural Design</span><span class="toc-dots"></span><span>19</span></div>
<div class="toc-line sub"><span>5.2 &nbsp; Module and Component Design</span><span class="toc-dots"></span><span>19</span></div>
<div class="toc-line sub"><span>5.3 &nbsp; Data Structures and Algorithms</span><span class="toc-dots"></span><span>20</span></div>
<div class="toc-line sub"><span>5.4 &nbsp; Machine Learning Forecasting Design</span><span class="toc-dots"></span><span>22</span></div>
<div class="toc-line sub"><span>5.5 &nbsp; Data Design and User Interface Design</span><span class="toc-dots"></span><span>22</span></div>

<div class="toc-line major"><span>6. &nbsp;&nbsp; DISCUSSION AND CONCLUSION</span><span class="toc-dots"></span><span>24</span></div>
<div class="toc-line sub"><span>6.1 &nbsp; Testing and Results</span><span class="toc-dots"></span><span>24</span></div>
<div class="toc-line sub"><span>6.2 &nbsp; Discussion</span><span class="toc-dots"></span><span>26</span></div>
<div class="toc-line sub"><span>6.3 &nbsp; Limitations and Future Work</span><span class="toc-dots"></span><span>27</span></div>
<div class="toc-line sub"><span>6.4 &nbsp; Conclusion</span><span class="toc-dots"></span><span>27</span></div>

<div class="toc-line major"><span>7. &nbsp;&nbsp; REFERENCES</span><span class="toc-dots"></span><span>28</span></div>
<div class="toc-line major"><span>APPENDICES (A, B, C)</span><span class="toc-dots"></span><span>29</span></div>

<!-- ==================== LIST OF TABLES & LIST OF FIGURES ==================== -->
<div class="page-break"></div>
<h1 class="front-title">LIST OF TABLES</h1>
<div class="toc-line"><span>Table 2.1: Comparison of Core Data Structures Used</span><span class="toc-dots"></span><span>12</span></div>
<div class="toc-line"><span>Table 2.2: Comparison of Sorting and Selection Algorithms</span><span class="toc-dots"></span><span>13</span></div>
<div class="toc-line"><span>Table 3.1: Tools and Technologies Used</span><span class="toc-dots"></span><span>14</span></div>
<div class="toc-line"><span>Table 4.1: Functional Requirements</span><span class="toc-dots"></span><span>16</span></div>
<div class="toc-line"><span>Table 4.2: Non-Functional Requirements</span><span class="toc-dots"></span><span>17</span></div>
<div class="toc-line"><span>Table 4.3: Description of the Main Use Cases</span><span class="toc-dots"></span><span>18</span></div>
<div class="toc-line"><span>Table 5.1: System Modules and Their Responsibilities</span><span class="toc-dots"></span><span>19</span></div>
<div class="toc-line"><span>Table 5.2: Data Structures Used and Their Purpose</span><span class="toc-dots"></span><span>20</span></div>
<div class="toc-line"><span>Table 5.3: Time and Space Complexity of the Main Operations</span><span class="toc-dots"></span><span>22</span></div>
<div class="toc-line"><span>Table 6.1: Verification Test Cases and Observed Results</span><span class="toc-dots"></span><span>24</span></div>
<div class="toc-line"><span>Table 6.2: National Decadal Climate Averages &amp; 2037 Forecast Summary</span><span class="toc-dots"></span><span>24</span></div>
<div class="toc-line"><span>Table A.1: Verified Weather Stations Grouped by Climate Zone</span><span class="toc-dots"></span><span>29</span></div>
<div class="toc-line"><span>Table A.2: Regional Warming Rates, Winning Models &amp; 2037 Projections</span><span class="toc-dots"></span><span>29</span></div>

<h1 class="front-title" style="margin-top:26pt;">LIST OF FIGURES</h1>
<div class="toc-line"><span>Figure 3.1: Three-Layer System Architecture of the Climate Observatory</span><span class="toc-dots"></span><span>15</span></div>
<div class="toc-line"><span>Figure 4.1: Use Case Diagram of the Climate Observatory System</span><span class="toc-dots"></span><span>18</span></div>
<div class="toc-line"><span>Figure 5.1: Flowchart of Data Cleaning and ML Forecasting Pipeline</span><span class="toc-dots"></span><span>19</span></div>
<div class="toc-line"><span>Figure 5.2: Five-Stage Pipeline DAG and Frontend DSA Operations</span><span class="toc-dots"></span><span>21</span></div>
<div class="toc-line"><span>Figure 6.1: National Climate Forecasts &amp; 95% Monte Carlo Confidence Bounds</span><span class="toc-dots"></span><span>25</span></div>
<div class="toc-line"><span>Figure 6.2: Monthly Forecast vs Actual Evaluation for Islamabad</span><span class="toc-dots"></span><span>26</span></div>
<div class="toc-line"><span>Figure 6.3: Decadal Warming Progression and Winning ML Models</span><span class="toc-dots"></span><span>26</span></div>
<div class="toc-line"><span>Figure C.1: Pakistan Spatial Climate Observation Network Map Preview</span><span class="toc-dots"></span><span>31</span></div>
<div class="toc-line"><span>Figure C.2: PMD Meteorological Observatory Station Telemetry Visual</span><span class="toc-dots"></span><span>32</span></div>
<div class="toc-line"><span>Figure C.3: Northern Glacial Basins &amp; Regional Climate Landscape</span><span class="toc-dots"></span><span>33</span></div>

<!-- ==================== SYMBOLS & APPENDICES LIST ==================== -->
<div class="page-break"></div>
<h1 class="front-title">LIST OF SYMBOLS / ABBREVIATIONS</h1>
<div class="sym-row"><span class="sym-k">N</span><span>Total number of daily observation rows (21,184 days)</span></div>
<div class="sym-row"><span class="sym-k">Y</span><span>Number of annual aggregate years (56 historical, 20 forecast)</span></div>
<div class="sym-row"><span class="sym-k">S</span><span>Number of Monte Carlo simulation paths per forecast year (200)</span></div>
<div class="sym-row"><span class="sym-k">k</span><span>Number of historical lag years (k = 3) or Top-K temperature jumps</span></div>
<div class="sym-row"><span class="sym-k">&Delta;T</span><span>Year-to-year temperature difference, T(t) &minus; T(t &minus; 1) in &deg;C</span></div>
<div class="sym-row"><span class="sym-k">Z</span><span>Standardized monthly Z-score used for outlier filtering</span></div>
<div class="sym-row"><span class="sym-k">O(&middot;)</span><span>Asymptotic upper bound on running time or memory space</span></div>

<div style="height:12pt;"></div>
<div class="sym-row"><span class="sym-k">AOD</span><span>Aerosol Optical Depth (volcanic forcing indicator)</span></div>
<div class="sym-row"><span class="sym-k">CI</span><span>Confidence Interval (5th to 95th percentile range)</span></div>
<div class="sym-row"><span class="sym-k">CSV / JSON</span><span>Comma-Separated Values / JavaScript Object Notation</span></div>
<div class="sym-row"><span class="sym-k">CV</span><span>Cross-Validation (5-Fold TimeSeriesSplit)</span></div>
<div class="sym-row"><span class="sym-k">DAG</span><span>Directed Acyclic Graph</span></div>
<div class="sym-row"><span class="sym-k">DSA</span><span>Data Structures and Algorithms</span></div>
<div class="sym-row"><span class="sym-k">GIS</span><span>Geographic Information System</span></div>
<div class="sym-row"><span class="sym-k">LGB / XGB / RF</span><span>LightGBM / XGBoost / Random Forest Regressors</span></div>
<div class="sym-row"><span class="sym-k">MAE / RMSE</span><span>Mean Absolute Error / Root Mean Squared Error</span></div>
<div class="sym-row"><span class="sym-k">ONI</span><span>Oceanic Ni&ntilde;o Index (El Ni&ntilde;o / Southern Oscillation proxy)</span></div>
<div class="sym-row"><span class="sym-k">PMD</span><span>Pakistan Meteorological Department</span></div>
<div class="sym-row"><span class="sym-k">RBF</span><span>Radial Basis Function (Thin-Plate Spline interpolation)</span></div>
<div class="sym-row"><span class="sym-k">SHU</span><span>Salim Habib University</span></div>
<div class="sym-row"><span class="sym-k">SRS / SDS</span><span>Software Requirement / Design Specification</span></div>

<h1 class="front-title" style="margin-top:26pt;">LIST OF APPENDICES</h1>
<div class="toc-line"><span>APPENDIX A: Verified Weather Station Network and Regional Metrics</span><span class="toc-dots"></span><span>29</span></div>
<div class="toc-line"><span>APPENDIX B: Data Format and How to Run the Project</span><span class="toc-dots"></span><span>30</span></div>
<div class="toc-line"><span>APPENDIX C: Project Visuals and Observatory Previews</span><span class="toc-dots"></span><span>31</span></div>

<!-- ==================== CHAPTER 1: INTRODUCTION ==================== -->
<div class="page-break"></div>
<div class="chapter-hdr">
  <span class="ch-num">CHAPTER 1</span>
  <span class="ch-name">INTRODUCTION</span>
</div>

<h2 class="sec-hdr">1.1 Background</h2>
<p>
  Pakistan is one of the regions most exposed to climate variability and extreme heatwaves. Spanning from the high glacial valleys of Gilgit, Skardu, and Gupis in the north to the arid plains of Jacobabad, Padidan, and Nawabshah in the south, the country exhibits sharp geographic temperature contrasts. Understanding how temperatures have evolved over the past five decades requires analyzing long-term daily weather station observations rather than isolated seasonal reports.
</p>
<p>
  Raw meteorological archives compiled from Pakistan Meteorological Department (PMD) observatories contain millions of daily measurements. However, raw spreadsheets cannot be queried reliably or rendered smoothly inside a web browser without structured engineering. Data Structures and Algorithms (DSA) provide the exact tools required to clean corrupted sensor logs, align multi-decade timelines, smooth volatile swings, rank sudden heat jumps, and support Machine Learning (ML) forecasting.
</p>
<p>
  This project, the Pakistan Climate Change &amp; Heatwave Research Observatory, integrates DSA cleaning and lookup structures with ensemble ML models to process ${m.histCount} complete years of daily data (1961&ndash;2017) across ${m.stationCount} verified stations and the National Average, project warming trends through 2037, and publish all insights on an interactive Next.js web platform.
</p>

<h2 class="sec-hdr">1.2 Problem Statements</h2>
<p>Researchers and citizens attempting to analyze Pakistan&rsquo;s climate dataset face four practical and computational problems:</p>
<p>
  First, raw weather spreadsheets contain severe errors and missing entries. The 22.08 MB source Excel workbook (5 regional sheets) includes text placeholders (<code>***</code>, <code>----</code>), numeric error codes (<code>-999</code>, <code>9999</code>), invalid calendar dates (such as February 30), and 22 stations with incomplete coverage. Analyzing uncleaned data produces false temperature drops.
</p>
<p>
  Second, the cleaned daily dataset spans 21,184 rows by 167 columns (over 3.5 million cells). Scanning and comparing stations manually or via naive nested loops is slow, and loading raw daily files directly into a browser would freeze the user interface.
</p>
<p>
  Third, day-to-day weather noise obscures long-term warming rates and extreme shifts. Standardized baseline slicing (1961&ndash;1990), sliding-window smoothing, and ranking algorithms are required to compute temperature anomalies accurately, as defined in Equation (1.1):
</p>
<div class="eq-row">
  <span class="eq-spacer"></span>
  <span class="eq-formula">A(y) = T_max(y) &minus; T_baseline(1961&ndash;1990)</span>
  <span class="eq-num">(1.1)</span>
</div>
<p>
  where <em>A(y)</em> is the temperature anomaly in &deg;C for year <em>y</em>, <em>T_max(y)</em> is the annual mean daily maximum temperature, and <em>T_baseline</em> is the 30-year national reference mean (${m.baselineMax} &deg;C).
</p>
<p>
  Fourth, standard decision tree models cannot naturally extrapolate above historical maximum temperatures when trained on raw temperature values directly. A differenced prediction formulation (&Delta;T) with uncertainty bounds is required to generate realistic 20-year forecasts (2018&ndash;2037).
</p>

<h2 class="sec-hdr">1.3 Aims and Objectives</h2>
<p>The aim of this project is to build a DSA-driven climate analysis and forecasting observatory. The objectives are:</p>
<ul>
  <li>To ingest and clean five regional Excel sheets by filtering 22 weak stations in O(1) time via a Hash Set, removing monthly Z-score outliers (|Z| &gt; 3.8), and applying bounded 14-day two-pointer interpolation.</li>
  <li>To aggregate 21,184 daily rows into compact 58-year annual matrices for Mean Max, Peak Extreme, Summer Mean (May&ndash;July), Mean Min, and Precipitation.</li>
  <li>To quantify 1961&ndash;1990 baseline anomalies, 10-year sliding window rolling curves, and linear decadal warming rates.</li>
  <li>To apply Timsort chronological ordering, tree feature split sorting, comparator Top-3 jump ranking, and Introselect/Quickselect 95% confidence percentiles.</li>
  <li>To train LightGBM, XGBoost, and Random Forest models on differenced targets (&Delta;T) using 5-Fold TimeSeriesSplit CV and 200 Monte Carlo runs through 2037.</li>
  <li>To serve all processed outputs via a depth-4 JSON tree enabling sub-millisecond O(1) city switching in a Next.js web dashboard.</li>
</ul>

<h2 class="sec-hdr">1.4 Scope of Project</h2>
<p>
  The system covers ${m.stationCount} verified meteorological stations across Pakistan plus the National Average (${m.totalLocations} total selectable locations) grouped across five climate zones. Historical observations span 1961&ndash;2017 (${m.histCount} complete years) and ML projections span 2018&ndash;2037 (20 years). The project operates as an offline Python analytical pipeline paired with a Next.js web dashboard; it does not connect to live satellite feeds or hourly real-time sensors.
</p>

<!-- ==================== CHAPTER 2: LITERATURE REVIEW ==================== -->
<div class="page-break"></div>
<div class="chapter-hdr">
  <span class="ch-num">CHAPTER 2</span>
  <span class="ch-name">LITERATURE REVIEW</span>
</div>

<h2 class="sec-hdr">2.1 Climate Data Analytics and Time-Series Systems</h2>
<p>
  International meteorological agencies follow World Meteorological Organization (WMO) standards by benchmarking modern temperatures against a fixed 30-year climatological normal such as 1961&ndash;1990 [9]. Expressing anomalies relative to a local baseline allows stations at high mountain altitudes (such as Skardu and Gupis) to be compared fairly with arid lowland stations (such as Jacobabad and Padidan). Preserving data integrity during gap filling is equally critical: limiting interpolation to short local spans avoids bleeding winter temperatures into summer months [10].
</p>

<h2 class="sec-hdr">2.2 Data Structures for Meteorological Processing</h2>
<p>
  Selecting the right data structure determines both offline processing speed and live browser responsiveness [1], [2]. Contiguous 2D NumPy arrays store daily and annual matrices compactly for vectorized O(N) math [11]. Hash Sets allow O(1) exclusion of noisy stations, while Hash Maps enable O(1) city switching on the web dashboard. Sorted DatetimeIndex structures support O(log N) binary-search slicing for baseline periods, and fixed-size Sliding Windows calculate moving averages and 3-year lagged ML features in linear time. Table 2.1 compares these structures.
</p>

<div class="table-caption">Table 2.1: Comparison of Core Data Structures Used</div>
<table class="academic">
  <thead>
    <tr>
      <th>Data Structure</th>
      <th>Lookup / Access</th>
      <th>Space</th>
      <th>Role in Project</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>2D Matrix (NumPy / CSV)</td>
      <td>O(1) index access</td>
      <td>O(N &times; C)</td>
      <td>Stores 21,184 daily rows &times; 167 cols and 58 annual rows</td>
    </tr>
    <tr>
      <td>Hash Map (Dict / JSON)</td>
      <td>O(1) expected</td>
      <td>O(L)</td>
      <td>Instant city switching, GPS coordinates, and zone colors</td>
    </tr>
    <tr>
      <td>Hash Set</td>
      <td>O(1) expected</td>
      <td>O(22)</td>
      <td>Excludes 22 unreliable stations (REMOVED_STATIONS)</td>
    </tr>
    <tr>
      <td>Sliding Window Buffer</td>
      <td>O(N) full scan</td>
      <td>O(W)</td>
      <td>Computes 10-year rolling trend and 3-year ML lags</td>
    </tr>
    <tr>
      <td>Sorted DatetimeIndex</td>
      <td>O(log N) range slice</td>
      <td>O(N)</td>
      <td>Isolates 1961&ndash;1990 baseline and aligns time interpolation</td>
    </tr>
  </tbody>
</table>

<h2 class="sec-hdr">2.3 Sorting and Selection Algorithms in Data Pipelines</h2>
<p>
  Sorting and selection algorithms power data ordering, machine learning split search, UI ranking, and statistical bounds [3]. Pandas uses Timsort (a hybrid Merge Sort and Insertion Sort) to sort dates in O(N log N) worst-case time [8]. Within gradient-boosted trees, XGBoost sorts feature blocks [4] and LightGBM bins features into histograms [5] to discover optimal temperature split points rapidly. On the dashboard, a custom comparator sort orders annual temperature jumps in O(Y log Y) time, while NumPy&rsquo;s Introselect (Quickselect variant) extracts 5th and 95th percentile confidence bounds from 200 simulations in O(S) average time [7]. Table 2.2 summarizes these algorithms.
</p>

<div class="table-caption">Table 2.2: Comparison of Sorting and Selection Algorithms</div>
<table class="academic">
  <thead>
    <tr>
      <th>Algorithm</th>
      <th>Time Complexity</th>
      <th>Purpose</th>
      <th>Location in System</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Timsort</td>
      <td>O(N log N)</td>
      <td>Chronological ordering of daily dates</td>
      <td>generate_corrected_climate_dataset.py</td>
    </tr>
    <tr>
      <td>Feature Presort / Histogram</td>
      <td>O(N log N) / O(N)</td>
      <td>Finding optimal tree split thresholds</td>
      <td>XGBoost &amp; LightGBM in ml_analysis.py</td>
    </tr>
    <tr>
      <td>Comparator Sort (Top-K)</td>
      <td>O(Y log Y)</td>
      <td>Ranking Top-3 sharpest annual temp shifts</td>
      <td>app/dashboard/page.tsx</td>
    </tr>
    <tr>
      <td>Introselect / Quickselect</td>
      <td>O(S) average</td>
      <td>Extracting 5th &amp; 95th percentile bounds</td>
      <td>np.percentile over 200 Monte Carlo runs</td>
    </tr>
  </tbody>
</table>

<h2 class="sec-hdr">2.4 Machine Learning Tree Ensembles for Climate Forecasting</h2>
<p>
  Tree ensembles&mdash;Random Forest [6], XGBoost [4], and LightGBM [5]&mdash;excel at capturing non-linear relationships between lagged temperatures, precipitation, CO<sub>2</sub> concentration, volcanic aerosols, and El Ni&ntilde;o cycles. Because standard trees cannot output values higher than training labels when predicting raw temperatures, this project predicts first-differenced annual changes (&Delta;T = T(t) &minus; T(t&minus;1)) and reconstructs absolute temperatures autoregressively. Strict 5-Fold TimeSeriesSplit cross-validation prevents future data leakage, and 200 Monte Carlo simulations provide 95% confidence bands.
</p>

<h2 class="sec-hdr">2.5 Summary of the Review</h2>
<p>
  Existing meteorological practices and algorithmic literature demonstrate that combining strict quality control with tailored data structures (Hash Maps, Hash Sets, Sliding Windows, Sorted Indexes) and sorting/selection algorithms (Timsort, Quickselect, Tree Split Sorting) yields both scientific accuracy and sub-millisecond interactive performance.
</p>

<!-- ==================== CHAPTER 3: PROJECT METHODOLOGY ==================== -->
<div class="page-break"></div>
<div class="chapter-hdr">
  <span class="ch-num">CHAPTER 3</span>
  <span class="ch-name">PROJECT METHODOLOGY</span>
</div>

<h2 class="sec-hdr">3.1 Development Approach</h2>
<p>
  The project was developed incrementally in five decoupled pipeline stages orchestrated by <code>train.py</code>. First, the Excel ingestion and cleaning engine was built and validated against physical meteorology limits. Second, the tabular lag and spatial grid module was written. Third, the multi-model ML training and Monte Carlo engine was implemented and evaluated per station. Fourth, historical records and forecasts were serialized into JSON. Finally, the Next.js interactive web observatory was built on top of the JSON output.
</p>

<h2 class="sec-hdr">3.2 Tools and Technologies</h2>
<p>Table 3.1 lists the programming languages, libraries, and platforms used to construct the observatory.</p>

<div class="table-caption">Table 3.1: Tools and Technologies Used</div>
<table class="academic">
  <thead>
    <tr>
      <th style="width:32%;">Component</th>
      <th>Technology / Library Used</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>Pipeline Language</td><td>Python 3.11+ (offline ETL cleaning, feature engineering, ML training)</td></tr>
    <tr><td>Data &amp; Numerical Math</td><td>Pandas, NumPy, SciPy (linregress, Thin-Plate Spline RBFInterpolator)</td></tr>
    <tr><td>Machine Learning</td><td>Scikit-Learn (RandomForestRegressor, TimeSeriesSplit), XGBoost, LightGBM</td></tr>
    <tr><td>Static Result Plots</td><td>Matplotlib (generates ml_forecast_evaluation.png &amp; ml_forecast_Islamabad.png)</td></tr>
    <tr><td>Web Frontend</td><td>Next.js (App Router), React, TypeScript, Tailwind CSS</td></tr>
    <tr><td>Charts &amp; Spatial GIS</td><td>Recharts (Line, Bar, Composed Charts) &amp; MapTiler SDK</td></tr>
    <tr><td>Data Storage</td><td>Excel (22.08 MB), CSVs (13.62 MB / 0.14 MB), JSON (1.83 MB)</td></tr>
  </tbody>
</table>

<h2 class="sec-hdr">3.3 Dataset Acquisition and Climate Modelling</h2>
<p>
  The source workbook (<code>journal.pone.0271626.s001.xlsx</code>) stores daily temperature and precipitation logs across five regional sheets covering 55 initial stations. Stations with &gt;15% missing data or lacking 1961&ndash;1990 baseline coverage (22 entries in <code>REMOVED_STATIONS</code>) were excluded, preserving ${m.stationCount} verified stations. Five annual metrics were aggregated per station: Annual Mean Max Temp, Peak Extreme Max Temp, Summer Mean Max Temp (May&ndash;July), Annual Mean Min Temp, and Annual Total Precipitation, alongside National Averages. In addition, <code>data_prep.py</code> supports mapping station readings onto a 27 &times; 34 spatial mesh grid (24.0&deg;&ndash;37.0&deg; N, 60.5&deg;&ndash;77.0&deg; E) using Thin-Plate Spline RBF interpolation.
</p>

<h2 class="sec-hdr">3.4 System Architecture</h2>
<p>
  The system follows a clean three-layer architecture&mdash;Presentation Layer, DSA &amp; ML Processing Layer, and Data Storage Layer&mdash;as illustrated in Figure 3.1.
</p>
<div class="figure-block">
  ${svgSystemArchitecture()}
  <div class="figure-caption">Figure 3.1: Three-Layer System Architecture of the Climate Observatory</div>
</div>

<h2 class="sec-hdr">3.5 Testing and Validation Method</h2>
<p>
  Validation was conducted across three levels: (1) automated physical sanity checks verifying Peak &ge; Summer &ge; Annual Mean and realistic decadal slopes across benchmark cities; (2) strict out-of-sample 5-Fold TimeSeriesSplit cross-validation measuring CV RMSE and CV MAE for each station and target variable; and (3) frontend verification confirming O(1) city switching, 10-year rolling curves, and Top-3 jump markers against live <code>climate.json</code> payloads.
</p>

<!-- ==================== CHAPTER 4: SRS ==================== -->
<div class="page-break"></div>
<div class="chapter-hdr">
  <span class="ch-num">CHAPTER 4</span>
  <span class="ch-name">SOFTWARE REQUIREMENT SPECIFICATIONS</span>
</div>

<h2 class="sec-hdr">4.1 Overall Description</h2>
<p>
  The observatory comprises an offline Python ETL/ML pipeline and an online Next.js web application. Two user groups interact with the platform: (1) Students, Researchers, and Visitors, who inspect interactive maps, historical trends, anomalies, and 2037 predictions in a browser; and (2) the System Maintainer, who executes <code>train.py</code> to regenerate datasets and retrain models. Because processed records are exported into a compact 1.83 MB JSON file, the web app requires no external database server.
</p>

<h2 class="sec-hdr">4.2 Functional Requirements</h2>
<p>Table 4.1 defines the functional requirements of the system.</p>

<div class="table-caption">Table 4.1: Functional Requirements</div>
<table class="academic">
  <thead>
    <tr>
      <th style="width:12%;">ID</th>
      <th>Requirement</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>FR-01</td><td>Ingest daily MaxTemp, MinTemp, and Precipitation records from all 5 regional Excel sheets.</td></tr>
    <tr><td>FR-02</td><td>Replace sentinel codes (&ldquo;***&rdquo;, &ldquo;----&rdquo;, -999, 9999) with NaN and remove invalid calendar dates.</td></tr>
    <tr><td>FR-03</td><td>Exclude 22 incomplete stations listed in the REMOVED_STATIONS Hash Set in O(1) time.</td></tr>
    <tr><td>FR-04</td><td>Remove physical outliers and calendar-month Z-score anomalies exceeding |Z| &gt; 3.8.</td></tr>
    <tr><td>FR-05</td><td>Apply time-based interpolation limited to 14 days max and drop incomplete final years.</td></tr>
    <tr><td>FR-06</td><td>Aggregate Annual Mean Max, Peak Extreme, Summer Mean, Mean Min, and National Averages.</td></tr>
    <tr><td>FR-07</td><td>Compute annual temperature anomalies relative to the 1961&ndash;1990 climatological baseline.</td></tr>
    <tr><td>FR-08</td><td>Train LightGBM, XGBoost, and Random Forest models on differenced &Delta;T via 5-Fold TimeSeriesSplit.</td></tr>
    <tr><td>FR-09</td><td>Select the lowest-RMSE model per station/metric and run 200 Monte Carlo paths (2018&ndash;2037).</td></tr>
    <tr><td>FR-10</td><td>Export historical series, forecasts, 95% confidence bounds, and CV metrics to climate.json.</td></tr>
    <tr><td>FR-11</td><td>Render an interactive MapTiler GIS map of Pakistan displaying all 34 verified station markers.</td></tr>
    <tr><td>FR-12</td><td>Allow switching between any station or National Average via map click or dropdown in O(1) time.</td></tr>
    <tr><td>FR-13</td><td>Provide 3 chart tabs (Historical Trends, Anomalies, ML Forecast) with series visibility toggles.</td></tr>
    <tr><td>FR-14</td><td>Display Top-3 sudden shifts, All-Time Records, +1.5 &deg;C exceedance year, and CV RMSE/MAE cards.</td></tr>
  </tbody>
</table>

<h2 class="sec-hdr">4.3 Non-Functional Requirements</h2>
<p>Table 4.2 lists the non-functional quality requirements.</p>

<div class="table-caption">Table 4.2: Non-Functional Requirements</div>
<table class="academic">
  <thead>
    <tr>
      <th style="width:13%;">ID</th>
      <th style="width:20%;">Category</th>
      <th>Requirement</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>NFR-01</td><td>Performance</td><td>Switching locations on the dashboard shall resolve in &lt; 1 ms via Hash Map lookup.</td></tr>
    <tr><td>NFR-02</td><td>Usability</td><td>Charts, legends, and microclimate tooltips shall use clear, layman-friendly wording.</td></tr>
    <tr><td>NFR-03</td><td>Accuracy</td><td>Months with &lt;15 days and years with &lt;10 months shall be excluded to prevent false trends.</td></tr>
    <tr><td>NFR-04</td><td>Reliability</td><td>Dashboard shall fall back to /api/climate and offer a retry button if static fetch fails.</td></tr>
    <tr><td>NFR-05</td><td>Maintainability</td><td>Cleaning, tabular prep, ML training, JSON export, and UI shall reside in separate modules.</td></tr>
    <tr><td>NFR-06</td><td>Scalability</td><td>O(N) cleaning passes and O(1) Hash Map lookups shall support additional stations seamlessly.</td></tr>
    <tr><td>NFR-07</td><td>Reproducibility</td><td>Fixed random seeds (random_state=42) and train.py shall guarantee repeatable outputs.</td></tr>
  </tbody>
</table>

<h2 class="sec-hdr">4.4 External Interface Requirements</h2>
<p>
  The web UI uses Next.js, Tailwind CSS, MapTiler SDK, and Recharts across four routes (<code>/</code>, <code>/dashboard</code>, <code>/about</code>, <code>/solutions</code>). Interactive controls include the station dropdown, GIS map markers, three analytics tabs, five line-toggle buttons, and light/dark theme switching. Programmatically, <code>GET /api/climate</code> serves <code>public/data/climate.json</code> with cache headers, while Python scripts exchange CSV and JSON artifacts on disk.
</p>

<h2 class="sec-hdr">4.5 Use Cases</h2>
<p>Figure 4.1 shows the actors and primary use cases of the observatory, and Table 4.3 describes each use case.</p>
<div class="figure-block">
  ${svgUseCaseDiagram()}
  <div class="figure-caption">Figure 4.1: Use Case Diagram of the Climate Observatory System</div>
</div>

<div class="table-caption">Table 4.3: Description of the Main Use Cases</div>
<table class="academic">
  <thead>
    <tr>
      <th style="width:12%;">ID</th>
      <th style="width:26%;">Use Case</th>
      <th>Main Flow</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>UC-1</td><td>Select City on Map</td><td>User clicks a station marker or selects from dropdown; dashboard updates via O(1) Hash Map.</td></tr>
    <tr><td>UC-2</td><td>View Historical &amp; Rolling</td><td>User views 1961&ndash;2017 curves and toggles Peak, Summer, Mean Max, Mean Min, and 10-Yr Rolling.</td></tr>
    <tr><td>UC-3</td><td>Inspect Anomalies</td><td>User selects Anomaly tab to inspect red (warming) and blue (cooling) deviations vs 1961&ndash;1990.</td></tr>
    <tr><td>UC-4</td><td>View 2037 ML Forecast</td><td>User opens ML Forecast tab to inspect projected lines, 95% shaded CI bands, and CV RMSE metrics.</td></tr>
    <tr><td>UC-5</td><td>Inspect Top-3 Shifts</td><td>User views highlighted reference dots marking the 3 largest annual temperature jumps.</td></tr>
    <tr><td>UC-6</td><td>Toggle Theme &amp; Records</td><td>User switches light/dark mode and inspects All-Time High/Low and +1.5 &deg;C exceedance year.</td></tr>
    <tr><td>UC-7</td><td>Run Cleaning Pipeline</td><td>Maintainer executes generate_corrected_climate_dataset.py to rebuild clean annual CSVs.</td></tr>
    <tr><td>UC-8</td><td>Train ML &amp; Export JSON</td><td>Maintainer runs train.py to train tree ensembles, run 200 MC simulations, and export climate.json.</td></tr>
  </tbody>
</table>

<!-- ==================== CHAPTER 5: SDS ==================== -->
<div class="page-break"></div>
<div class="chapter-hdr">
  <span class="ch-num">CHAPTER 5</span>
  <span class="ch-name">SOFTWARE DESIGN SPECIFICATION</span>
</div>

<h2 class="sec-hdr">5.1 Architectural Design</h2>
<p>
  The end-to-end execution follows a five-stage Directed Acyclic Graph (DAG) coordinated by <code>train.py</code>. Offline stages clean daily Excel data, build lagged tabular features, cross-validate ML ensembles, and export <code>public/data/climate.json</code>. Online, the Next.js frontend fetches the JSON tree once on load and resolves all user interactions in client memory. Figure 5.1 illustrates the pipeline and validation flow.
</p>
<div class="figure-block">
  ${svgFlowchart()}
  <div class="figure-caption">Figure 5.1: Flowchart of Data Cleaning and ML Forecasting Pipeline</div>
</div>

<h2 class="sec-hdr">5.2 Module and Component Design</h2>
<p>Table 5.1 summarizes the modules across the Python backend and Next.js frontend.</p>

<div class="table-caption">Table 5.1: System Modules and Their Responsibilities</div>
<table class="academic">
  <thead>
    <tr>
      <th style="width:36%;">Module / File</th>
      <th>Responsibility</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>generate_corrected_climate_dataset.py</td><td>Ingests 5 Excel sheets, filters 22 stations, removes Z-score outliers, interpolates &le;14 days, outputs annual CSVs.</td></tr>
    <tr><td>data_prep.py</td><td>Builds 2D tabular ML dataset (lags + CO<sub>2</sub>/AOD/ONI) and 27 &times; 34 RBF spatial grid tensors.</td></tr>
    <tr><td>ml_analysis.py</td><td>Trains LGB/XGB/RF on differenced &Delta;T via 5-Fold TimeSeriesSplit and runs 200 Monte Carlo simulations.</td></tr>
    <tr><td>convert_to_json.py</td><td>Computes 1961&ndash;1990 anomalies, applies 2018 boundary smoothing, and exports public/data/climate.json.</td></tr>
    <tr><td>train.py</td><td>Master DAG script executing Phases 1&ndash;5 sequentially in one command.</td></tr>
    <tr><td>app/dashboard/page.tsx</td><td>Renders Recharts tabs, 10-Yr sliding average, Top-3 jump pins, and dynamic milestone cards.</td></tr>
    <tr><td>components/PakistanMap.tsx</td><td>Renders interactive MapTiler GIS markers color-coded across Pakistan&rsquo;s 5 climate zones.</td></tr>
  </tbody>
</table>

<h2 class="sec-hdr">5.3 Data Structures and Algorithms</h2>
<p>
  Table 5.2 maps each core data structure used across the backend and frontend to its purpose, and Figure 5.2 depicts how data transforms across the five-stage DAG into browser-side DSA operations.
</p>

<div class="table-caption">Table 5.2: Data Structures Used and Their Purpose</div>
<table class="academic">
  <thead>
    <tr>
      <th style="width:26%;">Data Structure</th>
      <th style="width:32%;">Where Used</th>
      <th>Reason</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>2D NumPy Matrix</td><td>Cleaning &amp; ML features</td><td>Contiguous numerical storage for O(N) vectorized math</td></tr>
    <tr><td>Hash Map (Dict / JSON)</td><td>STATION_COORDS, station_data</td><td>O(1) instant city switching and zone lookup</td></tr>
    <tr><td>Hash Set</td><td>REMOVED_STATIONS (22 cities)</td><td>O(1) exclusion of noisy/incomplete stations</td></tr>
    <tr><td>Sliding Window Buffer</td><td>10-Yr rolling &amp; lag_k=3</td><td>Smooths volatility and builds autoregressive history in O(Y)</td></tr>
    <tr><td>Sorted DatetimeIndex</td><td>Daily &amp; baseline series</td><td>Enables O(log N) range slicing and valid time interpolation</td></tr>
    <tr><td>Binary Decision Trees</td><td>LightGBM, XGBoost, RF</td><td>Depth 3&ndash;4 trees predict &Delta;T in O(depth) comparisons</td></tr>
    <tr><td>Depth-4 JSON Tree</td><td>public/data/climate.json</td><td>Compact hierarchical storage (1.83 MB) for browser</td></tr>
  </tbody>
</table>

<div class="figure-block">
  ${svgDagAndDsaDiagram()}
  <div class="figure-caption">Figure 5.2: Five-Stage Pipeline DAG and Frontend DSA Operations</div>
</div>

<p>
  The core cleaning routine merges the five regional Excel sheets by matching <code>Date</code> keys (k-way merge join), excludes unreliable stations via the <code>REMOVED_STATIONS</code> Hash Set, filters monthly Z-score spikes, and interpolates short gaps via a bounded two-pointer scan (limit = 14 days):
</p>
<pre class="code-box">clean_and_aggregate(sheets, REMOVED_STATIONS):
  for each sheet in sheets:
    replace sentinels ("***", "----", -999, 9999) with NaN
    parse valid Date(Year, Month, Day); sort chronologically via Timsort
    for each station not in REMOVED_STATIONS:    // O(1) Hash Set check
      mask physical bounds (MaxTemp in [-30, 56])
      compute monthly Z = |x - mean_month| / std_month; set NaN if Z &gt; 3.8
  df = k_way_merge_join(sheets, key=Date)        // O(N) timeline merge
  interpolate missing daily values via two-pointer window (max_gap = 14 days)
  drop incomplete months (&lt; 15 days) and incomplete final year (&lt; 12 months)
  aggregate Annual Mean Max, Peak Max, Summer Mean (May-Jul), Mean Min</pre>

<p>
  On the dashboard, the 10-year rolling curve uses an O(Y) sliding window, while Top-3 sudden temperature shifts are extracted using a custom comparator sort in O(Y log Y) time:
</p>
<pre class="code-box">rolling_and_top_shifts(historical, window_size = 10):
  for i = 0 to len(historical) - 1:              // O(Y) sliding window
    start = max(0, i - window_size + 1)
    rollingAvg[i] = mean(historical[start .. i].maxTemp)
  shifts = []
  for i = 1 to len(historical) - 1:
    shifts.append({ year: historical[i].year, diff: maxTemp[i] - maxTemp[i-1] })
  sort(shifts, (a, b) =&gt; abs(b.diff) - abs(a.diff))  // O(Y log Y) comparator
  return shifts[0 .. 2]                              // Top 3 sudden shifts</pre>

<p>Table 5.3 summarizes the asymptotic time and space complexity of the main system operations.</p>
<div class="table-caption">Table 5.3: Time and Space Complexity of the Main Operations</div>
<table class="academic">
  <thead>
    <tr>
      <th>Operation</th>
      <th>Structure / Algorithm</th>
      <th>Time</th>
      <th>Space</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>Switch station on map</td><td>Hash Map lookup</td><td>O(1)</td><td>O(L) (35 locations)</td></tr>
    <tr><td>Exclude noisy stations</td><td>Hash Set check</td><td>O(1) per check</td><td>O(22)</td></tr>
    <tr><td>Sort daily observations</td><td>Timsort (DatetimeIndex)</td><td>O(N log N)</td><td>O(N)</td></tr>
    <tr><td>Merge, Z-score &amp; interpolate</td><td>k-way merge + two-pointer</td><td>O(N)</td><td>O(N)</td></tr>
    <tr><td>Baseline range slicing</td><td>Binary-search date index</td><td>O(log N + K)</td><td>O(K)</td></tr>
    <tr><td>10-Yr rolling average</td><td>Sliding window</td><td>O(Y)</td><td>O(Y)</td></tr>
    <tr><td>Rank Top-3 temp jumps</td><td>Comparator sort</td><td>O(Y log Y)</td><td>O(Y)</td></tr>
    <tr><td>95% CI percentile bounds</td><td>Introselect / Quickselect</td><td>O(S) average</td><td>O(S &times; 20)</td></tr>
  </tbody>
</table>

<h2 class="sec-hdr">5.4 Machine Learning Forecasting Design</h2>
<p>
  To prevent tree models from saturating at historical maximums, <code>ml_analysis.py</code> predicts first-order year-to-year temperature differences &Delta;T(t) as in Equation (5.1), using 3-year lags, rolling standard deviations, multi-year climate harmonics (3-, 5-, and 7-year cycles), atmospheric CO<sub>2</sub>, volcanic AOD, and ENSO/ONI forcing:
</p>
<div class="eq-row">
  <span class="eq-spacer"></span>
  <span class="eq-formula">&Delta;T(t) = T(t) &minus; T(t &minus; 1)</span>
  <span class="eq-num">(5.1)</span>
</div>
<p>
  XGBoost, LightGBM, and Random Forest are evaluated alongside a Weighted Ensemble defined in Equation (5.2):
</p>
<div class="eq-row">
  <span class="eq-spacer"></span>
  <span class="eq-formula">&Delta;T_ens = 0.4 &middot; &Delta;T_XGB + 0.4 &middot; &Delta;T_LGB + 0.2 &middot; &Delta;T_RF</span>
  <span class="eq-num">(5.2)</span>
</div>
<p>
  Using 5-Fold TimeSeriesSplit cross-validation, the lowest-RMSE model is selected per station/target, and 200 Monte Carlo rollouts sample empirical residuals to produce 2018&ndash;2037 predictions and 95% confidence bounds.
</p>

<h2 class="sec-hdr">5.5 Data Design and User Interface Design</h2>
<p>
  All historical records, smoothed forecasts, and CV accuracy metrics are exported into <code>public/data/climate.json</code> (1.83 MB) as a depth-4 JSON tree:
</p>
<pre class="code-box">{
  "locations": ["Bunji", "Chilas", "...", "Sialkot", "National"],
  "station_data": {
    "National": {
      "historical": [{ "year": 1961, "maxTemp": 27.99, "anomaly": -0.22 }],
      "forecast":   [{ "year": 2037, "forecastMax": 28.50, "forecastMaxLower": 27.60 }],
      "metrics":    { "maxTrendPerDecade": 0.189, "selectedModelMax": "LGB", "cvRmseMax": 0.686 }
    }
  }
}</pre>
<p>
  The user interface supports clean light and dark observatory themes with a top context bar, station dropdown, interactive MapTiler GIS map of Pakistan, three Recharts analytics tabs, and dynamic milestone cards (All-Time Records, +1.5 &deg;C Exceedance Year, and ML CV Quality Metrics).
</p>

<!-- ==================== CHAPTER 6: DISCUSSION AND CONCLUSION ==================== -->
<div class="page-break"></div>
<div class="chapter-hdr">
  <span class="ch-num">CHAPTER 6</span>
  <span class="ch-name">DISCUSSION AND CONCLUSION</span>
</div>

<h2 class="sec-hdr">6.1 Testing and Results</h2>
<p>
  System verification was executed across data cleaning, historical trends, ML cross-validation, 2037 projections, and web lookup speed. Table 6.1 records the verification test cases, and Table 6.2 summarizes Pakistan&rsquo;s decadal climate progression and 2037 forecasts.
</p>

<div class="table-caption">Table 6.1: Verification Test Cases and Observed Results</div>
<table class="academic">
  <thead>
    <tr>
      <th style="width:9%;">No.</th>
      <th style="width:35%;">Test Case</th>
      <th>Observed Result (Verified from Project Data)</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>T1</td><td>Filter weak stations via Hash Set</td><td>22 stations excluded; ${m.stationCount} stations + National (${m.totalLocations} total) retained; JSON = 1.83 MB</td></tr>
    <tr><td>T2</td><td>Clean daily matrix &amp; annual summary</td><td>21,184 &times; 167 daily CSV condensed into 58 &times; 176 annual CSV (${m.histCount} complete yrs)</td></tr>
    <tr><td>T3</td><td>1961&ndash;1990 baseline &amp; decadal shift</td><td>Baseline Mean Max = ${m.baselineMax} &deg;C; 2000s peaked at ${m.decStats[4].maxTemp} &deg;C (+${m.decStats[4].anomaly} &deg;C anomaly)</td></tr>
    <tr><td>T4</td><td>National historical warming rates</td><td>Max: +${m.natMetrics.maxTrendPerDecade} &deg;C/dec; Peak Extreme: +${m.natMetrics.peakTrendPerDecade} &deg;C/dec; Min: +${m.natMetrics.minTrendPerDecade} &deg;C/dec</td></tr>
    <tr><td>T5</td><td>All-time single-day peak records</td><td>${m.peakList.slice(0, 3).map((p) => `${p.station} (${p.peak} &deg;C, ${p.year})`).join('; ')}</td></tr>
    <tr><td>T6</td><td>ML model competition (34 stations)</td><td>LightGBM won ${m.modelCounts.LGB}, Ensemble won ${m.modelCounts.ENSEMBLE}, Random Forest won ${m.modelCounts.RF}, XGBoost won ${m.modelCounts.XGB}</td></tr>
    <tr><td>T7</td><td>5-Fold TimeSeriesSplit CV error</td><td>National Max RMSE ${m.natMetrics.cvRmseMax} &deg;C (MAE ${m.natMetrics.cvMaeMax} &deg;C); Min RMSE ${m.natMetrics.cvRmseMin} &deg;C</td></tr>
    <tr><td>T8</td><td>2037 National ML forecast &amp; 95% CI</td><td>Mean Max ${m.f2037.forecastMax} &deg;C (${m.f2037.forecastMaxLower}&ndash;${m.f2037.forecastMaxUpper} &deg;C); Peak ${m.f2037.forecastPeak} &deg;C</td></tr>
    <tr><td>T9</td><td>O(1) city switch on web dashboard</td><td>Selecting any station on map or dropdown updates charts in &lt; 1 ms</td></tr>
  </tbody>
</table>

<div class="table-caption">Table 6.2: National Decadal Climate Averages &amp; 2037 Forecast Summary</div>
<table class="academic">
  <thead>
    <tr>
      <th>Period</th>
      <th>Mean Max (&deg;C)</th>
      <th>Mean Min (&deg;C)</th>
      <th>Peak Extreme (&deg;C)</th>
      <th>Anomaly vs 1961&ndash;90</th>
    </tr>
  </thead>
  <tbody>
    ${m.decStats
      .map(
        (d) =>
          `<tr><td>${d.decade} (Historical)</td><td>${d.maxTemp.toFixed(2)}</td><td>${d.minTemp.toFixed(2)}</td><td>${d.peakMax.toFixed(2)}</td><td>${d.anomaly >= 0 ? '+' : ''}${d.anomaly.toFixed(2)} &deg;C</td></tr>`
      )
      .join('')}
    <tr>
      <td><strong>2037 (ML Forecast)</strong></td>
      <td><strong>${m.f2037.forecastMax?.toFixed(2)}</strong></td>
      <td><strong>${m.f2037.forecastMin?.toFixed(2)}</strong></td>
      <td><strong>${m.f2037.forecastPeak?.toFixed(2)}</strong></td>
      <td><strong>95% CI: ${m.f2037.forecastMaxLower}&ndash;${m.f2037.forecastMaxUpper} &deg;C</strong></td>
    </tr>
  </tbody>
</table>

<p>
  Figure 6.1 presents the national multi-panel forecast plot produced by <code>ml_analysis.py</code>, showing historical observations (1961&ndash;2017), differenced ML predictions (2018&ndash;2037), sample Monte Carlo trajectories, and 95% confidence bands. Figure 6.2 shows the monthly actual-vs-predicted verification curve for Islamabad, and Figure 6.3 summarizes decadal warming and winning ML models across the 34 verified stations.
</p>

<div class="figure-block">
  <img class="real-img" src="${imgEval}" alt="Pakistan National Climate Forecasts Evaluation" style="width:430pt;"/>
  <div class="figure-caption">Figure 6.1: National Climate Forecasts &amp; 95% Monte Carlo Confidence Bounds (ml_forecast_evaluation.png)</div>
</div>

<div class="figure-block">
  <img class="real-img" src="${imgIsb}" alt="Islamabad Monthly Forecast Evaluation" style="width:430pt;"/>
  <div class="figure-caption">Figure 6.2: Monthly Forecast vs Actual Evaluation for Islamabad (ml_forecast_Islamabad.png)</div>
</div>

<div class="figure-block">
  ${svgResultsSummaryCharts(m)}
  <div class="figure-caption">Figure 6.3: Decadal Warming Progression (a) and Winning ML Models Across 34 Stations (b)</div>
</div>

<h2 class="sec-hdr">6.2 Discussion</h2>
<p>
  The results reveal a persistent warming trajectory across Pakistan&rsquo;s meteorological network, rising from ${m.decStats[0].maxTemp} &deg;C in the 1960s to ${m.decStats[4].maxTemp} &deg;C in the 2000s and ${m.decStats[5].maxTemp} &deg;C in the 2010s. Arid and high-altitude observatories such as Dalbandin (+0.554 &deg;C/decade), Murree (+0.457 &deg;C/decade), Quetta (+0.396 &deg;C/decade), Karachi (+0.347 &deg;C/decade), and Skardu (+0.309 &deg;C/decade) experience rapid warming, while southern plains stations (Jacobabad and Padidan at 52.5 &deg;C) remain severe heatwave hotspots.
</p>
<p>
  From a Data Structures and Algorithms perspective, enforcing strict quality gates (Hash Set station filtering, monthly Z-score screening, and 14-day bounded interpolation) eliminated false temperature drops observed in uncleaned data. Offloading tree training and 200 Monte Carlo rollouts into Python while delivering a compact 1.83 MB JSON tree allows the Next.js observatory to respond in under one millisecond per city selection.
</p>

<h2 class="sec-hdr">6.3 Limitations and Future Work</h2>
<p>
  First, dropping 22 stations with incomplete historical records preserved baseline quality but reduced spatial coverage in several major cities; integrating post-2017 verified PMD records would restore and extend those series. Second, predictions currently summarize annual and seasonal means; extending the pipeline to predict daily heatwave duration (consecutive days &ge; 45 &deg;C) would support public health planning. Third, connecting a live meteorological API would automate yearly retraining.
</p>

<h2 class="sec-hdr">6.4 Conclusion</h2>
<p>
  The Pakistan Climate Change &amp; Heatwave Research Observatory demonstrates how classical Data Structures and Algorithms&mdash;2D arrays, Hash Maps, Hash Sets, Sliding Windows, Sorted Indexes, Timsort, Comparator Sorting, Quickselect, and Decision Tree Ensembles&mdash;transform over 3.5 million raw weather records into a fast, accurate, and accessible Next.js climate intelligence platform covering 1961 to 2037. All objectives defined in Chapter 1 have been fulfilled and verified.
</p>

<!-- ==================== CHAPTER 7: REFERENCES ==================== -->
<div class="page-break"></div>
<div class="chapter-hdr">
  <span class="ch-num">CHAPTER 7</span>
  <span class="ch-name">REFERENCES</span>
</div>
<div class="ref-item"><span class="ref-n">[1]</span><span>T. H. Cormen, C. E. Leiserson, R. L. Rivest, and C. Stein, <em>Introduction to Algorithms</em>, 4th ed. Cambridge, MA, USA: MIT Press, 2022.</span></div>
<div class="ref-item"><span class="ref-n">[2]</span><span>R. Sedgewick and K. Wayne, <em>Algorithms</em>, 4th ed. Upper Saddle River, NJ, USA: Addison-Wesley, 2011.</span></div>
<div class="ref-item"><span class="ref-n">[3]</span><span>D. E. Knuth, <em>The Art of Computer Programming, Volume 3: Sorting and Searching</em>, 2nd ed. Reading, MA, USA: Addison-Wesley, 1998.</span></div>
<div class="ref-item"><span class="ref-n">[4]</span><span>T. Chen and C. Guestrin, &ldquo;XGBoost: A scalable tree boosting system,&rdquo; in <em>Proc. 22nd ACM SIGKDD Int. Conf. Knowledge Discovery and Data Mining (KDD)</em>, 2016, pp. 785&ndash;794.</span></div>
<div class="ref-item"><span class="ref-n">[5]</span><span>G. Ke et al., &ldquo;LightGBM: A highly efficient gradient boosting decision tree,&rdquo; in <em>Advances in Neural Information Processing Systems (NeurIPS)</em>, vol. 30, 2017, pp. 3146&ndash;3154.</span></div>
<div class="ref-item"><span class="ref-n">[6]</span><span>L. Breiman, &ldquo;Random forests,&rdquo; <em>Machine Learning</em>, vol. 45, no. 1, pp. 5&ndash;32, Oct. 2001.</span></div>
<div class="ref-item"><span class="ref-n">[7]</span><span>D. R. Musser, &ldquo;Introspective sorting and selection algorithms,&rdquo; <em>Software: Practice and Experience</em>, vol. 27, no. 8, pp. 983&ndash;993, Aug. 1997.</span></div>
<div class="ref-item"><span class="ref-n">[8]</span><span>T. Peters, &ldquo;Sorting and list internals in CPython (Timsort),&rdquo; Python Software Foundation Documentation, 2002.</span></div>
<div class="ref-item"><span class="ref-n">[9]</span><span>World Meteorological Organization (WMO), <em>WMO Guidelines on the Calculation of Climate Normals (WMO-No. 1203)</em>. Geneva, Switzerland: WMO, 2017.</span></div>
<div class="ref-item"><span class="ref-n">[10]</span><span>Pakistan Meteorological Department / PLOS ONE Climate Dataset (<code>journal.pone.0271626.s001.xlsx</code>), Daily Meteorological Observations Across Pakistan (1961&ndash;2017).</span></div>
<div class="ref-item"><span class="ref-n">[11]</span><span>W. McKinney, &ldquo;Data structures for statistical computing in Python,&rdquo; in <em>Proc. 9th Python in Science Conf. (SciPy)</em>, 2010, pp. 56&ndash;61.</span></div>
<div class="ref-item"><span class="ref-n">[12]</span><span>IEEE, <em>IEEE Recommended Practice for Software Requirements Specifications</em>, IEEE Std 830-1998, 1998.</span></div>

<!-- ==================== APPENDICES ==================== -->
<div class="page-break"></div>
<h1 class="front-title">APPENDICES</h1>

<h2 class="sec-hdr">APPENDIX A: Verified Weather Station Network and Regional Metrics</h2>
<p>
  Table A.1 lists the ${m.stationCount} verified weather stations grouped by climate zone, and Table A.2 presents key regional warming rates, winning ML models, and 2037 forecasts computed directly from <code>public/data/climate.json</code>.
</p>

<div class="table-caption">Table A.1: Verified Weather Stations Grouped by Climate Zone</div>
<table class="academic">
  <thead>
    <tr>
      <th style="width:28%;">Climate Zone</th>
      <th style="width:10%;">Count</th>
      <th>Verified Stations</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>Cold Alpine / Cold Drought</td><td style="text-align:center;">3</td><td>Gupis, Murree, Skardu</td></tr>
    <tr><td>Wet Land / High Precip</td><td style="text-align:center;">7</td><td>Bunji, Chilas, Darosh, Gilgit, Kakul, Muzaffarabad, Parachinar</td></tr>
    <tr><td>Humid Zone</td><td style="text-align:center;">7</td><td>Balakot, Ghari Dupatta, Islamabad, Jhelum, Kotli, Quetta, Zhob</td></tr>
    <tr><td>Arid / Semi-Arid Zone</td><td style="text-align:center;">5</td><td>Faisalabad, Karachi, Mianwali, Sargodha, Sialkot</td></tr>
    <tr><td>Drought / Extreme Heat</td><td style="text-align:center;">12</td><td>Bahawalnagar, Bahawalpur, Chhor, D.I Khan, Dalbandin, Hyderabad, Jacobabad, Khanpur, Nawabshah, Nokkundi, Padidan, Panjgur</td></tr>
  </tbody>
</table>
<p style="font-size:10.5pt;">
  <strong>Excluded Stations (REMOVED_STATIONS Hash Set):</strong> Astore, Badin, Barkhan, Cherat, Chitral, Dir, Jiwani, Kalat, Khuzdar, Kohat, Lahore, Lasbella, Mohin Jodaro, Multan, Ormara, Passni/Pasni, Peshawar, Risalpur, Rohri, Saidu Sharif, Sibbi.
</p>

<div class="table-caption">Table A.2: Regional Warming Rates, Winning Models &amp; 2037 Projections</div>
<table class="academic" style="page-break-inside:avoid; break-inside:avoid;">
  <thead>
    <tr>
      <th>Station</th>
      <th>Max Trend (&deg;C/dec)</th>
      <th>Winning Model</th>
      <th>CV RMSE (&deg;C)</th>
      <th>2037 Mean Max</th>
      <th>2037 Peak</th>
    </tr>
  </thead>
  <tbody>
    ${m.keyCities
      .map(
        (c) =>
          `<tr><td>${esc(c.city)}</td><td>${c.trend >= 0 ? '+' : ''}${c.trend}</td><td>${esc(c.model)}</td><td>${c.rmse}</td><td>${c.fMax37} &deg;C</td><td>${c.fPeak37} &deg;C</td></tr>`
      )
      .join('')}
  </tbody>
</table>

<h2 class="sec-hdr">APPENDIX B: Data Format and How to Run the Project</h2>
<p>Execute the following commands from the project root directory to run the Python ML pipeline and Next.js web application:</p>
<pre class="code-box">1. Run the 5-stage Python cleaning, ML training &amp; JSON export pipeline:
   python train.py

2. Install Node.js dependencies and launch the interactive dashboard:
   npm install
   npm run dev

3. Open http://localhost:3000/dashboard in any modern browser.</pre>

<div class="page-break"></div>
<h2 class="sec-hdr">APPENDIX C: Project Visuals and Observatory Previews</h2>
<p>Figures C.1 through C.3 present the project&rsquo;s spatial climate observatory map preview, meteorological station telemetry visual, and northern glacial-to-heatwave landscape visual.</p>

<div class="figure-block">
  <img class="square-img" src="${imgMap}" alt="Pakistan Spatial Climate Observation Network"/>
  <div class="figure-caption">Figure C.1: Pakistan Spatial Climate Observation Network Map Preview (pakistan_climate_map_preview.png)</div>
</div>

<div class="figure-block">
  <img class="square-img" src="${imgStation}" alt="PMD Meteorological Observatory Station"/>
  <div class="figure-caption">Figure C.2: PMD Meteorological Observatory Station Telemetry Visual (pmd_weather_station.png)</div>
</div>

<div class="page-break"></div>
<div class="figure-block">
  <img class="square-img" src="${imgGlacier}" alt="Pakistan Glacial Basins and Climate Landscape"/>
  <div class="figure-caption">Figure C.3: Northern Glacial Basins and Regional Climate Landscape (pakistan_glacier_heatwave.png)</div>
</div>

</body>
</html>`;
}

function main() {
  console.log('Loading real climate data from public/data/climate.json...');
  const metrics = loadProjectData();
  const html = buildHtml(metrics);
  fs.writeFileSync(HTML_PATH, html, 'utf8');
  console.log(`Generated ${HTML_PATH} (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);
}

main();
