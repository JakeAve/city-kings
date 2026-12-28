import type { FromHost, ToHost } from "./host";

/** The way to a host, wherever it runs. */
export interface Link {
  post(message: ToHost): void;
  end(): void;
}
export type Join = (hear: (message: FromHost) => void, fail: (why: string) => void) => Link;

export const joinWorker: Join = (hear, fail) => {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }: MessageEvent<FromHost>) => hear(data);
  // It didn't load, such as after an update of the site, or something in it went wrong.
  worker.onerror = ({ message }) =>
    fail(message || "The simulation couldn't be loaded. Load the page again.");
  worker.onmessageerror = () => fail("The simulation sent something that can't be read.");
  return { post: (message) => worker.postMessage(message), end: () => worker.terminate() };
};
