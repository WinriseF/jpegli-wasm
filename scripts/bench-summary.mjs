// node scripts/bench-summary.mjs .cache/bench.json
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const files=process.argv.slice(2);
if (!files.length) throw Error("Pass a result file from bench-browser.mjs");
const ms=n=>n.toFixed(3);
const mib=n=>(n/1048576).toFixed(2);
const digest=/^[0-9a-f]{64}$/;
for (const file of files) {
  const d = JSON.parse(readFileSync(file,"utf8"));
  assert.equal(d.status,"complete");
  assert.equal(d.original["jpegli.wasm"].sha256,"bced184c4c8e75651ab78b67ef1967158b474a218a53fbac3571c7768bdd9bc7");
  const {batches,warmup,rounds}=d.policy;
  const formal=batches>=3 && warmup>=3 && rounds>=15;
  assert.equal(formal,d.formalCounts);
  assert.match(d.candidate["jpegli.wasm"].sha256,digest);
  assert.equal(d.results.length,d.samples.length*d.sampling.length);
  console.log("##",d.variant,"· Chromium",d.environment.chromium,"·",formal?"正式轮数":"快速筛选");
  console.log("\n候选 WASM SHA-256 为 `"+d.candidate["jpegli.wasm"].sha256+"`。原版和候选 WASM 分别为 "+
    d.original["jpegli.wasm"].size+" 和 "+d.candidate["jpegli.wasm"].size+" 字节。每项 "+batches+" 批，每批预热 "+warmup+" 轮、计时 "+rounds+" 轮。\n");
  console.log("|样本|采样|原版中位数 ms|候选中位数 ms|倍速|原版 P95 ms|候选 P95 ms|JPEG 字节|WASM 容量 MiB 原版 / 候选|");
  console.log("|---|---:|---:|---:|---:|---:|---:|---:|---:|");
  const results=new Map();
  let bytes=0, pixels=0, throttle=0, periods=0;
  for(const item of d.results) {
    const name=item.sample.name;
    const s=item.opts.chromaSubsampling;
    const key=name+"-"+s;
    assert(!results.has(key));
    assert(d.samples.includes(name) && d.sampling.includes(s));
    assert.deepEqual(item.opts,{distance:1,adaptiveQuantization:true,optimizeCoding:true,progressive:true,chromaSubsampling:s});
    assert.match(item.sample.sha256,digest);
    assert.equal(item.batches.length,batches);
    const {summary:t}=item;
    const samples={original:[],candidate:[]};
    for(let i=0;i<batches;i++) {
      const b=item.batches[i];
      if (b.cgroupCpuDelta) {
        throttle+=b.cgroupCpuDelta.nr_throttled;
        periods+=b.cgroupCpuDelta.nr_periods;
      }
      assert.equal(b.inputsHash,item.sample.sha256);
      assert.match(b.jpegSHA256,digest);
      assert.equal(b.jpegSHA256,item.batches[0].jpegSHA256);
      assert.equal(b.jpegBytes,t.jpegBytes);
      assert.deepEqual(b.decodedLastPair,{width:item.sample.width,height:item.sample.height,diffPixels:0,maxAbs:0});
      ++pixels;
      assert.equal(b.bytePairs,warmup+rounds);
      assert.equal(b.entries.length,b.bytePairs);
      bytes+=b.bytePairs;
      for(let j=0;j<b.entries.length;j++) {
        const e=b.entries[j];
        assert.equal(e.round,j-warmup);
        assert.deepEqual(e.order,((i+e.round)&1)?["candidate","original"]:["original","candidate"]);
        for(const k of e.order) {
          assert(Number.isFinite(e[k]) && e[k]>=0);
          if(e.round>=0) samples[k].push(e[k]);
        }
      }
    }
    for (const [k,values] of Object.entries(samples)) {
      const n=t[k].n;
      assert.equal(n,rounds*batches);
      assert.equal(values.length,n);
      values.sort((a,b)=>a-b);
      assert.equal(t[k].medianMs,(values[(n-1)>>1]+values[n>>1])/2);
      assert.equal(t[k].p95Ms,values[Math.ceil(.95*n)-1]);
      assert.equal(t.wasmBytes[k],Math.max(...item.batches.map(b=>b.afterTiming.wasmBytes[k])));
    }
    assert.equal(t.speedup,t.original.medianMs/t.candidate.medianMs);
    results.set(key,t.speedup);
    console.log("|"+[name,s,ms(t.original.medianMs),ms(t.candidate.medianMs),ms(t.speedup)+"×",
      ms(t.original.p95Ms),ms(t.candidate.p95Ms),t.jpegBytes,mib(t.wasmBytes.original)+" / "+mib(t.wasmBytes.candidate)].join("|")+"|");
  }
  console.log("\n逐字节核对 "+bytes+" 对，含预热。每批末轮另行解码，共 "+pixels+" 对，差异像素数及通道最大绝对差均为 0。内存为每项各批计时结束时 WASM 线性内存容量的最大值。");
  if (periods) console.log("\n计时程序运行期间，整个 cgroup 的 "+periods+" 个采样周期中有 "+throttle+" 个发生 CPU 节流。");
  console.log();
}
