import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const workerPath = resolve(projectRoot, "dist/server/index.js");
const manifestPath = resolve(projectRoot, "dist/.openai/hosting.json");

const [source, manifest] = await Promise.all([
  readFile(workerPath, "utf8"),
  readFile(manifestPath, "utf8"),
]);
JSON.parse(manifest);

// A data URL forces ESM parsing even though the generated output has no package.json.
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const workerModule = await import(moduleUrl);
assert.equal(
  typeof workerModule.default?.fetch,
  "function",
  `${pathToFileURL(workerPath)} must export default.fetch`,
);

console.log("Artifact is valid ESM and exports default.fetch");

const sourceModel = await readFile(resolve(projectRoot,"web/arnold-r02.glb"));
const url = "https://local.invalid/arnold-r02.glb";
const served = await workerModule.default.fetch(new Request(url),{}, {});
assert.equal(served.status,200);
assert.equal(served.headers.get("content-type"),"model/gltf-binary");
const data = Buffer.from(await served.arrayBuffer());
assert.equal(data.length,sourceModel.length);
assert.equal(createHash("sha256").update(data).digest("hex"),createHash("sha256").update(sourceModel).digest("hex"));
assert.equal(data.readUInt32LE(0),0x46546c67);
const head = await workerModule.default.fetch(new Request(url,{method:"HEAD"}),{},{});
assert.equal(head.status,200);
assert.equal((await head.arrayBuffer()).byteLength,0);
console.log("GLB Worker asset: exact bytes, MIME and HEAD verified.");
const main = await workerModule.default.fetch(new Request("https://local.invalid/"), {}, {});
assert.equal(main.status,200);assert((await main.text()).includes('inc-runtime.js'));
const legacy = await workerModule.default.fetch(new Request("https://local.invalid/index.html"), {}, {});
assert.equal(legacy.status,200);assert((await legacy.text()).includes('office.js'));
for(const f of ['inc-ground.js','inc-upper.js','inc-yard.js','inc-people.js','inc-behavior.js','inc-runtime.js','inc-ui.css','inc-render-ground.webp','inc-render-upper.webp','inc-render-yard.webp']){
 const res=await workerModule.default.fetch(new Request("https://local.invalid/"+f),{},{});assert.equal(res.status,200);assert(Buffer.from(await res.arrayBuffer()).equals(await readFile(resolve(projectRoot,"web/"+f))));
}
console.log("New root, legacy office and all nine 3D module/render files verified byte-for-byte.");
