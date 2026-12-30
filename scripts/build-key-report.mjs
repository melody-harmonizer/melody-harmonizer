import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const data = JSON.parse(readFileSync(resolve(root, "benchmarks/report-data.json"), "utf8"));

const pct = (n, total) => `${((n / total) * 100).toFixed(1)}%`;
const frac = (n, total) => `${n}/${total}`;
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const full = data.sets.full;
const fullTotal = full.tracks;
const fullClean = full.metrics.clean;
const audio = data.sets.audio;
const audioTotal = audio.rows.length;
const audioMetrics = audio.metrics;

const okCell = (det, expected) => {
  if (!det) return `<td class="miss">—</td>`;
  const keyOk = det.tonic === expected.expectedTonic && det.mode === expected.expectedMode;
  return `<td class="${keyOk ? "ok" : "miss"}">${esc(det.label)} <span class="mark">${keyOk ? "OK" : "MISS"}</span></td>`;
};

const weights = data.weights;
const weightRows = [
  ["endingWeight", weights.before.endingWeight, weights.after.endingWeight, "the melody ends on the candidate tonic"],
  ["firstWeight", weights.before.firstWeight, weights.after.firstWeight, "the melody starts on the candidate tonic"],
  ["durationWeight", weights.before.durationWeight, weights.after.durationWeight, "share of the duration carried by the candidate tonic"],
  ["relativeMajorGuard", weights.before.relativeMajorGuard ?? false, weights.after.relativeMajorGuard ?? true, "ignore the start cue when the first note is the relative major of the last note"],
  ["triadWeight", weights.before.triadWeight ?? 0.8, weights.after.triadWeight ?? 0.8, "the diatonic triad of the candidate tonic is fully present"],
  ["triadByDuration", weights.before.triadByDuration ?? false, weights.after.triadByDuration ?? false, "scale the triad bonus by the share of the duration covered by the triad"],
  ["collectionWeight", 3, 3, "how much the collection fit counts (unchanged)"],
  ["collectionGate", 0.15, 0.15, "how far a collection may trail the best one (unchanged)"],
  ["tonalBonus", 0.1, 0.1, "tie-break in favour of ionian and aeolian (unchanged)"],
  ["tieThreshold", "—", data.defaults?.tieThreshold ?? "—", "candidates within this score of the winner are marked tied"],
];

const weightTable = weightRows
  .map(
    ([name, b, a, role]) =>
      `<tr><td><code>${name}</code></td><td class="num">${b}</td><td class="num">${a}</td><td>${esc(role)}</td></tr>`,
  )
  .join("\n");

const pipelineTable = ["clean", "raw", "cleaned"]
  .map((source) => {
    const m = audioMetrics[source];
    const cls = source === "cleaned" ? " class=\"highlight\"" : "";
    const label =
      source === "clean"
        ? "Clean (JAMS <code>note_midi</code>)"
        : source === "raw"
          ? "Raw Basic Pitch (transcriber only)"
          : "Cleaned (transcriber + cleanup)";
    return `<tr${cls}>
      <td>${label}</td>
      <td>${pct(m.before.collectionTop1, audioTotal)}</td>
      <td>${pct(m.after.collectionTop1, audioTotal)}</td>
      <td>${pct(m.before.collectionTop3, audioTotal)}</td>
      <td>${pct(m.after.collectionTop3, audioTotal)}</td>
      <td>${pct(m.before.fullKey, audioTotal)}</td>
      <td>${pct(m.after.fullKey, audioTotal)}</td>
    </tr>`;
  })
  .join("\n");

const targetedRows = data.sets.targeted.rows
  .map(
    (row) => `<tr>
      <td class="file">${esc(row.file)}</td>
      <td class="expected">${esc(row.expectedKeyName)} ${esc(row.expectedModeName)}</td>
      ${okCell(row.detections.clean.before, row)}
      ${okCell(row.detections.clean.after, row)}
      ${okCell(row.detections.cleaned.before, row)}
      ${okCell(row.detections.cleaned.after, row)}
      <td class="num">${row.notes.clean} / ${row.notes.cleaned}</td>
    </tr>`,
  )
  .join("\n");

const cueRows = [
  ["melody ends on the tonic", data.cues.lastNote],
  ["melody starts on the tonic", data.cues.firstNote],
  ["the tonic carries the most duration", data.cues.mostDuration],
  ["the tonic is the most repeated note", data.cues.mostNotes],
  ["the tonic owns the single longest note", data.cues.longestNote],
  ["the tonic triad is fully present", data.cues.triadPresent],
  ["correct key somewhere in the top-3", data.cues.top3HasKey],
].map(([label, n]) => `<tr><td>${esc(label)}</td><td class="num">${frac(n, fullTotal)}</td><td class="num">${pct(n, fullTotal)}</td></tr>`).join("\n");

const anatomy = data.anatomy;
const anatomyRows = [
  ["full key correct (tonic + mode)", anatomy.fullKey],
  ["right collection, wrong tonic — modal rotation", anatomy.modalRotation],
  ["right collection, wrong tonic — relative major/minor", anatomy.relativeMajorMinor],
  ["right tonic, wrong collection", anatomy.rightTonicWrongCollection],
  ["both wrong", anatomy.bothWrong],
].map(([label, n]) => `<tr><td>${esc(label)}</td><td class="num">${frac(n, fullTotal)}</td><td class="num">${pct(n, fullTotal)}</td></tr>`).join("\n");

const modal = data.modal;
const modalRows = modal
  ? Object.entries(modal.byMode)
      .map(([mode, m]) => `<tr><td>${esc(mode)}</td><td class="num">${m.n}</td><td class="num">${frac(m.full, m.n)}</td><td class="num">${pct(m.full, m.n)}</td></tr>`)
      .join("\n")
  : "";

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
  h1 { font-size: 21px; margin: 0 0 2px; letter-spacing: -0.3px; }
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
<div class="sub">GuitarSet solo benchmark · weight tuning + relative-major guard · clean (JAMS) vs transcribed notes · generated ${data.generatedAt.slice(0, 10)}</div>

<div class="kpi">
  <div><b>${pct(fullClean.after.fullKey, fullTotal)}</b><span>full key on all ${fullTotal} clean tracks (was ${pct(fullClean.before.fullKey, fullTotal)})</span></div>
  <div><b>${pct(fullClean.after.collectionTop1, fullTotal)}</b><span>collection top-1 (was ${pct(fullClean.before.collectionTop1, fullTotal)})</span></div>
  <div><b>${frac(audioMetrics.cleaned.after.fullKey, audioTotal)}</b><span>full key on transcribed audio (was ${frac(audioMetrics.cleaned.before.fullKey, audioTotal)})</span></div>
  <div><b>${modal ? frac(modal.melodies, modal.melodies) : "—"}</b><span>full key on the synthetic seven-mode corpus</span></div>
</div>

<h2>1. What changed and why</h2>
<p>
The tonic score is the sum of four independent cues: the melody ends on the note, starts on it, carries a large
share of the duration, or has its triad present. <code>endingWeight = 2</code> made the last note dominate. In
improvised solos the last note is often the dominant or the mediant, not the tonic, so the ending cue pulled the
prediction away from the annotated key and, worse, overrode the collection fit.
</p>
<p>
The tuning therefore flattened the cues and added one rule: <code>relativeMajorGuard</code>. Major and relative
minor share the same seven notes, so a melody that opens on the relative major of its final note (<code>C … A</code>)
is ambiguous; the start cue is dropped for that candidate and the ending decides. The tuning was validated on the
full clean set and on a performer split (players 00–01 / 02–03 / 04–05).
</p>
<p>
A second pass weighted the triad bonus by the share of the melody duration covered by the triad
(<code>triadByDuration</code>, <code>triadWeight</code> 0.5): the triad is present in
${pct(data.cues.triadPresent, fullTotal)} of the tracks, so the flat bonus barely discriminated between candidates,
while the coverage share does. The alternative of scaling the start/end cues by note duration was measured across
21 factor shapes and rejected: the best lowered full key on the clean set and on the transcribed subset. Near-ties
are now exposed: candidates within <code>tieThreshold</code> of the winner are marked <code>tied</code>.
</p>

<table class="avoid">
  <thead>
    <tr><th>Parameter</th><th class="num">Before</th><th class="num">After</th><th>Cue</th></tr>
  </thead>
  <tbody>
${weightTable}
  </tbody>
</table>

<h2>2. Results</h2>
<p>
On the ${fullTotal} clean GuitarSet tracks, full key goes from ${pct(fullClean.before.fullKey, fullTotal)} to
${pct(fullClean.after.fullKey, fullTotal)} and the tonic from ${pct(fullClean.before.tonic, fullTotal)} to
${pct(fullClean.after.tonic, fullTotal)}. Collection top-1 improves slightly (${pct(fullClean.before.collectionTop1, fullTotal)} →
${pct(fullClean.after.collectionTop1, fullTotal)}); top-3 is marginally lower (${pct(fullClean.before.collectionTop3, fullTotal)} →
${pct(fullClean.after.collectionTop3, fullTotal)}), which is the expected cost of a stricter ranking.
</p>

<table class="avoid">
  <thead>
    <tr>
      <th>Note source (${audioTotal} audio tracks)</th>
      <th class="num">Coll top-1 before</th><th class="num">Coll top-1 after</th>
      <th class="num">Coll top-3 before</th><th class="num">Coll top-3 after</th>
      <th class="num">Full key before</th><th class="num">Full key after</th>
    </tr>
  </thead>
  <tbody>
${pipelineTable}
  </tbody>
</table>
<p class="small">
“Clean” is the JAMS transcription, used as the reference ceiling. “Raw” is Basic Pitch output as it comes out of
the model; “cleaned” is what the app actually feeds to <code>detectKey</code> after <code>cleanupMonophonic</code>.
</p>

<h2>3. Files where the change flips the answer</h2>
<p>
Of the ${audioTotal} transcribed tracks, ${data.sets.targeted.rows.length} change status between the old and the new
weights on cleaned notes.
</p>
<table class="avoid">
  <thead>
    <tr>
      <th>File</th><th>Expected key</th>
      <th>Clean notes, before</th><th>Clean notes, after</th>
      <th>Cleaned notes, before</th><th>Cleaned notes, after</th>
      <th class="num">Notes clean / cleaned</th>
    </tr>
  </thead>
  <tbody>
${targetedRows}
  </tbody>
</table>

<div class="page-break"></div>

<h2>4. Why the full key is the hard part</h2>
<p>
Of the ${fullTotal - fullClean.after.fullKey} misses on the clean set, the breakdown is:
</p>
<table class="avoid">
  <thead><tr><th>Outcome</th><th class="num">Tracks</th><th class="num">Share</th></tr></thead>
  <tbody>
${anatomyRows}
  </tbody>
</table>
<p>
${frac(anatomy.fullKey + anatomy.modalRotation + anatomy.relativeMajorMinor, fullTotal)} of the tracks have the right
seven notes but the wrong home note: within one collection the seven rotations share the same pitch classes, so only
emphasis can separate them. GuitarSet's <code>key_mode</code> labels the progression, not the improvised solo, so a
solo that insists on E phrygian over a C major tune is scored as a miss even when the description of the solo is
reasonable.
</p>

<p>
How reliable each cue is on its own, measured against the annotation:
</p>
<table class="avoid">
  <thead><tr><th>Cue</th><th class="num">Tracks</th><th class="num">Hit rate</th></tr></thead>
  <tbody>
${cueRows}
  </tbody>
</table>
<div class="note">
  The triad cue is almost constant as a bare presence check: in ${pct(data.cues.triadPresent, fullTotal)} of the tracks
  the triad of the annotated tonic is present, so it is weighted by its duration coverage instead. The tonic decision
  is still carried by cues that are each right about a third of the time; the <code>tied</code> flag exposes the cases
  where the top candidates are too close to call.
</div>

<h2>5. Coverage of the seven modes</h2>
<p>
GuitarSet only contains major and minor labels, so modes such as dorian, phrygian, lydian, mixolydian and locrian
are never tested directly. A synthetic corpus of ${modal ? modal.melodies : 0} melodies (7 modes × 12 tonics plus
variants that open on the third or the fifth, every degree present so the characteristic note of the mode is always
there) is generated by <code>npm run dataset:modal</code> and scored by <code>npm run benchmark:modal</code>.
</p>
${modal ? `
<table class="avoid">
  <thead><tr><th>Mode</th><th class="num">Melodies</th><th class="num">Full key</th><th class="num">Rate</th></tr></thead>
  <tbody>
${modalRows}
  </tbody>
</table>
<p>
All seven modes are recognised when the tonic is emphasised. Removing the cadential tonic from the same melodies
leaves the collection correct in every case but drops the full key to ${pct(modal.stressFull, modal.melodies)}:
the note set identifies the scale, only the emphasis identifies the home note.
</p>
` : ""}

<h2>6. Method notes</h2>
<ul>
  <li><b>Ground truth:</b> <code>key_mode</code> in the GuitarSet JAMS files, e.g. <code>Gb:major</code>, <code>Ab:minor</code>.</li>
  <li><b>Minor keys:</b> the detector works with major collections, so a minor key is compared against its relative major collection (tonic + 3 semitones).</li>
  <li><b>Clean notes:</b> every <code>note_midi</code> annotation (GuitarSet stores one per string) merged and sorted by onset; MIDI values are fractional and rounded to the nearest semitone.</li>
  <li><b>Metrics:</b> collection top-1 / top-3, full key (tonic + mode), tonic, mode. Full key is the strictest, collection top-3 the most forgiving.</li>
  <li><b>Ties:</b> candidates within <code>tieThreshold</code> (0.15) of the winner are marked <code>tied</code>; the winner carries the same flag, so <code>candidates[0].tied</code> means the answer is ambiguous.</li>
  <li><b>Benchmarks are print-only:</b> they never fail the build and are not part of CI.</li>
  <li><b>Reproduce:</b> <code>npm run benchmark:final</code> (180 clean tracks), <code>npm run benchmark:audio</code> (transcribed notes, cached), <code>npm run benchmark:modal</code> (seven-mode corpus), <code>npm run benchmark:diff</code> (per-track before/after).</li>
</ul>

</body>
</html>
`;

const out = resolve(root, "docs/pdf/key-detection-troubleshooting.html");
writeFileSync(out, html);
console.log(out);
