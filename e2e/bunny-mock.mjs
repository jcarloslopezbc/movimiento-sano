// Stand-in for the Bunny Stream API in e2e tests (the CMS picker calls it server-side). Serves
// library 79941 with fixed videos and requires the AccessKey the app was given.
import { createServer } from "node:http";

const PORT = Number(process.env.BUNNY_MOCK_PORT ?? 3101);
const ACCESS_KEY = "e2e-bunny-key";
const LIBRARY = "79941";

export const VIDEOS = [
  { guid: "11111111-1111-4111-8111-111111111111", title: "Pierna día 1", length: 330, status: 4 },
  { guid: "22222222-2222-4222-8222-222222222222", title: "Glúteo activación", length: 65, status: 4 },
  { guid: "33333333-3333-4333-8333-333333333333", title: "Core en proceso", length: 0, status: 3 },
];

function send(response, status, body) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://127.0.0.1:${PORT}`);
  if (url.pathname === "/health") return send(response, 200, { ok: true });
  if (request.headers.accesskey !== ACCESS_KEY) return send(response, 401, { message: "Unauthorized" });
  const prefix = `/library/${LIBRARY}/videos`;
  if (url.pathname === prefix) {
    const search = (url.searchParams.get("search") ?? "").toLocaleLowerCase("es");
    const items = VIDEOS.filter((video) => video.title.toLocaleLowerCase("es").includes(search));
    return send(response, 200, { totalItems: items.length, currentPage: 1, itemsPerPage: 20, items });
  }
  if (url.pathname.startsWith(`${prefix}/`)) {
    const video = VIDEOS.find((item) => item.guid === url.pathname.slice(prefix.length + 1));
    return video ? send(response, 200, video) : send(response, 404, { message: "Not found" });
  }
  return send(response, 404, { message: "Not found" });
}).listen(PORT, "127.0.0.1");
