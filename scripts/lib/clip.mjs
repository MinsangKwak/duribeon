'use strict';
// Node 스크립트가 함께 쓰는 MobileCLIP 도우미
// 브라우저는 이미지 모델만 받고, 범주 문장 임베딩은 여기서 미리 계산해 JSON으로 넘긴다
import {
  AutoTokenizer,
  CLIPTextModelWithProjection,
  AutoProcessor,
  CLIPVisionModelWithProjection,
  env,
} from '@huggingface/transformers';
// 순위 계산은 브라우저와 같은 코드를 쓴다
export { rank } from '../../src/lab/rank.ts';

env.cacheDir = new URL('../../.cache/models/', import.meta.url).pathname;

export function normalize(v) {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return v.map((x) => x / n);
}

// 범주마다 문장 틀 여러 개의 임베딩을 평균 내어 한 벡터로 만든다
// 틀 하나에 기대면 '사진' · '거리' 같은 단어 쪽으로 점수가 쏠리기 때문이다
export async function embedLabels(modelId, cats) {
  const tokenizer = await AutoTokenizer.from_pretrained(modelId);
  const model = await CLIPTextModelWithProjection.from_pretrained(modelId, { dtype: 'fp32' });
  const all = [...cats.categories, ...cats.reject, ...(cats.other ?? [])];
  const labels = [];
  for (const c of all) {
    const texts = cats.templates[c.group].map((t) => t.replace('{}', c.en));
    const inputs = tokenizer(texts, { padding: 'max_length', truncation: true });
    const { text_embeds } = await model(inputs);
    const rows = text_embeds.normalize().tolist();
    const mean = rows[0].map((_, i) => rows.reduce((s, r) => s + r[i], 0) / rows.length);
    labels.push({ id: c.id, group: c.group, vec: normalize(mean) });
  }
  return labels;
}

export async function loadVision(modelId, dtype) {
  const processor = await AutoProcessor.from_pretrained(modelId);
  const model = await CLIPVisionModelWithProjection.from_pretrained(modelId, { dtype });
  return async (image) => {
    const inputs = await processor(image);
    const { image_embeds } = await model(inputs);
    return image_embeds.normalize().tolist()[0];
  };
}
