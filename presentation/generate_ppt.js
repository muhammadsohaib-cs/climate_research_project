'use strict';

const fs = require('fs');
const path = require('path');
const PptxGenJS = require('pptxgenjs');
const JSZip = require('jszip');
const { XMLValidator } = require('fast-xml-parser');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT_DIR, 'public', 'data', 'climate.json');
const OUT_PATH = path.join(ROOT_DIR, 'Pakistan_Climate_DSA_Presentation.pptx');

const IMG_MAP = path.join(ROOT_DIR, 'public', 'images', 'pakistan_climate_map_preview.png');
const IMG_STATION = path.join(ROOT_DIR, 'public', 'images', 'pmd_weather_station.png');
const IMG_GLACIER = path.join(ROOT_DIR, 'public', 'images', 'pakistan_glacier_heatwave.png');
const IMG_EVAL = path.join(ROOT_DIR, 'ml_forecast_evaluation.png');

// Theme palette matching app/globals.css, app/page.tsx, and app/dashboard/page.tsx
const C = {
  DARK_BG: '020617',       // slate-950
  DARK_CARD: '0F172A',     // slate-900
  DARK_BORDER: '1E293B',   // slate-800
  LIGHT_BG: 'F8FAFC',      // slate-50
  WHITE: 'FFFFFF',
  SOFT_BG: 'F1F5F9',       // slate-100
  BORDER: 'CBD5E1',        // slate-300
  BORDER_LIGHT: 'E2E8F0',  // slate-200
  INK: '0F172A',           // slate-900
  MUTED: '475569',         // slate-600
  SUBTLE: '64748B',        // slate-500
  LIGHT_TEXT: 'F8FAFC',    // slate-50
  LIGHT_MUTED: '94A3B8',   // slate-400
  ORANGE: 'EA580C',        // orange-600
  ORANGE_BRIGHT: 'F97316', // orange-500
  ORANGE_LIGHT: 'FFF7ED',  // orange-50
  AMBER: 'D97706',         // amber-600
  AMBER_LIGHT: 'FFFBEB',   // amber-50
  ROSE: 'E11D48',          // rose-600
  ROSE_BRIGHT: 'FB7185',   // rose-400
  ROSE_LIGHT: 'FFF1F2',    // rose-50
  CYAN: '0E7490',          // cyan-700
  CYAN_BRIGHT: '22D3EE',   // cyan-400
  CYAN_LIGHT: 'ECFEFF',    // cyan-50
  BLUE: '2563EB',          // blue-600
  BLUE_LIGHT: 'EFF6FF',    // blue-50
  EMERALD: '059669',       // emerald-600
  EMERALD_BRIGHT: '34D399',// emerald-400
  EMERALD_LIGHT: 'ECFDF5', // emerald-50
  PURPLE: '7C3AED',        // violet-600
  PURPLE_LIGHT: 'F5F3FF',  // violet-50
};

const FONT_HEAD = 'Segoe UI';
const FONT_BODY = 'Segoe UI';
const FONT_MONO = 'Consolas';
const TOTAL_SLIDES = 14;

function loadProjectMetrics() {
  const raw = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const nat = raw.station_data.National;
  const hist = nat.historical;

  // Decade averages for National
  const decadeBuckets = {};
  for (const row of hist) {
    const dec = `${Math.floor(row.year / 10) * 10}s`;
    if (!decadeBuckets[dec]) decadeBuckets[dec] = [];
    if (row.maxTemp != null) decadeBuckets[dec].push(row.maxTemp);
  }
  const decadeLabels = ['1960s', '1970s', '1980s', '1990s', '2000s', '2010s'];
  const decadeMaxAvgs = decadeLabels.map((d) => {
    const arr = decadeBuckets[d] || [28];
    return parseFloat((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2));
  });

  // Model winners across individual stations
  const stationKeys = Object.keys(raw.station_data).filter((k) => k !== 'National');
  const modelCounts = { LGB: 0, ENSEMBLE: 0, RF: 0, XGB: 0 };
  for (const s of stationKeys) {
    const m = raw.station_data[s].metrics?.selectedModelMax || 'ENSEMBLE';
    modelCounts[m] = (modelCounts[m] || 0) + 1;
  }

  // Top 5 hottest peak stations
  const peakList = stationKeys.map((s) => {
    let best = -Infinity;
    let yr = 1961;
    for (const h of raw.station_data[s].historical) {
      if (h.peakMaxTemp != null && h.peakMaxTemp > best) {
        best = h.peakMaxTemp;
        yr = h.year;
      }
    }
    return { station: s === 'Jaccobabad' ? 'Jacobabad' : s, peak: parseFloat(best.toFixed(1)), year: yr };
  }).sort((a, b) => b.peak - a.peak).slice(0, 5);

  const f2037 = nat.forecast.find((x) => x.year === 2037) || {};

  return {
    stationCount: stationKeys.length,
    totalLocations: raw.locations.length,
    histYears: hist.length,
    decadeLabels,
    decadeMaxAvgs,
    modelCounts,
    peakList,
    natMetrics: nat.metrics,
    f2037,
  };
}

function addTopGradientBar(slide, pres) {
  const segs = [
    { x: 0, w: 3.333, color: C.ORANGE },
    { x: 3.333, w: 3.333, color: C.AMBER },
    { x: 6.666, w: 3.334, color: C.ROSE },
    { x: 10.0, w: 3.333, color: C.CYAN },
  ];
  for (const s of segs) {
    slide.addShape(pres.ShapeType.rect, {
      x: s.x,
      y: 0,
      w: s.w,
      h: 0.07,
      fill: { color: s.color },
      line: { type: 'none' },
    });
  }
}

function addHeader(slide, pres, eyebrow, title, subtitle, dark = false, accent = C.ORANGE) {
  addTopGradientBar(slide, pres);

  // Eyebrow pill
  const pillW = Math.min(5.2, Math.max(2.6, eyebrow.length * 0.115 + 0.5));
  slide.addShape(pres.ShapeType.roundRect, {
    x: 0.55,
    y: 0.24,
    w: pillW,
    h: 0.30,
    rectRadius: 0.15,
    fill: { color: dark ? C.DARK_CARD : C.WHITE },
    line: { color: dark ? C.DARK_BORDER : C.BORDER_LIGHT, width: 1 },
    objectName: 'anim_g1_eyebrow',
  });
  slide.addText(eyebrow, {
    x: 0.55,
    y: 0.24,
    w: pillW,
    h: 0.30,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: accent,
    align: 'center',
    valign: 'middle',
    margin: 0,
    objectName: 'anim_g1_eyebrow_txt',
  });

  // Main slide title
  slide.addText(title, {
    x: 0.55,
    y: 0.58,
    w: 12.2,
    h: 0.46,
    fontFace: FONT_HEAD,
    fontSize: 23,
    bold: true,
    color: dark ? C.LIGHT_TEXT : C.INK,
    margin: 0,
    objectName: 'anim_g1_title',
  });

  if (subtitle) {
    slide.addText(subtitle, {
      x: 0.55,
      y: 1.03,
      w: 12.2,
      h: 0.28,
      fontFace: FONT_BODY,
      fontSize: 11.5,
      color: dark ? C.LIGHT_MUTED : C.MUTED,
      margin: 0,
      objectName: 'anim_g1_sub',
    });
  }
}

function addFooter(slide, pres, slideNum, dark = false) {
  slide.addShape(pres.ShapeType.line, {
    x: 0.55,
    y: 7.03,
    w: 12.23,
    h: 0,
    line: { color: dark ? C.DARK_BORDER : C.BORDER_LIGHT, width: 1 },
  });

  slide.addText('Pakistan Climate Research Observatory  •  DSA Project', {
    x: 0.55,
    y: 7.09,
    w: 5.5,
    h: 0.28,
    fontFace: FONT_BODY,
    fontSize: 9,
    color: dark ? C.LIGHT_MUTED : C.SUBTLE,
    margin: 0,
  });

  slide.addText('Software Engineering  |  Semester 3', {
    x: 5.0,
    y: 7.09,
    w: 4.5,
    h: 0.28,
    fontFace: FONT_MONO,
    fontSize: 9,
    color: dark ? C.LIGHT_MUTED : C.SUBTLE,
    align: 'center',
    margin: 0,
  });

  const numStr = `${String(slideNum).padStart(2, '0')} / ${TOTAL_SLIDES}`;
  slide.addShape(pres.ShapeType.roundRect, {
    x: 11.85,
    y: 7.09,
    w: 0.93,
    h: 0.26,
    rectRadius: 0.13,
    fill: { color: dark ? C.DARK_CARD : C.WHITE },
    line: { color: dark ? C.DARK_BORDER : C.BORDER_LIGHT, width: 1 },
  });
  slide.addText(numStr, {
    x: 11.85,
    y: 7.09,
    w: 0.93,
    h: 0.26,
    fontFace: FONT_MONO,
    fontSize: 9,
    bold: true,
    color: dark ? C.ORANGE_BRIGHT : C.ORANGE,
    align: 'center',
    valign: 'middle',
    margin: 0,
  });
}

function addCard(slide, pres, { x, y, w, h, dark = false, accentColor = null, topStrip = false, leftStrip = false, group = 'g2' }) {
  const tag = `anim_${group}_card`;
  slide.addShape(pres.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: dark ? C.DARK_CARD : C.WHITE },
    line: { color: dark ? C.DARK_BORDER : C.BORDER_LIGHT, width: 1.25 },
    objectName: tag,
  });
  if (accentColor && topStrip) {
    slide.addShape(pres.ShapeType.rect, {
      x: x + 0.08,
      y,
      w: w - 0.16,
      h: 0.06,
      fill: { color: accentColor },
      line: { type: 'none' },
      objectName: tag,
    });
  }
  if (accentColor && leftStrip) {
    slide.addShape(pres.ShapeType.rect, {
      x,
      y: y + 0.08,
      w: 0.07,
      h: h - 0.16,
      fill: { color: accentColor },
      line: { type: 'none' },
      objectName: tag,
    });
  }
}

function addPill(slide, pres, { x, y, w, h = 0.28, text, bgColor, textColor, borderColor = null, group = 'g2', fontSize = 9.5 }) {
  const tag = `anim_${group}_pill`;
  slide.addShape(pres.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.14,
    fill: { color: bgColor },
    line: borderColor ? { color: borderColor, width: 1 } : { type: 'none' },
    objectName: tag,
  });
  slide.addText(text, {
    x,
    y,
    w,
    h,
    fontFace: FONT_MONO,
    fontSize,
    bold: true,
    color: textColor,
    align: 'center',
    valign: 'middle',
    margin: 0,
    objectName: tag,
  });
}

// ============================================================================
// SLIDE BUILDERS (14 SLIDES)
// ============================================================================

function buildSlide1(pres) {
  const slide = pres.addSlide();
  slide.background = { color: C.DARK_BG };
  addTopGradientBar(slide, pres);

  // Subtle decorative glow shape on right behind image
  slide.addShape(pres.ShapeType.ellipse, {
    x: 8.1,
    y: 1.0,
    w: 4.8,
    h: 4.8,
    fill: { color: C.ORANGE, transparency: 88 },
    line: { type: 'none' },
  });

  // Left: Course Eyebrow
  addPill(slide, pres, {
    x: 0.65,
    y: 0.55,
    w: 4.75,
    h: 0.34,
    text: 'DATA STRUCTURES & ALGORITHMS PROJECT',
    bgColor: C.DARK_CARD,
    textColor: C.ORANGE_BRIGHT,
    borderColor: C.DARK_BORDER,
    group: 'g1',
    fontSize: 10,
  });

  // Hero Title
  slide.addText([
    { text: 'Pakistan Climate Change &\n', options: { color: C.LIGHT_TEXT, bold: true } },
    { text: 'Heatwave Research Observatory', options: { color: C.ORANGE_BRIGHT, bold: true } },
  ], {
    x: 0.65,
    y: 1.08,
    w: 7.3,
    h: 1.45,
    fontFace: FONT_HEAD,
    fontSize: 33,
    lineSpacingMultiple: 1.12,
    margin: 0,
    objectName: 'anim_g1_hero_title',
  });

  // Plain-English Subtitle
  slide.addText(
    'Turning 56 years of messy weather records (1961–2017) across 34 Pakistan weather stations into clean data, live interactive maps, and Machine Learning forecasts up to 2037.',
    {
      x: 0.65,
      y: 2.58,
      w: 7.1,
      h: 0.85,
      fontFace: FONT_BODY,
      fontSize: 13.5,
      color: C.LIGHT_MUTED,
      lineSpacingMultiple: 1.25,
      margin: 0,
      objectName: 'anim_g2_sub',
    }
  );

  // Quick Stat Pills row
  const stats = [
    { x: 0.65, label: '34 Stations + National', color: C.CYAN_BRIGHT },
    { x: 3.10, label: '21,184 Daily Records', color: C.EMERALD_BRIGHT },
    { x: 5.55, label: '2037 ML Forecasts', color: C.ROSE_BRIGHT },
  ];
  for (const st of stats) {
    addPill(slide, pres, {
      x: st.x,
      y: 3.58,
      w: 2.30,
      h: 0.32,
      text: st.label,
      bgColor: C.DARK_CARD,
      textColor: st.color,
      borderColor: C.DARK_BORDER,
      group: 'g2',
      fontSize: 9.5,
    });
  }

  // Group Members Card (Left Bottom)
  addCard(slide, pres, { x: 0.65, y: 4.18, w: 4.35, h: 2.65, dark: true, accentColor: C.ORANGE_BRIGHT, topStrip: true, group: 'g3' });
  slide.addText('GROUP MEMBERS', {
    x: 0.88,
    y: 4.34,
    w: 3.8,
    h: 0.28,
    fontFace: FONT_MONO,
    fontSize: 10,
    bold: true,
    color: C.ORANGE_BRIGHT,
    margin: 0,
    objectName: 'anim_g3_lbl',
  });

  const members = [
    { name: 'Muhammad Sohaib', id: 'F25BSE044' },
    { name: 'Syeda Fozia Fawad', id: 'F25BSE019' },
    { name: 'Mahnoor Khalid', id: 'F25BSE015' },
  ];
  members.forEach((m, i) => {
    const my = 4.74 + i * 0.63;
    slide.addShape(pres.ShapeType.roundRect, {
      x: 0.88,
      y: my,
      w: 3.88,
      h: 0.50,
      rectRadius: 0.08,
      fill: { color: C.DARK_BG },
      line: { color: C.DARK_BORDER, width: 1 },
      objectName: 'anim_g3_row',
    });
    slide.addText(m.name, {
      x: 1.02,
      y: my,
      w: 2.35,
      h: 0.50,
      fontFace: FONT_BODY,
      fontSize: 12,
      bold: true,
      color: C.LIGHT_TEXT,
      valign: 'middle',
      margin: 0,
      objectName: 'anim_g3_row',
    });
    slide.addText(m.id, {
      x: 3.40,
      y: my,
      w: 1.25,
      h: 0.50,
      fontFace: FONT_MONO,
      fontSize: 10.5,
      bold: true,
      color: C.CYAN_BRIGHT,
      align: 'right',
      valign: 'middle',
      margin: 0,
      objectName: 'anim_g3_row',
    });
  });

  // Submitted To & Department Card (Middle Bottom)
  addCard(slide, pres, { x: 5.20, y: 4.18, w: 2.75, h: 2.65, dark: true, accentColor: C.CYAN_BRIGHT, topStrip: true, group: 'g4' });
  slide.addText('SUBMITTED TO', {
    x: 5.42,
    y: 4.34,
    w: 2.3,
    h: 0.28,
    fontFace: FONT_MONO,
    fontSize: 10,
    bold: true,
    color: C.CYAN_BRIGHT,
    margin: 0,
    objectName: 'anim_g4_lbl',
  });
  slide.addText([
    { text: 'Mam Komal Nazir\n', options: { bold: true, fontSize: 13.5, color: C.LIGHT_TEXT } },
    { text: 'Sir Salman', options: { bold: true, fontSize: 13.5, color: C.LIGHT_TEXT } },
  ], {
    x: 5.42,
    y: 4.70,
    w: 2.35,
    h: 0.72,
    fontFace: FONT_BODY,
    lineSpacingMultiple: 1.3,
    margin: 0,
    objectName: 'anim_g4_profs',
  });

  slide.addShape(pres.ShapeType.line, {
    x: 5.42,
    y: 5.56,
    w: 2.3,
    h: 0,
    line: { color: C.DARK_BORDER, width: 1 },
    objectName: 'anim_g4_div',
  });

  slide.addText('DEPARTMENT & TERM', {
    x: 5.42,
    y: 5.70,
    w: 2.3,
    h: 0.24,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.EMERALD_BRIGHT,
    margin: 0,
    objectName: 'anim_g4_dept_lbl',
  });
  slide.addText('Software Engineering\nSemester 3', {
    x: 5.42,
    y: 5.98,
    w: 2.35,
    h: 0.65,
    fontFace: FONT_BODY,
    fontSize: 12.5,
    bold: true,
    color: C.LIGHT_TEXT,
    lineSpacingMultiple: 1.25,
    margin: 0,
    objectName: 'anim_g4_dept',
  });

  // Right: Framed Map Image (exact 1:1 aspect ratio 4.30 x 4.30)
  addCard(slide, pres, { x: 8.20, y: 0.72, w: 4.58, h: 6.11, dark: true, group: 'g3' });
  slide.addImage({
    path: IMG_MAP,
    x: 8.34,
    y: 0.86,
    w: 4.30,
    h: 4.30,
    objectName: 'anim_g3_map_img',
  });
  slide.addText('PEAK HEATWAVE RECORD', {
    x: 8.38,
    y: 5.32,
    w: 4.2,
    h: 0.24,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.ROSE_BRIGHT,
    margin: 0,
    objectName: 'anim_g3_map_cap1',
  });
  slide.addText('52.5°C in Jacobabad & Padidan', {
    x: 8.38,
    y: 5.58,
    w: 4.2,
    h: 0.36,
    fontFace: FONT_HEAD,
    fontSize: 14,
    bold: true,
    color: C.LIGHT_TEXT,
    margin: 0,
    objectName: 'anim_g3_map_cap2',
  });
  slide.addText('LiveGIS Station Network • 1961–2037 Horizon', {
    x: 8.38,
    y: 5.98,
    w: 4.2,
    h: 0.55,
    fontFace: FONT_BODY,
    fontSize: 10.5,
    color: C.LIGHT_MUTED,
    margin: 0,
    objectName: 'anim_g3_map_cap3',
  });
}

function buildSlide2(pres) {
  const slide = pres.addSlide();
  slide.background = { color: C.LIGHT_BG };
  addHeader(
    slide,
    pres,
    '01 • PROBLEM STATEMENT',
    'Why We Built This System: The Real-World & Data Challenge',
    'Starting from raw, error-filled government weather spreadsheets and turning them into clear answers.',
    false,
    C.ROSE
  );
  addFooter(slide, pres, 2, false);

  const problems = [
    {
      num: 'PROBLEM 1',
      title: 'Messy & Broken Weather Spreadsheets',
      desc: 'The raw 22.08 MB Excel file has 5 separate sheets with broken text like "***", "----", "-999", and fake dates (like Feb 30). 22 stations had too many missing days.',
      accent: C.ROSE,
      bg: C.ROSE_LIGHT,
      group: 'g2',
    },
    {
      num: 'PROBLEM 2',
      title: 'Over 3.5 Million Cells — Too Big for Humans',
      desc: 'Checking 21,184 daily rows across 167 columns by hand is impossible. Without fast Data Structures, switching cities or finding sudden heat jumps would lag.',
      accent: C.ORANGE,
      bg: C.ORANGE_LIGHT,
      group: 'g3',
    },
    {
      num: 'PROBLEM 3',
      title: 'Need Reliable Predictions for 2018–2037',
      desc: 'Knowing the past is not enough. Pakistan faces severe heatwaves and glacier melt — citizens and planners need clear 20-year forecasts with confidence ranges.',
      accent: C.CYAN,
      bg: C.CYAN_LIGHT,
      group: 'g4',
    },
  ];

  problems.forEach((p, idx) => {
    const py = 1.48 + idx * 1.48;
    addCard(slide, pres, { x: 0.55, y: py, w: 7.45, h: 1.32, dark: false, accentColor: p.accent, leftStrip: true, group: p.group });
    addPill(slide, pres, {
      x: 0.80,
      y: py + 0.16,
      w: 1.25,
      h: 0.26,
      text: p.num,
      bgColor: p.bg,
      textColor: p.accent,
      group: p.group,
      fontSize: 9,
    });
    slide.addText(p.title, {
      x: 2.18,
      y: py + 0.13,
      w: 5.65,
      h: 0.34,
      fontFace: FONT_HEAD,
      fontSize: 14,
      bold: true,
      color: C.INK,
      margin: 0,
      objectName: `anim_${p.group}_ptitle`,
    });
    slide.addText(p.desc, {
      x: 0.80,
      y: py + 0.52,
      w: 7.0,
      h: 0.68,
      fontFace: FONT_BODY,
      fontSize: 11,
      color: C.MUTED,
      lineSpacingMultiple: 1.22,
      margin: 0,
      objectName: `anim_${p.group}_pdesc`,
    });
  });

  // Bottom Solution Summary Banner (Left)
  addCard(slide, pres, { x: 0.55, y: 5.96, w: 7.45, h: 0.88, dark: true, accentColor: C.EMERALD_BRIGHT, leftStrip: true, group: 'g5' });
  slide.addText('OUR SOLUTION: PYTHON ETL + DSA ALGORITHMS + ML + NEXT.JS DASHBOARD', {
    x: 0.80,
    y: 6.06,
    w: 7.0,
    h: 0.24,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.EMERALD_BRIGHT,
    margin: 0,
    objectName: 'anim_g5_sol_lbl',
  });
  slide.addText(
    'Automated cleaning removes bad stations & outliers, Hash Maps deliver <1 ms lookups, and Ensemble ML predicts temperatures through 2037.',
    {
      x: 0.80,
      y: 6.32,
      w: 7.0,
      h: 0.44,
      fontFace: FONT_BODY,
      fontSize: 11,
      color: C.LIGHT_TEXT,
      margin: 0,
      objectName: 'anim_g5_sol_txt',
    }
  );

  // Right: Weather Station Image (1:1 exact aspect ratio 4.10 x 4.10 inside card)
  addCard(slide, pres, { x: 8.25, y: 1.48, w: 4.53, h: 5.36, dark: false, group: 'g3' });
  slide.addImage({
    path: IMG_STATION,
    x: 8.46,
    y: 1.66,
    w: 4.10,
    h: 4.10,
    objectName: 'anim_g3_station_img',
  });
  slide.addText('PMD METEOROLOGICAL OBSERVATORY', {
    x: 8.46,
    y: 5.88,
    w: 4.10,
    h: 0.24,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.ORANGE,
    margin: 0,
    objectName: 'anim_g3_cap1',
  });
  slide.addText('56 years of daily station logs from mountain peaks to coastal & desert plains.', {
    x: 8.46,
    y: 6.14,
    w: 4.10,
    h: 0.56,
    fontFace: FONT_BODY,
    fontSize: 10.5,
    color: C.MUTED,
    margin: 0,
    objectName: 'anim_g3_cap2',
  });
}

function buildSlide3(pres) {
  const slide = pres.addSlide();
  slide.background = { color: C.LIGHT_BG };
  addHeader(
    slide,
    pres,
    '02 • SYSTEM ARCHITECTURE',
    'How Raw Weather Files Become a Live Smart Website',
    'Our system works like a 5-step factory assembly line (a Directed Acyclic Graph — data flows cleanly forward with no loops).',
    false,
    C.ORANGE
  );
  addFooter(slide, pres, 3, false);

  const stages = [
    {
      step: 'STEP 01',
      title: 'Raw Excel Data',
      file: 'journal.pone...xlsx',
      plain: '5 sheets of daily weather logs (1961–2017) with missing & error values.',
      dsa: 'Multi-Sheet Table',
      color: C.ROSE,
      bg: C.ROSE_LIGHT,
    },
    {
      step: 'STEP 02',
      title: 'Clean & Filter',
      file: 'generate_corrected...',
      plain: 'Drops 22 weak stations, removes bad outliers, and fills short gaps.',
      dsa: 'Hash Set + Z-Score',
      color: C.ORANGE,
      bg: C.ORANGE_LIGHT,
    },
    {
      step: 'STEP 03',
      title: 'Yearly Summary',
      file: 'annual_aggregates.csv',
      plain: 'Turns 21,184 daily rows into 58 clean yearly averages & peak highs.',
      dsa: '2D Matrix + Window',
      color: C.AMBER,
      bg: C.AMBER_LIGHT,
    },
    {
      step: 'STEP 04',
      title: 'ML Predictions',
      file: 'ml_analysis.py',
      plain: 'Trains LightGBM, XGBoost & Random Forest to forecast 2018–2037.',
      dsa: 'Decision Trees + MC',
      color: C.CYAN,
      bg: C.CYAN_LIGHT,
    },
    {
      step: 'STEP 05',
      title: 'Live Web App',
      file: 'climate.json → Next.js',
      plain: 'Packages everything into fast JSON for instant maps & charts.',
      dsa: 'Hash Map O(1)',
      color: C.EMERALD,
      bg: C.EMERALD_LIGHT,
    },
  ];

  const cardW = 2.22;
  const gap = 0.28;
  const startX = 0.55;

  stages.forEach((st, i) => {
    const sx = startX + i * (cardW + gap);
    const grp = `g${Math.min(5, i + 2)}`;
    addCard(slide, pres, { x: sx, y: 1.56, w: cardW, h: 3.45, dark: false, accentColor: st.color, topStrip: true, group: grp });

    addPill(slide, pres, {
      x: sx + 0.16,
      y: 1.78,
      w: 0.95,
      h: 0.26,
      text: st.step,
      bgColor: st.bg,
      textColor: st.color,
      group: grp,
      fontSize: 9,
    });

    slide.addText(st.title, {
      x: sx + 0.16,
      y: 2.14,
      w: cardW - 0.32,
      h: 0.36,
      fontFace: FONT_HEAD,
      fontSize: 13.5,
      bold: true,
      color: C.INK,
      margin: 0,
      objectName: `anim_wipe_${grp}_title`,
    });

    slide.addText(st.file, {
      x: sx + 0.16,
      y: 2.52,
      w: cardW - 0.32,
      h: 0.26,
      fontFace: FONT_MONO,
      fontSize: 8.5,
      color: st.color,
      margin: 0,
      objectName: `anim_${grp}_file`,
    });

    slide.addText(st.plain, {
      x: sx + 0.16,
      y: 2.86,
      w: cardW - 0.32,
      h: 1.35,
      fontFace: FONT_BODY,
      fontSize: 10.5,
      color: C.MUTED,
      lineSpacingMultiple: 1.25,
      margin: 0,
      objectName: `anim_${grp}_plain`,
    });

    addPill(slide, pres, {
      x: sx + 0.16,
      y: 4.50,
      w: cardW - 0.32,
      h: 0.32,
      text: st.dsa,
      bgColor: C.SOFT_BG,
      textColor: C.INK,
      borderColor: C.BORDER_LIGHT,
      group: grp,
      fontSize: 9,
    });

    // Connector Arrow between cards
    if (i < stages.length - 1) {
      slide.addShape(pres.ShapeType.rightArrow, {
        x: sx + cardW + 0.04,
        y: 3.12,
        w: 0.20,
        h: 0.22,
        fill: { color: C.ORANGE },
        line: { type: 'none' },
        objectName: `anim_wipe_${grp}_arrow`,
      });
    }
  });

  // Bottom File Scale Strip
  addCard(slide, pres, { x: 0.55, y: 5.26, w: 12.23, h: 1.56, dark: true, accentColor: C.ORANGE_BRIGHT, leftStrip: true, group: 'g5' });
  slide.addText('DATA SHRINK & SPEEDUP ACROSS THE PIPELINE', {
    x: 0.82,
    y: 5.40,
    w: 8.0,
    h: 0.26,
    fontFace: FONT_MONO,
    fontSize: 10,
    bold: true,
    color: C.ORANGE_BRIGHT,
    margin: 0,
    objectName: 'anim_g5_scale_lbl',
  });

  const scaleMetrics = [
    { val: '22.08 MB', sub: 'Raw Excel (5 Sheets)', color: C.ROSE_BRIGHT },
    { val: '21,184 × 167', sub: 'Cleaned Daily CSV (13.62 MB)', color: C.ORANGE_BRIGHT },
    { val: '58 × 176', sub: 'Annual Matrix (0.14 MB)', color: C.CYAN_BRIGHT },
    { val: '1.83 MB JSON', sub: '35 Locations Ready in <1 ms', color: C.EMERALD_BRIGHT },
  ];
  scaleMetrics.forEach((m, idx) => {
    const mx = 0.82 + idx * 2.95;
    slide.addShape(pres.ShapeType.roundRect, {
      x: mx,
      y: 5.76,
      w: 2.75,
      h: 0.88,
      rectRadius: 0.08,
      fill: { color: C.DARK_BG },
      line: { color: C.DARK_BORDER, width: 1 },
      objectName: 'anim_g5_scale_box',
    });
    slide.addText(m.val, {
      x: mx + 0.14,
      y: 5.84,
      w: 2.47,
      h: 0.36,
      fontFace: FONT_MONO,
      fontSize: 14,
      bold: true,
      color: m.color,
      margin: 0,
      objectName: 'anim_g5_scale_box',
    });
    slide.addText(m.sub, {
      x: mx + 0.14,
      y: 6.24,
      w: 2.47,
      h: 0.30,
      fontFace: FONT_BODY,
      fontSize: 10,
      color: C.LIGHT_MUTED,
      margin: 0,
      objectName: 'anim_g5_scale_box',
    });
  });
}

function buildSlide4(pres) {
  const slide = pres.addSlide();
  slide.background = { color: C.LIGHT_BG };
  addHeader(
    slide,
    pres,
    '03 • DATA STRUCTURES — PART 1',
    'Core Containers: Arrays, Hash Maps, Sets & Sliding Windows',
    'Simple containers that keep millions of weather numbers organized and let our website respond instantly.',
    false,
    C.CYAN
  );
  addFooter(slide, pres, 4, false);

  const cards = [
    {
      x: 0.55, y: 1.48,
      badge: 'O(1) ACCESS',
      title: '1. 2D Matrix / NumPy Arrays',
      analogy: 'Like a giant numbered spreadsheet grid',
      what: 'Stores 21,184 days (rows) × 167 weather columns in contiguous memory so Python computes averages and trends in milliseconds.',
      where: 'Used in: cleaned_climate_data.csv & ml_analysis.py feature vectors',
      color: C.ORANGE,
      bg: C.ORANGE_LIGHT,
      group: 'g2',
    },
    {
      x: 6.78, y: 1.48,
      badge: 'O(1) LOOKUP',
      title: '2. Hash Maps (Dictionaries / Objects)',
      analogy: 'Like a phonebook — jump straight to a name',
      what: 'Maps every city name (e.g., "Karachi", "Islamabad") directly to its GPS coordinates, climate zone color, and 76-year data array.',
      where: 'Used in: STATION_COORDS, station_data[city], ml_metrics.json',
      color: C.CYAN,
      bg: C.CYAN_LIGHT,
      group: 'g3',
    },
    {
      x: 0.55, y: 4.25,
      badge: 'O(1) CHECK',
      title: '3. Hash Sets (Blocklist Filter)',
      analogy: 'Like a VIP security guest list check',
      what: 'Holds the 22 unreliable stations (like Chitral & Dir with >15% missing data). Checking if a station should be skipped takes 1 instant step.',
      where: 'Used in: REMOVED_STATIONS in Python & dashboard/page.tsx',
      color: C.ROSE,
      bg: C.ROSE_LIGHT,
      group: 'g4',
    },
    {
      x: 6.78, y: 4.25,
      badge: 'O(N) SLIDE',
      title: '4. Sliding Window (Queue / Buffer)',
      analogy: 'Like looking through a moving 10-year photo frame',
      what: 'Slides across years 1961→2017 to compute the 10-Year Rolling Average, and tracks the past 3 years (lag_k = 3) to feed ML predictions.',
      where: 'Used in: historicalWithRollingAvg & build_differenced_features()',
      color: C.EMERALD,
      bg: C.EMERALD_LIGHT,
      group: 'g5',
    },
  ];

  for (const c of cards) {
    addCard(slide, pres, { x: c.x, y: c.y, w: 6.0, h: 2.56, dark: false, accentColor: c.color, topStrip: true, group: c.group });
    slide.addText(c.title, {
      x: c.x + 0.22,
      y: c.y + 0.18,
      w: 4.15,
      h: 0.36,
      fontFace: FONT_HEAD,
      fontSize: 14.5,
      bold: true,
      color: C.INK,
      margin: 0,
      objectName: `anim_${c.group}_title`,
    });
    addPill(slide, pres, {
      x: c.x + 4.45,
      y: c.y + 0.20,
      w: 1.35,
      h: 0.28,
      text: c.badge,
      bgColor: c.bg,
      textColor: c.color,
      group: c.group,
      fontSize: 9,
    });

    // Analogy strip
    slide.addShape(pres.ShapeType.roundRect, {
      x: c.x + 0.22,
      y: c.y + 0.62,
      w: 5.56,
      h: 0.34,
      rectRadius: 0.06,
      fill: { color: C.SOFT_BG },
      line: { type: 'none' },
      objectName: `anim_${c.group}_analogy`,
    });
    slide.addText(`Simple Analogy: ${c.analogy}`, {
      x: c.x + 0.34,
      y: c.y + 0.62,
      w: 5.34,
      h: 0.34,
      fontFace: FONT_BODY,
      fontSize: 10.5,
      bold: true,
      italic: true,
      color: c.color,
      valign: 'middle',
      margin: 0,
      objectName: `anim_${c.group}_analogy`,
    });

    slide.addText(c.what, {
      x: c.x + 0.22,
      y: c.y + 1.06,
      w: 5.56,
      h: 0.92,
      fontFace: FONT_BODY,
      fontSize: 11,
      color: C.MUTED,
      lineSpacingMultiple: 1.25,
      margin: 0,
      objectName: `anim_${c.group}_desc`,
    });

    slide.addText(c.where, {
      x: c.x + 0.22,
      y: c.y + 2.12,
      w: 5.56,
      h: 0.26,
      fontFace: FONT_MONO,
      fontSize: 9,
      color: C.SUBTLE,
      margin: 0,
      objectName: `anim_${c.group}_code`,
    });
  }
}

function buildSlide5(pres) {
  const slide = pres.addSlide();
  slide.background = { color: C.LIGHT_BG };
  addHeader(
    slide,
    pres,
    '04 • DATA STRUCTURES — PART 2',
    'Trees, Graphs & Spatial Grids: Connecting Data & Forecasts',
    'How branching trees make AI predictions, how nested trees serve web data, and how grids map all of Pakistan.',
    false,
    C.PURPLE
  );
  addFooter(slide, pres, 5, false);

  // Left Pillar: Tree Structures
  addCard(slide, pres, { x: 0.55, y: 1.48, w: 6.0, h: 5.36, dark: false, accentColor: C.ORANGE, topStrip: true, group: 'g2' });
  addPill(slide, pres, {
    x: 0.80,
    y: 1.68,
    w: 2.1,
    h: 0.28,
    text: 'TREE STRUCTURES',
    bgColor: C.ORANGE_LIGHT,
    textColor: C.ORANGE,
    group: 'g2',
    fontSize: 9.5,
  });
  slide.addText('Decision Trees & Data Trees', {
    x: 0.80,
    y: 2.02,
    w: 5.4,
    h: 0.36,
    fontFace: FONT_HEAD,
    fontSize: 16,
    bold: true,
    color: C.INK,
    margin: 0,
    objectName: 'anim_g2_t_head',
  });

  const treeItems = [
    {
      title: 'Binary Decision Trees (Depth 3–4)',
      desc: 'Think of a "20 Questions" game: Is CO₂ rising? Was last year hot? Each split predicts next year\'s temperature change (ΔT) in O(depth) steps.',
      tag: 'LightGBM • XGBoost • Random Forest',
    },
    {
      title: 'Nested JSON Tree (climate.json)',
      desc: 'A 4-level folder tree: Root → station_data → City → historical / forecast / metrics. Keeps 1.83 MB neatly grouped for the browser.',
      tag: 'Depth-4 Key-Value Tree',
    },
    {
      title: 'React Virtual DOM Tree',
      desc: 'When you switch from Karachi to Gilgit, React compares only the changed chart branches instead of redrawing the entire web page.',
      tag: 'O(N) Diffing • Smooth UI',
    },
  ];
  treeItems.forEach((item, i) => {
    const ty = 2.52 + i * 1.38;
    slide.addShape(pres.ShapeType.roundRect, {
      x: 0.80,
      y: ty,
      w: 5.50,
      h: 1.22,
      rectRadius: 0.08,
      fill: { color: C.LIGHT_BG },
      line: { color: C.BORDER_LIGHT, width: 1 },
      objectName: 'anim_g3_tree_item',
    });
    slide.addText(item.title, {
      x: 0.96,
      y: ty + 0.10,
      w: 5.18,
      h: 0.28,
      fontFace: FONT_HEAD,
      fontSize: 12.5,
      bold: true,
      color: C.INK,
      margin: 0,
      objectName: 'anim_g3_tree_item',
    });
    slide.addText(item.desc, {
      x: 0.96,
      y: ty + 0.38,
      w: 5.18,
      h: 0.56,
      fontFace: FONT_BODY,
      fontSize: 10,
      color: C.MUTED,
      margin: 0,
      objectName: 'anim_g3_tree_item',
    });
    slide.addText(item.tag, {
      x: 0.96,
      y: ty + 0.94,
      w: 5.18,
      h: 0.22,
      fontFace: FONT_MONO,
      fontSize: 8.5,
      bold: true,
      color: C.ORANGE,
      margin: 0,
      objectName: 'anim_g3_tree_item',
    });
  });

  // Right Pillar: Graphs, Grids & Indexes
  addCard(slide, pres, { x: 6.78, y: 1.48, w: 6.0, h: 5.36, dark: false, accentColor: C.CYAN, topStrip: true, group: 'g3' });
  addPill(slide, pres, {
    x: 7.03,
    y: 1.68,
    w: 2.45,
    h: 0.28,
    text: 'GRAPHS, GRIDS & INDEXES',
    bgColor: C.CYAN_LIGHT,
    textColor: C.CYAN,
    group: 'g3',
    fontSize: 9.5,
  });
  slide.addText('Spatial Grids & Directed Workflows', {
    x: 7.03,
    y: 2.02,
    w: 5.4,
    h: 0.36,
    fontFace: FONT_HEAD,
    fontSize: 16,
    bold: true,
    color: C.INK,
    margin: 0,
    objectName: 'anim_g3_g_head',
  });

  const graphItems = [
    {
      title: 'Pipeline DAG (Directed Acyclic Graph)',
      desc: 'In train.py, each step depends strictly on the previous step (Clean → Tabular → Train ML → Export JSON), guaranteeing zero circular errors.',
      tag: '5-Stage One-Way Execution Graph',
    },
    {
      title: '2D Spatial Weather Grid (27 × 34 Mesh)',
      desc: 'In data_prep.py, station coordinates (Lat/Lon) are mapped onto a 27×34 Pakistan grid using Thin-Plate Spline interpolation to fill empty map areas.',
      tag: '918 Geographic Grid Cells (24°–37°N)',
    },
    {
      title: 'Sorted DatetimeIndex (B-Tree Style)',
      desc: 'Once daily dates are parsed and sorted, slicing any period like the 1961–1990 baseline runs in O(log N) binary search time.',
      tag: 'Fast Time-Range Slicing • O(log N)',
    },
  ];
  graphItems.forEach((item, i) => {
    const gy = 2.52 + i * 1.38;
    slide.addShape(pres.ShapeType.roundRect, {
      x: 7.03,
      y: gy,
      w: 5.50,
      h: 1.22,
      rectRadius: 0.08,
      fill: { color: C.LIGHT_BG },
      line: { color: C.BORDER_LIGHT, width: 1 },
      objectName: 'anim_g4_graph_item',
    });
    slide.addText(item.title, {
      x: 7.19,
      y: gy + 0.10,
      w: 5.18,
      h: 0.28,
      fontFace: FONT_HEAD,
      fontSize: 12.5,
      bold: true,
      color: C.INK,
      margin: 0,
      objectName: 'anim_g4_graph_item',
    });
    slide.addText(item.desc, {
      x: 7.19,
      y: gy + 0.38,
      w: 5.18,
      h: 0.56,
      fontFace: FONT_BODY,
      fontSize: 10,
      color: C.MUTED,
      margin: 0,
      objectName: 'anim_g4_graph_item',
    });
    slide.addText(item.tag, {
      x: 7.19,
      y: gy + 0.94,
      w: 5.18,
      h: 0.22,
      fontFace: FONT_MONO,
      fontSize: 8.5,
      bold: true,
      color: C.CYAN,
      margin: 0,
      objectName: 'anim_g4_graph_item',
    });
  });
}

function buildSlide6(pres) {
  const slide = pres.addSlide();
  slide.background = { color: C.LIGHT_BG };
  addHeader(
    slide,
    pres,
    '05 • SORTING TECHNIQUES',
    '4 Ways Sorting Powers Cleaning, ML & Live Rankings',
    'Sorting is not just for putting numbers in order — it unlocks fast search, accurate AI splits, and instant rankings.',
    false,
    C.AMBER
  );
  addFooter(slide, pres, 6, false);

  const sorts = [
    {
      x: 0.55, y: 1.48,
      algo: 'TIMSORT  •  O(N log N)',
      title: '1. Chronological Date Sorting',
      plain: 'Before averaging or filling missing days, we sort all 21,184 weather dates from 1961 to 2017 using Python/Pandas Timsort (a hybrid of Merge Sort + Insertion Sort).',
      why: 'Why it matters: Time-based gap filling and binary search only work when dates are strictly in order!',
      color: C.ORANGE,
      bg: C.ORANGE_LIGHT,
      group: 'g2',
    },
    {
      x: 6.78, y: 1.48,
      algo: 'HISTOGRAM / PRESORT  •  O(N log N)',
      title: '2. Decision Tree Split Sorting',
      plain: 'Inside XGBoost and LightGBM, every feature (like CO₂ or last year\'s temp) is sorted or bucketed into histograms to test which cutoff splits warm vs cool years best.',
      why: 'Why it matters: LightGBM\'s histogram sorting makes training 60 trees super fast even across 35 locations.',
      color: C.CYAN,
      bg: C.CYAN_LIGHT,
      group: 'g3',
    },
    {
      x: 0.55, y: 4.25,
      algo: 'COMPARATOR SORT  •  O(Y log Y)',
      title: '3. Custom Comparator Ranking (Top-K)',
      plain: 'On the dashboard, we compute year-to-year temperature jumps (|curr - prev|), sort them with a custom comparator, and highlight the Top 3 biggest shifts on the chart.',
      why: 'Why it matters: Lets any user spot sudden heatwave spikes or drops at a single glance.',
      color: C.ROSE,
      bg: C.ROSE_LIGHT,
      group: 'g4',
    },
    {
      x: 6.78, y: 4.25,
      algo: 'INTROSELECT  •  O(S) AVG',
      title: '4. Quickselect for Confidence Bounds',
      plain: 'We run 200 Monte Carlo future simulations per year. NumPy uses Introselect (a smart Quickselect) to grab the 5th and 95th percentile values without sorting the whole array.',
      why: 'Why it matters: Draws the 95% shaded uncertainty band around our 2018–2037 forecast curves!',
      color: C.EMERALD,
      bg: C.EMERALD_LIGHT,
      group: 'g5',
    },
  ];

  for (const s of sorts) {
    addCard(slide, pres, { x: s.x, y: s.y, w: 6.0, h: 2.56, dark: false, accentColor: s.color, leftStrip: true, group: s.group });
    addPill(slide, pres, {
      x: s.x + 0.24,
      y: s.y + 0.18,
      w: 2.65,
      h: 0.26,
      text: s.algo,
      bgColor: s.bg,
      textColor: s.color,
      group: s.group,
      fontSize: 8.5,
    });
    slide.addText(s.title, {
      x: s.x + 0.24,
      y: s.y + 0.52,
      w: 5.54,
      h: 0.34,
      fontFace: FONT_HEAD,
      fontSize: 14.5,
      bold: true,
      color: C.INK,
      margin: 0,
      objectName: `anim_${s.group}_stitle`,
    });
    slide.addText(s.plain, {
      x: s.x + 0.24,
      y: s.y + 0.90,
      w: 5.54,
      h: 0.96,
      fontFace: FONT_BODY,
      fontSize: 10.8,
      color: C.MUTED,
      lineSpacingMultiple: 1.24,
      margin: 0,
      objectName: `anim_${s.group}_splain`,
    });
    slide.addShape(pres.ShapeType.roundRect, {
      x: s.x + 0.24,
      y: s.y + 1.94,
      w: 5.54,
      h: 0.44,
      rectRadius: 0.06,
      fill: { color: C.SOFT_BG },
      line: { type: 'none' },
      objectName: `anim_${s.group}_swhy`,
    });
    slide.addText(s.why, {
      x: s.x + 0.34,
      y: s.y + 1.94,
      w: 5.34,
      h: 0.44,
      fontFace: FONT_BODY,
      fontSize: 9.8,
      bold: true,
      color: s.color,
      valign: 'middle',
      margin: 0,
      objectName: `anim_${s.group}_swhy`,
    });
  }
}

function buildSlide7(pres) {
  const slide = pres.addSlide();
  slide.background = { color: C.LIGHT_BG };
  addHeader(
    slide,
    pres,
    '06 • DSA IN DATA CLEANING',
    'How Algorithms Fix 21,184 Messy Days Without Fake Data',
    'Step-by-step cleaning rules in generate_corrected_climate_dataset.py ensure high scientific accuracy.',
    false,
    C.EMERALD
  );
  addFooter(slide, pres, 7, false);

  const algos = [
    {
      title: '1. k-Way Merge Join across 5 Sheets',
      badge: 'O(N)',
      desc: 'Aligns stations from all 5 regional Excel sheets onto one shared timeline by matching each exact Date key.',
      color: C.ORANGE,
      group: 'g2',
    },
    {
      title: '2. Monthly Z-Score Outlier Filter',
      badge: 'O(N)',
      desc: 'Checks each day against its own calendar month (|Z| > 3.8) and physical bounds (-30°C to 56°C) to catch broken sensor spikes.',
      color: C.ROSE,
      group: 'g3',
    },
    {
      title: '3. Bounded Two-Pointer Interpolation',
      badge: 'O(N)',
      desc: 'Fills short missing gaps (limit = 14 days max) using neighboring valid days — stopping winter temperatures from bleeding into summer!',
      color: C.CYAN,
      group: 'g4',
    },
    {
      title: '4. Completeness Gate & Baseline Slicing',
      badge: 'O(N)',
      desc: 'Drops incomplete months (<15 days), incomplete years (<10 months), and incomplete final years, then isolates 1961–1990 as our normal baseline.',
      color: C.EMERALD,
      group: 'g5',
    },
  ];

  algos.forEach((a, i) => {
    const ay = 1.48 + i * 1.36;
    addCard(slide, pres, { x: 0.55, y: ay, w: 7.35, h: 1.22, dark: false, accentColor: a.color, leftStrip: true, group: a.group });
    slide.addText(a.title, {
      x: 0.80,
      y: ay + 0.14,
      w: 5.75,
      h: 0.30,
      fontFace: FONT_HEAD,
      fontSize: 13.5,
      bold: true,
      color: C.INK,
      margin: 0,
      objectName: `anim_${a.group}_atitle`,
    });
    addPill(slide, pres, {
      x: 6.72,
      y: ay + 0.15,
      w: 0.96,
      h: 0.26,
      text: a.badge,
      bgColor: C.SOFT_BG,
      textColor: a.color,
      group: a.group,
      fontSize: 9.5,
    });
    slide.addText(a.desc, {
      x: 0.80,
      y: ay + 0.50,
      w: 6.90,
      h: 0.62,
      fontFace: FONT_BODY,
      fontSize: 10.8,
      color: C.MUTED,
      lineSpacingMultiple: 1.2,
      margin: 0,
      objectName: `anim_${a.group}_adesc`,
    });
  });

  // Right: Visual Before vs After Cleaning Panel
  addCard(slide, pres, { x: 8.15, y: 1.48, w: 4.63, h: 5.32, dark: true, accentColor: C.EMERALD_BRIGHT, topStrip: true, group: 'g3' });
  slide.addText('BEFORE VS AFTER CLEANING', {
    x: 8.40,
    y: 1.70,
    w: 4.15,
    h: 0.28,
    fontFace: FONT_MONO,
    fontSize: 10,
    bold: true,
    color: C.EMERALD_BRIGHT,
    margin: 0,
    objectName: 'anim_g3_ba_hdr',
  });

  // Before Box
  slide.addShape(pres.ShapeType.roundRect, {
    x: 8.40,
    y: 2.08,
    w: 4.13,
    h: 1.88,
    rectRadius: 0.08,
    fill: { color: C.DARK_BG },
    line: { color: C.ROSE, width: 1.2 },
    objectName: 'anim_g3_before',
  });
  slide.addText('RAW EXCEL DATA (MESSY)', {
    x: 8.58,
    y: 2.20,
    w: 3.7,
    h: 0.26,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.ROSE_BRIGHT,
    margin: 0,
    objectName: 'anim_g3_before',
  });
  slide.addText(
    '• 56 raw stations (many half-empty)\n• Text errors: "***", "----", "-999"\n• Fake calendar dates (Feb 30)\n• Sudden fake drops from partial final year',
    {
      x: 8.58,
      y: 2.52,
      w: 3.78,
      h: 1.32,
      fontFace: FONT_BODY,
      fontSize: 10.5,
      color: C.LIGHT_MUTED,
      lineSpacingMultiple: 1.32,
      margin: 0,
      objectName: 'anim_g3_before',
    }
  );

  // Down Arrow
  slide.addShape(pres.ShapeType.downArrow, {
    x: 10.28,
    y: 4.08,
    w: 0.36,
    h: 0.32,
    fill: { color: C.EMERALD_BRIGHT },
    line: { type: 'none' },
    objectName: 'anim_g4_darrow',
  });

  // After Box
  slide.addShape(pres.ShapeType.roundRect, {
    x: 8.40,
    y: 4.52,
    w: 4.13,
    h: 2.04,
    rectRadius: 0.08,
    fill: { color: C.DARK_BG },
    line: { color: C.EMERALD_BRIGHT, width: 1.2 },
    objectName: 'anim_g4_after',
  });
  slide.addText('CLEANED DATASET (TRUSTED)', {
    x: 8.58,
    y: 4.64,
    w: 3.7,
    h: 0.26,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.EMERALD_BRIGHT,
    margin: 0,
    objectName: 'anim_g4_after',
  });
  slide.addText(
    '• 34 verified stations + National Avg\n• 21,184 valid daily rows (1961–2017)\n• 4 metrics: Max, Peak, Summer, Min\n• Zero NaNs in final ML feature matrix',
    {
      x: 8.58,
      y: 4.96,
      w: 3.78,
      h: 1.44,
      fontFace: FONT_BODY,
      fontSize: 10.5,
      color: C.LIGHT_TEXT,
      lineSpacingMultiple: 1.32,
      margin: 0,
      objectName: 'anim_g4_after',
    }
  );
}

function buildSlide8(pres, metrics) {
  const slide = pres.addSlide();
  slide.background = { color: C.LIGHT_BG };
  addHeader(
    slide,
    pres,
    '07 • MACHINE LEARNING MODELS',
    'How Our AI Learns: A Committee of 60 Decision Trees',
    'Instead of guessing with one formula, multiple tree models compete fairly per city and the most accurate one wins.',
    false,
    C.CYAN
  );
  addFooter(slide, pres, 8, false);

  // Left side: 3 layman cards explaining ML pipeline
  const mlCards = [
    {
      title: '4 Competing Tree Models (60 Trees Each)',
      desc: '• LightGBM & XGBoost: Each new tree fixes the mistakes of the previous tree (Gradient Boosting).\n• Random Forest: 60 independent trees vote together.\n• Weighted Ensemble: 40% XGB + 40% LGB + 20% RF.',
      color: C.ORANGE,
      group: 'g2',
      h: 1.72,
      y: 1.48,
    },
    {
      title: 'Why Predict Change (ΔT) Instead of Raw Temp?',
      desc: 'Standard trees cannot predict numbers higher than past records! By predicting year-to-year change ΔT = T(t) − T(t−1) using CO₂, Volcano AOD, El Niño cycles & 3-year lags, temperatures can keep rising naturally.',
      color: C.CYAN,
      group: 'g3',
      h: 1.72,
      y: 3.34,
    },
    {
      title: 'Fair Testing: 5-Fold TimeSeriesSplit',
      desc: 'Never peeks into the future! Trains on older years (e.g., 1961–1995) and tests on newer years (1996–2000), repeating 5 times. Lowest CV RMSE picks the winner.',
      color: C.EMERALD,
      group: 'g4',
      h: 1.62,
      y: 5.20,
    },
  ];

  for (const mc of mlCards) {
    addCard(slide, pres, { x: 0.55, y: mc.y, w: 6.25, h: mc.h, dark: false, accentColor: mc.color, leftStrip: true, group: mc.group });
    slide.addText(mc.title, {
      x: 0.80,
      y: mc.y + 0.14,
      w: 5.80,
      h: 0.32,
      fontFace: FONT_HEAD,
      fontSize: 13.5,
      bold: true,
      color: C.INK,
      margin: 0,
      objectName: `anim_${mc.group}_mtitle`,
    });
    slide.addText(mc.desc, {
      x: 0.80,
      y: mc.y + 0.50,
      w: 5.80,
      h: mc.h - 0.60,
      fontFace: FONT_BODY,
      fontSize: 10.6,
      color: C.MUTED,
      lineSpacingMultiple: 1.24,
      margin: 0,
      objectName: `anim_${mc.group}_mdesc`,
    });
  }

  // Right side: Native Bar Chart of Model Winners across 34 stations + RMSE summary
  addCard(slide, pres, { x: 7.05, y: 1.48, w: 5.73, h: 5.34, dark: false, accentColor: C.CYAN, topStrip: true, group: 'g3' });
  slide.addText('WINNING MAX-TEMP MODEL ACROSS 34 STATIONS', {
    x: 7.28,
    y: 1.68,
    w: 5.25,
    h: 0.28,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.CYAN,
    margin: 0,
    objectName: 'anim_g3_chart_hdr',
  });

  const mc = metrics.modelCounts;
  slide.addChart(
    pres.ChartType.bar,
    [
      {
        name: 'Stations Won (Best CV RMSE)',
        labels: ['LightGBM', 'Ensemble', 'Random Forest', 'XGBoost'],
        values: [mc.LGB || 17, mc.ENSEMBLE || 10, mc.RF || 6, mc.XGB || 1],
      },
    ],
    {
      x: 7.22,
      y: 2.02,
      w: 5.38,
      h: 3.30,
      barDir: 'col',
      barGrouping: 'clustered',
      chartColors: [C.CYAN],
      showLegend: false,
      showTitle: false,
      showValue: true,
      dataLabelPosition: 'outEnd',
      dataLabelFontFace: FONT_MONO,
      dataLabelFontSize: 11,
      dataLabelColor: C.INK,
      catAxisLabelFontFace: FONT_BODY,
      catAxisLabelFontSize: 10.5,
      catAxisLabelColor: C.INK,
      valAxisMinVal: 0,
      valAxisMaxVal: 20,
      valAxisMajorUnit: 5,
      valAxisLabelFontFace: FONT_MONO,
      valAxisLabelFontSize: 9.5,
      valAxisLabelColor: C.MUTED,
      valGridLine: { color: C.BORDER_LIGHT, style: 'dash', size: 0.75 },
      objectName: 'anim_g3_model_chart',
    }
  );

  // National CV Accuracy Pill Row at bottom of right card
  slide.addShape(pres.ShapeType.roundRect, {
    x: 7.28,
    y: 5.48,
    w: 5.26,
    h: 1.15,
    rectRadius: 0.08,
    fill: { color: C.DARK_BG },
    line: { color: C.DARK_BORDER, width: 1 },
    objectName: 'anim_g4_rmse_box',
  });
  slide.addText('NATIONAL MODEL ACCURACY (5-FOLD TIME-SERIES CV)', {
    x: 7.45,
    y: 5.58,
    w: 4.9,
    h: 0.24,
    fontFace: FONT_MONO,
    fontSize: 9,
    bold: true,
    color: C.CYAN_BRIGHT,
    margin: 0,
    objectName: 'anim_g4_rmse_box',
  });
  slide.addText(
    `Mean Max (LightGBM):  RMSE ${metrics.natMetrics.cvRmseMax}°C  |  MAE ${metrics.natMetrics.cvMaeMax}°C\n` +
    `Mean Min (Ensemble):  RMSE ${metrics.natMetrics.cvRmseMin}°C  |  MAE ${metrics.natMetrics.cvMaeMin}°C`,
    {
      x: 7.45,
      y: 5.88,
      w: 4.95,
      h: 0.64,
      fontFace: FONT_MONO,
      fontSize: 10.5,
      color: C.LIGHT_TEXT,
      lineSpacingMultiple: 1.35,
      margin: 0,
      objectName: 'anim_g4_rmse_box',
    }
  );
}

function buildSlide9(pres, metrics) {
  const slide = pres.addSlide();
  slide.background = { color: C.LIGHT_BG };
  addHeader(
    slide,
    pres,
    '08 • HISTORICAL TRENDS (1961–2017)',
    '56 Years of Warming: How Pakistan\'s Climate Has Shifted',
    'Comparing every decade against the 1961–1990 normal baseline (28.21°C) shows a clear warming climb.',
    false,
    C.ORANGE
  );
  addFooter(slide, pres, 9, false);

  // Left: Native Column Chart of Decade-by-Decade Mean Max Temp
  addCard(slide, pres, { x: 0.55, y: 1.48, w: 6.75, h: 5.34, dark: false, accentColor: C.ORANGE, topStrip: true, group: 'g2' });
  slide.addText('NATIONAL MEAN MAX TEMPERATURE BY DECADE (°C)', {
    x: 0.80,
    y: 1.68,
    w: 6.25,
    h: 0.28,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.ORANGE,
    margin: 0,
    objectName: 'anim_g2_dec_hdr',
  });

  slide.addChart(
    pres.ChartType.bar,
    [
      {
        name: 'Decade Avg Max Temp (°C)',
        labels: metrics.decadeLabels,
        values: metrics.decadeMaxAvgs,
      },
    ],
    {
      x: 0.72,
      y: 2.02,
      w: 6.40,
      h: 4.05,
      barDir: 'col',
      barGrouping: 'clustered',
      chartColors: [C.ORANGE],
      showLegend: false,
      showTitle: false,
      showValue: true,
      dataLabelPosition: 'outEnd',
      dataLabelFormatCode: '0.00',
      dataLabelFontFace: FONT_MONO,
      dataLabelFontSize: 10.5,
      dataLabelColor: C.INK,
      catAxisLabelFontFace: FONT_MONO,
      catAxisLabelFontSize: 10.5,
      catAxisLabelColor: C.INK,
      valAxisMinVal: 27.0,
      valAxisMaxVal: 29.6,
      valAxisMajorUnit: 0.5,
      valAxisLabelFontFace: FONT_MONO,
      valAxisLabelFontSize: 9.5,
      valAxisLabelColor: C.MUTED,
      valGridLine: { color: C.BORDER_LIGHT, style: 'dash', size: 0.75 },
      objectName: 'anim_g2_dec_chart',
    }
  );

  slide.addText('Baseline (1961–1990) = 28.21°C  |  2000s peaked at 29.11°C (+0.90°C above baseline)', {
    x: 0.80,
    y: 6.28,
    w: 6.25,
    h: 0.36,
    fontFace: FONT_BODY,
    fontSize: 10.5,
    bold: true,
    color: C.ROSE,
    margin: 0,
    objectName: 'anim_g2_dec_note',
  });

  // Right Top: 3 Trend Cards
  const trends = [
    {
      label: 'ANNUAL MEAN MAX TREND',
      val: `+${metrics.natMetrics.maxTrendPerDecade}°C / decade`,
      sub: 'Steady long-term daytime warming across Pakistan\'s stations.',
      color: C.ORANGE,
      group: 'g3',
    },
    {
      label: 'EXTREME PEAK HEAT TREND',
      val: `+${metrics.natMetrics.peakTrendPerDecade}°C / decade`,
      sub: 'Hottest single-day heatwaves are getting more intense every 10 years.',
      color: C.ROSE,
      group: 'g4',
    },
    {
      label: 'MEAN MINIMUM TEMP TREND',
      val: `+${metrics.natMetrics.minTrendPerDecade}°C / decade`,
      sub: 'Nights are warming more slowly nationally, widening daily temp swings.',
      color: C.BLUE,
      group: 'g4',
    },
  ];
  trends.forEach((t, i) => {
    const ty = 1.48 + i * 1.18;
    addCard(slide, pres, { x: 7.55, y: ty, w: 5.23, h: 1.06, dark: false, accentColor: t.color, leftStrip: true, group: t.group });
    slide.addText(t.label, {
      x: 7.78,
      y: ty + 0.12,
      w: 2.6,
      h: 0.22,
      fontFace: FONT_MONO,
      fontSize: 8.5,
      bold: true,
      color: t.color,
      margin: 0,
      objectName: `anim_${t.group}_tlbl`,
    });
    slide.addText(t.val, {
      x: 10.30,
      y: ty + 0.08,
      w: 2.30,
      h: 0.32,
      fontFace: FONT_MONO,
      fontSize: 13.5,
      bold: true,
      color: C.INK,
      align: 'right',
      margin: 0,
      objectName: `anim_${t.group}_tval`,
    });
    slide.addText(t.sub, {
      x: 7.78,
      y: ty + 0.44,
      w: 4.82,
      h: 0.50,
      fontFace: FONT_BODY,
      fontSize: 10.2,
      color: C.MUTED,
      margin: 0,
      objectName: `anim_${t.group}_tsub`,
    });
  });

  // Right Bottom: Glacier-Heatwave visual card (square 1.56 x 1.56 image on left + text on right)
  addCard(slide, pres, { x: 7.55, y: 5.04, w: 5.23, h: 1.78, dark: true, group: 'g5' });
  slide.addImage({
    path: IMG_GLACIER,
    x: 7.68,
    y: 5.15,
    w: 1.56,
    h: 1.56,
    objectName: 'anim_g5_glacier_img',
  });
  slide.addText('WHY ROLLING AVERAGES MATTER', {
    x: 9.40,
    y: 5.22,
    w: 3.22,
    h: 0.24,
    fontFace: FONT_MONO,
    fontSize: 9,
    bold: true,
    color: C.CYAN_BRIGHT,
    margin: 0,
    objectName: 'anim_g5_glacier_txt',
  });
  slide.addText(
    'Single years bounce up and down due to El Niño or rain. Our 10-Year Sliding Window smooths the noise to reveal the true warming climb affecting glaciers & farms.',
    {
      x: 9.40,
      y: 5.50,
      w: 3.22,
      h: 1.18,
      fontFace: FONT_BODY,
      fontSize: 10.2,
      color: C.LIGHT_TEXT,
      lineSpacingMultiple: 1.24,
      margin: 0,
      objectName: 'anim_g5_glacier_txt',
    }
  );
}

function buildSlide10(pres, metrics) {
  const slide = pres.addSlide();
  slide.background = { color: C.LIGHT_BG };
  addHeader(
    slide,
    pres,
    '09 • FUTURE PREDICTIONS (2018–2037)',
    'Forecasting Next 20 Years With 200 Monte Carlo Simulations',
    'Real output from ml_analysis.py showing predicted Max, Min & Extreme Peak temperatures with 95% confidence bands.',
    false,
    C.CYAN
  );
  addFooter(slide, pres, 10, false);

  // Left: Real ml_forecast_evaluation.png (3600x3000 -> exact 1.2:1 ratio => 6.42 x 5.35)
  addCard(slide, pres, { x: 0.55, y: 1.44, w: 6.66, h: 5.44, dark: false, group: 'g2' });
  slide.addImage({
    path: IMG_EVAL,
    x: 0.67,
    y: 1.52,
    w: 6.36,
    h: 5.30,
    objectName: 'anim_g2_eval_img',
  });

  // Right Top: Layman Explanation of Monte Carlo Bands
  addCard(slide, pres, { x: 7.42, y: 1.44, w: 5.36, h: 2.38, dark: false, accentColor: C.CYAN, topStrip: true, group: 'g3' });
  addPill(slide, pres, {
    x: 7.64,
    y: 1.62,
    w: 2.35,
    h: 0.26,
    text: 'PLAIN ENGLISH EXPLANATION',
    bgColor: C.CYAN_LIGHT,
    textColor: C.CYAN,
    group: 'g3',
    fontSize: 8.5,
  });
  slide.addText('What are those shaded bands on the chart?', {
    x: 7.64,
    y: 1.94,
    w: 4.92,
    h: 0.30,
    fontFace: FONT_HEAD,
    fontSize: 13.5,
    bold: true,
    color: C.INK,
    margin: 0,
    objectName: 'anim_g3_mc_title',
  });
  slide.addText(
    'Instead of giving just one risky guess, our engine rolls the dice 200 times (Monte Carlo) by adding real historical weather surprises back into the forecast.\n\n• Dashed Line = Most likely path (Mean Forecast)\n• Shaded Band = 95% Confidence Range (5th to 95th percentile)',
    {
      x: 7.64,
      y: 2.28,
      w: 4.92,
      h: 1.44,
      fontFace: FONT_BODY,
      fontSize: 10.3,
      color: C.MUTED,
      lineSpacingMultiple: 1.2,
      margin: 0,
      objectName: 'anim_g3_mc_desc',
    }
  );

  // Right Bottom: 2037 Forecast Numbers Table
  addCard(slide, pres, { x: 7.42, y: 3.98, w: 5.36, h: 2.90, dark: true, accentColor: C.ORANGE_BRIGHT, topStrip: true, group: 'g4' });
  slide.addText('2037 PROJECTED TARGETS (NATIONAL & CITIES)', {
    x: 7.64,
    y: 4.14,
    w: 4.95,
    h: 0.26,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.ORANGE_BRIGHT,
    margin: 0,
    objectName: 'anim_g4_f_hdr',
  });

  const f = metrics.f2037;
  const rows = [
    [
      { text: 'Metric / Station', options: { bold: true, color: C.CYAN_BRIGHT, fill: { color: C.DARK_BG } } },
      { text: '2037 Forecast', options: { bold: true, color: C.CYAN_BRIGHT, fill: { color: C.DARK_BG } } },
      { text: '95% Range / Note', options: { bold: true, color: C.CYAN_BRIGHT, fill: { color: C.DARK_BG } } },
    ],
    ['National Mean Max', `${f.forecastMax?.toFixed(2) ?? '28.50'}°C`, `${f.forecastMaxLower ?? '27.60'}–${f.forecastMaxUpper ?? '29.15'}°C`],
    ['National Peak Extreme', `${f.forecastPeak?.toFixed(2) ?? '44.07'}°C`, `${f.forecastPeakLower ?? '43.21'}–${f.forecastPeakUpper ?? '44.61'}°C`],
    ['National Summer Mean', `${f.forecastSummer?.toFixed(2) ?? '36.19'}°C`, 'May–July Average'],
    ['Jacobabad Peak (2037)', '50.29°C', 'Extreme Heat Zone'],
    ['Karachi / Islamabad Max', '33.50°C / 28.37°C', '+0.347 / +0.122 °C/dec'],
  ];

  slide.addTable(rows, {
    x: 7.62,
    y: 4.46,
    w: 4.96,
    h: 2.24,
    colW: [1.90, 1.38, 1.68],
    fontFace: FONT_BODY,
    fontSize: 9.5,
    color: C.LIGHT_TEXT,
    fill: { color: C.DARK_CARD },
    border: { type: 'solid', pt: 0.75, color: C.DARK_BORDER },
    valign: 'middle',
    margin: [3, 6, 3, 6],
    objectName: 'anim_g4_ftable',
  });
}

function buildSlide11(pres, metrics) {
  const slide = pres.addSlide();
  slide.background = { color: C.DARK_BG };
  addHeader(
    slide,
    pres,
    '10 • KEY FINDINGS & IMPACT',
    'What the Data Proves: Hotspots, Speed & Climate Risk',
    'Combining 56 years of observations with DSA efficiency reveals critical insights for Pakistan.',
    true,
    C.ORANGE_BRIGHT
  );
  addFooter(slide, pres, 11, true);

  // Top Row: 4 KPI Cards
  const kpis = [
    { val: '52.5°C', lbl: 'All-Time Peak Recorded', sub: 'Jacobabad (1992) & Padidan (2010)', color: C.ROSE_BRIGHT, group: 'g2' },
    { val: `+${metrics.natMetrics.maxTrendPerDecade}°C`, lbl: 'National Warming / Dec', sub: 'Max Temp upward trend (1961–2017)', color: C.ORANGE_BRIGHT, group: 'g2' },
    { val: `${metrics.natMetrics.cvRmseMin}°C`, lbl: 'Best CV RMSE Error', sub: 'Ensemble Min Temp forecast accuracy', color: C.CYAN_BRIGHT, group: 'g3' },
    { val: '< 1 ms', lbl: 'City Lookup Speed', sub: 'O(1) Hash Map across 35 locations', color: C.EMERALD_BRIGHT, group: 'g3' },
  ];

  kpis.forEach((k, i) => {
    const kx = 0.55 + i * 3.12;
    addCard(slide, pres, { x: kx, y: 1.46, w: 2.90, h: 1.54, dark: true, accentColor: k.color, topStrip: true, group: k.group });
    slide.addText(k.val, {
      x: kx + 0.18,
      y: 1.64,
      w: 2.54,
      h: 0.52,
      fontFace: FONT_MONO,
      fontSize: 25,
      bold: true,
      color: k.color,
      margin: 0,
      objectName: `anim_${k.group}_kval`,
    });
    slide.addText(k.lbl, {
      x: kx + 0.18,
      y: 2.22,
      w: 2.54,
      h: 0.28,
      fontFace: FONT_HEAD,
      fontSize: 12,
      bold: true,
      color: C.LIGHT_TEXT,
      margin: 0,
      objectName: `anim_${k.group}_klbl`,
    });
    slide.addText(k.sub, {
      x: kx + 0.18,
      y: 2.52,
      w: 2.54,
      h: 0.38,
      fontFace: FONT_BODY,
      fontSize: 9.5,
      color: C.LIGHT_MUTED,
      margin: 0,
      objectName: `anim_${k.group}_ksub`,
    });
  });

  // Bottom Left: Native Horizontal Bar Chart of Top 5 Hottest Peak Stations
  addCard(slide, pres, { x: 0.55, y: 3.20, w: 6.15, h: 3.64, dark: true, accentColor: C.ROSE_BRIGHT, topStrip: true, group: 'g4' });
  slide.addText('TOP 5 ALL-TIME HOTTEST PEAK STATIONS (°C)', {
    x: 0.78,
    y: 3.38,
    w: 5.65,
    h: 0.26,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.ROSE_BRIGHT,
    margin: 0,
    objectName: 'anim_g4_hot_hdr',
  });

  const peaks = [...metrics.peakList].reverse(); // reverse so hottest appears at top of horizontal bar chart
  slide.addChart(
    pres.ChartType.bar,
    [
      {
        name: 'Peak Recorded Temp (°C)',
        labels: peaks.map((p) => `${p.station} (${p.year})`),
        values: peaks.map((p) => p.peak),
      },
    ],
    {
      x: 0.70,
      y: 3.68,
      w: 5.82,
      h: 3.04,
      barDir: 'bar',
      barGrouping: 'clustered',
      chartColors: [C.ROSE_BRIGHT],
      showLegend: false,
      showTitle: false,
      showValue: true,
      dataLabelPosition: 'outEnd',
      dataLabelFormatCode: '0.0',
      dataLabelFontFace: FONT_MONO,
      dataLabelFontSize: 10,
      dataLabelColor: C.LIGHT_TEXT,
      catAxisLabelFontFace: FONT_BODY,
      catAxisLabelFontSize: 10,
      catAxisLabelColor: C.LIGHT_TEXT,
      valAxisMinVal: 48,
      valAxisMaxVal: 54,
      valAxisMajorUnit: 2,
      valAxisLabelFontFace: FONT_MONO,
      valAxisLabelFontSize: 9,
      valAxisLabelColor: C.LIGHT_MUTED,
      valGridLine: { color: C.DARK_BORDER, style: 'dash', size: 0.75 },
      objectName: 'anim_g4_hot_chart',
    }
  );

  // Bottom Right: 3 Plain-English Real-World Takeaways
  addCard(slide, pres, { x: 6.95, y: 3.20, w: 5.83, h: 3.64, dark: true, accentColor: C.CYAN_BRIGHT, topStrip: true, group: 'g5' });
  slide.addText('REAL-WORLD TAKEAWAYS FOR PAKISTAN', {
    x: 7.20,
    y: 3.38,
    w: 5.30,
    h: 0.26,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.CYAN_BRIGHT,
    margin: 0,
    objectName: 'anim_g5_tk_hdr',
  });

  const takeaways = [
    {
      title: 'Arid & Mountain Stations Are Warming Fastest',
      desc: 'Dalbandin (+0.554°C/dec), Murree (+0.457°C/dec), Quetta (+0.396°C/dec), Karachi (+0.347°C/dec), and Skardu (+0.309°C/dec) show rapid decadal heat rise.',
      color: C.ORANGE_BRIGHT,
    },
    {
      title: 'Sustained 50°C+ Heatwave Belt',
      desc: 'Sindh & Balochistan plains (Jacobabad, Padidan, Nawabshah) repeatedly hit 52°C+, with 2037 projections keeping peak heat above 50°C.',
      color: C.ROSE_BRIGHT,
    },
    {
      title: 'Why Data Quality Changed Everything',
      desc: 'Dropping 22 incomplete stations and removing partial years fixed artificial temperature drops and gave trustworthy ML forecasts.',
      color: C.EMERALD_BRIGHT,
    },
  ];
  takeaways.forEach((tk, i) => {
    const ty = 3.74 + i * 1.00;
    slide.addShape(pres.ShapeType.roundRect, {
      x: 7.20,
      y: ty,
      w: 5.33,
      h: 0.90,
      rectRadius: 0.08,
      fill: { color: C.DARK_BG },
      line: { color: C.DARK_BORDER, width: 1 },
      objectName: 'anim_g5_tk_item',
    });
    slide.addText(tk.title, {
      x: 7.36,
      y: ty + 0.08,
      w: 5.02,
      h: 0.26,
      fontFace: FONT_HEAD,
      fontSize: 12,
      bold: true,
      color: tk.color,
      margin: 0,
      objectName: 'anim_g5_tk_item',
    });
    slide.addText(tk.desc, {
      x: 7.36,
      y: ty + 0.36,
      w: 5.02,
      h: 0.48,
      fontFace: FONT_BODY,
      fontSize: 9.8,
      color: C.LIGHT_MUTED,
      margin: 0,
      objectName: 'anim_g5_tk_item',
    });
  });
}

function buildSlide12(pres) {
  const slide = pres.addSlide();
  slide.background = { color: C.LIGHT_BG };
  addHeader(
    slide,
    pres,
    '11 • INTERACTIVE WEB OBSERVATORY',
    'How DSA Powers Our Live Next.js Climate Website',
    'Every button, map pin, and chart toggle in app/dashboard/page.tsx runs directly on the data structures we built.',
    false,
    C.ORANGE
  );
  addFooter(slide, pres, 12, false);

  // Left: Square Map Image (4.30 x 4.30 inside card)
  addCard(slide, pres, { x: 0.55, y: 1.48, w: 4.58, h: 5.34, dark: false, group: 'g2' });
  slide.addImage({
    path: IMG_MAP,
    x: 0.69,
    y: 1.62,
    w: 4.30,
    h: 4.30,
    objectName: 'anim_g2_web_img',
  });
  slide.addText('NEXT.JS + MAPTILER GIS + RECHARTS', {
    x: 0.72,
    y: 6.02,
    w: 4.24,
    h: 0.24,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.ORANGE,
    margin: 0,
    objectName: 'anim_g2_web_cap',
  });
  slide.addText('Click any of the 34 station pins or select National Average for instant live charts.', {
    x: 0.72,
    y: 6.28,
    w: 4.24,
    h: 0.44,
    fontFace: FONT_BODY,
    fontSize: 10,
    color: C.MUTED,
    margin: 0,
    objectName: 'anim_g2_web_cap',
  });

  // Right: 4 Interactive Feature Cards
  const features = [
    {
      title: '1. O(1) Station Map & Dropdown Switcher',
      desc: 'Clicking any station marker on PakistanMap.tsx looks up station_data[city] in a JavaScript Hash Map in under 1 millisecond — zero server lag.',
      tag: 'Hash Map + Climate Zone Color Table',
      color: C.ORANGE,
      group: 'g3',
    },
    {
      title: '2. Three Analytical Dashboard Views',
      desc: 'Switch smoothly between Historical Trends (1961–2017), Temperature Anomalies (red/blue deviation bars), and ML Forecast (2017–2037 with 95% bands).',
      tag: 'useMemo Caching • Recharts Line/Bar/Composed',
      color: C.CYAN,
      group: 'g3',
    },
    {
      title: '3. Dynamic 10-Yr Rolling & Top-3 Jump Pins',
      desc: 'In browser memory, a Sliding Window calculates the 10-year rolling curve while Comparator Sort pins the Top 3 sudden annual warming/cooling shifts.',
      tag: 'Sliding Window O(N) + Comparator Sort',
      color: C.ROSE,
      group: 'g4',
    },
    {
      title: '4. Python → JSON → Next.js Full-Stack Bridge',
      desc: 'convert_to_json.py exports all clean history, CV metrics & forecasts into public/data/climate.json, served via static asset + /api/climate fallback.',
      tag: 'Decoupled Offline ML + Instant Frontend',
      color: C.EMERALD,
      group: 'g5',
    },
  ];

  features.forEach((ft, i) => {
    const fy = 1.48 + i * 1.36;
    addCard(slide, pres, { x: 5.38, y: fy, w: 7.40, h: 1.22, dark: false, accentColor: ft.color, leftStrip: true, group: ft.group });
    slide.addText(ft.title, {
      x: 5.62,
      y: fy + 0.12,
      w: 6.95,
      h: 0.30,
      fontFace: FONT_HEAD,
      fontSize: 13.5,
      bold: true,
      color: C.INK,
      margin: 0,
      objectName: `anim_${ft.group}_ftitle`,
    });
    slide.addText(ft.desc, {
      x: 5.62,
      y: fy + 0.42,
      w: 6.95,
      h: 0.46,
      fontFace: FONT_BODY,
      fontSize: 10.3,
      color: C.MUTED,
      margin: 0,
      objectName: `anim_${ft.group}_fdesc`,
    });
    slide.addText(ft.tag, {
      x: 5.62,
      y: fy + 0.90,
      w: 6.95,
      h: 0.22,
      fontFace: FONT_MONO,
      fontSize: 8.8,
      bold: true,
      color: ft.color,
      margin: 0,
      objectName: `anim_${ft.group}_ftag`,
    });
  });
}

function buildSlide13(pres) {
  const slide = pres.addSlide();
  slide.background = { color: C.LIGHT_BG };
  addHeader(
    slide,
    pres,
    '12 • DSA COMPLEXITY SUMMARY',
    'Big-O Performance Cheat Sheet: Why Everything Runs So Fast',
    'Choosing the right Data Structure & Algorithm keeps every step fast — from cleaning 3.5M cells to live UI clicks.',
    false,
    C.EMERALD
  );
  addFooter(slide, pres, 13, false);

  const tableRows = [
    [
      { text: 'Task in Project', options: { bold: true, color: C.WHITE, fill: { color: C.INK } } },
      { text: 'Data Structure / Algorithm', options: { bold: true, color: C.WHITE, fill: { color: C.INK } } },
      { text: 'Big-O Speed', options: { bold: true, color: C.WHITE, fill: { color: C.INK } } },
      { text: 'Plain-English Benefit', options: { bold: true, color: C.WHITE, fill: { color: C.INK } } },
    ],
    ['Switch city on Web Map', 'Hash Map (station_data[city])', 'O(1)', 'Instant chart update in <1 ms'],
    ['Filter 22 noisy stations', 'Hash Set (REMOVED_STATIONS)', 'O(1) per check', 'Skips unreliable stations effortlessly'],
    ['Sort 21,184 daily dates', 'Timsort (Date Index)', 'O(N log N)', 'Enables fast slicing & gap filling'],
    ['Fill gaps & smooth 10-yr trend', 'Two-Pointer + Sliding Window', 'O(N)', 'No fake spikes, single-pass speed'],
    ['Rank Top-3 heatwave jumps', 'Comparator Sort', 'O(Y log Y)', 'Highlights extreme shift years instantly'],
    ['95% Forecast confidence band', 'Introselect / Quickselect (200 runs)', 'O(S) avg', 'Finds 5th & 95th percentiles fast'],
  ];

  slide.addTable(tableRows, {
    x: 0.55,
    y: 1.52,
    w: 12.23,
    h: 4.10,
    colW: [2.85, 3.35, 1.85, 4.18],
    fontFace: FONT_BODY,
    fontSize: 11,
    color: C.INK,
    fill: { color: C.WHITE },
    border: { type: 'solid', pt: 0.75, color: C.BORDER_LIGHT },
    valign: 'middle',
    margin: [6, 10, 6, 10],
    objectName: 'anim_g2_bigo_table',
  });

  // Bottom 3 Performance Summary Pills
  const pills = [
    {
      title: 'Zero Lag Frontend',
      desc: 'All heavy ML runs offline in Python; the browser only reads a compact 1.83 MB JSON tree.',
      color: C.ORANGE,
      group: 'g3',
    },
    {
      title: '94% Smaller Data Footprint',
      desc: 'Compresses 22.08 MB raw Excel + 13.62 MB daily CSV down to 1.83 MB ready-to-render JSON.',
      color: C.CYAN,
      group: 'g4',
    },
    {
      title: '100% Reproducible Pipeline',
      desc: 'One command (python train.py) executes the entire 5-stage DAG from cleaning to web export.',
      color: C.EMERALD,
      group: 'g5',
    },
  ];

  pills.forEach((p, i) => {
    const px = 0.55 + i * 4.14;
    addCard(slide, pres, { x: px, y: 5.82, w: 3.95, h: 1.02, dark: false, accentColor: p.color, leftStrip: true, group: p.group });
    slide.addText(p.title, {
      x: px + 0.20,
      y: 5.90,
      w: 3.60,
      h: 0.28,
      fontFace: FONT_HEAD,
      fontSize: 12,
      bold: true,
      color: p.color,
      margin: 0,
      objectName: `anim_${p.group}_ptitle`,
    });
    slide.addText(p.desc, {
      x: px + 0.20,
      y: 6.20,
      w: 3.60,
      h: 0.56,
      fontFace: FONT_BODY,
      fontSize: 9.8,
      color: C.MUTED,
      margin: 0,
      objectName: `anim_${p.group}_pdesc`,
    });
  });
}

function buildSlide14(pres) {
  const slide = pres.addSlide();
  slide.background = { color: C.DARK_BG };
  addTopGradientBar(slide, pres);

  addPill(slide, pres, {
    x: 4.56,
    y: 0.45,
    w: 4.20,
    h: 0.34,
    text: 'CONCLUSION & LIVE DEMO',
    bgColor: C.DARK_CARD,
    textColor: C.ORANGE_BRIGHT,
    borderColor: C.DARK_BORDER,
    group: 'g1',
    fontSize: 10.5,
  });

  slide.addText([
    { text: 'Smart Data Structures Turn ', options: { color: C.LIGHT_TEXT, bold: true } },
    { text: '3.5M Raw Records\n', options: { color: C.ORANGE_BRIGHT, bold: true } },
    { text: 'Into Instant Climate Intelligence', options: { color: C.CYAN_BRIGHT, bold: true } },
  ], {
    x: 0.85,
    y: 0.96,
    w: 11.63,
    h: 1.25,
    fontFace: FONT_HEAD,
    fontSize: 30,
    align: 'center',
    lineSpacingMultiple: 1.15,
    margin: 0,
    objectName: 'anim_g1_end_title',
  });

  // 3 Summary Pillars
  const pillars = [
    {
      title: 'Clean & Verified Data',
      desc: 'Hash Sets, Z-Scores & Two-Pointer Interpolation rescued 56 years of reliable PMD weather records across 34 stations.',
      color: C.EMERALD_BRIGHT,
      group: 'g2',
    },
    {
      title: 'DSA + ML Synergy',
      desc: 'Sorting, Sliding Windows & Decision Trees (LightGBM, XGBoost, RF) forecast temperatures up to 2037 with 95% bounds.',
      color: C.CYAN_BRIGHT,
      group: 'g3',
    },
    {
      title: 'Instant Web Observatory',
      desc: 'Hash Map lookups (<1 ms) power a full-stack Next.js dashboard for exploring Pakistan\'s heatwave trends.',
      color: C.ORANGE_BRIGHT,
      group: 'g4',
    },
  ];
  pillars.forEach((pl, i) => {
    const px = 0.65 + i * 4.08;
    addCard(slide, pres, { x: px, y: 2.42, w: 3.86, h: 1.75, dark: true, accentColor: pl.color, topStrip: true, group: pl.group });
    slide.addText(pl.title, {
      x: px + 0.22,
      y: 2.62,
      w: 3.42,
      h: 0.34,
      fontFace: FONT_HEAD,
      fontSize: 14,
      bold: true,
      color: pl.color,
      margin: 0,
      objectName: `anim_${pl.group}_pl_t`,
    });
    slide.addText(pl.desc, {
      x: px + 0.22,
      y: 3.02,
      w: 3.42,
      h: 0.98,
      fontFace: FONT_BODY,
      fontSize: 10.5,
      color: C.LIGHT_MUTED,
      lineSpacingMultiple: 1.25,
      margin: 0,
      objectName: `anim_${pl.group}_pl_d`,
    });
  });

  // Team & Submission Credit Box
  addCard(slide, pres, { x: 0.65, y: 4.42, w: 12.03, h: 1.62, dark: true, accentColor: C.ROSE_BRIGHT, leftStrip: true, group: 'g5' });
  slide.addText('PROJECT TEAM  •  DEPARTMENT OF SOFTWARE ENGINEERING (SEMESTER 3)', {
    x: 0.92,
    y: 4.54,
    w: 7.2,
    h: 0.26,
    fontFace: FONT_MONO,
    fontSize: 9.5,
    bold: true,
    color: C.ORANGE_BRIGHT,
    margin: 0,
    objectName: 'anim_g5_cred',
  });
  slide.addText(
    'Muhammad Sohaib (F25BSE044)   |   Syeda Fozia Fawad (F25BSE019)   |   Mahnoor Khalid (F25BSE015)',
    {
      x: 0.92,
      y: 4.88,
      w: 11.4,
      h: 0.36,
      fontFace: FONT_HEAD,
      fontSize: 13.5,
      bold: true,
      color: C.LIGHT_TEXT,
      margin: 0,
      objectName: 'anim_g5_cred',
    }
  );
  slide.addText('Submitted To:  Mam Komal Nazir  &  Sir Salman', {
    x: 0.92,
    y: 5.36,
    w: 11.4,
    h: 0.36,
    fontFace: FONT_BODY,
    fontSize: 13,
    bold: true,
    color: C.CYAN_BRIGHT,
    margin: 0,
    objectName: 'anim_g5_cred',
  });

  // Thank You Pill
  addPill(slide, pres, {
    x: 4.16,
    y: 6.32,
    w: 5.00,
    h: 0.48,
    text: 'THANK YOU  —  QUESTIONS & LIVE DEMO',
    bgColor: C.ORANGE,
    textColor: C.WHITE,
    group: 'g5',
    fontSize: 12,
  });
}

// ============================================================================
// OOXML POST-PROCESSOR: UNIQUE ID NORMALIZER + TRANSITIONS + ANIMATIONS
// ============================================================================

function normalizeSlideShapeIds(slideXml) {
  // PptxGenJS can emit duplicate cNvPr ids when mixing shapes & tables.
  // Reassign strictly unique IDs (1 for group root, 2..N for every child element).
  let nextId = 1;
  return slideXml.replace(/<p:cNvPr\s+id="\d+"([^>]*?)(\/?)>/g, (_m, rest, slash) => {
    const id = nextId++;
    return `<p:cNvPr id="${id}"${rest}${slash}>`;
  });
}

function buildTransitionXml(slideIndex) {
  // Dark Hero (1), Dark Impact (11), Dark Conclusion (14) use crisp Fade; others alternate subtle Push/Fade
  if (slideIndex === 1 || slideIndex === 11 || slideIndex === 14) {
    return '<p:transition spd="med"><p:fade/></p:transition>';
  }
  return slideIndex % 2 === 0
    ? '<p:transition spd="med"><p:push dir="l"/></p:transition>'
    : '<p:transition spd="med"><p:fade/></p:transition>';
}

function extractAnimatableElements(slideXml) {
  // Locate top-level children of <p:spTree> after <p:grpSpPr>...</p:grpSpPr>
  const elements = [];
  const tagRegex = /<(p:sp|p:pic|p:graphicFrame)\b[\s\S]*?<\/\1>/g;
  let match;
  while ((match = tagRegex.exec(slideXml)) !== null) {
    const tagType = match[1];
    const block = match[0];
    const cnvMatch = block.match(/<p:cNvPr\s+id="(\d+)"(?:\s+name="([^"]*)")?/);
    if (!cnvMatch) continue;
    const spid = cnvMatch[1];
    const name = cnvMatch[2] || '';
    if (!name.startsWith('anim_')) continue;

    // Parse group & effect type: anim_g2_... or anim_wipe_g3_...
    const isWipe = name.startsWith('anim_wipe_');
    const gMatch = name.match(/anim_(?:wipe_)?g(\d+)/);
    const groupNum = gMatch ? parseInt(gMatch[1], 10) : 2;
    elements.push({ spid, tagType, name, groupNum, isWipe });
  }
  return elements;
}

function buildTimingXml(elements) {
  if (!elements.length) return '';

  // Sort by groupNum ascending, preserving document order within each group
  const sorted = [...elements].sort((a, b) => a.groupNum - b.groupNum);

  let ctnId = 1;
  const rootId = ctnId++;      // 1
  const mainSeqId = ctnId++;   // 2
  const clickParId = ctnId++;  // 3

  let innerPars = '';
  let prevGroup = null;
  let stepDelay = 0;

  sorted.forEach((el, idx) => {
    if (prevGroup !== null && el.groupNum !== prevGroup) {
      stepDelay = Math.min(900, stepDelay + 170);
    }
    prevGroup = el.groupNum;

    const par1Id = ctnId++;
    const par2Id = ctnId++;
    const setId = ctnId++;
    const animFilterId = ctnId++;

    const nodeType = idx === 0 ? 'afterEffect' : 'withEffect';
    const delay = idx === 0 ? '0' : String(stepDelay);
    const presetID = el.isWipe ? '22' : '10';
    const presetSubtype = el.isWipe ? '8' : '0';
    const filterName = el.isWipe ? 'wipe(right)' : 'fade';

    innerPars +=
      `<p:par><p:cTn id="${par1Id}" fill="hold">` +
      `<p:stCondLst><p:cond delay="${delay}"/></p:stCondLst>` +
      `<p:childTnLst><p:par><p:cTn id="${par2Id}" presetID="${presetID}" presetClass="entr" presetSubtype="${presetSubtype}" fill="hold" grpId="0" nodeType="${nodeType}">` +
      `<p:stCondLst><p:cond delay="0"/></p:stCondLst>` +
      `<p:childTnLst>` +
      `<p:set><p:cBhvr><p:cTn id="${setId}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>` +
      `<p:tgtEl><p:spTgt spid="${el.spid}"/></p:tgtEl>` +
      `<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr>` +
      `<p:to><p:strVal val="visible"/></p:to></p:set>` +
      `<p:animEffect transition="in" filter="${filterName}"><p:cBhvr><p:cTn id="${animFilterId}" dur="420"/>` +
      `<p:tgtEl><p:spTgt spid="${el.spid}"/></p:tgtEl></p:cBhvr></p:animEffect>` +
      `</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
  });

  // Build list only for <p:sp> and <p:pic> (never graphicFrame)
  const bldEntries = sorted
    .filter((el) => el.tagType === 'p:sp' || el.tagType === 'p:pic')
    .map((el) => `<p:bldP spid="${el.spid}" grpId="0"/>`)
    .join('');
  const bldLstXml = bldEntries ? `<p:bldLst>${bldEntries}</p:bldLst>` : '';

  return (
    `<p:timing><p:tnLst><p:par><p:cTn id="${rootId}" dur="indefinite" restart="never" nodeType="tmRoot">` +
    `<p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="${mainSeqId}" dur="indefinite" nodeType="mainSeq">` +
    `<p:childTnLst><p:par><p:cTn id="${clickParId}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="${mainSeqId}"/></p:cond></p:stCondLst>` +
    `<p:childTnLst>${innerPars}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn>` +
    `<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>` +
    `<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst>` +
    `</p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>${bldLstXml}</p:timing>`
  );
}

async function injectAnimationsAndSave(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
    .sort((a, b) => parseInt(a.match(/slide(\d+)/)[1], 10) - parseInt(b.match(/slide(\d+)/)[1], 10));

  for (const sf of slideFiles) {
    const slideIdx = parseInt(sf.match(/slide(\d+)/)[1], 10);
    let xml = await zip.file(sf).async('string');

    // Step A: Ensure strictly unique cNvPr ids on every slide
    xml = normalizeSlideShapeIds(xml);

    // Step B: Remove any existing transition/timing before injecting fresh ones
    xml = xml.replace(/<p:transition[\s\S]*?<\/p:transition>/g, '');
    xml = xml.replace(/<p:timing[\s\S]*?<\/p:timing>/g, '');

    // Step C: Build transition & timing XML
    const elements = extractAnimatableElements(xml);
    const transitionXml = buildTransitionXml(slideIdx);
    const timingXml = buildTimingXml(elements);

    if (!xml.includes('</p:clrMapOvr></p:sld>')) {
      throw new Error(`Unexpected slide XML structure in ${sf}: missing </p:clrMapOvr></p:sld>`);
    }

    xml = xml.replace(
      '</p:clrMapOvr></p:sld>',
      `</p:clrMapOvr>${transitionXml}${timingXml}</p:sld>`
    );

    const validation = XMLValidator.validate(xml);
    if (validation !== true) {
      throw new Error(`XML validation failed on ${sf}: ${JSON.stringify(validation)}`);
    }

    zip.file(sf, xml);
  }

  const outBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  fs.writeFileSync(OUT_PATH, outBuf);
}

async function main() {
  console.log('Loading real climate metrics from public/data/climate.json...');
  const metrics = loadProjectMetrics();

  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_WIDE';
  pres.author = 'Muhammad Sohaib, Syeda Fozia Fawad, Mahnoor Khalid';
  pres.company = 'Department of Software Engineering - Semester 3';
  pres.subject = 'DSA Course Project: Pakistan Climate Change & Heatwave Research Observatory';
  pres.title = 'Pakistan Climate Change & Heatwave Research Observatory (DSA Project)';

  console.log('Building 14 themed slides...');
  buildSlide1(pres);
  buildSlide2(pres);
  buildSlide3(pres);
  buildSlide4(pres);
  buildSlide5(pres);
  buildSlide6(pres);
  buildSlide7(pres);
  buildSlide8(pres, metrics);
  buildSlide9(pres, metrics);
  buildSlide10(pres, metrics);
  buildSlide11(pres, metrics);
  buildSlide12(pres);
  buildSlide13(pres);
  buildSlide14(pres);

  console.log('Generating OOXML buffer & injecting native slide transitions + entrance animations...');
  const rawBuffer = await pres.write({ outputType: 'nodebuffer' });
  await injectAnimationsAndSave(rawBuffer);

  const stat = fs.statSync(OUT_PATH);
  console.log(`SUCCESS: Wrote ${OUT_PATH} (${(stat.size / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error('FAILED:', err);
  process.exit(1);
});
