// Stand-in for the Bunny Stream API in e2e tests (the CMS picker calls it server-side). Serves
// library 79941 with fixed videos and requires the AccessKey the app was given.
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.BUNNY_MOCK_PORT ?? 3101);
const ACCESS_KEY = "e2e-bunny-key";
const LIBRARY = "79941";

export const VIDEOS = [
  { guid: "11111111-1111-4111-8111-111111111111", title: "Pierna día 1", length: 330, status: 4 },
  { guid: "22222222-2222-4222-8222-222222222222", title: "Glúteo activación", length: 65, status: 4 },
  { guid: "33333333-3333-4333-8333-333333333333", title: "Core en proceso", length: 0, status: 3 },
];

// Private library of technique-review videos (odd/tasks/e15-technique-review.md S4): videos the
// app creates, uploaded by the browser through a minimal TUS endpoint that checks the signature.
const REVIEW_LIBRARY = "88888";
const REVIEW_KEY = "e2e-review-key";
const reviewVideos = new Map(); // guid -> { status }
const uploads = new Map(); // upload id -> { videoId, length, offset }

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, HEAD, PATCH, OPTIONS",
  "access-control-allow-headers":
    "authorizationsignature, authorizationexpire, videoid, libraryid, tus-resumable, upload-length, upload-metadata, upload-offset, content-type, x-requested-with, x-http-method-override",
  "access-control-expose-headers": "location, upload-offset, upload-length, tus-resumable",
};

function tus(request, response, url) {
  if (request.method === "OPTIONS") {
    response.writeHead(204, CORS);
    return response.end();
  }
  if (request.method === "POST" && url.pathname === "/tusupload") {
    const { authorizationsignature: signature, authorizationexpire: expire, videoid: videoId, libraryid: library } = request.headers;
    const expected = createHash("sha256").update(`${library}${REVIEW_KEY}${expire}${videoId}`).digest("hex");
    if (library !== REVIEW_LIBRARY || signature !== expected || Number(expire) * 1000 < Date.now() || !reviewVideos.has(videoId)) {
      response.writeHead(401, CORS);
      return response.end();
    }
    const id = randomUUID();
    uploads.set(id, { videoId, length: Number(request.headers["upload-length"]), offset: 0 });
    response.writeHead(201, { ...CORS, location: `http://127.0.0.1:${PORT}/tusupload/${id}`, "tus-resumable": "1.0.0" });
    return response.end();
  }
  const upload = uploads.get(url.pathname.slice("/tusupload/".length));
  if (!upload) {
    response.writeHead(404, CORS);
    return response.end();
  }
  if (request.method === "HEAD") {
    response.writeHead(200, { ...CORS, "upload-offset": String(upload.offset), "upload-length": String(upload.length), "tus-resumable": "1.0.0", "cache-control": "no-store" });
    return response.end();
  }
  if (request.method === "PATCH") {
    request.on("data", (chunk) => (upload.offset += chunk.length));
    request.on("end", () => {
      if (upload.offset >= upload.length) reviewVideos.set(upload.videoId, { status: 1 });
      response.writeHead(204, { ...CORS, "upload-offset": String(upload.offset), "tus-resumable": "1.0.0" });
      response.end();
    });
    return undefined;
  }
  response.writeHead(405, CORS);
  return response.end();
}

function reviewLibrary(request, response, url) {
  if (request.headers.accesskey !== REVIEW_KEY) return send(response, 401, { message: "Unauthorized" });
  const prefix = `/library/${REVIEW_LIBRARY}/videos`;
  if (request.method === "POST" && url.pathname === prefix) {
    const guid = randomUUID();
    reviewVideos.set(guid, { status: 0 });
    return send(response, 200, { guid, status: 0 });
  }
  const guid = url.pathname.slice(prefix.length + 1);
  const video = reviewVideos.get(guid);
  if (!video) return send(response, 404, { message: "Not found" });
  if (request.method === "DELETE") {
    reviewVideos.delete(guid);
    return send(response, 200, { success: true });
  }
  return send(response, 200, { guid, status: video.status });
}

function send(response, status, body) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://127.0.0.1:${PORT}`);
  if (url.pathname === "/health") return send(response, 200, { ok: true });
  if (url.pathname.startsWith("/tusupload")) return tus(request, response, url);
  if (url.pathname.startsWith(`/library/${REVIEW_LIBRARY}/`)) return reviewLibrary(request, response, url);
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
