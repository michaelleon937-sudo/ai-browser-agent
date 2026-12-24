import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const managerSource = readFileSync(new URL("../telegram-comms.js", import.meta.url), "utf8");
const managerModuleUrl = "data:text/javascript;base64," + Buffer.from(managerSource).toString("base64");
const { manage } = await import(managerModuleUrl);

async function invoke({ text, prices, services, sensitive = false, serviceRequirements = [] }) {
  let systemPrompt = "";
  const request = new Request("https://preview.example/api/telegram/manage", {
    method: "POST", headers: { authorization: "Bearer test-hub-token", "content-type": "application/json" },
    body: JSON.stringify({ text, prices, serviceRequirements, knowledge: {}, profile: {}, history: [] }),
  });
  const env = { TELEGRAM_HUB_TOKEN: "test-hub-token", AI: { run: async (_model, input) => {
    systemPrompt = input.messages[0].content;
    return { choices: [{ message: { content: JSON.stringify({ reply: "Nimepata ombi lako. Bei ni TZS 9,999,999.", sensitive, reason: "", services, lead: null }) } }] };
  } } };
  const response = await manage(request, env);
  return { status: response.status, data: await response.json(), systemPrompt };
}

test("fixed owner-approved price is deterministic and can be sent without owner hold", async () => {
  const result = await invoke({ text: "Bei ya E-commerce Website Builder ni ngapi?", prices: [["E-commerce Website Builder", "TZS 3,000,000"]], services: ["E-commerce Website Builder"] });
  assert.equal(result.status, 200);
  assert.equal(result.data.sensitive, false);
  assert.match(result.data.reply, /TZS 3,000,000/);
  assert.doesNotMatch(result.data.reply, /9,999,999/);
  assert.match(result.systemPrompt, /Only sensitive replies are drafts for owner approval/);
});

test("quote-only service price is held for owner-approved quotation", async () => {
  const result = await invoke({ text: "Bei ya Business Website Factory ni ngapi?", prices: [["Business Website Factory", null]], services: ["Business Website Factory"] });
  assert.equal(result.data.sensitive, true);
  assert.match(result.data.reply, /quotation iliyoidhinishwa na mmiliki/);
});

test("discount requests remain owner-gated", async () => {
  const result = await invoke({ text: "Naomba punguzo kwenye E-commerce Website Builder", prices: [["E-commerce Website Builder", "TZS 3,000,000"]], services: ["E-commerce Website Builder"] });
  assert.equal(result.data.sensitive, true);
});

test("manager receives the full service intake requirements and does not invent service prices", async () => {
  const requirements = [{ name: "Business Website Factory", requiredInputs: ["business name", "requested pages"] }];
  const result = await invoke({ text: "Nahitaji website", prices: [["Business Website Factory", null]], services: ["Business Website Factory"], serviceRequirements: requirements });
  assert.match(result.systemPrompt, /Business Website Factory/);
  assert.match(result.systemPrompt, /requested pages/);
  assert.match(result.systemPrompt, /active catalogue has only these 34 services/);
});
