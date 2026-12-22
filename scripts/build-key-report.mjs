import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const data = JSON.parse(readFileSync(resolve(root, "benchmarks/report-data.json"), "utf8"));

const pct = (n, total) => `${((n / total) * 100).toFixed(1)}%`;
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const okCell = (det, expected) => {
  if (!det) return `<td class="miss">—</td>`;
  const keyOk = det.tonic === expected.expectedTonic && det.mode === expected.expectedMode;
  return `<td class="${keyOk ? "ok" : "miss"}">${esc(det.label)} <span class="mark">${keyOk ? "OK" : "MISS"}</span></td>`;
};

const targetedRows = data.sets.targeted.rows;
const targetedTable = targetedRows
  .map(
    (row) => `<tr>
      <td class="file">${esc(row.file)}</td>
      <td class="expected">${esc(row.expectedKeyName)} ${esc(row.expectedModeName)}</td>
      ${okCell(row.detections.clean.before, row)}
      ${okCell(row.detections.clean.after, row)}
      ${okCell(row.detections.cleaned.before, row)}
      ${okCell(row.detections.cleaned.after, row)}
    </tr>`,
  )
  .join("\n");

const metricRow = (label, m, total) => `<tr>
  <td>${esc(label)}</td>
  <td>${pct(m.collectionTop1, total)}</td>
  <td>${pct(m.collectionTop3, total)}</td>
  <td>${pct(m.fullKey, total)}</td>
  <td>${pct(m.tonic, total)}</td>
  <td>${pct(m.mode, total)}</td>
</tr>`;

const standard = data.sets.standard;
const standardTotal = standard.rows.length;
const stdClean = standard.metrics.clean;
const stdRaw = standard.metrics.raw;
const stdCleaned = standard.metrics.cleaned;

const pipelineTable = `
<tr>
  <td>Clean (JAMS <code>note_midi</code>)</td>
  <td>${pct(stdClean.before.collectionTop1, standardTotal)}</td>
  <td>${pct(stdClean.before.collectionTop3, standardTotal)}</td>
  <td>${pct(stdClean.before.fullKey, standardTotal)}</td>
  <td>${pct(stdClean.after.collectionTop1, standardTotal)}</td>
  <td>${pct(stdClean.after.collectionTop3, standardTotal)}</td>
  <td>${pct(stdClean.after.fullKey, standardTotal)}</td>
</tr>
<tr>
  <td>Raw Basic Pitch (transcriber only)</td>
  <td>${pct(stdRaw.before.collectionTop1, standardTotal)}</td>
  <td>${pct(stdRaw.before.collectionTop3, standardTotal)}</td>
  <td>${pct(stdRaw.before.fullKey, standardTotal)}</td>
  <td>${pct(stdRaw.after.collectionTop1, standardTotal)}</td>
  <td>${pct(stdRaw.after.collectionTop3, standardTotal)}</td>
  <td>${pct(stdRaw.after.fullKey, standardTotal)}</td>
</tr>
<tr class="highlight">
  <td>Cleaned (transcriber + cleanup)</td>
  <td>${pct(stdCleaned.before.collectionTop1, standardTotal)}</td>
  <td>${pct(stdCleaned.before.collectionTop3, standardTotal)}</td>
  <td>${pct(stdCleaned.before.fullKey, standardTotal)}</td>
  <td>${pct(stdCleaned.after.collectionTop1, standardTotal)}</td>
  <td>${pct(stdCleaned.after.collectionTop3, standardTotal)}</td>
  <td>${pct(stdCleaned.after.fullKey, standardTotal)}</td>
</tr>`;

const triple = data.sets.triple;
const tripleTotal = triple.rows.length;
const tripleClean = triple.metrics.clean;

const full = data.sets.full;
const fullTotal = full.tracks;
const fullClean = full.metrics.clean;

const subsetTable = `
<tr>
  <td>Original audio subset</td>
  <td>${standardTotal}</td>
  <td>${pct(stdClean.before.collectionTop1, standardTotal)}</td>
  <td>${pct(stdClean.after.collectionTop1, standardTotal)}</td>
  <td>${pct(stdClean.before.collectionTop3, standardTotal)}</td>
  <td>${pct(stdClean.after.collectionTop3, standardTotal)}</td>
  <td>${pct(stdClean.before.fullKey, standardTotal)}</td>
  <td>${pct(stdClean.after.fullKey, standardTotal)}</td>
</tr>
<tr class="highlight">
  <td>3× subset (superset of the original)</td>
  <td>${tripleTotal}</td>
  <td>${pct(tripleClean.before.collectionTop1, tripleTotal)}</td>
  <td>${pct(tripleClean.after.collectionTop1, tripleTotal)}</td>
  <td>${pct(tripleClean.before.collectionTop3, tripleTotal)}</td>
  <td>${pct(tripleClean.after.collectionTop3, tripleTotal)}</td>
  <td>${pct(tripleClean.before.fullKey, tripleTotal)}</td>
  <td>${pct(tripleClean.after.fullKey, tripleTotal)}</td>
</tr>
<tr>
  <td>Full clean set</td>
  <td>${fullTotal}</td>
  <td>${pct(fullClean.before.collectionTop1, fullTotal)}</td>
  <td>${pct(fullClean.after.collectionTop1, fullTotal)}</td>
  <td>${pct(fullClean.before.collectionTop3, fullTotal)}</td>
  <td>${pct(fullClean.after.collectionTop3, fullTotal)}</td>
  <td>${pct(fullClean.before.fullKey, fullTotal)}</td>
  <td>${pct(fullClean.after.fullKey, fullTotal)}</td>
</tr>`;

const delta = (a, b) => {
  const d = a - b;
  return `${d >= 0 ? "+" : ""}${d.toFixed(1)} pts`;
};

const transcriberEffect =
  (stdRaw.after.collectionTop1 / standardTotal - stdClean.after.collectionTop1 / standardTotal) * 100;
const cleanupEffect =
  (stdCleaned.after.collectionTop1 / standardTotal - stdRaw.after.collectionTop1 / standardTotal) * 100;
const transcriberKey =
  (stdRaw.after.fullKey / standardTotal - stdClean.after.fullKey / standardTotal) * 100;
const cleanupKey =
  (stdCleaned.after.fullKey / standardTotal - stdRaw.after.fullKey / standardTotal) * 100;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Key Detection Module Troubleshooting</title>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body {
    font-family: -apple-system, "Helvetica Neue", Arial, sans-serif;
    color: #1f2933;
    font-size: 10.5px;
    line-height: 1.45;
    margin: 0;
  }
  h1 { font-size: 22px; margin: 0 0 2px; letter-spacing: -0.3px; }
  h2 { font-size: 13px; margin: 18px 0 6px; padding-bottom: 3px; border-bottom: 1px solid #d9e2ec; }
  p { margin: 5px 0; }
  .sub { color: #627d98; font-size: 10px; margin-bottom: 10px; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0 10px; }
  th, td { border: 1px solid #d9e2ec; padding: 4px 5px; text-align: left; vertical-align: top; }
  th { background: #f0f4f8; font-size: 9.5px; font-weight: 600; }
  td { font-size: 9.8px; }
  td.file { font-family: "SF Mono", Menlo, monospace; font-size: 8.6px; }
  td.expected { white-space: nowrap; }
  td.ok { background: #e6f6ec; }
  td.miss { background: #fdecec; }
  .mark { font-size: 8px; font-weight: 700; margin-left: 3px; opacity: 0.8; }
  tr.highlight td { background: #eef4fb; font-weight: 600; }
  .num { text-align: right; white-space: nowrap; }
  .note { background: #f7f9fb; border-left: 3px solid #9fb3c8; padding: 7px 9px; margin: 8px 0; }
  .kpi { display: flex; gap: 8px; margin: 10px 0 4px; }
  .kpi div { flex: 1; border: 1px solid #d9e2ec; border-radius: 4px; padding: 7px 9px; background: #fbfcfe; }
  .kpi b { display: block; font-size: 16px; color: #243b53; }
  .kpi span { color: #627d98; font-size: 9px; }
  code { font-family: "SF Mono", Menlo, monospace; font-size: 9px; background: #f0f4f8; padding: 0 2px; }
  ul { margin: 4px 0 6px 16px; padding: 0; }
  li { margin: 2px 0; }
  .small { font-size: 9px; color: #627d98; }
  .avoid { page-break-inside: avoid; }
  .page-break { page-break-before: always; }
</style>
</head>
<body>

<h1>Key Detection Module Troubleshooting</h1>
<div class="sub">GuitarSet solo benchmark · <code>endingWeight</code> 2.0 → 1.0 · clean (JAMS) vs transcribed notes</div>

<h2>1. What changed and why</h2>
<p>
The key detector weighted the last note of the melody with <code>endingWeight = 2</code>, the strongest
single cue. In improvised solos the last note is often the dominant or the mediant, not the tonic, so
that cue systematically pulled the prediction away from the annotated key. Lowering it to
<code>endingWeight = 1</code> keeps the ending informative without letting it override the collection fit,
the tonic triad and the duration profile.
</p>
<p>
The change was tuned on clean JAMS notes and validated on a performer split (players 00–02 vs 03–05).
The gain held on both halves, so it is not an artefact of one group of recordings.
</p>

<div class="kpi">
  <div><b>${pct(fullClean.after.fullKey, fullTotal)}</b><span>full key, all ${fullTotal} clean tracks (was ${pct(fullClean.before.fullKey, fullTotal)})</span></div>
  <div><b>${pct(fullClean.after.collectionTop1, fullTotal)}</b><span>collection top-1, all clean tracks (was ${pct(fullClean.before.collectionTop1, fullTotal)})</span></div>
  <div><b>${pct(tripleClean.after.fullKey, tripleTotal)}</b><span>full key on the 3× subset (was ${pct(tripleClean.before.fullKey, tripleTotal)})</span></div>
</div>

<h2>2. Tested files: expected, before, after</h2>
<p>
“Clean” is <code>detectKey</code> on the annotated <code>note_midi</code> (no audio). “Transcribed” is the
real pipeline: <code>transcribeSamples</code> → <code>cleanupMonophonic</code> → <code>detectKey</code>.
<span class="mark">OK</span> means tonic and mode both match the JAMS label.
</p>
<table class="avoid">
  <thead>
    <tr>
      <th>File</th>
      <th>Expected</th>
      <th>Clean before</th>
      <th>Clean after</th>
      <th>Transcribed before</th>
      <th>Transcribed after</th>
    </tr>
  </thead>
  <tbody>
${targetedTable}
  </tbody>
</table>
<p class="small">
Five of the six fixes survive transcription; the <code>01_Funk2-119-G</code> regression appears in both
domains. <code>01_BN3-119-G</code> is fixed on clean notes but not on audio: the transcribed profile moves
enough weight to make D dorian win by a small margin.
</p>

<h2>3. Impact of transcriber.ts and cleanup.ts</h2>
<p>
Same ${standardTotal} tracks, same detector configuration, three note sources. The gap between
“Clean” and “Raw” is the cost of <code>transcriber.ts</code> (Basic Pitch); the gap between “Raw” and
“Cleaned” is what <code>cleanup.ts</code> adds on top.
</p>
<table class="avoid">
  <thead>
    <tr>
      <th rowspan="2">Note source</th>
      <th colspan="3">Before (<code>endingWeight = 2</code>)</th>
      <th colspan="3">After (<code>endingWeight = 1</code>)</th>
    </tr>
    <tr>
      <th>Coll. top-1</th><th>Coll. top-3</th><th>Full key</th>
      <th>Coll. top-1</th><th>Coll. top-3</th><th>Full key</th>
    </tr>
  </thead>
  <tbody>
${pipelineTable}
  </tbody>
</table>
<div class="note">
  <b>Transcriber:</b> ${transcriberEffect >= 0 ? "+" : ""}${transcriberEffect.toFixed(1)} pts on collection top-1 and
  ${transcriberKey >= 0 ? "+" : ""}${transcriberKey.toFixed(1)} pts on full key compared with clean notes
  (after configuration). <b>Cleanup:</b> ${cleanupEffect >= 0 ? "+" : ""}${cleanupEffect.toFixed(1)} pts on
  collection top-1 and ${cleanupKey >= 0 ? "+" : ""}${cleanupKey.toFixed(1)} pts on full key compared with raw
  Basic Pitch notes.
</div>
<p>
In short: <code>transcriber.ts</code> is the dominant source of error. <code>cleanup.ts</code> does not
make things worse — it recovers roughly half of the loss introduced by raw Basic Pitch output, mainly by
removing spurious polyphonic notes. The key detector itself is the remaining bottleneck: even with
perfect notes it does not reach the annotated key on every track. On this small audio subset the detector
change is almost neutral; the full-set effect is reported in section 4.
</p>

<h2 class="page-break">4. 3× larger subset (clean notes)</h2>
<p>
The original benchmark used 8 audio tracks. The 3× subset keeps the same deterministic ordering and
adds the next 16 tracks, so it is a strict superset: the first eight are exactly the original files.
Only clean JAMS notes are used here, so the comparison isolates the detector change from transcription.
</p>
<table class="avoid">
  <thead>
    <tr>
      <th>Subset</th>
      <th>Tracks</th>
      <th>Coll. top-1 before</th>
      <th>Coll. top-1 after</th>
      <th>Coll. top-3 before</th>
      <th>Coll. top-3 after</th>
      <th>Full key before</th>
      <th>Full key after</th>
    </tr>
  </thead>
  <tbody>
${subsetTable}
  </tbody>
</table>
<p>
On the 3× subset, collection top-1 moves by ${delta(
  (tripleClean.after.collectionTop1 / tripleTotal) * 100,
  (tripleClean.before.collectionTop1 / tripleTotal) * 100,
)}, collection top-3 by ${delta(
  (tripleClean.after.collectionTop3 / tripleTotal) * 100,
  (tripleClean.before.collectionTop3 / tripleTotal) * 100,
)} and full key by ${delta(
  (tripleClean.after.fullKey / tripleTotal) * 100,
  (tripleClean.before.fullKey / tripleTotal) * 100,
)}. This subset is small and biased towards the shortest progressions, so it cannot resolve the effect on
its own. The full ${fullTotal}-track clean set is the reliable estimate: collection top-1
${pct(fullClean.before.collectionTop1, fullTotal)} → ${pct(fullClean.after.collectionTop1, fullTotal)} and
full key ${pct(fullClean.before.fullKey, fullTotal)} → ${pct(fullClean.after.fullKey, fullTotal)}.
</p>

<h2>5. Method notes</h2>
<ul>
  <li><b>Ground truth:</b> <code>key_mode</code> annotation in the GuitarSet JAMS files, e.g. <code>Gb:major</code>, <code>Ab:minor</code>.</li>
  <li><b>Minor keys:</b> the detector always works with major collections, so a minor key is compared against its relative major collection (tonic + 3 semitones).</li>
  <li><b>Clean notes:</b> all <code>note_midi</code> annotations merged and sorted by onset; MIDI values rounded to the nearest semitone.</li>
  <li><b>Metrics:</b> collection top-1 / top-3, full key (tonic + mode), tonic, mode. Full key is the strictest; collection top-3 is the most forgiving.</li>
  <li><b>Weights:</b> before <code>{"endingWeight": 2}</code>, after <code>{"endingWeight": 1}</code>; all other defaults unchanged.</li>
</ul>

</body>
</html>
`;

const out = resolve(root, "docs/pdf/key-detection-troubleshooting.html");
writeFileSync(out, html);
console.log(out);
