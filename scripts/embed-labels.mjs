'use strict';
// 브라우저가 쓸 범주 임베딩 JSON을 public/labels/에 만든다
// 사용: node scripts/embed-labels.mjs [모델 ID]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { embedLabels } from './lib/clip.mjs';

const modelId = process.argv[2] ?? 'Xenova/mobileclip_s0';
const cats = JSON.parse(await readFile(new URL('../src/lab/categories.json', import.meta.url), 'utf8'));
const labels = await embedLabels(modelId, cats);
const slug = modelId.split('/').pop();
const out = new URL('../public/labels/', import.meta.url);
await mkdir(out, { recursive: true });
// 소수 다섯째 자리면 순위가 바뀌지 않고 파일은 절반 아래로 준다
const data = { model: modelId, labels: labels.map((l) => ({ ...l, vec: l.vec.map((x) => Math.round(x * 1e5) / 1e5) })) };
await writeFile(new URL(`${slug}.json`, out), JSON.stringify(data));
console.log(`public/labels/${slug}.json · 범주 ${labels.length}개 · ${labels[0].vec.length}차원`);
