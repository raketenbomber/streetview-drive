import { AbortedError } from '../../utils/async';

interface QueuedTask {
  run: () => Promise<unknown>;
  priority: number;
  sequence: number;
  signal?: AbortSignal;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

/**
 * Prioritäts-Warteschlange mit begrenzter Parallelität. Kleinere Priorität = früher.
 * Abgebrochene Aufgaben werden verworfen, bevor sie eine API-Anfrage auslösen.
 */
export class RequestQueue {
  private pending: QueuedTask[] = [];
  private active = 0;
  private sequence = 0;

  constructor(private readonly concurrency: number) {}

  get pendingCount(): number {
    return this.pending.length;
  }

  get activeCount(): number {
    return this.active;
  }

  enqueue<T>(run: () => Promise<T>, options: { priority: number; signal?: AbortSignal }): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (options.signal?.aborted) {
        reject(new AbortedError());
        return;
      }
      const task: QueuedTask = {
        run,
        priority: options.priority,
        sequence: this.sequence++,
        signal: options.signal,
        resolve: resolve as (value: unknown) => void,
        reject,
      };
      options.signal?.addEventListener(
        'abort',
        () => {
          const index = this.pending.indexOf(task);
          if (index >= 0) {
            this.pending.splice(index, 1);
            reject(new AbortedError());
          }
        },
        { once: true },
      );
      this.insert(task);
      this.drain();
    });
  }

  private insert(task: QueuedTask): void {
    // Binäre Suche: stabil nach Priorität, dann Einfügereihenfolge
    let low = 0;
    let high = this.pending.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      const other = this.pending[mid]!;
      if (other.priority < task.priority || (other.priority === task.priority && other.sequence < task.sequence)) low = mid + 1;
      else high = mid;
    }
    this.pending.splice(low, 0, task);
  }

  private drain(): void {
    while (this.active < this.concurrency && this.pending.length > 0) {
      const task = this.pending.shift()!;
      if (task.signal?.aborted) {
        task.reject(new AbortedError());
        continue;
      }
      this.active++;
      task
        .run()
        .then(task.resolve, task.reject)
        .finally(() => {
          this.active--;
          this.drain();
        });
    }
  }
}
