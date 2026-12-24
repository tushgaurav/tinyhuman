export function checkOrigin(request: Request) {
  const origin = request.headers.get("origin");
  // Next can use the server bind address for request.url even on localhost.
  if (!origin || origin !== new URL(request.url).protocol + "//" + request.headers.get("host")) {
    return Response.json({ message: "Use this tool from its own site." }, { status: 403 });
  }
}
