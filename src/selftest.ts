import http from "node:http";

function req(method: string, path: string, body?: any): Promise<any> {
    return new Promise((resolve, reject) => {
        const data = body ? Buffer.from(JSON.stringify(body)) : undefined;
        const r = http.request(
            {
                hostname: "localhost", port: Number(process.env.PORT || 7379), path, method,
                headers: data ? { "content-type": "application/json", "content-length": data.length } : {}
            },
            res => {
                let b = ""; res.on("data", c => b += c); res.on("end", () => resolve(JSON.parse(b)));
            }
        );
        r.on("error", reject); if (data) r.write(data); r.end();
    });
}

(async () => {
    console.log(await req("POST", "/set", { key: "a", value: 1 }));
    console.log(await req("GET", "/get?key=a"));
    console.log(await req("POST", "/incr", { key: "a", delta: 41 }));
    console.log(await req("POST", "/mset", { items: [{ key: "x", value: "hi", ttlMs: 50 }, { key: "y", value: { ok: true } }] }));
    console.log(await req("POST", "/mget", { keys: ["x", "y"] }));
    await new Promise(r => setTimeout(r, 60));
    console.log(await req("GET", "/get?key=x"));
    console.log(await req("GET", "/stats"));
})();
