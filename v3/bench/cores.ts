/** Runs many slow jobs at the same time, one on each processor core. Works in scripts started with `npx vpx`. */

// @ts-expect-error The repo has no types for Node, which only scripts need.
import { availableParallelism } from "node:os";
// @ts-expect-error The same.
import { parentPort, Worker } from "node:worker_threads";

type Answer<Result> = { result: Result } | { error: string };

/**
 * Does every job on some core and gives the results in the order of the jobs. Put the slowest jobs first.
 * `file` is a script that calls `onJob`: `new URL("./grow-worker.ts", import.meta.url)`. Jobs and results are plain data.
 */
export async function onAllCores<Job, Result>(
  file: URL,
  jobs: readonly Job[],
  done?: (result: Result, n: number) => void,
  cores: number = availableParallelism(),
): Promise<Result[]> {
  const results: Result[] = [];
  const workers: { terminate: () => Promise<number> }[] = [];
  let next = 0;
  const work = () =>
    new Promise<void>((resolve, reject) => {
      const worker = new Worker(file);
      workers.push(worker);
      let n = -1;
      const give = () => {
        n = next++;
        if (n < jobs.length) worker.postMessage(jobs[n]);
        else resolve();
      };
      worker.on("error", reject);
      worker.on("message", (answer: Answer<Result>) => {
        if ("error" in answer) {
          reject(new Error(`Job ${JSON.stringify(jobs[n]).slice(0, 200)}: ${answer.error}`));
          return;
        }
        results[n] = answer.result;
        done?.(answer.result, n);
        give();
      });
      give();
    });
  try {
    await Promise.all(Array.from({ length: Math.min(cores, jobs.length) }, work));
  } finally {
    // Also after a mistake: a script never ends while one of them waits.
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
  return results;
}

/** Call this once in the script that does the jobs. */
export function onJob<Job, Result>(work: (job: Job) => Result) {
  parentPort.on("message", (job: Job) => {
    let answer: Answer<Result>;
    try {
      answer = { result: work(job) };
    } catch (error) {
      answer = { error: error instanceof Error ? (error.stack ?? error.message) : String(error) };
    }
    parentPort.postMessage(answer);
  });
}
