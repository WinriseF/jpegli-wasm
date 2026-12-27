// Exact-output regression test. No codec source compiled into this oracle.
// Extended run: RANDOM_CASES=9218 VERIFY_OUT=.cache/check npm run test:exact
// Re-run one failure: VERIFY_REPLAY=/path/to/repro node scripts/verify-exact.mjs [dist]
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync,
         openSync, closeSync, writeSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { pathToFileURL, fileURLToPath } from "node:url";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";

const root = fileURLToPath(new URL("..", import.meta.url));
const base = join(root, "node_modules/jpegli-baseline/dist");
assert.deepEqual(readFileSync(join(base,"index.d.ts")), readFileSync(join(root,"dist/index.d.ts")), "Public TypeScript API changed");
const trial = resolve(process.argv[2] ?? join(root, "dist"));
const files = [base, trial].map(dir => pathToFileURL(join(dir, "jpegli.wasm")).href);
const source = files.map(url => readFileSync(new URL(url)));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
assert.equal(sha(source[0]), "bced184c4c8e75651ab78b67ef1967158b474a218a53fbac3571c7768bdd9bc7", "Expected the 0.1.1 WASM baseline");
// The ESM package targets browsers. Only the asset loader is adapted here.
globalThis.fetch = async url => {
  const idx = files.indexOf(String(url));
  assert.ok(idx >= 0);
  return new Response(source[idx], { headers: { "content-type": "application/wasm" } });
};
const [old, current] = await Promise.all([base, trial].map(dir => import(pathToFileURL(join(dir, "index.js")))));
const seed = Number(process.env.SEED ?? 0x3127ab1d);
const randomCases = Number(process.env.RANDOM_CASES ?? 1536);
assert.ok(Number.isSafeInteger(randomCases) && randomCases >= 0);
assert.ok(Number.isSafeInteger(seed) && seed > 0 && seed <= 0xffffffff);
const extended = process.env.VERIFY_EXTRA === undefined ? randomCases >= 9218 : process.env.VERIFY_EXTRA === "1";
const out = process.env.VERIFY_OUT && resolve(process.env.VERIFY_OUT);
const replay = process.env.VERIFY_REPLAY;
const require = createRequire(import.meta.url);
const sharp = process.env.BYTE_ONLY === "1" ? null : require("sharp");
if (sharp) {
  sharp.cache(false); // Each independent JPEG must actually be decoded.
  sharp.concurrency(1);
}
const artifacts = [base, trial].map((dir,i) => ({
  wasmBytes:source[i].length, wasm:sha(source[i]), indexJS:sha(readFileSync(join(dir,"index.js"))),
  jpegliJS:sha(readFileSync(join(dir,"jpegli.js"))),
}));
assert.equal(artifacts[0].indexJS, "77b0b2173807bbfbbb65ad029b7b7a1a0673a90f6db486f060d21378dbf7a450");
assert.equal(artifacts[0].jpegliJS, "3f47d6fc84af8355a4670e21f4d0a89f4e8226ba493e6c5a3481edce5b9ac6cc");
const meta = {
  baseline:artifacts[0].wasm, candidate:artifacts[1].wasm, seed, randomCases,
  extended:!!extended, replay:!!replay, node:process.version,
  decoder:sharp ? {format:"sRGB raw uint8 RGB", versions:sharp.versions, cache:false} : null,
  files:{baseline:artifacts[0],candidate:artifacts[1]},
  scriptSHA256:sha(readFileSync(fileURLToPath(import.meta.url))),
};
const saveJSON = (file,data) => writeFileSync(file,JSON.stringify(data,null,2)+"\n");
let fd;
if (out) {
  mkdirSync(out,{recursive:true});
  fd = openSync(join(out,"cases.jsonl"),"wx"); // Never overwrite another run.
  saveJSON(join(out,"run.json"),meta);
}
let state = seed;
function rand() {
  state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
  return state >>> 0;
}
const dims = [[1,1],[1,17],[2,9],[3,1],[5,6],[7,7],[8,8],[9,15],[15,16],[16,17],[17,19],[31,25],[32,32],[33,41],[63,64],[64,65],[65,63],[128,129],[129,135],[255,127],[513,33],[750,3],[1,777],[451,175]];
const modes = ["444","422","420","440"];
const distances = [0,0.00001,0.1,0.5,0.99,1,1.01,1.5,2,3,4.25,9,15,25];
let count=0, pixels=0, bytes=0, candidateBytes=0, pairsDecoded=0;
const coverage={groups:{},chroma:{},progressive:{},adaptiveQuantization:{},optimizeCoding:{},
  distanceMin:Infinity,distanceMax:-Infinity,unaligned:0,oddDimensions:0,flags:Array(32).fill(0)};
const digest = createHash("sha256"), trialDigest = createHash("sha256");
const counts = (field,key) => { field[key]=(field[key]??0)+1 };
function pixelsView(width,height,offset,clamped) {
  const type = clamped ? Uint8ClampedArray : Uint8Array;
  return new type(new ArrayBuffer(width*height*4+offset+13), offset,width*height*4);
}
function generate(width, height, kind, data) {
  const flat = rand();
  for (let y=0, i=0; y<height; y++) for (let x=0; x<width; x++,i+=4) {
    let v=rand();
    switch(kind) {
      case 0: v=flat; break;
      case 1: v=((x ^ y) & 1) * 0xffffff; break;
      case 2: v=(x * 119 + y * 37) & 255; v*=0x010101; break;
      case 3: v=x*131071+y*256+23; break;
      case 4: v=(v & 0x070707) + 0x787878; break;
      case 5: v=x === width-1 && y===height-1 ? 0xffffff : 0; break;
      case 6: v=(x>>4)*87359+(y>>5)*59127; break;
      case 7: v=(Math.floor((x ^ y)/8)&1)?0xff40:0xffffff; break;
      case 8: v=(x%8===1 && y%8===2)?v:flat; break;
    }
    data[i]=v&255; data[i+1]=(v>>>8)&255; data[i+2]=(v>>>16)&255; data[i+3]=rand()&255;
  }
}

async function decode(jpeg, width, height) {
  const {data,info}=await sharp(jpeg,{ failOn:"warning" }).toColourspace("srgb")
    .raw({depth:"uchar"}).toBuffer({resolveWithObject:true});
  assert.equal(info.width,width);
  assert.equal(info.height,height);
  assert.equal(info.channels,3);
  assert.equal(data.byteLength,width*height*3);
  return data;
}
function compareRGB(a,b) {
  let differentPixels=0, maxAbsChannelDiff=0;
  // Buffer.equals compares every byte; scan individual RGB triplets on failure.
  if (!a.equals(b)) {
    for (let i=0;i<a.length;i+=3) {
      const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
      if (d) differentPixels++;
      maxAbsChannelDiff=Math.max(maxAbsChannelDiff,d);
    }
  }
  return {differentPixels,maxAbsChannelDiff};
}
async function check(width,height,kind,flags,distance,group="fixed",external=null,prior=null) {
  const offset=prior?.offset??((count*7)%17), clamped=prior?.clamped??!!(count%2);
  const data=pixelsView(width,height,offset,clamped);
  if (external) {
    assert.equal(external.length,data.byteLength);
    data.set(external);
  } else generate(width,height,kind,data);
  const options=flags===null?undefined:{chromaSubsampling:modes[flags & 3], progressive:!!(flags&4),
    adaptiveQuantization:!!(flags&8), optimizeCoding:!!(flags&16), distance};
  const input={width,height,data,colorSpace:"srgb"};
  const row={id:count,group,width,height,kind,flags,distance,offset,clamped,options:options??null,rgbaSHA256:sha(data)};
  let a,b;
  try {
    if (prior) assert.equal(row.rgbaSHA256,prior.rgbaSHA256);
    a=await old.encode(input,options);
    b=await current.encode(input,options);
    row.baselineBytes=a.length;
    row.candidateBytes=b.length;
    row.sizeDelta=b.length-a.length;
    row.bytesEqual=Buffer.compare(a,b)===0;
    row.baselineJPEG=sha(a);
    row.candidateJPEG=sha(b);
    if (!row.bytesEqual) {
      let i=0;
      while (i<a.length && i<b.length && a[i]===b[i]) i++;
      row.firstDiff=i;
    }
    if (sharp) {
      const [left,right]=await Promise.all([decode(a,width,height),decode(b,width,height)]);
      Object.assign(row,compareRGB(left,right),{dimensionsEqual:true,baselineRGB:sha(left),candidateRGB:sha(right)});
      pairsDecoded++;
      assert.equal(row.differentPixels,0);
      assert.equal(row.maxAbsChannelDiff,0);
    }
    assert.equal(row.bytesEqual,true);
    assert.equal(row.sizeDelta,0);
  } catch(error) {
    const failureRoot = out ?? join(root, ".cache");
    mkdirSync(failureRoot, { recursive: true });
    const dir=mkdtempSync(join(failureRoot,"verify-repro-"));
    saveJSON(join(dir,"case.json"),{meta,row,error:String(error.stack??error)});
    writeFileSync(join(dir,"input.rgba"),data);
    if (a) writeFileSync(join(dir,"baseline.jpg"),a);
    if (b) writeFileSync(join(dir,"candidate.jpg"),b);
    console.error("VERIFY_REPLAY="+dir,JSON.stringify(row));
    throw error;
  }
  if (fd!==undefined) writeSync(fd,JSON.stringify(row)+"\n");
  counts(coverage.groups,group);
  counts(coverage.chroma,options?.chromaSubsampling??"444");
  for (const k of ["progressive","adaptiveQuantization","optimizeCoding"]) counts(coverage[k],options?.[k]??true);
  coverage.distanceMin=Math.min(coverage.distanceMin,distance);
  coverage.distanceMax=Math.max(coverage.distanceMax,distance);
  if (offset) coverage.unaligned++;
  if ((width|height)&1) coverage.oddDimensions++;
  coverage.flags[flags??28]++;
  digest.update(a); trialDigest.update(b);
  pixels+=width*height; count++; bytes+=a.length; candidateBytes+=b.length;
  if (fd!==undefined && count%1000===0) console.error("Verified",count,"pairs");
}

async function suite() {
  for(let i=0;i<dims.length;i++) for (let flags=0;flags<32;flags++) {
    await check(...dims[i], (i+flags)%12, flags, distances[(i*5+flags)%distances.length]);
  }
  for(let i=0;i<Number(process.env.RANDOM_CASES ?? 1536);i++) {
    await check(1+rand()%289,1+rand()%223,rand()%14,rand()%32,(rand()%25001)/1000,"random");
  }
  // Exercise EOB wrap, large tables, subsampling padding and both dimension limits.
  for(const [w,h,kind,flags,d] of [
    [65500,1,11,31,1],[1,65500,10,30,1],[65500,3,5,28,0],[3,65500,4,29,25],
    [2056,1032,0,28,1],[2049,1025,5,31,3],[2047,1023,8,30,0.5],
    [997,725,10,31,0],[1024,1024,10,12,2],[1057,769,11,24,0.1],[1009,529,11,1,1],
    [1920,1080,10,28,1],[3840,2160,6,30,1],[3840,2160,4,28,1]
  ]) await check(w,h,kind,flags,d,"limits");
  if (!extended) return;
  // 256 KiB of RGBA, with the last scanline just before/on/after a batch boundary.
  let i=0;
  for (const width of [2,127,255,256,257,512,1023,1024,1025,1920,3840,32768,32769,65500]) {
    const rows=Math.floor(262144/(4*width));
    for (const height of new Set([rows-1,rows,rows+1,2*rows,2*rows+1])) {
      if (height<1||height>65500) continue;
      await check(width,height,[3,6,8,10][i%4],(i*13)%32,[0,1,25,0.1,2.5][i%5],"row-boundary");
      i++;
    }
  }
  for (const dim of [[1,1],[17,19],[257,257],[997,263]]) await check(...dim,10,null,1,"defaults");
  for (const [name,width,height] of [["mini",1920,1080],["mountain",3840,2160],
    ["china",640,427],["flower",640,427],["desktop",2880,1800]]) {
    const photo=join(root,".cache/photo",name+".rgba");
    if (!existsSync(photo)) continue;
    const data=readFileSync(photo);
    for (const flags of [28,30]) await check(width,height,name,flags,1,"photo",data);
  }
}
if (replay) {
  const {row}=JSON.parse(readFileSync(join(replay,"case.json"),"utf8"));
  await check(row.width,row.height,row.kind,row.flags,row.distance,"replay",readFileSync(join(replay,"input.rgba")),row);
} else await suite();
if (fd!==undefined) closeSync(fd);
const result={
  ...meta,count,pixels,bytes,candidateBytes,sizeDelta:candidateBytes-bytes,byteMismatches:0,
  streamSHA256:digest.digest("hex"),candidateStreamSHA256:trialDigest.digest("hex"),
  pairsDecoded,decodedJPEGs:2*pairsDecoded,comparedPixels:sharp?pixels:0,
  dimensionsMismatches:sharp?0:null,differentPixels:sharp?0:null,maxAbsChannelDiff:sharp?0:null,
  coverage, casesSHA256:out?sha(readFileSync(join(out,"cases.jsonl"))):undefined,
};
assert.equal(result.streamSHA256,result.candidateStreamSHA256);
if (out) saveJSON(join(out,"summary.json"),result);
console.log(JSON.stringify(result,null,2));
