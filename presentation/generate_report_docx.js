'use strict';

const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const { XMLValidator } = require('fast-xml-parser');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT_DIR, 'public', 'data', 'climate.json');
const OUT_PATH = path.join(ROOT_DIR, 'Pakistan_Climate_DSA_Project_Report.docx');

// ============================================================================
// XML & DATA HELPERS
// ============================================================================

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function loadProjectData() {
  const raw = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const nat = raw.station_data.National;
  const hist = nat.historical;

  const baseRows = hist.filter((h) => h.year >= 1961 && h.year <= 1990 && h.maxTemp != null);
  const baselineMax = parseFloat(
    (baseRows.reduce((s, r) => s + r.maxTemp, 0) / baseRows.length).toFixed(2)
  );
  const baselineMinRows = hist.filter((h) => h.year >= 1961 && h.year <= 1990 && h.minTemp != null);
  const baselineMin = parseFloat(
    (baselineMinRows.reduce((s, r) => s + r.minTemp, 0) / baselineMinRows.length).toFixed(2)
  );

  const decLabels = ['1960s', '1970s', '1980s', '1990s', '2000s', '2010s'];
  const decAvgs = {};
  for (const dl of decLabels) {
    const startY = parseInt(dl.slice(0, 4), 10);
    const rows = hist.filter((h) => h.year >= startY && h.year < startY + 10 && h.maxTemp != null);
    decAvgs[dl] = parseFloat((rows.reduce((s, r) => s + r.maxTemp, 0) / rows.length).toFixed(2));
  }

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
      return {
        station: s === 'Jaccobabad' ? 'Jacobabad' : s,
        peak: parseFloat(best.toFixed(1)),
        year: yr,
      };
    })
    .sort((a, b) => b.peak - a.peak)
    .slice(0, 5);

  const f2037 = nat.forecast.find((x) => x.year === 2037) || {};

  return {
    stationCount: stationKeys.length,
    totalLocations: raw.locations.length,
    histCount: hist.length,
    baselineMax,
    baselineMin,
    decAvgs,
    modelCounts,
    peakList,
    natMetrics: nat.metrics,
    f2037,
    stationKeys,
  };
}

// ============================================================================
// WORDPROCESSINGML PARAGRAPH BUILDERS (NO TABLES, NO IMAGES, NO DIAGRAMS)
// ============================================================================

function rXml(text, opts = {}) {
  const font = opts.font || 'Times New Roman';
  const sz = Math.round((opts.size || 12) * 2); // half-points (must be integer)
  const b = opts.bold ? '<w:b/><w:bCs/>' : '';
  const i = opts.italic ? '<w:i/><w:iCs/>' : '';
  const color = `<w:color w:val="${opts.color || '000000'}"/>`;
  const u = opts.underline ? '<w:u w:val="single"/>' : '';
  // Strict ECMA-376 CT_RPr order: rFonts -> b/bCs -> i/iCs -> color -> sz/szCs -> u
  const rPr = `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>${b}${i}${color}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>${u}</w:rPr>`;
  const parts = String(text).split('\t');
  const inner = parts
    .map((part, idx) => {
      const tab = idx > 0 ? '<w:tab/>' : '';
      const txt = part.length > 0 ? `<w:t xml:space="preserve">${esc(part)}</w:t>` : '';
      return tab + txt;
    })
    .join('');
  return `<w:r>${rPr}${inner || '<w:t/>'}</w:r>`;
}

function pXml(runs, opts = {}) {
  const align = opts.align || 'both'; // left, center, right, both
  const spaceBefore = opts.before != null ? opts.before : 0;
  const spaceAfter = opts.after != null ? opts.after : 120; // 6pt default
  const line = opts.line != null ? opts.line : 360; // 1.5 line spacing (240 = single)
  const lineRule = opts.lineRule || 'auto';
  const keepNext = opts.keepNext ? '<w:keepNext/>' : '';
  const keepLines = opts.keepLines ? '<w:keepLines/>' : '';
  const pageBreakBefore = opts.pageBreak ? '<w:pageBreakBefore/>' : '';
  const pStyle = opts.style ? `<w:pStyle w:val="${opts.style}"/>` : '';

  let ind = '';
  if (opts.leftIndent != null || opts.firstLine != null || opts.hanging != null) {
    const l = opts.leftIndent != null ? ` w:left="${opts.leftIndent}"` : '';
    const f = opts.firstLine != null ? ` w:firstLine="${opts.firstLine}"` : '';
    const h = opts.hanging != null ? ` w:hanging="${opts.hanging}"` : '';
    ind = `<w:ind${l}${f}${h}/>`;
  }

  let pBdr = '';
  if (opts.borderTop || opts.borderBottom) {
    const top = opts.borderTop
      ? `<w:top w:val="single" w:sz="${opts.borderTopSz || 6}" w:space="6" w:color="000000"/>`
      : '';
    const bot = opts.borderBottom
      ? `<w:bottom w:val="single" w:sz="${opts.borderBottomSz || 6}" w:space="6" w:color="000000"/>`
      : '';
    pBdr = `<w:pBdr>${top}${bot}</w:pBdr>`;
  }

  let tabs = '';
  if (opts.tabs && opts.tabs.length) {
    const tDefs = opts.tabs
      .map((t) => {
        const ldr = t.leader ? ` w:leader="${t.leader}"` : '';
        return `<w:tab w:val="${t.val || 'left'}"${ldr} w:pos="${t.pos}"/>`;
      })
      .join('');
    tabs = `<w:tabs>${tDefs}</w:tabs>`;
  }

  let numPr = '';
  if (opts.bullet) {
    numPr = `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>`;
  }

  const pPr =
    `<w:pPr>${pStyle}${keepNext}${keepLines}${pageBreakBefore}${numPr}${pBdr}${tabs}` +
    `<w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}" w:line="${line}" w:lineRule="${lineRule}"/>` +
    `${ind}<w:jc w:val="${align}"/></w:pPr>`;

  let content;
  if (Array.isArray(runs)) {
    content = runs.join('');
  } else if (runs === null) {
    content = '';
  } else if (typeof runs === 'string' && (runs.startsWith('<w:r>') || runs.startsWith('<w:r '))) {
    content = runs;
  } else {
    content = rXml(runs, opts.runOpts || {});
  }
  return `<w:p>${pPr}${content}</w:p>`;
}

function emptyP(after = 120) {
  return pXml(null, { align: 'left', before: 0, after, line: 240 });
}

function bodyP(text, opts = {}) {
  return pXml(rXml(text, { size: 12 }), {
    align: opts.align || 'both',
    before: opts.before != null ? opts.before : 0,
    after: opts.after != null ? opts.after : 140,
    line: 360,
    pageBreak: opts.pageBreak,
    keepNext: opts.keepNext,
  });
}

function bulletP(leadBold, text) {
  const runs = [];
  if (leadBold) {
    runs.push(rXml(leadBold, { size: 12, bold: true }));
    runs.push(rXml(' ', { size: 12 }));
  }
  runs.push(rXml(text, { size: 12 }));
  return pXml(runs, {
    align: 'both',
    before: 0,
    after: 100,
    line: 360,
    bullet: true,
    leftIndent: 720,
    hanging: 360,
  });
}

function chapterHeading(num, title, pageBreak = true) {
  const parts = [];
  parts.push(
    pXml(rXml(`CHAPTER ${num}`, { size: 14, bold: true }), {
      align: 'center',
      before: 0,
      after: 60,
      line: 240,
      pageBreak,
      keepNext: true,
    })
  );
  parts.push(
    pXml(rXml(title.toUpperCase(), { size: 14, bold: true }), {
      align: 'center',
      before: 0,
      after: 240,
      line: 240,
      keepNext: true,
      borderBottom: true,
      borderBottomSz: 6,
    })
  );
  return parts.join('');
}

function sectionHeading(code, title) {
  return pXml(rXml(`${code}   ${title}`, { size: 12.5, bold: true }), {
    align: 'left',
    before: 220,
    after: 100,
    line: 240,
    keepNext: true,
  });
}

function subHeading(title) {
  return pXml(rXml(title, { size: 12, bold: true }), {
    align: 'left',
    before: 160,
    after: 80,
    line: 240,
    keepNext: true,
  });
}

function frontHeading(title, pageBreak = true) {
  return pXml(rXml(title.toUpperCase(), { size: 14, bold: true }), {
    align: 'center',
    before: 0,
    after: 240,
    line: 240,
    pageBreak,
    keepNext: true,
  });
}

function codeBlock(lines) {
  return lines
    .map((ln, idx) =>
      pXml(rXml(ln, { font: 'Courier New', size: 10 }), {
        align: 'left',
        before: idx === 0 ? 80 : 0,
        after: idx === lines.length - 1 ? 140 : 20,
        line: 240,
        leftIndent: 540,
        keepLines: true,
        keepNext: idx < lines.length - 1,
      })
    )
    .join('');
}

function eqLine(formula, eqNum) {
  return pXml(
    [
      rXml('\t', { size: 12 }),
      rXml(formula, { size: 12, italic: true }),
      rXml('\t', { size: 12 }),
      rXml(`(${eqNum})`, { size: 12 }),
    ],
    {
      align: 'left',
      before: 80,
      after: 120,
      line: 240,
      tabs: [
        { val: 'center', pos: 4680 },
        { val: 'right', pos: 9360 },
      ],
    }
  );
}

function tocEntry(leftText, pageLabel, isMajor = false) {
  return pXml(
    [
      rXml(leftText, { size: 12, bold: isMajor }),
      rXml('\t', { size: 12 }),
      rXml(pageLabel, { size: 12, bold: isMajor }),
    ],
    {
      align: 'left',
      before: isMajor ? 80 : 20,
      after: 40,
      line: 260,
      leftIndent: isMajor ? 0 : 480,
      tabs: [{ val: 'right', leader: 'dot', pos: 9360 }],
    }
  );
}

function symbolEntry(sym, desc) {
  return pXml([rXml(sym, { size: 12, bold: true }), rXml('\t', { size: 12 }), rXml(desc, { size: 12 })], {
    align: 'left',
    before: 0,
    after: 70,
    line: 280,
    leftIndent: 1800,
    hanging: 1800,
    tabs: [{ val: 'left', pos: 1800 }],
  });
}

function refEntry(num, text) {
  return pXml([rXml(`[${num}]\t`, { size: 12, bold: true }), rXml(text, { size: 12 })], {
    align: 'both',
    before: 0,
    after: 120,
    line: 320,
    leftIndent: 540,
    hanging: 540,
    tabs: [{ val: 'left', pos: 540 }],
  });
}

// ============================================================================
// DOCUMENT SECTIONS
// ============================================================================

function buildFrontMatter() {
  const out = [];

  // --- PAGE i (UNNUMBERED): TITLE PAGE ---
  out.push(
    pXml(rXml('SALIM HABIB UNIVERSITY', { size: 16, bold: true }), {
      align: 'center',
      before: 120,
      after: 60,
      line: 240,
      borderTop: true,
      borderTopSz: 12,
    })
  );
  out.push(
    pXml(rXml('FACULTY OF INFORMATION TECHNOLOGY', { size: 12, bold: true }), {
      align: 'center',
      before: 0,
      after: 40,
      line: 240,
    })
  );
  out.push(
    pXml(rXml('DEPARTMENT OF SOFTWARE ENGINEERING', { size: 12, bold: true }), {
      align: 'center',
      before: 0,
      after: 40,
      line: 240,
    })
  );
  out.push(
    pXml(rXml('BS SOFTWARE ENGINEERING', { size: 12, bold: true }), {
      align: 'center',
      before: 0,
      after: 360,
      line: 240,
      borderBottom: true,
      borderBottomSz: 12,
    })
  );

  out.push(emptyP(240));
  out.push(
    pXml(rXml('COURSE PROJECT REPORT', { size: 18, bold: true }), {
      align: 'center',
      before: 120,
      after: 80,
      line: 240,
    })
  );
  out.push(
    pXml(rXml('Fall 2026', { size: 14, bold: true }), {
      align: 'center',
      before: 0,
      after: 360,
      line: 240,
    })
  );

  out.push(
    pXml(
      rXml('PAKISTAN CLIMATE CHANGE & HEATWAVE RESEARCH OBSERVATORY:', { size: 14.5, bold: true }),
      {
        align: 'center',
        before: 160,
        after: 60,
        line: 300,
        borderTop: true,
        borderTopSz: 6,
      }
    )
  );
  out.push(
    pXml(
      rXml('A DSA-BASED CLIMATE DATA ANALYSIS AND MACHINE LEARNING FORECASTING SYSTEM', {
        size: 13.5,
        bold: true,
      }),
      {
        align: 'center',
        before: 0,
        after: 360,
        line: 300,
        borderBottom: true,
        borderBottomSz: 6,
      }
    )
  );

  out.push(emptyP(160));
  out.push(
    pXml(rXml('SUBMITTED BY:', { size: 12, bold: true, underline: true }), {
      align: 'center',
      before: 80,
      after: 120,
      line: 240,
    })
  );

  const members = [
    ['MUHAMMAD SOHAIB', 'F25BSE044'],
    ['SYEDA FOZIA FAWAD', 'F25BSE019'],
    ['MAHNOOR KHALID', 'F25BSE015'],
  ];
  for (const [name, reg] of members) {
    out.push(
      pXml(
        [rXml('\t', { size: 12 }), rXml(name, { size: 12, bold: true }), rXml('\t', { size: 12 }), rXml(reg, { size: 12, bold: true })],
        {
          align: 'left',
          before: 0,
          after: 80,
          line: 260,
          tabs: [
            { val: 'left', pos: 2400 },
            { val: 'left', pos: 5760 },
          ],
        }
      )
    );
  }

  out.push(emptyP(180));
  out.push(
    pXml(rXml('SUBMITTED TO:', { size: 12, bold: true, underline: true }), {
      align: 'center',
      before: 80,
      after: 100,
      line: 240,
    })
  );
  out.push(
    pXml(rXml('MAM KOMAL NAZIR', { size: 12, bold: true }), {
      align: 'center',
      before: 0,
      after: 60,
      line: 240,
    })
  );
  out.push(
    pXml(rXml('SIR SALMAN', { size: 12, bold: true }), {
      align: 'center',
      before: 0,
      after: 360,
      line: 240,
    })
  );

  out.push(emptyP(220));
  out.push(
    pXml(
      rXml('A project report submitted in partial fulfillment of the requirements for the award of the', {
        size: 11.5,
        bold: true,
      }),
      { align: 'center', before: 0, after: 40, line: 260 }
    )
  );
  out.push(
    pXml(rXml('degree of Bachelor of Software Engineering', { size: 11.5, bold: true }), {
      align: 'center',
      before: 0,
      after: 60,
      line: 260,
    })
  );
  out.push(
    pXml(rXml('DATA STRUCTURE & ALGORITHM (SEMESTER 3)', { size: 12, bold: true }), {
      align: 'center',
      before: 0,
      after: 0,
      line: 260,
    })
  );

  // --- PAGE ii: DECLARATION ---
  out.push(
    pXml(rXml('DEPARTMENT OF SOFTWARE ENGINEERING', { size: 12, bold: true }), {
      align: 'center',
      before: 0,
      after: 40,
      line: 240,
      pageBreak: true,
    })
  );
  out.push(
    pXml(rXml('FACULTY OF INFORMATION TECHNOLOGY', { size: 12, bold: true }), {
      align: 'center',
      before: 0,
      after: 40,
      line: 240,
    })
  );
  out.push(
    pXml(rXml('SALIM HABIB UNIVERSITY, KARACHI', { size: 12, bold: true }), {
      align: 'center',
      before: 0,
      after: 40,
      line: 240,
    })
  );
  out.push(
    pXml(rXml('17-December-2026', { size: 12, bold: true }), {
      align: 'center',
      before: 0,
      after: 180,
      line: 240,
    })
  );
  out.push(frontHeading('DECLARATION', false));

  out.push(
    bodyP(
      'We hereby declare that this project report is based on our original work except for citations and quotations which have been duly acknowledged. We also declare that it has not been previously and concurrently submitted for any other degree or award at Salim Habib University or other institutions.'
    )
  );
  out.push(emptyP(160));

  const sigMembers = [
    ['Muhammad Sohaib', 'F25BSE044'],
    ['Syeda Fozia Fawad', 'F25BSE019'],
    ['Mahnoor Khalid', 'F25BSE015'],
  ];
  for (const [name, reg] of sigMembers) {
    out.push(
      pXml(
        [
          rXml(`Name: ${name}`, { size: 12, bold: true }),
          rXml('\t', { size: 12 }),
          rXml(`Reg No.: ${reg}`, { size: 12 }),
        ],
        {
          align: 'left',
          before: 120,
          after: 60,
          line: 260,
          tabs: [{ val: 'left', pos: 4680 }],
          keepNext: true,
        }
      )
    );
    out.push(
      pXml(
        [
          rXml('Date: 17-12-26', { size: 12 }),
          rXml('\t', { size: 12 }),
          rXml('Signature: ______________________________', { size: 12 }),
        ],
        {
          align: 'left',
          before: 0,
          after: 180,
          line: 260,
          tabs: [{ val: 'left', pos: 4680 }],
          borderBottom: true,
          borderBottomSz: 4,
        }
      )
    );
  }

  // --- PAGE iii: APPROVAL FOR SUBMISSION ---
  out.push(frontHeading('APPROVAL FOR SUBMISSION', true));
  out.push(
    bodyP(
      'We certify that this project report entitled "PAKISTAN CLIMATE CHANGE & HEATWAVE RESEARCH OBSERVATORY: A DSA-BASED CLIMATE DATA ANALYSIS AND MACHINE LEARNING FORECASTING SYSTEM" was prepared by MUHAMMAD SOHAIB, SYEDA FOZIA FAWAD AND MAHNOOR KHALID has met the required standard for submission in partial fulfillment of the requirements for the award of Bachelor of Software Engineering at Salim Habib University.'
    )
  );
  out.push(emptyP(180));
  out.push(bodyP('Approved by,', { after: 220 }));

  const supervisors = [
    ['Supervisor', 'Mam Komal Nazir'],
    ['Co-Supervisor', 'Sir Salman'],
  ];
  for (const [role, sName] of supervisors) {
    out.push(
      pXml(
        [
          rXml(`${role}: `, { size: 12, bold: true }),
          rXml(sName, { size: 12, bold: true }),
        ],
        { align: 'left', before: 120, after: 100, line: 260, keepNext: true }
      )
    );
    out.push(
      pXml(
        [
          rXml('Date: ______________________', { size: 12 }),
          rXml('\t', { size: 12 }),
          rXml('Signature: ______________________________', { size: 12 }),
        ],
        {
          align: 'left',
          before: 0,
          after: 240,
          line: 260,
          tabs: [{ val: 'left', pos: 4320 }],
          borderBottom: true,
          borderBottomSz: 4,
        }
      )
    );
  }

  out.push(emptyP(360));
  out.push(
    bodyP(
      'The copyright of this report belongs to Salim Habib University according to the Intellectual Property Policy of Salim Habib University amended on July 2nd 2021. Due acknowledgement shall always be made of the use of any material contained in, or derived from, this report.',
      { align: 'both', after: 160 }
    )
  );
  out.push(
    pXml(rXml('© 2026 Salim Habib University. All rights reserved.', { size: 11.5 }), {
      align: 'center',
      before: 80,
      after: 0,
      line: 240,
    })
  );

  // --- PAGE iv: ACKNOWLEDGEMENTS ---
  out.push(frontHeading('ACKNOWLEDGEMENTS', true));
  out.push(
    bodyP(
      'We would like to thank everyone who contributed to the successful completion of this project. We express our sincere gratitude to our course instructors, Mam Komal Nazir and Sir Salman, for their invaluable advice, continuous guidance, and patience throughout the design and implementation of this Data Structures and Algorithms course project.'
    )
  );
  out.push(
    bodyP(
      'In addition, we would also like to express our gratitude to our loving parents, families, and friends who supported and encouraged us during the research, coding, and documentation phases.'
    )
  );
  out.push(emptyP(180));
  out.push(bodyP('Yours Sincerely,', { align: 'left', after: 160 }));
  out.push(bodyP('Muhammad Sohaib (F25BSE044)', { align: 'left', after: 40 }));
  out.push(bodyP('Syeda Fozia Fawad (F25BSE019)', { align: 'left', after: 40 }));
  out.push(bodyP('Mahnoor Khalid (F25BSE015)', { align: 'left', after: 40 }));

  // --- PAGE v: ABSTRACT ---
  out.push(frontHeading('ABSTRACT', true));
  out.push(
    bodyP(
      'Analyzing long-term climate change and predicting future heatwave hazards across Pakistan requires processing decades of noisy, incomplete meteorological records. Raw daily observations collected from Pakistan Meteorological Department (PMD) weather stations span over 3.5 million spreadsheet cells containing invalid sentinel symbols, corrupted calendar dates, and incomplete station histories. This project solves these challenges through a structured Data Structures and Algorithms (DSA) pipeline combined with Machine Learning forecasting and an interactive Next.js web observatory.'
    )
  );
  out.push(
    bodyP(
      'The system organizes 21,184 daily records across 34 verified weather stations and the National Average into 2D NumPy matrices, filters 22 unreliable stations in O(1) time using a Hash Set, aligns regional sheets via k-way merge joins, detects extreme sensor spikes using monthly Z-score filtering, and fills short gaps with bounded two-pointer interpolation. Chronological sorting with Timsort enables O(log N) date slicing against the 1961–1990 baseline (28.21 °C), while a 10-year sliding window and custom comparator sorting highlight decadal trends (+0.189 °C per decade) and top temperature shifts. Finally, differenced LightGBM, XGBoost, and Random Forest models evaluated with 5-Fold TimeSeriesSplit cross-validation and 200 Monte Carlo runs project temperatures through 2037, stored inside a depth-4 JSON tree for sub-millisecond O(1) browser lookup.'
    )
  );
  out.push(
    pXml(
      [
        rXml('Keywords – ', { size: 12, bold: true, italic: true }),
        rXml(
          'Climate data analysis, Pakistan heatwaves, Hash Map, Hash Set, Sliding Window, Timsort, Quickselect, Decision Trees, LightGBM, XGBoost, Next.js',
          { size: 12, italic: true }
        ),
      ],
      { align: 'left', before: 80, after: 120, line: 300 }
    )
  );

  // --- PAGE vi: TABLE OF CONTENTS ---
  out.push(frontHeading('TABLE OF CONTENTS', true));
  out.push(tocEntry('DECLARATION', 'ii', true));
  out.push(tocEntry('APPROVAL FOR SUBMISSION', 'iii', true));
  out.push(tocEntry('ACKNOWLEDGEMENTS', 'iv', true));
  out.push(tocEntry('ABSTRACT', 'v', true));
  out.push(tocEntry('TABLE OF CONTENTS', 'vi', true));
  out.push(tocEntry('LIST OF SYMBOLS / ABBREVIATIONS', 'viii', true));
  out.push(tocEntry('LIST OF APPENDICES', 'ix', true));

  out.push(emptyP(80));
  out.push(
    pXml(rXml('CHAPTER', { size: 12, bold: true }), {
      align: 'left',
      before: 40,
      after: 80,
      line: 240,
    })
  );

  const tocChapters = [
    ['1.   INTRODUCTION', '1', true],
    ['1.1   Background', '1', false],
    ['1.2   Problem Statements', '1', false],
    ['1.3   Aims and Objectives', '2', false],
    ['1.4   Scope of Project', '3', false],
    ['2.   LITERATURE REVIEW', '4', true],
    ['2.1   Climate Data Analytics and Time-Series Systems', '4', false],
    ['2.2   Data Structures for Meteorological Processing', '4', false],
    ['2.3   Sorting and Selection Algorithms in Data Pipelines', '5', false],
    ['2.4   Machine Learning Tree Ensembles for Climate Forecasting', '6', false],
    ['2.5   Summary of the Review', '7', false],
    ['3.   PROJECT METHODOLOGY', '8', true],
    ['3.1   Development Approach', '8', false],
    ['3.2   Tools and Technologies', '8', false],
    ['3.3   Dataset Acquisition and Climate Modelling', '9', false],
    ['3.4   System Architecture', '9', false],
    ['3.5   Testing and Validation Method', '10', false],
    ['4.   SOFTWARE REQUIREMENT SPECIFICATIONS', '11', true],
    ['4.1   Overall Description', '11', false],
    ['4.2   Functional Requirements', '11', false],
    ['4.3   Non-Functional Requirements', '12', false],
    ['4.4   External Interface Requirements', '13', false],
    ['4.5   Use Cases', '13', false],
    ['5.   SOFTWARE DESIGN SPECIFICATION', '15', true],
    ['5.1   Architectural Design', '15', false],
    ['5.2   Module and Component Design', '15', false],
    ['5.3   Data Structures and Algorithms', '16', false],
    ['5.4   Machine Learning Forecasting Design', '19', false],
    ['5.5   Data Design and User Interface Design', '20', false],
    ['6.   DISCUSSION AND CONCLUSION', '22', true],
    ['6.1   Testing and Results', '22', false],
    ['6.2   Discussion', '23', false],
    ['6.3   Limitations and Future Work', '24', false],
    ['6.4   Conclusion', '24', false],
    ['7.   REFERENCES', '25', true],
    ['APPENDICES', '26', true],
  ];
  for (const [label, pg, major] of tocChapters) {
    out.push(tocEntry(label, pg, major));
  }

  // --- PAGE viii: LIST OF SYMBOLS / ABBREVIATIONS ---
  out.push(frontHeading('LIST OF SYMBOLS / ABBREVIATIONS', true));

  const symbols = [
    ['N', 'Total number of daily observation rows (21,184 days)'],
    ['Y', 'Number of complete annual aggregate years (56 historical, 20 forecast)'],
    ['S', 'Number of Monte Carlo simulation paths per forecast year (200)'],
    ['k', 'Number of historical lag years used as features (k = 3) or Top-K jumps'],
    ['ΔT', 'Year-to-year temperature difference, T(t) − T(t − 1) in °C'],
    ['Z', 'Standardized monthly Z-score used for outlier filtering'],
    ['O(·)', 'Asymptotic upper bound on algorithm time or space complexity'],
  ];
  for (const [s, d] of symbols) {
    out.push(symbolEntry(s, d));
  }
  out.push(emptyP(120));

  const abbrs = [
    ['AOD', 'Aerosol Optical Depth (volcanic forcing indicator)'],
    ['CI', 'Confidence Interval (5th to 95th percentile range)'],
    ['CSV', 'Comma-Separated Values'],
    ['CV', 'Cross-Validation (5-Fold TimeSeriesSplit)'],
    ['DAG', 'Directed Acyclic Graph'],
    ['DSA', 'Data Structures and Algorithms'],
    ['EDA', 'Exploratory Data Analysis'],
    ['GIS', 'Geographic Information System'],
    ['JSON', 'JavaScript Object Notation'],
    ['LGB', 'LightGBM (Light Gradient Boosting Machine)'],
    ['MAE', 'Mean Absolute Error'],
    ['ML', 'Machine Learning'],
    ['ONI', 'Oceanic Niño Index (El Niño / Southern Oscillation proxy)'],
    ['PMD', 'Pakistan Meteorological Department'],
    ['RBF', 'Radial Basis Function (Thin-Plate Spline interpolation)'],
    ['RF', 'Random Forest Regressor'],
    ['RMSE', 'Root Mean Squared Error'],
    ['SDS', 'Software Design Specification'],
    ['SHU', 'Salim Habib University'],
    ['SRS', 'Software Requirement Specification'],
    ['XGB', 'XGBoost (Extreme Gradient Boosting)'],
  ];
  for (const [a, d] of abbrs) {
    out.push(symbolEntry(a, d));
  }

  // --- LIST OF APPENDICES ---
  out.push(frontHeading('LIST OF APPENDICES', true));
  out.push(tocEntry('APPENDIX A: Verified Weather Station Network and Climate Zones', '26', false));
  out.push(tocEntry('APPENDIX B: Data Format and How to Run the Project', '27', false));

  // Section 1 Break (Front Matter: Roman numerals, titlePg hides number on Cover Page)
  out.push(
    `<w:p><w:pPr><w:sectPr>` +
      `<w:footerReference w:type="default" r:id="rId2"/>` +
      `<w:pgSz w:w="12240" w:h="15840"/>` +
      `<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>` +
      `<w:pgNumType w:fmt="lowerRoman" w:start="1"/>` +
      `<w:titlePg/>` +
      `</w:sectPr></w:pPr></w:p>`
  );

  return out.join('');
}

function buildChapters(m) {
  const out = [];

  // ==========================================================================
  // CHAPTER 1: INTRODUCTION
  // ==========================================================================
  out.push(chapterHeading(1, 'INTRODUCTION', false));

  out.push(sectionHeading('1.1', 'Background'));
  out.push(
    bodyP(
      'Pakistan is one of the countries most affected by climate variability and extreme heat events. Stretching from the high glacial valleys of Gilgit, Skardu, and Gupis in the north to the arid plains of Jacobabad, Padidan, and Nawabshah in the south, the nation experiences sharp regional temperature differences. Understanding how temperatures have changed over the past several decades requires studying long-term daily weather station observations rather than relying on isolated summer news reports.'
    )
  );
  out.push(
    bodyP(
      'Raw meteorological archives published in academic and governmental datasets contain millions of individual measurements recorded by Pakistan Meteorological Department (PMD) observatories. However, raw spreadsheets cannot be analyzed directly or served to the public on a web browser without rigorous engineering. Data Structures and Algorithms (DSA) provide the foundational building blocks needed to clean corrupted observations, align multi-decade timelines, quantify smooth trends, sort extreme temperature jumps, and train accurate forecasting models.'
    )
  );
  out.push(
    bodyP(
      'This project, the Pakistan Climate Change & Heatwave Research Observatory, applies core DSA principles alongside modern ensemble Machine Learning (ML) to process 56 years of historical climate records (1961–2017) across 34 verified stations and the National Average, project temperature trajectories through 2037, and present the findings inside an interactive Next.js web application.'
    )
  );

  out.push(sectionHeading('1.2', 'Problem Statements'));
  out.push(
    bodyP(
      'Researchers, students, and citizens attempting to analyze Pakistan’s long-term climate dataset face four major practical and computational problems:'
    )
  );
  out.push(
    bodyP(
      'First, raw weather spreadsheets are heavily corrupted with missing and invalid entries. The source Excel workbook (22.08 MB across five climate zone sheets) contains text placeholders such as "***" and "----", numeric error flags such as -999 and 9999, padded invalid calendar dates such as February 30, and 22 stations with severe coverage gaps or incomplete baseline years. Processing these records without filtering introduces artificial temperature drops.'
    )
  );
  out.push(
    bodyP(
      'Second, the daily dataset spans 21,184 rows by 167 columns—exceeding 3.5 million data cells. Scanning, grouping, and comparing cities manually or through naive nested loops is slow and error-prone. A web interface loading raw daily CSV files directly would stall or crash the user’s browser.'
    )
  );
  out.push(
    bodyP(
      'Third, raw daily fluctuations hide long-term warming signals and sudden extreme shifts. Without standardized baseline slicing (1961–1990), sliding-window smoothing, and ranking algorithms, it is difficult to separate normal year-to-year weather swings from persistent warming trends or identify the top sudden heat jumps. Annual temperature anomaly is defined as in Equation (1.1):'
    )
  );
  out.push(eqLine('A(y) = T_max(y) − T_baseline(1961–1990)', '1.1'));
  out.push(
    bodyP(
      'where A(y) is the temperature anomaly in °C for year y, T_max(y) is the annual mean daily maximum temperature, and T_baseline(1961–1990) is the 30-year reference mean (28.21 °C nationally).'
    )
  );
  out.push(
    bodyP(
      'Fourth, standard tree-based Machine Learning models cannot naturally extrapolate values higher than the training range when predicting raw temperatures directly. A differenced forecasting formulation and uncertainty quantification mechanism are therefore needed to generate realistic 20-year predictions (2018–2037) with confidence intervals.'
    )
  );

  out.push(sectionHeading('1.3', 'Aims and Objectives'));
  out.push(
    bodyP(
      'The primary aim of this project is to build an end-to-end climate data analysis, forecasting, and visualization platform grounded in efficient Data Structures and Algorithms. The specific objectives are as follows:'
    )
  );
  out.push(
    bulletP(
      'Automated Data Cleaning:',
      'Build a deterministic Python pipeline that eliminates sentinel errors, filters out 22 unreliable stations in O(1) time using a Hash Set, removes monthly Z-score outliers (|Z| > 3.8), and fills short gaps via bounded two-pointer interpolation.'
    )
  );
  out.push(
    bulletP(
      'Efficient Data Aggregation:',
      'Transform 21,184 daily records into a compact 58-year annual summary matrix covering Mean Max, Peak Extreme Max, Summer Mean (May–July), Mean Min, and Precipitation.'
    )
  );
  out.push(
    bulletP(
      'Trend and Anomaly Quantification:',
      'Compute 1961–1990 baseline anomalies via binary-search-indexed date slicing, 10-year sliding window rolling averages, and linear regression decadal warming rates.'
    )
  );
  out.push(
    bulletP(
      'Sorting and Ranking:',
      'Apply Timsort for chronological ordering, histogram/presort feature splitting inside tree models, comparator sorting for Top-3 annual temperature shifts, and Introselect/Quickselect for 95% confidence percentiles.'
    )
  );
  out.push(
    bulletP(
      'Multi-Model ML Forecasting:',
      'Evaluate LightGBM, XGBoost, Random Forest, and Weighted Ensemble models using 5-Fold TimeSeriesSplit cross-validation and 200 Monte Carlo runs to forecast 2018–2037.'
    )
  );
  out.push(
    bulletP(
      'Sub-Millisecond Web Lookup:',
      'Package all processed records into a structured JSON tree so the Next.js interactive dashboard switches between 35 locations in O(1) constant time.'
    )
  );

  out.push(sectionHeading('1.4', 'Scope of Project'));
  out.push(
    bodyP(
      `The project covers ${m.stationCount} verified meteorological stations across Pakistan plus the National Average (${m.totalLocations} selectable locations), spanning five distinct climate zones: Cold Alpine/Cold Drought, Wet Land/High Precipitation, Humid, Arid/Semi-Arid, and Drought/Extreme Heat. Historical analysis covers ${m.histCount} complete years from 1961 to 2017, and machine learning projections cover 20 years from 2018 to 2037.`
    )
  );
  out.push(
    bodyP(
      'This project operates as an offline-trained analytical pipeline paired with an interactive full-stack Next.js web application. It does not connect to live satellite feeds or hourly weather sensors, does not model sub-city street microclimates, and focuses on annual and seasonal temperature metrics alongside total annual precipitation.'
    )
  );

  // ==========================================================================
  // CHAPTER 2: LITERATURE REVIEW
  // ==========================================================================
  out.push(chapterHeading(2, 'LITERATURE REVIEW', true));

  out.push(sectionHeading('2.1', 'Climate Data Analytics and Time-Series Systems'));
  out.push(
    bodyP(
      'Modern climate observatories follow standard climatological conventions recommended by the World Meteorological Organization (WMO), notably using the 1961–1990 30-year window as a fixed historical baseline for computing temperature anomalies [9]. Expressing temperatures relative to a fixed baseline enables fair comparison across stations situated at vastly different elevations—such as Skardu in the Karakoram mountains versus Jacobabad in the Indus plain.'
    )
  );
  out.push(
    bodyP(
      'Time-series climate pipelines require strict temporal integrity. When daily station observations contain gaps caused by instrument outages, naive backward-filling or long-range interpolation creates artificial flat plateaus that distort linear slopes and tree-based splits. Restricting time-based interpolation to short local windows and enforcing minimum monthly completeness thresholds preserves real seasonal variance [10].'
    )
  );

  out.push(sectionHeading('2.2', 'Data Structures for Meteorological Processing'));
  out.push(
    bodyP(
      'Choosing appropriate data structures directly governs both offline training speed and interactive web responsiveness [1], [2]. In Python scientific computing, contiguous 2D NumPy arrays and Pandas DataFrames store numerical matrices compactly in memory, supporting vectorized column arithmetic in linear O(N) time without interpreted loop overhead [11].'
    )
  );
  out.push(
    bodyP(
      'For fast membership filtering and key-based retrieval, Hash Sets and Hash Maps provide O(1) expected lookup time [1], [3]. Storing excluded stations in a Hash Set avoids repeated linear scans during ingestion, while indexing serialized city telemetry inside a Hash Map (dictionary) lets the web frontend switch between 35 locations instantaneously without querying a database.'
    )
  );
  out.push(
    bodyP(
      'Time-indexed series rely on sorted DatetimeIndex structures that support O(log N) binary-search range slicing for isolating baseline windows. Fixed-length Sliding Windows (circular buffers or slice queues) compute moving averages in O(N) cumulative time and construct lagged autoregressive feature vectors (k = 3 prior years) for forecasting models [1], [2].'
    )
  );

  out.push(sectionHeading('2.3', 'Sorting and Selection Algorithms in Data Pipelines'));
  out.push(
    bodyP(
      'Sorting algorithms perform multiple essential roles across data engineering, machine learning, and user interfaces [3]. Python and Pandas utilize Timsort, a stable hybrid sorting algorithm combining Merge Sort and Insertion Sort that runs in O(N log N) worst-case time and adapts to partially ordered sequences in O(N) time [8]. Chronological sorting is a prerequisite for valid time-based interpolation and rolling window traversal.'
    )
  );
  out.push(
    bodyP(
      'Within gradient-boosted decision trees, finding optimal split thresholds requires ordering continuous feature values. XGBoost employs sorted feature blocks and weighted quantile sketches [4], whereas LightGBM buckets continuous values into discrete histograms to accelerate split finding [5]. On the frontend, custom comparator sorting ranks annual temperature jumps in O(Y log Y) time to highlight top anomalies. Finally, computing 5th and 95th percentile confidence bounds across S = 200 simulated futures uses Introselect (a hybrid Quickselect algorithm) to select order statistics in O(S) average time without fully sorting every simulation array [7].'
    )
  );

  out.push(sectionHeading('2.4', 'Machine Learning Tree Ensembles for Climate Forecasting'));
  out.push(
    bodyP(
      'Decision tree ensembles—specifically Random Forest [6], XGBoost [4], and LightGBM [5]—are widely used for tabular environmental data because they model non-linear interactions among temperature lags, precipitation, and atmospheric forcing variables (CO₂, volcanic aerosol optical depth, and El Niño cycles). However, standard decision trees output piecewise-constant leaf averages bounded by historical training labels, causing flat saturation when extrapolating rising climate trends.'
    )
  );
  out.push(
    bodyP(
      'To overcome extrapolation limits while preserving non-linear dynamics, this project trains tree models on first-differenced targets (ΔT = T(t) − T(t−1)) and reconstructs absolute temperatures autoregressively. Model selection uses 5-Fold TimeSeriesSplit cross-validation so training folds strictly precede test folds, preventing future data leakage. Combining the top regressors with empirical residual sampling across 200 Monte Carlo rollouts yields realistic trajectories and 95% uncertainty intervals.'
    )
  );

  out.push(sectionHeading('2.5', 'Summary of the Review'));
  out.push(
    bodyP(
      'The literature demonstrates that reliable climate analytics depends equally on sound meteorological cleaning rules and well-chosen Data Structures and Algorithms. Arrays, Hash Maps, Hash Sets, Sliding Windows, Timsort, Quickselect, and Decision Tree Ensembles each solve a distinct bottleneck, turning raw station logs into a fast, reproducible forecasting observatory.'
    )
  );

  // ==========================================================================
  // CHAPTER 3: PROJECT METHODOLOGY
  // ==========================================================================
  out.push(chapterHeading(3, 'PROJECT METHODOLOGY', true));

  out.push(sectionHeading('3.1', 'Development Approach'));
  out.push(
    bodyP(
      'The project was developed incrementally in five decoupled pipeline stages, coordinated by a single orchestrator script (train.py). First, the data-cleaning engine was built and verified independently against raw Excel records to ensure no incomplete years or extreme sensor spikes survived. Second, the tabular feature builder was implemented to generate lag features and exogenous atmospheric indicators. Third, the ML training and cross-validation engine was tested per station. Fourth, the JSON exporter linked historical series and 20-year forecasts smoothly. Finally, the Next.js web interface was constructed on top of the exported JSON artifact.'
    )
  );

  out.push(sectionHeading('3.2', 'Tools and Technologies'));
  out.push(
    bodyP(
      'The following tools, programming languages, and libraries were used to implement and validate the system:'
    )
  );
  out.push(bulletP('Core Pipeline Language:', 'Python 3.11+ for ETL data cleaning, feature engineering, and ML forecasting.'));
  out.push(bulletP('Data Processing & Numerical Computing:', 'Pandas, NumPy, and SciPy (linregress and Thin-Plate Spline RBFInterpolator).'));
  out.push(bulletP('Machine Learning Frameworks:', 'Scikit-Learn (RandomForestRegressor, TimeSeriesSplit, RMSE/MAE), XGBoost, and LightGBM.'));
  out.push(bulletP('Visualization & Diagnostics:', 'Matplotlib for generating static multi-panel forecast evaluation plots (ml_forecast_evaluation.png).'));
  out.push(bulletP('Web Frontend Framework:', 'Next.js (App Router), React, and TypeScript with Tailwind CSS for responsive light/dark theming.'));
  out.push(bulletP('Interactive Charts & GIS Mapping:', 'Recharts (LineChart, BarChart, ComposedChart) and MapTiler SDK for interactive spatial station maps.'));
  out.push(bulletP('Source Dataset & Storage:', 'PLOS ONE Pakistan Climate Excel Archive (22.08 MB), CSV intermediates, and 1.83 MB JSON output.'));

  out.push(sectionHeading('3.3', 'Dataset Acquisition and Climate Modelling'));
  out.push(
    bodyP(
      'The raw dataset (journal.pone.0271626.s001.xlsx) contains daily observations organized across five regional Excel sheets covering 55 initial meteorological stations across Pakistan. Each station records three daily variables: Maximum Temperature (°C), Minimum Temperature (°C), and Precipitation (mm). During quality screening, 22 stations exhibiting excessive missing data (>15% missing days or missing baseline coverage) were placed into the REMOVED_STATIONS Hash Set and excluded, retaining 34 verified stations.'
    )
  );
  out.push(
    bodyP(
      'From the cleaned daily series (21,184 rows from 1961 to 2017), five annual metrics were aggregated per station: Annual Mean Max Temp, Peak Extreme Max Temp (single hottest day of the year), Summer Season Mean Max Temp (May–July), Annual Mean Min Temp, and Annual Total Precipitation. National Averages were computed across all active stations for each complete year (58 rows in annual_aggregates_corrected.csv, with 56 complete historical years 1961–2017 used for modeling). In addition, data_prep.py models spatial coverage across Pakistan on a regular 27 × 34 latitude-longitude grid (24.0°–37.0° N, 60.5°–77.0° E) using Thin-Plate Spline RBF interpolation.'
    )
  );

  out.push(sectionHeading('3.4', 'System Architecture'));
  out.push(
    bodyP(
      'The software follows a clean three-layer architecture arranged as a five-stage Directed Acyclic Graph (DAG) pipeline with zero circular dependencies:'
    )
  );
  out.push(
    bulletP(
      '1. Data Ingestion & Cleaning Layer (generate_corrected_climate_dataset.py):',
      'Reads all five Excel sheets, replaces sentinel strings, validates calendar dates, applies physical bounds and monthly Z-score filtering, interpolates short gaps up to 14 days, drops incomplete years, and writes annual_aggregates_corrected.csv.'
    )
  );
  out.push(
    bulletP(
      '2. Feature Engineering & ML Layer (data_prep.py & ml_analysis.py):',
      'Constructs 3-year lagged temperature/precipitation features, harmonic cycles (3, 5, 7 years), rolling volatility signals, and exogenous CO₂, volcanic AOD, and ENSO/ONI curves; trains LightGBM, XGBoost, and Random Forest via 5-Fold TimeSeriesSplit; runs 200 Monte Carlo simulations through 2037; and writes ml_metrics.json.'
    )
  );
  out.push(
    bulletP(
      '3. Serialization & Web Presentation Layer (convert_to_json.py & Next.js App):',
      'Merges historical data, 1961–1990 anomalies, bias-smoothed boundary transitions (2017–2018), and confidence bounds into public/data/climate.json, which is consumed by the interactive Next.js dashboard (/dashboard) and API fallback (/api/climate).'
    )
  );

  out.push(sectionHeading('3.5', 'Testing and Validation Method'));
  out.push(
    bodyP(
      'Validation was performed at every stage of the pipeline. First, data-cleaning sanity checks printed decadal slopes and mean/peak/summer temperatures for benchmark stations (Islamabad, Karachi, Nokkundi) to confirm physical realism (Peak >= Summer >= Annual Mean). Second, ML generalization was validated strictly out-of-sample using 5-Fold TimeSeriesSplit cross-validation, computing CV RMSE and CV MAE for every station and target metric. Third, frontend calculations (10-year rolling average, dynamic linear trend slope, and Top-3 annual shift pins) were verified against live JSON payloads.'
    )
  );

  // ==========================================================================
  // CHAPTER 4: SOFTWARE REQUIREMENT SPECIFICATIONS
  // ==========================================================================
  out.push(chapterHeading(4, 'SOFTWARE REQUIREMENT SPECIFICATIONS', true));

  out.push(sectionHeading('4.1', 'Overall Description'));
  out.push(
    bodyP(
      'The Pakistan Climate Change & Heatwave Research Observatory consists of an offline Python data-engineering/ML pipeline and a browser-based Next.js web application. Two user roles interact with the system: (1) Students, Researchers, and General Visitors, who explore station maps, historical trends, temperature anomalies, and 2037 forecasts through the web interface; and (2) the System Maintainer, who executes train.py to regenerate cleaned datasets, retrain ML models, and refresh public/data/climate.json.'
    )
  );
  out.push(
    bodyP(
      'The software runs on Windows, macOS, or Linux with Python 3.11+ and Node.js 18+. All web telemetry is pre-computed into a static 1.83 MB JSON archive, so the web dashboard requires no external SQL database server and loads rapidly on standard desktop and mobile browsers.'
    )
  );

  out.push(sectionHeading('4.2', 'Functional Requirements'));
  out.push(bodyP('The functional requirements of the system are itemized below:'));
  const frs = [
    ['FR-01:', 'Ingest daily temperature and precipitation records from all five climate zone sheets of the source Excel file.'],
    ['FR-02:', 'Replace invalid sentinel strings ("***", "----", -999, 9999) with NaN and discard invalid calendar dates.'],
    ['FR-03:', 'Exclude unreliable stations listed in the REMOVED_STATIONS Hash Set (22 stations) in O(1) lookup time.'],
    ['FR-04:', 'Detect and remove extreme daily sensor errors outside physical bounds or beyond |Z| > 3.8 per calendar month.'],
    ['FR-05:', 'Impute short missing gaps using time-based interpolation capped at a maximum limit of 14 days, and drop incomplete final years.'],
    ['FR-06:', 'Compute annual Mean Max, Peak Extreme Max, Summer Mean, Mean Min, Precipitation, and National Averages.'],
    ['FR-07:', 'Calculate annual temperature anomalies relative to the 1961–1990 climatological baseline.'],
    ['FR-08:', 'Train LightGBM, XGBoost, and Random Forest models on differenced targets (ΔT) and evaluate via 5-Fold TimeSeriesSplit CV.'],
    ['FR-09:', 'Select the lowest-RMSE model per station/metric and generate 20-year forecasts (2018–2037) with 200 Monte Carlo runs for 95% confidence bounds.'],
    ['FR-10:', 'Export unified historical, forecast, and accuracy metrics to public/data/climate.json for web consumption.'],
    ['FR-11:', 'Display an interactive Pakistan map marking all 34 verified weather stations color-coded by climate zone.'],
    ['FR-12:', 'Allow users to switch between any station or National Average via map click or dropdown in O(1) lookup time.'],
    ['FR-13:', 'Provide three interactive chart tabs: Historical Trends (with series toggles & 10-year rolling curve), Temperature Anomalies, and ML Forecast.'],
    ['FR-14:', 'Dynamically compute and display Top-3 sudden temperature shifts, all-time station records, +1.5 °C exceedance year, and CV RMSE/MAE quality metrics.'],
  ];
  for (const [id, desc] of frs) {
    out.push(bulletP(id, desc));
  }

  out.push(sectionHeading('4.3', 'Non-Functional Requirements'));
  out.push(bodyP('The non-functional requirements governing system quality are listed below:'));
  const nfrs = [
    ['NFR-01 (Performance):', 'Switching stations on the web dashboard shall resolve in under 1 millisecond via O(1) Hash Map lookup.'],
    ['NFR-02 (Usability):', 'Charts, legends, climate zone explanations, and tooltips shall use clear labels understandable by non-technical users.'],
    ['NFR-03 (Accuracy & Integrity):', 'Incomplete months (<15 days) and incomplete years (<10 months) shall be excluded rather than filled with misleading flat values.'],
    ['NFR-04 (Reliability):', 'The dashboard shall gracefully fall back from static /data/climate.json to /api/climate and show a retry option on fetch error.'],
    ['NFR-05 (Maintainability):', 'Data cleaning, feature engineering, ML training, JSON export, and UI components shall be separated into modular scripts.'],
    ['NFR-06 (Scalability):', 'Hash-based station indexing and O(N) cleaning passes shall allow adding new stations or years without redesign.'],
    ['NFR-07 (Reproducibility):', 'Fixed random seeds (random_state=42) and a single train.py entry point shall produce reproducible metrics and forecasts.'],
  ];
  for (const [id, desc] of nfrs) {
    out.push(bulletP(id, desc));
  }

  out.push(sectionHeading('4.4', 'External Interface Requirements'));
  out.push(
    bodyP(
      'The user interface is built with Next.js, Tailwind CSS, and Recharts, offering a Home overview page (/), Methodology/Solutions pages (/about, /solutions), and the main Analytics Dashboard (/dashboard). Controls include a station selector dropdown, an interactive MapTiler GIS map, three view tabs, five line-visibility toggle buttons, and light/dark theme switching. Programmatically, the backend exposes a GET /api/climate endpoint serving public/data/climate.json with HTTP cache headers, while Python scripts communicate via CSV and JSON files on disk.'
    )
  );

  out.push(sectionHeading('4.5', 'Use Cases'));
  out.push(bodyP('The primary system use cases for visitors and maintainers are summarized below:'));
  const ucs = [
    ['UC-1 (Explore National Climate Trends):', 'Visitor opens /dashboard, views the default National Average line chart, and toggles Mean Max, Mean Min, Peak Extreme, Summer Mean, and 10-Year Rolling curves.'],
    ['UC-2 (Select Station via Map or Dropdown):', 'Visitor clicks a city marker (e.g., Jacobabad or Gilgit) on the interactive Pakistan map or selects it from the dropdown; all charts, records, and metrics update immediately.'],
    ['UC-3 (Inspect Temperature Anomalies):', 'Visitor switches to the Temperature Anomalies tab to view red (warming) and blue (cooling) annual bars relative to the 1961–1990 baseline.'],
    ['UC-4 (View 2037 ML Forecasts):', 'Visitor selects the ML Forecast tab to inspect projected temperatures from 2017 to 2037 along with shaded 95% Monte Carlo confidence intervals and CV RMSE scores.'],
    ['UC-5 (Identify Extreme Jumps & Records):', 'Visitor inspects highlighted reference dots on the historical chart for the Top-3 sharpest year-to-year shifts and reads All-Time Records and +1.5 °C exceedance year cards.'],
    ['UC-6 (Toggle Dark/Light Theme):', 'Visitor switches between dark observatory mode and light report mode via the navigation bar toggle.'],
    ['UC-7 (Run Full ETL & ML Pipeline):', 'System Maintainer runs python train.py to execute data cleaning, tabular restructuring, model cross-validation, Monte Carlo simulation, and JSON export.'],
    ['UC-8 (Inspect Spatial Grid Interpolation):', 'System Maintainer runs data_prep.py to generate 2D/5D spatiotemporal tensors over Pakistan’s 27 × 34 coordinate grid.'],
  ];
  for (const [id, desc] of ucs) {
    out.push(bulletP(id, desc));
  }

  // ==========================================================================
  // CHAPTER 5: SOFTWARE DESIGN SPECIFICATION
  // ==========================================================================
  out.push(chapterHeading(5, 'SOFTWARE DESIGN SPECIFICATION', true));

  out.push(sectionHeading('5.1', 'Architectural Design'));
  out.push(
    bodyP(
      'The overall workflow executes as a five-stage Directed Acyclic Graph (DAG). Offline, train.py invokes: (1) build_corrected_dataset() to clean raw Excel sheets into annual_aggregates_corrected.csv; (2) build_tabular_ml_dataset() to format lagged features; (3) run_tabular_ml_pipeline() to cross-validate models and output ml_metrics.json; and (4) create_json() to produce public/data/climate.json. Online, the browser fetches climate.json once on mount, stores the nested object in React state, and responds to station or tab changes purely in client memory.'
    )
  );

  out.push(sectionHeading('5.2', 'Module and Component Design'));
  out.push(bodyP('Each file in the repository has a focused single responsibility:'));
  out.push(bulletP('generate_corrected_climate_dataset.py:', 'Parses 5 Excel sheets, filters stations, cleans sentinel/Z-score errors, runs bounded interpolation, and exports annual aggregates.'));
  out.push(bulletP('data_prep.py:', 'Builds 2D tabular ML datasets with 2-year lags and exogenous forcing, and supports 27 × 34 RBF spatial interpolation.'));
  out.push(bulletP('ml_analysis.py:', 'Computes differenced ΔT targets, runs 5-Fold TimeSeriesSplit CV across XGBoost/LightGBM/Random Forest/Ensemble, and runs 200 Monte Carlo simulations.'));
  out.push(bulletP('convert_to_json.py:', 'Combines historical data, baseline anomalies, and bias-adjusted forecasts into public/data/climate.json.'));
  out.push(bulletP('train.py:', 'Top-level pipeline runner executing all stages sequentially.'));
  out.push(bulletP('app/dashboard/page.tsx & components/PakistanMap.tsx:', 'Interactive frontend rendering MapTiler GIS markers, Recharts visualizations, 10-year rolling curves, Top-3 jump pins, and milestone cards.'));

  out.push(sectionHeading('5.3', 'Data Structures and Algorithms'));
  out.push(
    bodyP(
      'This section explains each core Data Structure, Sorting Technique, and Algorithm used in the project in plain language alongside its formal complexity.'
    )
  );

  out.push(subHeading('5.3.1 2D Matrices, Hash Maps, and Hash Sets'));
  out.push(
    bodyP(
      'Daily and annual weather measurements are stored in 2D matrices (21,184 × 167 daily CSV and 58 × 176 annual CSV) backed by NumPy arrays for O(1) index access and O(N) vectorized math. Station coordinates (STATION_COORDS), climate zone colors (STATION_CLIMATE_COLORS), and serialized station telemetry (station_data) are stored as Hash Maps, allowing city switching in O(1) expected time (<1 ms). The 22 unreliable stations are stored in a Hash Set (REMOVED_STATIONS), providing O(1) average exclusion checks during both Python cleaning and React rendering.'
    )
  );

  out.push(subHeading('5.3.2 Trees, Graphs, and Spatial Grids'));
  out.push(
    bodyP(
      'Three tree structures operate across the stack: (1) Binary Decision Trees of depth 3–4 inside LightGBM, XGBoost, and Random Forest make predictions in O(depth) comparisons per tree; (2) a depth-4 JSON Tree organizes climate.json cleanly into Root → station_data → Station → historical/forecast/metrics; and (3) React’s Virtual DOM Tree diffs only modified chart nodes on user interaction. Two graph/grid structures support workflow and geography: the 5-stage Pipeline DAG guarantees acyclic execution, and a 27 × 34 spatial mesh grid (918 cells) maps station readings across Pakistan using Thin-Plate Spline interpolation.'
    )
  );

  out.push(subHeading('5.3.3 Sorting and Selection Techniques'));
  out.push(
    bodyP(
      'Four sorting and selection mechanisms power the pipeline: (1) Timsort (O(N log N)) orders parsed DatetimeIndex entries chronologically so time-based interpolation and O(log N) baseline slicing work accurately; (2) Histogram and Presorted Feature Splitting inside LightGBM and XGBoost orders continuous temperature and CO₂ values to locate optimal tree split thresholds; (3) Custom Comparator Sorting on the dashboard orders annual differences |T(t) − T(t−1)| in O(Y log Y) time to highlight the Top-3 sharpest warming or cooling jumps; and (4) Introselect / Quickselect (O(S) average time) extracts the 5th and 95th percentiles across S = 200 Monte Carlo simulations to form the 95% forecast band.'
    )
  );

  out.push(subHeading('5.3.4 Core Cleaning and Trend Algorithms (Pseudocode)'));
  out.push(
    bodyP(
      'The daily cleaning pipeline performs a k-way merge join across the five Excel zone sheets by Date key, applies physical bounds and monthly Z-score outlier detection, and runs bounded two-pointer time interpolation (limit = 14 days):'
    )
  );
  out.push(
    codeBlock([
      'clean_and_aggregate(sheets, REMOVED_STATIONS):',
      '  for each sheet in sheets:',
      '    replace sentinels ("***", "----", -999, 9999) with NaN',
      '    parse valid Date(Year, Month, Day); sort chronologically via Timsort',
      '    for each station not in REMOVED_STATIONS:   // O(1) Hash Set check',
      '      mask values outside physical bounds (MaxTemp in [-30, 56])',
      '      compute monthly Z = |x - mean_month| / std_month; set NaN if Z > 3.8',
      '  df = k_way_merge_join(sheets, key=Date)       // O(N) alignment',
      '  interpolate missing daily values via two-pointer window (max_gap = 14 days)',
      '  drop incomplete months (< 15 days) and incomplete years (< 10 months)',
      '  aggregate Annual Mean Max, Peak Max, Summer Mean (May-Jul), Mean Min',
    ])
  );

  out.push(
    bodyP(
      'On the web dashboard, the 10-year rolling average uses a sliding window over the historical array, while Top-3 temperature shift detection uses a linear pass followed by a custom comparator sort:'
    )
  );
  out.push(
    codeBlock([
      'rolling_and_top_shifts(historical, window_size = 10):',
      '  for i = 0 to len(historical) - 1:             // O(Y) sliding window',
      '    start = max(0, i - window_size + 1)',
      '    rollingAvg[i] = mean(historical[start .. i].maxTemp)',
      '  shifts = []',
      '  for i = 1 to len(historical) - 1:',
      '    diff = historical[i].maxTemp - historical[i - 1].maxTemp',
      '    shifts.append({ year: historical[i].year, diff: diff })',
      '  sort(shifts, by = (a, b) => abs(b.diff) - abs(a.diff))  // O(Y log Y)',
      '  return shifts[0 .. 2]                         // Top 3 sudden shifts',
    ])
  );

  out.push(subHeading('5.3.5 Time and Space Complexity Summary'));
  out.push(
    bodyP(
      'Summarizing asymptotic performance across the primary system operations (where N = 21,184 daily rows, Y = 56–76 annual rows, and S = 200 simulation paths):'
    )
  );
  out.push(bulletP('Station Lookup (Hash Map):', 'Time O(1), Space O(L) for 35 locations (<1 ms browser response).'));
  out.push(bulletP('Noisy Station Exclusion (Hash Set):', 'Time O(1) per check, Space O(22) excluded names.'));
  out.push(bulletP('Chronological Date Sort (Timsort):', 'Time O(N log N), Space O(N).'));
  out.push(bulletP('k-Way Merge, Z-Score Filter & 14-Day Interpolation:', 'Time O(N), Space O(N).'));
  out.push(bulletP('Baseline Range Slicing (Sorted DatetimeIndex):', 'Time O(log N + K), Space O(K) for 30 baseline years.'));
  out.push(bulletP('10-Year Sliding Window Average:', 'Time O(Y), Space O(Y).'));
  out.push(bulletP('Top-3 Temperature Jump Ranking (Comparator Sort):', 'Time O(Y log Y), Space O(Y).'));
  out.push(bulletP('95% Forecast Confidence Band (Introselect):', 'Time O(S) average per forecast year, Space O(S × 20).'));

  out.push(sectionHeading('5.4', 'Machine Learning Forecasting Design'));
  out.push(
    bodyP(
      'To enable tree ensembles to project rising temperature trajectories beyond historical maximums, ml_analysis.py models first-order annual temperature differences as shown in Equation (5.1):'
    )
  );
  out.push(eqLine('ΔT(t) = T(t) − T(t − 1)', '5.1'));
  out.push(
    bodyP(
      'For each year t, the feature vector combines 3 lagged ΔT values, 3 lagged absolute temperatures, 3 standardized precipitation lags, 3-year and 5-year rolling standard deviations and means, multi-year climate harmonic waves (3-, 5-, and 7-year sine/cosine pairs), normalized year, and three physical exogenous forcing signals: atmospheric CO₂ concentration, volcanic Aerosol Optical Depth (AOD spikes in 1963, 1982, and 1991), and the Oceanic Niño Index (ONI).'
    )
  );
  out.push(
    bodyP(
      'Three tree regressors—XGBoost (60 trees, max_depth=3), LightGBM (60 trees, max_depth=3), and Random Forest (60 trees, max_depth=4)—are evaluated alongside a Weighted Ensemble defined in Equation (5.2):'
    )
  );
  out.push(eqLine('ΔT_ens = 0.4 · ΔT_XGB + 0.4 · ΔT_LGB + 0.2 · ΔT_RF', '5.2'));
  out.push(
    bodyP(
      'Using 5-Fold TimeSeriesSplit cross-validation, the model with the lowest average CV RMSE is selected independently for each station and target metric (Max, Min, Peak, Summer). During future rollout (2018–2037), 200 Monte Carlo trajectories sample empirical training residuals onto ΔT and reconstruct T(t) = T(t−1) + ΔT(t). Finally, convert_to_json.py applies an exponential boundary decay factor exp(-idx / 4.0) at 2018 so historical curves transition smoothly into forecasts without sudden step artifacts.'
    )
  );

  out.push(sectionHeading('5.5', 'Data Design and User Interface Design'));
  out.push(
    bodyP(
      'Processed telemetry is serialized into public/data/climate.json as a compact depth-4 JSON tree (1.83 MB). An illustrative slice of the schema is shown below:'
    )
  );
  out.push(
    codeBlock([
      '{',
      '  "locations": ["Bunji", "Chilas", ..., "Sialkot", "National"],',
      '  "station_data": {',
      '    "National": {',
      '      "historical": [{ "year": 1961, "maxTemp": 27.99, "anomaly": -0.22, ... }],',
      '      "forecast":   [{ "year": 2037, "forecastMax": 28.5, "forecastMaxLower": 27.6, ... }],',
      '      "metrics":    { "maxTrendPerDecade": 0.189, "selectedModelMax": "LGB", "cvRmseMax": 0.686 }',
      '    }',
      '  }',
      '}',
    ])
  );
  out.push(
    bodyP(
      'The user interface pairs a clean slate-50 light mode and slate-950 dark observatory mode with thermal orange, rose, and cyan accents. On the dashboard (/dashboard), a top navigation bar displays dataset coverage (1961–2037), followed by headline trend cards, the station dropdown and 3-tab selector, the full-width interactive MapTiler GIS map of Pakistan, a two-column chart and insights layout, and three bottom milestone cards (All-Time Records, +1.5 °C Global Warming Exceedance Year, and ML CV Quality Metrics).'
    )
  );

  // ==========================================================================
  // CHAPTER 6: DISCUSSION AND CONCLUSION
  // ==========================================================================
  out.push(chapterHeading(6, 'DISCUSSION AND CONCLUSION', true));

  out.push(sectionHeading('6.1', 'Testing and Results'));
  out.push(
    bodyP(
      'All pipeline stages and frontend features were tested against the actual dataset in public/data/climate.json. Representative verification cases and observed outcomes are listed below:'
    )
  );
  const tests = [
    [
      'T1 (Station Filtering & Dataset Scale):',
      `Filtering 22 noisy stations via REMOVED_STATIONS retained ${m.stationCount} verified stations plus National Average (${m.totalLocations} locations), reducing 22.08 MB raw Excel into 21,184 × 167 daily rows, 58 × 176 annual rows, and 1.83 MB JSON.`,
    ],
    [
      'T2 (Historical Baseline & Decadal Averages):',
      `National 1961–1990 baseline Mean Max is ${m.baselineMax} °C (Mean Min ${m.baselineMin} °C). Decade Mean Max progressed from ${m.decAvgs['1960s']} °C (1960s) to ${m.decAvgs['1970s']} °C (1970s), ${m.decAvgs['1980s']} °C (1980s), ${m.decAvgs['1990s']} °C (1990s), peaking at ${m.decAvgs['2000s']} °C (2000s) and ${m.decAvgs['2010s']} °C (2010s).`,
    ],
    [
      'T3 (Historical Linear Warming Trends):',
      `National Mean Max rises at +${m.natMetrics.maxTrendPerDecade} °C/decade, Extreme Peak Max rises at +${m.natMetrics.peakTrendPerDecade} °C/decade, and Mean Min changes at +${m.natMetrics.minTrendPerDecade} °C/decade.`,
    ],
    [
      'T4 (Fastest-Warming Regional Stations):',
      'Balakot (+1.532 °C/dec), Dalbandin (+0.554 °C/dec), Murree (+0.457 °C/dec), Ghari Dupatta (+0.453 °C/dec), Quetta (+0.396 °C/dec), Karachi (+0.347 °C/dec), and Skardu (+0.309 °C/dec) show pronounced warming.',
    ],
    [
      'T5 (All-Time Peak Heatwave Records):',
      `Top 5 recorded single-day peaks are ${m.peakList.map((p) => `${p.station} (${p.peak} °C in ${p.year})`).join(', ')}.`,
    ],
    [
      'T6 (ML Model Competition Across 34 Stations):',
      `For Mean Max forecasting, LightGBM won ${m.modelCounts.LGB} stations, Weighted Ensemble won ${m.modelCounts.ENSEMBLE} stations, Random Forest won ${m.modelCounts.RF} stations, and XGBoost won ${m.modelCounts.XGB} station.`,
    ],
    [
      'T7 (National Cross-Validation Accuracy):',
      `5-Fold TimeSeriesSplit achieved CV RMSE ${m.natMetrics.cvRmseMax} °C (MAE ${m.natMetrics.cvMaeMax} °C) for Mean Max (LGB), CV RMSE ${m.natMetrics.cvRmseMin} °C (MAE ${m.natMetrics.cvMaeMin} °C) for Mean Min (Ensemble), and CV RMSE ${m.natMetrics.cvRmsePeak} °C for Peak Max (RF).`,
    ],
    [
      'T8 (2037 National & City Predictions):',
      `National 2037 projections reach ${m.f2037.forecastMax} °C Mean Max (95% CI: ${m.f2037.forecastMaxLower}–${m.f2037.forecastMaxUpper} °C), ${m.f2037.forecastPeak} °C Extreme Peak (95% CI: ${m.f2037.forecastPeakLower}–${m.f2037.forecastPeakUpper} °C), ${m.f2037.forecastSummer} °C Summer Mean, and ${m.f2037.forecastMin} °C Mean Min. Jacobabad is projected at 50.29 °C peak and Dalbandin at 47.36 °C peak.`,
    ],
    [
      'T9 (Web City-Switch Speed & API Fallback):',
      'Selecting any station on the map or dropdown resolves via Hash Map in < 1 ms without page reload, and /api/climate serves valid JSON when queried.',
    ],
  ];
  for (const [id, desc] of tests) {
    out.push(bulletP(id, desc));
  }

  out.push(sectionHeading('6.2', 'Discussion'));
  out.push(
    bodyP(
      'The empirical results confirm clear long-term warming across Pakistan, especially during the 2000s and 2010s relative to the 1961–1990 baseline. Mountain and arid interior stations such as Dalbandin, Murree, Quetta, and Skardu exhibit some of the steepest decadal warming slopes, signaling elevated risks for glacial meltwater runoff in the north and prolonged extreme heatwaves in Balochistan and Sindh.'
    )
  );
  out.push(
    bodyP(
      'From a software engineering and DSA perspective, separating heavy data cleaning and tree training into an offline Python DAG while exporting a compact 1.83 MB JSON tree proved highly effective. Early versions of the pipeline suffered artificial trend drops caused by incomplete final-year records and uncleaned stations; introducing the Hash Set station gate, monthly Z-score filtering, and bounded 14-day interpolation resolved those distortions cleanly. Using first-differenced ΔT targets with 200 Monte Carlo runs also prevented tree-model flatlining while communicating forecast uncertainty transparently.'
    )
  );

  out.push(sectionHeading('6.3', 'Limitations and Future Work'));
  out.push(
    bodyP(
      'Several limitations remain as opportunities for future improvement. First, excluding 22 stations with incomplete historical records improved baseline consistency but reduced station density in some areas such as Lahore, Multan, and Peshawar; incorporating gap-verified modern PMD records from 2018 onward would extend historical coverage to the present day. Second, current projections operate on annual summaries; adding monthly or daily heatwave-duration forecasts would further help agriculture and public health planning. Third, connecting the dashboard to a live meteorological API would allow automated annual model retraining.'
    )
  );

  out.push(sectionHeading('6.4', 'Conclusion'));
  out.push(
    bodyP(
      'The Pakistan Climate Change & Heatwave Research Observatory demonstrates how foundational Data Structures and Algorithms solve real-world scientific data challenges. By combining 2D NumPy matrices, O(1) Hash Maps and Hash Sets, Timsort, bounded two-pointer interpolation, sliding windows, comparator sorting, Quickselect confidence bounds, and differenced tree ensembles (LightGBM, XGBoost, and Random Forest), the system transforms over 3.5 million raw spreadsheet cells into an instant, layman-friendly Next.js climate observatory covering 1961 to 2037. All objectives defined in Chapter 1 have been fully achieved and verified.'
    )
  );

  // ==========================================================================
  // CHAPTER 7: REFERENCES
  // ==========================================================================
  out.push(chapterHeading(7, 'REFERENCES', true));
  const refs = [
    'T. H. Cormen, C. E. Leiserson, R. L. Rivest, and C. Stein, Introduction to Algorithms, 4th ed. Cambridge, MA, USA: MIT Press, 2022.',
    'R. Sedgewick and K. Wayne, Algorithms, 4th ed. Upper Saddle River, NJ, USA: Addison-Wesley, 2011.',
    'D. E. Knuth, The Art of Computer Programming, Volume 3: Sorting and Searching, 2nd ed. Reading, MA, USA: Addison-Wesley, 1998.',
    'T. Chen and C. Guestrin, "XGBoost: A scalable tree boosting system," in Proc. 22nd ACM SIGKDD Int. Conf. Knowledge Discovery and Data Mining (KDD), San Francisco, CA, USA, 2016, pp. 785–794.',
    'G. Ke et al., "LightGBM: A highly efficient gradient boosting decision tree," in Advances in Neural Information Processing Systems (NeurIPS), vol. 30, 2017, pp. 3146–3154.',
    'L. Breiman, "Random forests," Machine Learning, vol. 45, no. 1, pp. 5–32, Oct. 2001.',
    'D. R. Musser, "Introspective sorting and selection algorithms," Software: Practice and Experience, vol. 27, no. 8, pp. 983–993, Aug. 1997.',
    'T. Peters, "Sorting and list internals in CPython (Timsort)," Python Software Foundation Documentation, 2002. [Online]. Available: https://docs.python.org',
    'World Meteorological Organization (WMO), WMO Guidelines on the Calculation of Climate Normals (WMO-No. 1203). Geneva, Switzerland: WMO, 2017.',
    'Pakistan Meteorological Department / PLOS ONE Climate Dataset (journal.pone.0271626.s001.xlsx), Daily Meteorological Observations Across Pakistan (1961–2017).',
    'W. McKinney, "Data structures for statistical computing in Python," in Proc. 9th Python in Science Conf. (SciPy), Austin, TX, USA, 2010, pp. 56–61.',
    'IEEE, IEEE Recommended Practice for Software Requirements Specifications, IEEE Std 830-1998, 1998.',
  ];
  refs.forEach((r, idx) => out.push(refEntry(idx + 1, r)));

  // ==========================================================================
  // APPENDICES
  // ==========================================================================
  out.push(frontHeading('APPENDICES', true));
  out.push(subHeading('APPENDIX A: Verified Weather Station Network and Climate Zones'));
  out.push(
    bodyP(
      `The clean observatory dataset contains ${m.stationCount} verified weather stations plus the National Average (${m.totalLocations} selectable locations), grouped across five climate zones:`
    )
  );
  out.push(bulletP('Cold Alpine / Cold Drought Zone (3):', 'Gupis, Murree, Skardu.'));
  out.push(bulletP('Wet Land / High Precipitation Zone (7):', 'Bunji, Chilas, Darosh, Gilgit, Kakul, Muzaffarabad, Parachinar.'));
  out.push(bulletP('Humid Zone (7):', 'Balakot, Ghari Dupatta, Islamabad, Jhelum, Kotli, Quetta, Zhob.'));
  out.push(bulletP('Arid / Semi-Arid Zone (5):', 'Faisalabad, Karachi, Mianwali, Sargodha, Sialkot.'));
  out.push(bulletP('Drought / Extreme Heat Zone (12):', 'Bahawalnagar, Bahawalpur, Chhor, D.I Khan, Dalbandin, Hyderabad, Jaccobabad (Jacobabad), Khanpur, Nawabshah, Nokkundi, Padidan, Panjgur.'));
  out.push(
    bodyP(
      'Excluded Stations in REMOVED_STATIONS Hash Set (filtered due to >15% missing data or insufficient 1961–1990 baseline coverage): Astore, Badin, Barkhan, Cherat, Chitral, Dir, Jiwani, Kalat, Khuzdar, Kohat, Lahore, Lasbella, Mohin Jodaro, Multan, Ormara, Passni/Pasni, Peshawar, Risalpur, Rohri, Saidu Sharif, and Sibbi.'
    )
  );

  out.push(subHeading('APPENDIX B: Data Format and How to Run the Project'));
  out.push(
    bodyP(
      'To reproduce the entire cleaning, machine learning, and web export pipeline from the workspace root directory, execute the following commands:'
    )
  );
  out.push(
    codeBlock([
      '1. Run the 5-stage Python ETL and ML forecasting pipeline:',
      '   python train.py',
      '',
      '2. Start the interactive Next.js web observatory:',
      '   npm install',
      '   npm run dev',
      '',
      '3. Open http://localhost:3000/dashboard in a web browser.',
    ])
  );

  return out.join('');
}

// ============================================================================
// OOXML PACKAGE FILES
// ============================================================================

function buildPackageFiles(bodyContent) {
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
  <Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
  <Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-officedocument.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
  <Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
  <Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable" Target="fontTable.xml"/>
</Relationships>`;

  const makeFooter = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr><w:jc w:val="center"/></w:pPr>
    <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:t>1</w:t></w:r>
    <w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>
  </w:p>
</w:ftr>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>
        <w:color w:val="000000"/>
        <w:sz w:val="24"/>
        <w:szCs w:val="24"/>
        <w:lang w:val="en-US"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:after="120" w:line="360" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
  </w:style>
</w:styles>`;

  const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:abstractNum w:abstractNumId="0">
    <w:multiLevelType w:val="singleLevel"/>
    <w:lvl w:ilvl="0">
      <w:start w:val="1"/>
      <w:numFmt w:val="bullet"/>
      <w:lvlText w:val="•"/>
      <w:lvlJc w:val="left"/>
      <w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>
      <w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:hint="default"/></w:rPr>
    </w:lvl>
  </w:abstractNum>
  <w:num w:numId="1">
    <w:abstractNumId w:val="0"/>
  </w:num>
</w:numbering>`;

  const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:zoom w:percent="100"/>
  <w:defaultTabStop w:val="720"/>
</w:settings>`;

  const fontTableXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:font w:name="Times New Roman">
    <w:charset w:val="00"/>
    <w:family w:val="roman"/>
    <w:pitch w:val="variable"/>
  </w:font>
  <w:font w:name="Courier New">
    <w:charset w:val="00"/>
    <w:family w:val="modern"/>
    <w:pitch w:val="fixed"/>
  </w:font>
</w:fonts>`;

  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>Pakistan Climate Change and Heatwave Research Observatory - DSA Project Report</dc:title>
  <dc:creator>Muhammad Sohaib, Syeda Fozia Fawad, Mahnoor Khalid</dc:creator>
  <dc:subject>Data Structures and Algorithms Course Project Report</dc:subject>
  <dcterms:created xsi:type="dcterms:W3CDTF">2026-12-17T00:00:00Z</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">2026-12-17T00:00:00Z</dcterms:modified>
</cp:coreProperties>`;

  const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Microsoft Office Word</Application>
  <Company>Salim Habib University</Company>
</Properties>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyContent}
    <w:sectPr>
      <w:footerReference w:type="default" r:id="rId3"/>
      <w:type w:val="nextPage"/>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
      <w:pgNumType w:fmt="decimal" w:start="1"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return {
    '[Content_Types].xml': contentTypesXml,
    '_rels/.rels': rootRelsXml,
    'docProps/core.xml': coreXml,
    'docProps/app.xml': appXml,
    'word/document.xml': documentXml,
    'word/_rels/document.xml.rels': docRelsXml,
    'word/styles.xml': stylesXml,
    'word/numbering.xml': numberingXml,
    'word/settings.xml': settingsXml,
    'word/fontTable.xml': fontTableXml,
    'word/footer1.xml': makeFooter(),
    'word/footer2.xml': makeFooter(),
  };
}

async function main() {
  console.log('Loading verified climate project metrics...');
  const metrics = loadProjectData();

  console.log('Building Word report body (zero tables, zero diagrams, zero images)...');
  const bodyContent = buildFrontMatter() + buildChapters(metrics);
  const files = buildPackageFiles(bodyContent);

  const zip = new JSZip();
  for (const [name, xml] of Object.entries(files)) {
    const valid = XMLValidator.validate(xml);
    if (valid !== true) {
      throw new Error(`Invalid XML generated in ${name}: ${JSON.stringify(valid)}`);
    }
    zip.file(name, xml, { createFolders: false });
  }

  const outBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  fs.writeFileSync(OUT_PATH, outBuf);
  const stat = fs.statSync(OUT_PATH);
  console.log(`SUCCESS: Wrote ${OUT_PATH} (${(stat.size / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error('FAILED:', err);
  process.exit(1);
});
