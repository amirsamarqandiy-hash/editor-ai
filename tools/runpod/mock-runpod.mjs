// Sinov uchun SOXTA RunPod serveri (haqiqiy RunPod emas, pul ketmaydi).
// Ishga tushirish: node tools/runpod/mock-runpod.mjs <port> <tayyor.mp4>  →  RUNPOD_BASE_URL=http://127.0.0.1:<port>
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const port = Number(process.argv[2] ?? 5997);
const video = readFileSync(process.argv[3]).toString("base64");
const jobs = new Map();
const log = (...args) => console.log(new Date().toISOString().slice(11, 19), ...args);

createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const send = (status, body) => {
      res.statusCode = status;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(body));
    };
    if (req.headers.authorization !== "Bearer test-runpod-key-0000000000") return send(401, { error: "unauthorized" });
    const match = /^\/v2\/([a-z0-9]+)\/(run|status|cancel)(?:\/([\w-]+))?$/.exec(req.url);
    if (!match || match[1] !== "mockendpoint1") return send(404, { error: "not found" });
    const [, , action, id] = match;
    if (action === "run" && req.method === "POST") {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const params = body.input?.params ?? {};
      log("RUN", JSON.stringify({ template: params.template, engine: params.engine, samples: params.samples, gpu: params.gpu, images: Object.keys(body.input?.images ?? {}), policy: body.policy, hasLogoKey: "logo" in params }));
      if (params.engine !== "cycles" || params.gpu !== true || !body.policy?.executionTimeout) return send(400, { error: "bad input" });
      const job = { id: `mock-${jobs.size + 1}-abcdef`, polls: 0, cancelled: false };
      jobs.set(job.id, job);
      return send(200, { id: job.id, status: "IN_QUEUE" });
    }
    const job = jobs.get(id);
    if (!job) return send(404, { error: "no job" });
    if (action === "cancel") {
      job.cancelled = true;
      log("CANCEL", id);
      return send(200, { id, status: "CANCELLED" });
    }
    job.polls += 1;
    if (job.cancelled) return send(200, { id, status: "CANCELLED" });
    if (job.polls <= 2) return send(200, { id, status: "IN_QUEUE" });
    if (job.polls <= 5) return send(200, { id, status: "IN_PROGRESS", output: `EDITORA_PROGRESS ${job.polls * 10} 72 ${job.polls * 4}.0` });
    return send(200, { id, status: "COMPLETED", output: { video_b64: video, size: Buffer.from(video, "base64").length, device: "OPTIX 1" } });
  });
}).listen(port, "127.0.0.1", () => log(`soxta RunPod: http://127.0.0.1:${port}`));
