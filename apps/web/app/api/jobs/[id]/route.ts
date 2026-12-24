import { advance, checkRequest } from "@/lib/jobs";

// A poll can advance from cleanup to paid generation, so this is intentionally POST.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = checkRequest(request);
  if (blocked) return blocked;
  const { id } = await context.params;
  try {
    const job = await advance(id, new URL(request.url).searchParams.get("approve") === "true");
    if (!job) return Response.json({ message: "This job has expired or was removed." }, { status: 404 });
    return Response.json(job);
  } catch {
    return Response.json({ message: "Could not reach fal. Reconnecting…" }, { status: 503 });
  }
}
