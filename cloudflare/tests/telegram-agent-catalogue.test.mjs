import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const worker = readFileSync(new URL("../telegram-agent/worker.js", import.meta.url), "utf8");
function extract(name) {
  const match = worker.match(new RegExp(`const ${name} = ([\\s\\S]*?);\\n`));
  assert.ok(match, `${name} declaration exists`);
  return JSON.parse(match[1]);
}
const prices = extract("PRICES");
const requirements = extract("SERVICE_REQUIREMENTS");
test("Telegram price list contains the 34 active services and only four quote-only prices", () => {
  assert.equal(prices.length, 34);
  assert.equal(new Set(prices.map((row) => row[0])).size, 34);
  assert.equal(prices.filter((row) => row[1] !== null).length, 30);
  assert.deepEqual(prices.filter((row) => row[1] === null).map((row) => row[0]).sort(), ["Business Website Factory", "Landing Page Studio", "Local SEO", "SEO Optimization"]);
  assert.equal(prices.find((row) => row[0] === "E-commerce Website Builder")[1], "TZS 3,000,000");
  assert.equal(prices.find((row) => row[0] === "AI Customer Support Agent")[1], "TZS 1,500,000 kuanzisha + TZS 250,000 kila mwezi");
});
test("every active service has a customer intake checklist", () => {
  assert.equal(requirements.length, 34);
  assert.deepEqual(requirements.map((row) => row.name).sort(), prices.map((row) => row[0]).sort());
  for (const row of requirements) assert.ok(row.requiredInputs.length >= 4, row.name);
});
test("customer chat does not trigger an unpaid website generation", () => {
  assert.doesNotMatch(worker, /await siteFlow\(/);
  assert.match(worker, /owner-approved order\/payment gate/);
});
