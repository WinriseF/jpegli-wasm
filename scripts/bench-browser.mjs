// npm run bench:browser -- --out .cache/bench.json
import { createHash } from "node:crypto";
import { readFileSync, mkdirSync, existsSync, writeFileSync, renameSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { cpus, platform, release } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromeExecutable } from "../test/chrome.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const root = fileURLToPath(new URL("../", import.meta.url));
const work = resolve(root, ".cache");
const { values: args } = parseArgs({ options: Object.fromEntries(
  ["variant","samples","sampling","rounds","batches","warmup","out","inputs"].map(k => [k, {type:"string"}])
)});
const variant = args.variant ?? "dist";
const out = resolve(args.out ?? resolve(work,"results","bench-"+variant.split("/").pop()+"-"+Date.now()+".json"));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const read = p => readFileSync(p,"utf8");
const optional = p => existsSync(p) ? read(p).trim() : undefined;
const cpuCounters = () => {
  const counters = optional("/sys/fs/cgroup/cpu.stat");
  if (counters) return Object.fromEntries(counters.split("\n").map(line=>{
    const [key,value] = line.split(" ");
    return [key,Number(value)];
  }));
};
const policy = { rounds:Number(args.rounds??15), batches:Number(args.batches??3), warmup:Number(args.warmup??3) };
for (const n of Object.values(policy)) if (!Number.isSafeInteger(n) || n < 1) throw Error("Counts must be positive integers");
const options = {distance:1, progressive:true, adaptiveQuantization:true, optimizeCoding:true};
const samples = (args.samples??"tiny,flat,noise").split(",");
const sampling = (args.sampling??"444,420").split(",");
for (const s of sampling) if (!["444","422","420","440"].includes(s)) throw Error("Unknown sampling "+s);
const extra = args.inputs ? JSON.parse(read(args.inputs)) : {};
const assets = new Map();
function encoder(label,dir) {
  const metadata = {};
  for (const name of ["index.js","jpegli.js","jpegli.wasm"]) {
    const bytes = readFileSync(resolve(dir,name));
    assets.set("/"+label+"/"+name,bytes);
    metadata[name] = {sha256:sha(bytes), size:bytes.length};
  }
  return metadata;
}
const original = encoder("original",resolve(root,"node_modules/jpegli-baseline/dist"));
const reference = {
  "jpegli.wasm":"bced184c4c8e75651ab78b67ef1967158b474a218a53fbac3571c7768bdd9bc7",
  "index.js":"77b0b2173807bbfbbb65ad029b7b7a1a0673a90f6db486f060d21378dbf7a450",
  "jpegli.js":"3f47d6fc84af8355a4670e21f4d0a89f4e8226ba493e6c5a3481edce5b9ac6cc",
};
for(const [name,digest] of Object.entries(reference)) {
  if (original[name].sha256 !== digest) throw Error("Baseline 0.1.1 changed: "+name);
}
const candidate = encoder("candidate",variant==="dist"? resolve(root,"dist") :
  (variant.includes("/") ? resolve(variant) : resolve(work,"variants",variant)));

function loadSample(name) {
  const presets = {mini:[1920,1080],mountain:[3840,2160],china:[640,427],flower:[640,427],
    desktop:[2880,1800],noise:[1280,720],flat:[1920,1080],tiny:[31,17]};
  let data, source;
  const [width,height] = presets[name] ?? [extra[name]?.width,extra[name]?.height];
  if (![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=65500)) throw Error("Unknown sample "+name);
  if (["noise","flat","tiny"].includes(name)) {
    data = Buffer.alloc(width*height*4);
    source = name==="flat" ? "zero RGBA" : "LCG 91,1664525,1013904223 high byte RGBA";
    if (name!=="flat") {
      let x = 91;
      for (let i=0; i<data.length; ++i) data[i]=(x=Math.imul(x,1664525)+1013904223)>>>24;
    }
  } else if (presets[name]) {
    source = ".cache/photo/"+name+".rgba";
    data = readFileSync(resolve(work,"photo",name+".rgba"));
  } else {
    source = extra[name].source;
    data = readFileSync(resolve(dirname(args.inputs),extra[name].path));
  }
  if(data.length!==width*height*4) throw Error("Invalid RGBA size for "+name);
  if(!presets[name] && extra[name].sha256 && sha(data)!==extra[name].sha256) throw Error("Sample checksum mismatch: "+name);
  assets.set("/pixels",data);
  return {name,width,height,source,sha256:sha(data)};
}

// Buffers are frozen in the server at launch. No other files are accessible.
const server = createServer((req,res)=>{
  res.setHeader("Cross-Origin-Opener-Policy","same-origin");
  res.setHeader("Cross-Origin-Embedder-Policy","require-corp");
  res.setHeader("Cache-Control","no-store");
  const path = req.url;
  if (path==="/") return res.writeHead(200,{"Content-Type":"text/html"}).end("<!doctype html><title>JPEGli benchmark</title>");
  if (!assets.has(path)) return res.writeHead(404).end();
  const mime = path.endsWith(".wasm")?"application/wasm":path.endsWith(".js")?"text/javascript":"application/octet-stream";
  res.writeHead(200,{"Content-Type":mime}).end(assets.get(path));
});

// Executed inside Chromium. All validation and memory inspection occur outside timers.
async function benchmark({width,height,opts,batch,warmup,rounds}) {
  const data = new Uint8ClampedArray(await (await fetch("/pixels")).arrayBuffer());
  const image = {data,width,height};
  const encoders = {original:await import("/original/index.js"), candidate:await import("/candidate/index.js")};
  const memory = {};
  let active;
  // Observe only the first instantiations; do not edit the shipped JS or WASM.
  const saved = {};
  for (const name of ["instantiateStreaming","instantiate"]) {
    const create = saved[name] = WebAssembly[name];
    WebAssembly[name] = async (...args)=>{
      const instance = await create(...args);
      const exports = (instance.instance??instance).exports;
      memory[active] = Object.values(exports).find(x=>x instanceof WebAssembly.Memory);
      return instance;
    };
  }
  const snapshot = () => ({
    wasmBytes: Object.fromEntries(Object.keys(encoders).map(k=>[k,memory[k].buffer.byteLength])),
    combinedJsUsedHeapBytes:performance.memory?.usedJSHeapSize,
  });
  const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),
    x=>x.toString(16).padStart(2,"0")).join("");
  const inputsHash = await digest(data);
  const entries=[];
  const last={};
  const buffers = new WeakSet();
  let golden, afterWarmup;
  for (let i=-warmup; i<rounds; ++i) {
    const order = (batch+i)&1 ? ["candidate","original"] : ["original","candidate"];
    const entry = {round:i,order};
    for (const key of order) {
      active = key;
      const encode = encoders[key].encode;
      const t0 = performance.now();
      const bytes = await encode(image,opts);
      entry[key] = performance.now()-t0;
      if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length!==bytes.buffer.byteLength ||
          bytes.buffer===memory[key]?.buffer || buffers.has(bytes.buffer)) throw Error("Output must be independent");
      buffers.add(bytes.buffer);
      last[key] = bytes;
    }
    if (i===-warmup) {
      Object.assign(WebAssembly,saved);
      golden = last.original.slice();
    }
    for (const key of order) {
      const bytes = last[key];
      let pos=0;
      while (pos<bytes.length && bytes[pos]===golden[pos]) ++pos;
      if (pos!==golden.length || bytes.length!==golden.length) {
        const b64 = b=>{
          let s="";
          for (let j=0;j<b.length;j+=8192) s+=String.fromCharCode(...b.subarray(j,j+8192));
          return btoa(s);
        };
        return {error:"JPEG mismatch",key,pos,round:i,original:b64(golden),actual:b64(bytes)};
      }
    }
    entries.push(entry);
    if (i===-1) afterWarmup=snapshot();
  }
  const afterTiming = snapshot();
  if (await digest(data)!==inputsHash) throw Error("RGBA input modified");
  async function decode(bytes) {
    const bitmap = await createImageBitmap(new Blob([bytes], {type:"image/jpeg"}));
    if(bitmap.width!==width || bitmap.height!==height) throw Error("Decoded dimensions differ");
    const ctx = new OffscreenCanvas(width,height).getContext("2d",{willReadFrequently:true});
    ctx.drawImage(bitmap,0,0);
    bitmap.close();
    return ctx.getImageData(0,0,width,height).data;
  }
  const a=await decode(last.original), b=await decode(last.candidate);
  let diffPixels=0,maxAbs=0;
  for(let i=0;i<a.length;i+=4) {
    let delta=0;
    for(let c=i;c<i+4;++c) delta=Math.max(delta,Math.abs(a[c]-b[c]));
    if(delta) ++diffPixels;
    maxAbs=Math.max(maxAbs,delta);
  }
  return {entries,afterWarmup,afterTiming,inputsHash,crossOriginIsolated,
    jpegBytes:golden.length,jpegSHA256:await digest(golden),bytePairs:entries.length,
    decodedLastPair:{width,height,diffPixels,maxAbs}};
}

function stats(arr) {
  const s = arr.slice().sort((a,b)=>a-b);
  const n=s.length;
  return {n,medianMs:(s[(n-1)>>1]+s[n>>1])/2,p95Ms:s[Math.ceil(n*0.95)-1]};
}
function summarize(batches) {
  const entries=batches.flatMap(b=>b.entries.filter(e=>e.round>=0));
  const original=stats(entries.map(e=>e.original)), candidate=stats(entries.map(e=>e.candidate));
  const wasmBytes={};
  for (const k of ["original","candidate"]) wasmBytes[k]=Math.max(...batches.map(b=>b.afterTiming.wasmBytes[k]));
  return {original,candidate,speedup:original.medianMs/candidate.medianMs,
    jpegBytes:batches[0].jpegBytes,wasmBytes};
}

const report = {
  startedAt:new Date().toISOString(),status:"running",args:process.argv.slice(2),
  baseline:"@winrisef/jpegli-wasm@0.1.1",original,variant,candidate,
  scriptSHA256:sha(readFileSync(fileURLToPath(import.meta.url))),
  environment:{node:process.version,platform:platform(),kernel:release(),cpu:cpus()[0]?.model,
    cpuset:optional("/proc/self/status")?.match(/Cpus_allowed_list:\s*(.*)/)?.[1],
    quota:optional("/sys/fs/cgroup/cpu.max"),playwright:require("playwright-core/package.json").version},
  policy,options,samples,sampling,
  formalCounts:policy.rounds>=15 && policy.batches>=3 && policy.warmup>=3,
  methods:{
    timing:"Fresh browser context per batch. performance.now around await encode from ready RGBA to independent JPEG; only nonnegative rounds counted. P95 nearest rank, median pooled across batches. Negative rounds include first initialization.",
    equality:"Both outputs checked against copied original in every warmup and measured round. Last pair of each batch decoded independently in Chromium via createImageBitmap and OffscreenCanvas.",
    memory:"Linear memory capacity in bytes per WebAssembly instance after warmup and after timing. Does not shrink. Used JS heap from performance.memory covers BOTH encoders, input, outputs and harness, not process peak or live allocation.",
  },
  results:[]
};
mkdirSync(dirname(out),{recursive:true});
function save() {
  writeFileSync(out+".tmp",JSON.stringify(report,null,2)+"\n");
  renameSync(out+".tmp",out);
}
await new Promise(r=>server.listen(0,"127.0.0.1",r));
let browser;
try {
  const origin = "http://127.0.0.1:"+server.address().port;
  browser = await chromium.launch({executablePath:chromeExecutable(),headless:true,args:["--enable-precise-memory-info"]});
  report.environment.chromium=browser.version();
  console.log(report.environment,variant,candidate["jpegli.wasm"],policy,out);
  for (const name of samples) {
    const sample=loadSample(name);
    for (const chromaSubsampling of sampling) {
      const opts={...options,chromaSubsampling};
      const item={sample,opts,batches:[]};
      report.results.push(item);
      for (let batch=0;batch<policy.batches;batch++) {
        const page=await browser.newPage();
        await page.goto(origin);
        const before=cpuCounters();
        const result=await page.evaluate(benchmark,{...sample,...policy,opts,batch});
        const after=cpuCounters();
        if (before && after) result.cgroupCpuDelta = Object.fromEntries(
          Object.keys(after).map(key=>[key,after[key]-before[key]]));
        await page.close();
        if (result.error) {
          const failure=out+".failure";
          mkdirSync(failure,{recursive:true});
          writeFileSync(resolve(failure,"input.rgba"),assets.get("/pixels"));
          for (const key of ["original","actual"]) {
            writeFileSync(resolve(failure,key+".jpg"),Buffer.from(result[key],"base64"));
            delete result[key];
          }
          writeFileSync(resolve(failure,"info.json"),JSON.stringify({sample,opts,batch,...result},null,2));
          throw Error("JPEG mismatch, saved in "+failure);
        }
        if (sample.sha256!==result.inputsHash || result.decodedLastPair.diffPixels!==0 ||
            (batch && item.batches[0].jpegSHA256!==result.jpegSHA256)) throw Error("Input, pixel or batch mismatch");
        item.batches.push({...result,summary:summarize([result])});
        item.summary=summarize(item.batches);
        save();
        const {original,candidate,speedup}=item.summary;
        console.log(name,chromaSubsampling,"batch",batch+1,"pooled",original.medianMs.toFixed(3),
          candidate.medianMs.toFixed(3),speedup.toFixed(3)+"x",result.jpegBytes,"throttled periods",result.cgroupCpuDelta?.nr_throttled);
      }
    }
  }
  report.status="complete";
} catch(error) {
  report.status="error";
  report.error=String(error);
  throw error;
} finally {
  report.finishedAt=new Date().toISOString();
  save();
  await browser?.close();
  server.close();
}
