/// <reference lib="webworker" />
import { generate, litter } from './generator';
import { GlyphClassifier } from './classifier/classifier';
import type { SerializedModel } from './classifier/mlp';
import weights from './classifier/weights.json';
import type { EngineRequest, EngineResponse } from './engine';

const classifier = new GlyphClassifier(weights as unknown as SerializedModel);

self.onmessage = (e: MessageEvent<EngineRequest>) => {
  const task = e.data;
  let msg: EngineResponse;
  try {
    const result = task.kind === 'litter' ? litter(task.doc, task.opts) : generate(task.doc, { ...task.opts, classifier });
    msg = { id: task.id, result };
  } catch (err) {
    msg = { id: task.id, error: err instanceof Error ? err.message : String(err) };
  }
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg);
};
