import { z } from "zod";

export const maxBytes = 10 * 1024 * 1024;
export const maxViews = 4;
export const formats = ["image/png", "image/jpeg", "image/webp"];
export const printStyles = ["Caricature", "Clay Bust", "Mini Figure", "Original"] as const;

export const optionsSchema = z
  .object({
    removeBackground: z.boolean(),
    texture: z.boolean(),
    fdm: z.boolean().default(false),
    style: z.enum(printStyles).default("Caricature"),
    target: z.number().int().min(100).max(300000),
    symmetry: z.enum(["auto", "off", "on"]),
    topology: z.enum(["triangle", "quad"]),
  })
  .strict();

export type Options = z.infer<typeof optionsSchema>;
export const defaults: Options = {
  removeBackground: true,
  texture: false,
  fdm: false,
  style: "Caricature",
  target: 30000,
  symmetry: "auto",
  topology: "triangle",
};

export function usesReference(
  options: Options,
): options is Options & { style: Exclude<Options["style"], "Original"> } {
  return options.fdm && options.style !== "Original";
}

export function price(options: Options) {
  if (usesReference(options)) return "≈ $0.84";
  return options.texture && !options.fdm ? "$1.20" : "$0.80";
}

export type Status =
  | { stage: "cleaning" | "styling" | "queued" | "building" }
  | { stage: "review"; url: string }
  | { stage: "ready"; url: string }
  | { stage: "failed"; message: string };

export function imageError(files: File[]) {
  if (!files.length || files.length > maxViews) return "Choose one to four images.";
  if (files.some((file) => !formats.includes(file.type))) return "Choose a JPG, PNG or WebP image.";
  if (files.some((file) => !file.size || file.size > maxBytes))
    return "Each image must be between 1 byte and 10 MB.";
}
