// The answer for any address that doesn't exist: the page built from src/pages/404.astro,
// or plain text under /api/, which only code asks for. The admin page gives strangers
// this same answer (admin/access.js), so nothing here may depend on who is asking.
export async function notFound(request, env) {
  if (new URL(request.url).pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
  const page = await env.ASSETS.fetch(new Request(new URL("/404/", request.url)));
  return new Response(page.body, { status: 404, headers: page.headers });
}
