import { onJob } from "./cores";
import { play, type Job } from "./places";

onJob((job: Job) => play(job));
