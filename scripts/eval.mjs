'use strict';
// eval-data/의 사진으로 모델별 정확도 · 속도 · 거절 동작을 잰다
// 결과는 docs/lab-results.json에 남기고, 보고서는 이 숫자를 옮겨 쓴다
// 사용: NODE_USE_ENV_PROXY=1 node scripts/eval.mjs
import { readFile, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { RawImage } from '@huggingface/transformers';
import { embedLabels, loadVision, rank } from './lib/clip.mjs';

const ROOT = new URL('../eval-data/', import.meta.url).pathname;
const cats = JSON.parse(await readFile(new URL('../src/lab/categories.json', import.meta.url), 'utf8'));
const manifest = JSON.parse(await readFile(join(ROOT, 'manifest.json'), 'utf8'));
const groupOf = Object.fromEntries(cats.categories.map((c) => [c.id, c.group]));
const THRESHOLDS = [0.2, 0.3, 0.4, 0.5];
// 사람도 헷갈리는 짝은 '가족'으로 묶어 따로 센다
// 게임에서는 가족까지만 판별하고, 둘을 가르는 건 '알기' 문제로 넘길 수 있다
const FAMILIES = [['korean_azalea', 'royal_azalea'], ['cherry_blossom', 'plum_blossom']];
const familyOf = (id) => FAMILIES.find((f) => f.includes(id))?.join('+') ?? id;

const FILES = { fp32: 'vision_model.onnx', fp16: 'vision_model_fp16.onnx', q8: 'vision_model_quantized.onnx', int8: 'vision_model_int8.onnx', q4: 'vision_model_q4.onnx' };
// 8비트 양자화(q8)는 첫 측정에서 1위 정답 1~2%로 무너져 기본 비교에서 뺐다
// 다시 재려면 EVAL_MODELS=mobileclip_s0:q8 처럼 넘긴다
const MODELS = (process.env.EVAL_MODELS ?? 'mobileclip_s0:fp32,mobileclip_s0:fp16,mobileclip_s1:fp32,mobileclip_s2:fp32')
  .split(',')
  .map((s) => {
    const [name, dtype] = s.split(':');
    return { id: `Xenova/${name}`, dtype, file: FILES[dtype] };
  });

const images = [];
for (const [set, { expect, items }] of Object.entries(manifest)) {
  for (const it of items) images.push({ set, expect, path: join(ROOT, set, it.file) });
}

const OUT = new URL('../docs/lab-results.json', import.meta.url);
// 이미 잰 모델은 남기고 이번에 잰 모델만 덮어쓴다
const prev = await readFile(OUT, 'utf8').then(JSON.parse).catch(() => ({ results: [] }));
const results = prev.results.filter((r) => !MODELS.some((m) => m.id === r.model && m.dtype === r.dtype));
for (const m of MODELS) {
  const labels = await embedLabels(m.id, cats);
  const embed = await loadVision(m.id, m.dtype);
  const sizePath = join(new URL('../.cache/models/', import.meta.url).pathname, m.id, 'onnx', m.file);
  const sizeMB = Math.round(((await stat(sizePath)).size / 1048576) * 10) / 10;

  const rows = [];
  let ms = 0;
  for (const img of images) {
    const raw = await RawImage.read(img.path);
    const t0 = performance.now();
    const vec = await embed(raw);
    ms += performance.now() - t0;
    const ranked = rank(vec, labels);
    rows.push({ ...img, top: ranked.slice(0, 3) });
  }

  const inCat = rows.filter((r) => groupOf[r.expect]);
  const hit1 = (r) => r.top[0].id === r.expect;
  const hit3 = (r) => r.top.some((t) => t.id === r.expect);
  const pct = (n, d) => Math.round((n / d) * 1000) / 10;
  const byGroup = {};
  for (const g of ['flower', 'tree', 'object']) {
    const gs = inCat.filter((r) => groupOf[r.expect] === g);
    byGroup[g] = { n: gs.length, top1: pct(gs.filter(hit1).length, gs.length), top3: pct(gs.filter(hit3).length, gs.length) };
  }
  const perCat = {};
  for (const c of cats.categories) {
    const cs = inCat.filter((r) => r.expect === c.id);
    perCat[c.id] = { top1: pct(cs.filter(hit1).length, cs.length), top3: pct(cs.filter(hit3).length, cs.length) };
  }
  // 자주 헷갈린 짝을 세어 범주 설계를 손볼 근거로 쓴다
  const confusions = {};
  for (const r of inCat) {
    if (hit1(r)) continue;
    const key = `${r.expect}→${r.top[0].id}`;
    confusions[key] = (confusions[key] ?? 0) + 1;
  }
  const persons = rows.filter((r) => r.expect === 'reject');
  const unknowns = rows.filter((r) => r.expect === 'unknown');
  const thresholds = THRESHOLDS.map((t) => ({
    t,
    // 범주 안 사진: 확신이 기준 이상이고 1위가 정답인 비율, 기준 아래로 떨어져 '후보 고르기'로 넘어간 비율
    confidentCorrect: pct(inCat.filter((r) => r.top[0].p >= t && hit1(r)).length, inCat.length),
    confidentWrong: pct(inCat.filter((r) => r.top[0].p >= t && !hit1(r)).length, inCat.length),
    // 범주 밖 사진: 기준 아래로 떨어지거나 거절 범주로 간 비율
    unknownHeld: pct(unknowns.filter((r) => r.top[0].p < t || r.top[0].group === 'reject' || r.top[0].group === 'other').length, unknowns.length),
  }));

  const res = {
    model: m.id,
    dtype: m.dtype,
    sizeMB,
    msPerImage: Math.round(ms / rows.length),
    n: inCat.length,
    top1: pct(inCat.filter(hit1).length, inCat.length),
    top3: pct(inCat.filter(hit3).length, inCat.length),
    familyTop1: pct(inCat.filter((r) => familyOf(r.top[0].id) === familyOf(r.expect)).length, inCat.length),
    byGroup,
    personRejected: pct(persons.filter((r) => r.top[0].group === 'reject').length, persons.length),
    // 개인정보 기준: 사람 사진이 발견으로 등록되지 않은 비율(거절 · 범주 밖 · 확신 0.3 미만)
    personBlocked: pct(persons.filter((r) => r.top[0].group === 'reject' || r.top[0].group === 'other' || r.top[0].p < 0.3).length, persons.length),
    personLeaks: persons.filter((r) => !(r.top[0].group === 'reject' || r.top[0].group === 'other' || r.top[0].p < 0.3)).map((r) => `${r.path.split('/').slice(-2).join('/')}→${r.top[0].id} ${Math.round(r.top[0].p * 100)}%`),
    // 범주 안 사진이 '아직 노트에 없음'으로 잘못 빠지는 비율. 높으면 발견을 놓친다
    inCatToOther: pct(inCat.filter((r) => r.top[0].group === 'other' || r.top[0].group === 'reject').length, inCat.length),
    thresholds,
    confusions: Object.entries(confusions).sort((a, b) => b[1] - a[1]).slice(0, 12),
    perCat,
  };
  results.push(res);
  console.log(`${m.id} ${m.dtype}: ${sizeMB}MB, top1 ${res.top1}%, top3 ${res.top3}%, 가족 top1 ${res.familyTop1}%, 사람 거절 ${res.personRejected}% · 미등록 ${res.personBlocked}%, 범주 안→밖 ${res.inCatToOther}%, 밖 사진 보류(0.3) ${res.thresholds[1].unknownHeld}%, ${res.msPerImage}ms`);
}

await writeFile(
  OUT,
  JSON.stringify({ date: new Date().toISOString().slice(0, 10), images: images.length, results }, null, 1),
);
