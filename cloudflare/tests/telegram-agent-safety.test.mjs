import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const worker = readFileSync(new URL("../telegram-agent/worker.js", import.meta.url), "utf8");
const site = readFileSync(new URL("../telegram-agent/site.js", import.meta.url), "utf8");

test("all ordinary customer messages enter the communications manager", () => {
  assert.match(worker, /if \(await managed\(env, id, chat, siteText, c, msg\)\) return;/);
  assert.doesNotMatch(worker, /if \(await siteFlow\(env, \{ id, chat, msg, text: siteText/);
});

test("website workflow is delegated only after manager decision", () => {
  const start = worker.indexOf("async function managed(");
  const end = worker.indexOf("async function decide(", start);
  const managed = worker.slice(start, end);
  assert.ok(managed.indexOf("if (!d.sensitive)") < managed.indexOf("const built = await siteFlow"));
});

test("manager outage fails closed to owner instead of local model replies", () => {
  assert.match(worker, /async function held\(env, id, chat, text, c\) \{\s+await addMessage/);
  assert.doesNotMatch(worker, /return tg\(env, chat, await think\(env, id, text, c\)\)/);
});

test("unapproved Website Factory and Landing Page prices are unset", () => {
  assert.match(worker, /\[\"Business Website Factory\", null\]/);
  assert.match(worker, /\[\"Landing Page Studio\", null\]/);
  assert.doesNotMatch(worker, /Business Website Factory 850,000|Landing Page Studio 400,000/);
});

test("site workflow can return a delegated response without sending a second message", () => {
  assert.match(site, /if \(silent\) return \{ handled: true, reply: m \}/);
  assert.match(worker, /if \(built\?\.handled && built\.reply\) d\.reply = built\.reply/);
});

test("website success is labelled as a preview, not final delivery", () => {
  assert.match(site, /Website preview yako iko tayari/);
  assert.doesNotMatch(site, /Tayari bro 🎉 Website yako hii hapa/);
});

test("website styling includes CSS depth, motion, allow-listed layouts and reduced-motion support", () => {
  assert.match(site, /Choose a layout and visual style/);
  assert.match(site, /layouts.includes\(x\?\.design\?\.layout\)/);
  assert.match(site, /<body class=\"\$\{layout\} \$\{style\}\"/);
  assert.match(site, /perspective\(1000px\)/);
  assert.match(site, /@keyframes orbit/);
  assert.match(site, /prefers-reduced-motion:reduce/);
});
