import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "vite";
const { JSDOM } = await import(process.env.JSDOM_MODULE || "jsdom");
const source = await readFile(
  new URL("./bc-lounge-ui.mjs", import.meta.url),
  "utf8",
);
const mock = Function(
  source.slice(
    source.search(/const mock\s*=/),
    source.search(/const root\s*=/),
  ) + ";return mock;",
)();
const root = process.cwd();
const result = await build({
  configFile: false,
  logLevel: "silent",
  define: { "process.env.NODE_ENV": '"production"' },
  build: {
    write: false,
    minify: false,
    lib: { entry: "/lounge-entry.jsx", name: "Test", formats: ["iife"] },
  },
  plugins: [
    {
      name: "fixture",
      enforce: "pre",
      resolveId(id) {
        if (/\/api\/supabase(?:\.js)?$/.test(id)) return "\0mock";
        if (/\/contexts\/AuthContext(?:\.jsx)?$/.test(id)) return "\0auth";
        if (id === "/lounge-entry.jsx") return "\0entry";
      },
      load(id) {
        if (id === "\0mock") return mock;
        if (id === "\0auth")
          return "export const useAuth=()=>({canReplyOfficial:true});";
        if (id === "\0entry")
          return `import React from '${root}/node_modules/react/index.js';import {createRoot} from '${root}/node_modules/react-dom/client.js';import Lounge from '${root}/src/components/lounge/BCLounge.jsx';createRoot(document.getElementById('root')).render(React.createElement(Lounge));`;
      },
    },
  ],
});
const dom = new JSDOM('<div id="root"></div>', {
  runScripts: "dangerously",
  url: "http://localhost",
});
const w = dom.window;
w.confirm = () => true;
w.eval(result[0].output.find((v) => v.type === "chunk").code);
const tick = () => new Promise((r) => setTimeout(r, 40));
async function click(text) {
  const el = [...w.document.querySelectorAll("button")].find((b) =>
    b.textContent.trim().includes(text),
  );
  assert.ok(el, text);
  el.click();
  await tick();
  await tick();
}
async function fill(el, value) {
  Object.getOwnPropertyDescriptor(
    el.tagName === "TEXTAREA"
      ? w.HTMLTextAreaElement.prototype
      : w.HTMLInputElement.prototype,
    "value",
  ).set.call(el, value);
  el.dispatchEvent(new w.Event("input", { bubbles: true }));
  await tick();
}
await tick();
await tick();
assert.equal(w.document.querySelectorAll(".bcl-org-card").length, 3);
assert.equal(w.document.querySelectorAll('.bcl-compact-card[open]').length,0);
assert.match(w.document.querySelector('.bcl-name-row h4').textContent,/님$/);
const compact=w.document.querySelector('.bcl-compact-card');
compact.querySelector('summary').click();await tick();assert.equal(compact.open,true);
assert.match(compact.querySelector('.bcl-card-expanded').textContent,/신규 BC 교육/);
compact.querySelector('summary').click();await tick();assert.equal(compact.open,false);

assert.match(
  w.document.querySelector(".bcl-organization").textContent,
  /教育|교육 담당/,
);
await fill(
  w.document.querySelector('[placeholder="이름 또는 담당 업무로 찾기"]'),
  "조직문화",
);
assert.equal(w.document.querySelectorAll(".bcl-org-card").length, 2);
assert.equal(w.document.querySelector('[aria-label="운영진"] .bcl-leader-badge'),null);
assert.ok(w.document.querySelector('.bcl-leader-badge'));
assert.match(w.document.querySelector(".bcl-org-total").textContent,/2명의 BC/);
assert.match(w.document.querySelector('[aria-label="운영진"]').textContent,/컬러 그라운드 홍대/);
await click("BC 소개 · 인사");
assert.equal(w.document.querySelectorAll(".bcl-card").length, 1);
await click("내 소개 작성");
assert.equal(w.document.querySelector("[type=checkbox]").checked, false);
await fill(
  w.document.querySelector('.bcl-editor input[maxlength="120"]'),
  "새로운 동료와 함께해요",
);
w.document.querySelector("[type=checkbox]").click();
await tick();
await click("소개 공개하고 저장");
assert.equal(w.document.querySelectorAll(".bcl-card").length, 2);
await fill(w.document.querySelector("[type=search]"), "이동료");
assert.equal(w.document.querySelectorAll(".bcl-card").length, 1);
await click("소개 보기");
await click("환영해요");
assert.match(
  w.document.querySelector(".bcl-detail").textContent,
  /환영했어요 · 1/,
);
await fill(w.document.getElementById("bcl-comment"), "반가워요!");
await click("인사 남기기");
assert.match(
  w.document.querySelector(".bcl-comments article").textContent,
  /김테스트.*반가워요!/s,
);
await click("삭제");
assert.equal(w.document.querySelectorAll(".bcl-comments article").length, 0);
await click("전체 구성원");
await click("내 소개 수정");
w.document.querySelector("[type=checkbox]").click();
await tick();
await click("비공개로 저장");
await fill(w.document.querySelector("[type=search]"), "");
assert.equal(w.document.querySelectorAll(".bcl-card").length, 1);
dom.window.close();
console.log(
  "PASS: explicit opt-in, publish/unpublish, name filter, welcome, real-name comment and delete",
);
