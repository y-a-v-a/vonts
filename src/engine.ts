import type { SketchDoc } from './sketch/model';
import type { GenerateOptions, GenerationResult, Specimen } from './generator';
import { CHARSET } from './glyphs/charset';
import { SPECIES_IDS } from './feral/catalog';
import { clamp } from './geometry/vec';

export type EngineOptions = Omit<GenerateOptions, 'classifier' | 'chars'>;

/** One worker's share of a job. */
export type EngineTask =
  | { kind: 'glyphs'; doc: SketchDoc; opts: Omit<GenerateOptions, 'classifier'> }
  | { kind: 'litter'; doc: SketchDoc; opts: Parameters<typeof import('./generator').litter>[1] };
export type EngineRequest = EngineTask & { id: number };
export type EngineResponse = { id: number; result: GenerationResult | Specimen[] } | { id: number; error: string };

interface Job {
  tasks: EngineTask[];
  resolve(parts: (GenerationResult | Specimen[])[] | null): void;
  reject(e: Error): void;
}

/** Deal items out like cards, so slow and fast letters end up spread over the workers. */
const deal = <T>(items: readonly T[], hands: number): T[][] =>
  Array.from({ length: hands }, (_, h) => items.filter((_, i) => i % hands === h)).filter((h) => h.length > 0);

/**
 * Runs generation in a small pool of Web Workers so drawing never stutters; falls back to the main
 * thread where workers are unavailable. One job runs at a time and only the newest waiting job of
 * each kind is kept, so dragging a slider never builds up a backlog.
 */
export class Engine {
  private workers: Worker[] = [];
  private seq = 0;
  private running = false;
  private readonly next = new Map<EngineTask['kind'], Job>();
  private readonly waiting = new Map<number, { resolve(r: GenerationResult | Specimen[]): void; reject(e: Error): void }>();

  constructor(size = clamp((globalThis.navigator?.hardwareConcurrency ?? 2) - 1, 1, 4)) {
    try {
      for (let i = 0; i < size; i++) {
        const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        w.onmessage = (e: MessageEvent<EngineResponse>) => this.settle(e.data);
        w.onerror = () => this.abandonWorkers();
        this.workers.push(w);
      }
    } catch {
      this.workers = [];
    }
  }

  /** Resolves with null when a newer request superseded this one. */
  async generate(doc: SketchDoc, opts: EngineOptions): Promise<GenerationResult | null> {
    const t0 = performance.now();
    const parts = (await this.enqueue(
      'glyphs',
      deal(CHARSET, this.hands).map((chars) => ({ kind: 'glyphs', doc, opts: { ...opts, chars } })),
    )) as GenerationResult[] | null;
    if (!parts) return null;
    const glyphs = parts.flatMap((p) => p.glyphs).sort((a, b) => CHARSET.indexOf(a.char) - CHARSET.indexOf(b.char));
    return { ...parts[0], glyphs, ms: performance.now() - t0 };
  }

  /** A few letters in every species. Waits for any glyph job, and yields to newer requests. */
  async litter(doc: SketchDoc, opts: EngineOptions & { text: string }): Promise<Specimen[] | null> {
    const parts = (await this.enqueue(
      'litter',
      deal(SPECIES_IDS, this.hands).map((only) => ({ kind: 'litter', doc, opts: { ...opts, only } })),
    )) as Specimen[][] | null;
    return parts && parts.flat().sort((a, b) => SPECIES_IDS.indexOf(a.species) - SPECIES_IDS.indexOf(b.species));
  }

  private get hands(): number {
    return Math.max(1, this.workers.length);
  }

  private enqueue(kind: EngineTask['kind'], tasks: EngineTask[]): Promise<(GenerationResult | Specimen[])[] | null> {
    return new Promise((resolve, reject) => {
      this.next.get(kind)?.resolve(null);
      this.next.set(kind, { tasks, resolve, reject });
      void this.pump();
    });
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    const kind = this.next.has('glyphs') ? 'glyphs' : 'litter';
    const job = this.next.get(kind);
    if (!job) return;
    this.next.delete(kind);
    this.running = true;
    try {
      const parts = await Promise.all(job.tasks.map((task, i) => this.perform(task, i)));
      // Something newer of the same kind came in meanwhile: this result is already stale.
      job.resolve(this.next.has(kind) ? null : parts);
    } catch (err) {
      job.reject(err instanceof Error ? err : new Error(String(err)));
    } finally {
      this.running = false;
      void this.pump();
    }
  }

  private perform(task: EngineTask, i: number): Promise<GenerationResult | Specimen[]> {
    const worker = this.workers[i];
    if (!worker) return this.inline(task);
    const id = ++this.seq;
    return new Promise<GenerationResult | Specimen[]>((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      worker.postMessage({ ...task, id } satisfies EngineRequest);
    }).catch((err: Error) => {
      if (this.workers.length) throw err;
      return this.inline(task);
    });
  }

  private async inline(task: EngineTask): Promise<GenerationResult | Specimen[]> {
    const [{ generate, litter }, { loadClassifier }] = await Promise.all([import('./generator'), import('./classifier/classifier')]);
    if (task.kind === 'litter') return litter(task.doc, task.opts);
    return generate(task.doc, { ...task.opts, classifier: await loadClassifier() });
  }

  /** A worker that fails to load would leave its job hanging: drop the pool and redo the work here. */
  private abandonWorkers(): void {
    for (const w of this.workers) w.terminate();
    this.workers = [];
    const orphans = [...this.waiting.values()];
    this.waiting.clear();
    for (const o of orphans) o.reject(new Error('Worker unavailable'));
  }

  private settle(msg: EngineResponse): void {
    const w = this.waiting.get(msg.id);
    if (!w) return;
    this.waiting.delete(msg.id);
    if ('error' in msg) w.reject(new Error(msg.error));
    else w.resolve(msg.result);
  }
}
