import { z } from "zod";

export const maxBytes = 10 * 1024 * 1024;
export const maxViews = 4;
export const formats = ["image/png", "image/jpeg", "image/webp"];

export const optionsSchema = z
  .object({
    removeBackground: z.boolean(),
    texture: z.boolean(),
    target: z.number().int().min(100).max(300000),
    symmetry: z.enum(["auto", "off", "on"]),
    topology: z.enum(["triangle", "quad"]),
  })
  .strict();

export type Options = z.infer<typeof optionsSchema>;
export const defaults: Options = {
  removeBackground: true,
  texture: false,
  target: 30000,
  symmetry: "auto",
  topology: "triangle",
};

export type Status =
  | { stage: "cleaning" | "queued" | "building" }
  | { stage: "ready"; url: string }
  | { stage: "failed"; message: string };

export function imageError(files: File[]) {
  if (!files.length || files.length > maxViews) return "Choose one to four images.";
  if (files.some((file) => !formats.includes(file.type))) return "Choose a JPG, PNG or WebP image.";
  if (files.some((file) => !file.size || file.size > maxBytes))
    return "Each image must be between 1 byte and 10 MB.";
}
