import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
let uploads = [],
  removed = [],
  rpcError = null;
const client = {
  rpc: async () => ({ data: { published: true }, error: rpcError }),
  storage: {
    from: () => ({
      upload: async (path) => {
        uploads.push(path);
        return { error: null };
      },
      remove: async (paths) => {
        removed.push(...paths);
        return { error: null };
      },
    }),
  },
};
const context = vm.createContext({
  crypto: { randomUUID: () => "random" },
  Error,
});
const mock = new vm.SyntheticModule(
  ["default"],
  function () {
    this.setExport("default", client);
  },
  { context },
);
const mod = new vm.SourceTextModule(
  await readFile(
    new URL("../src/services/loungeService.js", import.meta.url),
    "utf8",
  ),
  { context },
);
await mod.link(() => mock);
await mod.evaluate();
const profile = {
  id: "member-id",
  intro: "hi",
  interests: "",
  message: "",
  avatar_path: null,
  published: true,
  updated_at: null,
};
await assert.rejects(
  mod.namespace.saveProfile(profile, { type: "image/svg+xml", size: 20 }),
);
assert.equal(uploads.length, 0);
await assert.rejects(
  mod.namespace.saveProfile(profile, { type: "image/png", size: 5242881 }),
);
assert.equal(uploads.length, 0);
await mod.namespace.saveProfile(profile, { type: "image/png", size: 20 });
assert.equal(uploads[0], "member-id/random.png");
rpcError = { code: "42501", message: "Denied" };
await assert.rejects(
  mod.namespace.saveProfile(profile, { type: "image/png", size: 20 }),
);
assert.equal(removed.length, 1);
rpcError = { message: "Network lost" };
await assert.rejects(
  mod.namespace.saveProfile(profile, { type: "image/png", size: 20 }),
);
assert.equal(removed.length, 1);
console.log(
  "PASS: file validation, member-ID path, rejected-upload cleanup, ambiguous network response keeps photo",
);
