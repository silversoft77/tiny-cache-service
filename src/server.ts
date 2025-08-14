import 'dotenv/config';
import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { LruTtlCache } from "./cache.js";
import { parse } from "node:url";

const PORT = Number(process.env.PORT || 7379);
const CAPACITY = Number(process.env.CAPACITY || 10000);
const DEFAULT_TTL_MS = process.env.DEFAULT_TTL_MS ? Number(process.env.DEFAULT_TTL_MS) : null;

const cache = new LruTtlCache<string, unknown>(CAPACITY, DEFAULT_TTL_MS);

function readJson(req: IncomingMessage): Promise<any> {
    return new Promise((resolve, reject) => {
        let body = "";
        req.on("data", chunk => (body += chunk));
        req.on("end", () => {
            if (!body) return resolve({});
            try { resolve(JSON.parse(body)); }
            catch (e) { reject(new Error("invalid JSON")); }
        });
        req.on("error", reject);
    });
}

function send(res: ServerResponse, code: number, data: unknown) {
    const payload = JSON.stringify(data);
    res.writeHead(code, { "content-type": "application/json", "content-length": Buffer.byteLength(payload) });
    res.end(payload);
}

createServer(async (req, res) => {
    try {
        const url = parse(req.url || "", true);
        const path = url.pathname || "/";

        if (req.method === "GET" && path === "/get") {
            const key = url.query.key as string;
            if (!key) return send(res, 400, { error: "missing key" });
            const val = cache.get(key);
            return send(res, 200, { key, value: val ?? null, hit: val !== undefined });
        }
        if (req.method === "POST" && path === "/set") {
            const { key, value, ttlMs } = await readJson(req);
            if (!key) return send(res, 400, { error: "missing key" });
            cache.set(String(key), value, typeof ttlMs === "number" ? ttlMs : undefined);
            return send(res, 200, { ok: true });
        }
        if (req.method === "DELETE" && path === "/del") {
            const key = url.query.key as string;
            if (!key) return send(res, 400, { error: "missing key" });
            const ok = cache.del(key);
            return send(res, 200, { ok });
        }
        if (req.method === "POST" && path === "/mget") {
            const { keys } = await readJson(req);
            if (!Array.isArray(keys)) return send(res, 400, { error: "keys must be array" });
            const values = cache.mget(keys.map(String));
            return send(res, 200, { values });
        }
        if (req.method === "POST" && path === "/mset") {
            const { items } = await readJson(req);
            if (!Array.isArray(items)) return send(res, 400, { error: "items must be array" });
            cache.mset(items.map((i: any) => ({ key: String(i.key), value: i.value, ttlMs: typeof i.ttlMs === "number" ? i.ttlMs : undefined })));
            return send(res, 200, { ok: true });
        }
        if (req.method === "POST" && path === "/incr") {
            const { key, delta } = await readJson(req);
            if (!key) return send(res, 400, { error: "missing key" });
            const val = cache.incr(String(key), typeof delta === "number" ? delta : 1);
            return send(res, 200, { key, value: val });
        }
        if (req.method === "POST" && path === "/sweep") {
            const { limit } = await readJson(req);
            const removed = cache.sweep(typeof limit === "number" ? limit : 1000);
            return send(res, 200, { removed });
        }
        if (req.method === "GET" && path === "/stats") {
            return send(res, 200, cache.stats());
        }
        send(res, 404, { error: "not found" });
    } catch (e: any) {
        send(res, 500, { error: e?.message || "internal error" });
    }
}).listen(PORT, () => {
    console.log(`cache listening on http://localhost:${PORT} (cap=${CAPACITY}, defaultTTL=${DEFAULT_TTL_MS ?? "none"})`);
});
