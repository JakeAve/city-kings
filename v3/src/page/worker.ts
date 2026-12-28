import { Host, type ToHost } from "./host";

const host = new Host((message) => postMessage(message));
addEventListener("message", ({ data }: MessageEvent<ToHost>) => host.receive(data));
