import { ApiError, fal, type FalClient } from "@fal-ai/client";
import type { Options, Status } from "./index";

const cleanup = "fal-ai/birefnet/v2";
const single = "meshy/v7.1/image-to-3d";
const multi = "meshy/v7.1/multi-image-to-3d";
const headers = { "X-Fal-Store-IO": "0" };
const temporary = { expiresIn: "1h" } as const;

export type Job =
  | { stage: "cleaning"; ids: string[]; options: Options }
  | { stage: "submitting"; since: number }
  | { stage: "queued" | "building"; id: string; endpoint: typeof single | typeof multi }
  | Extract<Status, { stage: "ready" | "failed" }>;

export function publicStatus(job: Job): Status {
  if (job.stage === "ready" || job.stage === "failed") return job;
  return { stage: job.stage === "submitting" ? "queued" : job.stage };
}

export function failure(error: unknown): Extract<Job, { stage: "failed" }> {
  let message = "Generation failed. Check the job on fal before retrying.";
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403)
      message = "Check your fal API key and account access.";
    if (error.status === 402) message = "Your fal account needs more credits.";
    if (error.status === 422)
      message = "The model could not process these images. Try a clearer photo of one subject.";
    if (error.status === 429) message = "fal is busy. Try again in a few minutes.";
  }
  return { stage: "failed", message };
}

export function pipeline(client: FalClient = fal) {
  async function submit(urls: string[], options: Options): Promise<Job> {
    const settings = {
      topology: options.topology,
      should_remesh: true,
      should_texture: options.texture,
      target_polycount: options.target,
      symmetry_mode: options.symmetry,
    };
    const storageSettings = { expiresIn: "1d" } as const;
    if (urls.length === 1) {
      const { request_id } = await client.queue.submit(single, {
        input: { ...settings, image_url: urls[0] },
        headers,
        storageSettings,
      });
      return { stage: "queued", id: request_id, endpoint: single };
    }
    const { request_id } = await client.queue.submit(multi, {
      input: { ...settings, image_urls: urls },
      headers,
      storageSettings,
    });
    return { stage: "queued", id: request_id, endpoint: multi };
  }

  async function start(files: File[], options: Options): Promise<Job> {
    const urls = await Promise.all(
      files.map((file) => client.storage.upload(file, { lifecycle: temporary })),
    );
    if (!options.removeBackground) return submit(urls, options);
    const ids = await Promise.all(
      urls.map(async (image_url) => {
        const { request_id } = await client.queue.submit(cleanup, {
          input: { image_url, output_format: "png" },
          headers,
          storageSettings: temporary,
        });
        return request_id;
      }),
    );
    return { stage: "cleaning", ids, options };
  }

  // Compare-and-swap before the paid step so two tabs can't both submit the same job.
  async function poll(job: Job, claim: (next: Job) => boolean): Promise<Job> {
    if (job.stage === "ready" || job.stage === "failed") return job;
    if (job.stage === "submitting") {
      return Date.now() - job.since < 180000 ? job : failure(null);
    }
    if (job.stage === "cleaning") {
      const states = await Promise.all(
        job.ids.map((requestId) => client.queue.status(cleanup, { requestId })),
      );
      if (!states.every((s) => s.status === "COMPLETED")) return job;
      const urls = await Promise.all(
        job.ids.map(async (requestId) => {
          const { data } = await client.queue.result(cleanup, { requestId });
          return data.image.url;
        }),
      );
      if (!claim({ stage: "submitting", since: Date.now() })) return job;
      try {
        return await submit(urls, job.options);
      } catch (error) {
        // Don't automatically repeat a paid submission after an ambiguous network error.
        return failure(error);
      }
    }
    const query = { requestId: job.id };
    const { status } = await client.queue.status(job.endpoint, query);
    if (status === "IN_QUEUE") return job;
    if (status === "IN_PROGRESS") return { ...job, stage: "building" };
    const { data } = await client.queue.result(job.endpoint, query);
    if (!data.model_glb?.url?.startsWith("https://")) return failure(null);
    return { stage: "ready", url: data.model_glb.url };
  }
  return { start, poll };
}

export { generateTitle } from "./title";
