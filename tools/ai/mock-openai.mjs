// Sinov uchun SOXTA OpenAI serveri (haqiqiy OpenAI emas, pul ketmaydi).
// Ishga tushirish: node tools/ai/mock-openai.mjs [port]  →  OPENAI_BASE_URL=http://127.0.0.1:<port>/v1
import { createServer } from "node:http";

const port = Number(process.argv[2] ?? 5998);
createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    if (req.headers.authorization !== "Bearer sk-test-mock-key-0000000000000000") {
      res.statusCode = 401;
      return res.end(JSON.stringify({ error: { message: "bad key" } }));
    }
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const system = body.messages[0].content;
    const user = body.messages.at(-1).content.toLowerCase();
    const agent = system.includes("montaj direktori") ? "editor" : "motion";
    let out = { reply: "Tushunmadim.", actions: [], remember: [] };
    if (agent === "editor" && user.includes("tez")) out = { reply: "Tez va dinamik montaj qilaman.", actions: [{ type: "edit", pace: "fast", maxSeconds: 15, keepSound: false }, { type: "subtitles", on: true }, { type: "motion", changes: { headline: "RUXSAT YO'Q" } }], remember: [{ text: "Foydalanuvchi tez va dinamik uslubni yoqtiradi" }] };
    if (agent === "motion" && user.includes("qizil")) out = { reply: "Qizil logo ochilishi.", actions: [{ type: "motion", changes: { template: "logo-reveal", headline: "AMIR", colors: { primary: "#ff0000", text: "javob" }, duration: 99, material: "gold" } }, { type: "edit", pace: "fast" }], remember: [{ text: "Brend rangi qizil" }, { text: "Brend rangi qizil" }] };
    out.sawFacts = system.includes("qizil") || system.includes("dinamik");
    if (user.includes("eslaysanmi")) out = { reply: system.includes("Brend rangi qizil") ? "Ha, brend rangingiz qizil." : "Yo'q, eslamayman.", actions: [], remember: [] };
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }], usage: { total_tokens: 123 } }));
  });
}).listen(port, "127.0.0.1", () => console.log(`soxta OpenAI: http://127.0.0.1:${port}/v1`));
