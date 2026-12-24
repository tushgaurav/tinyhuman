export const samples = [
  { slug: "david", name: "David", color: "#dfb8a1" },
  { slug: "niobe", name: "Niobe’s Daughter", color: "#abc0d3" },
  { slug: "cosimo", name: "Cosimo I", color: "#afbdad" },
  { slug: "athena", name: "Athena", color: "#c7bbd2" },
];

export type Model = { url: string; name: string; poster?: string; textured?: boolean; jobId?: string };
export function sampleModel(index: number): Model {
  const { slug, name } = samples[index];
  return { url: "/models/" + slug + ".glb", name, poster: "/models/" + slug + ".webp" };
}
