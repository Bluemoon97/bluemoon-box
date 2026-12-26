"use strict";
importScripts("./ort.wasm.min.js");

const runtime = self.ort;
runtime.env.wasm.numThreads = 1;
runtime.env.wasm.proxy = false;
runtime.env.wasm.wasmPaths = new URL("./", self.location.href).href;
const options = {executionProviders: ["wasm"], graphOptimizationLevel: "basic"};

function tensorFromCanvas(canvas, normalize) {
    const {width, height} = canvas;
    const rgba = canvas.getContext("2d", {willReadFrequently: true}).getImageData(0, 0, width, height).data;
    const size = width * height;
    const values = new Float32Array(size * 3);
    for (let i = 0; i < size; i++) {
        for (let c = 0; c < 3; c++) values[c * size + i] = normalize(rgba[i * 4 + c] / 255, c);
    }
    return new runtime.Tensor("float32", values, [1, 3, height, width]);
}

function release(result) {
    for (const tensor of Object.values(result)) tensor.dispose();
}

function selectBoxes(result, image, size) {
    const scale = Math.max(image.width, image.height) / size;
    const boxes = [];
    for (let i = 0; i < result.scores.data.length; ++i) {
        const label = Number(result.labels.data[i]);
        if (![2, 3, 4, 5, 6, 17].includes(label) || result.scores.data[i] < 0.25) continue;
        const [x1, y1, x2, y2] = result.boxes.data.subarray(i * 4, i * 4 + 4);
        const left = Math.max(0, Math.floor(x1 * scale));
        const top = Math.max(0, Math.floor(y1 * scale));
        const width = Math.min(image.width, Math.ceil(x2 * scale)) - left;
        const height = Math.min(image.height, Math.ceil(y2 * scale)) - top;
        if (width < 10 || height < 5 || width < height) continue;
        boxes.push({left, top, width, height, area: width * height});
    }
    const selected = [];
    for (const box of boxes.sort((a, b) => b.area - a.area)) {
        const overlap = other => {
            const w = Math.max(0, Math.min(box.left + box.width, other.left + other.width) - Math.max(box.left, other.left));
            const h = Math.max(0, Math.min(box.top + box.height, other.top + other.height) - Math.max(box.top, other.top));
            return w * h >= box.area * .85;
        };
        if (!selected.some(overlap)) selected.push(box);
    }
    return selected.slice(0, 140).sort((a, b) => a.top - b.top || a.left - b.left);
}

function decode(tensor, charset) {
    const vocabSize = tensor.dims[2];
    const data = tensor.data;
    let text = "";
    for (let start = 0; start < data.length; start += vocabSize) {
        let best = 0;
        for (let i = 1; i < vocabSize; i++) {
            if (data[start + i] > data[start + best]) best = i;
        }
        if (!best) break;
        text += charset[best - 1] || "";
    }
    return text.trim();
}

async function readBox(session, bitmap, charset, box, padding = 0, widthFactor = 1, leftFactor = 0) {
    const input = new OffscreenCanvas(384, 24);
    const ctx = input.getContext("2d", {willReadFrequently: true});
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, input.width, input.height);
    const top = Math.max(0, box.top - padding);
    const height = Math.min(bitmap.height - top, box.height + padding * 2);
    ctx.drawImage(bitmap, box.left + box.width * leftFactor, top, box.width * widthFactor, height,
        0, 0, input.width, input.height);
    const inputTensor = tensorFromCanvas(input, value => value * 2 - 1);
    let output;
    try {
        output = await session.run({[session.inputNames[0]]:inputTensor});
        return decode(output[session.outputNames[0]], charset);
    } finally {
        inputTensor.dispose();
        if (output) release(output);
    }
}

async function loadModel(name, size) {
    const partSize = 16 * 1024 * 1024;
    const weights = new Uint8Array(size);
    for (let offset = 0; offset < size; offset += partSize) {
        const response = await fetch("./" + name + ".part-" + (offset / partSize), {credentials:"same-origin"});
        if (!response.ok) throw new Error("OCR model unavailable");
        const part = new Uint8Array(await response.arrayBuffer());
        if (part.length !== Math.min(partSize, size - offset)) throw new Error("Incomplete OCR model");
        weights.set(part, offset);
    }
    return runtime.InferenceSession.create(weights, options);
}

// R01. Estimate the paper brightness locally and search for aligned text rows.
function flattenPaper(source) {
    const w=source.width,h=source.height;
    if (Math.min(w,h)<240 || w*h>6800000) return source;
    const canvas=new OffscreenCanvas(w,h), ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.fillStyle="white";
    ctx.fillRect(0,0,w,h);
    ctx.drawImage(source,0,0);
    const pixels=ctx.getImageData(0,0,w,h), p=pixels.data;
    const gray=new Uint8Array(w*h), integral=new Uint32Array((w+1)*(h+1));
    const stride=w+1, radius=Math.max(9, Math.round(w*.021));
    for(let y=0;y<h;y++){
        let sum=0;
        for(let x=0;x<w;x++){
            const i=y*w+x,j=i*4,t=y*stride+x+1;
            gray[i]=(77*p[j]+150*p[j+1]+29*p[j+2])>>8;
            sum+=gray[i];
            integral[t+stride]=integral[t]+sum;
        }
    }
    const hist=new Uint32Array(256);
    for(let y=0;y<h;y++){
        const top=Math.max(0,y-radius)*stride,bottom=Math.min(h,y+radius+1)*stride;
        for(let x=0;x<w;x++){
            const a=Math.max(0,x-radius),b=Math.min(w,x+radius+1);
            const bg=(integral[bottom+b]-integral[top+b]-integral[bottom+a]+integral[top+a])*stride/((b-a)*(bottom-top));
            const i=y*w+x;
            gray[i]=Math.max(0,Math.round(255*(1-gray[i]/Math.max(1,bg))));
            hist[gray[i]]++;
        }
    }
    let high=255,acc=0;
    while(high>0 && (acc+=hist[high])<w*h*.004)high--;
    if(high<15)return source;
    const dots=[], step=Math.max(2,Math.ceil(w/400));
    for(let i=0;i<gray.length;i++){
        const v=255-Math.max(0,Math.min(255,Math.round((gray[i]/high-.14)*327)));
        p[4*i]=p[4*i+1]=p[4*i+2]=v;
        if(v<145 && i%w%step===0 && Math.floor(i/w)%step===0 && i%w>w*.04 && i%w<w*.96)
            dots.push(i%w-w/2,Math.floor(i/w));
    }
    ctx.putImageData(pixels,0,0);
    function score(deg){
        const slope=Math.tan(deg*Math.PI/180),bins=new Uint32Array(Math.ceil((h+w)/step)+1);
        for(let i=0;i<dots.length;i+=2)bins[Math.floor((dots[i+1]+w/2+slope*dots[i])/step)]++;
        let energy=0;
        for(const n of bins)energy+=n*n;
        return energy;
    }
    const base=score(0);
    let best=base,angle=0;
    for(let q=-20;q<=20;q++){
        const s=score(q/4);
        if(s>best){best=s;angle=q/4;}
    }
    if(dots.length<600||best<base*1.08||!angle)return canvas;
    const rad=angle*Math.PI/180;
    const output=new OffscreenCanvas(Math.ceil(w*Math.cos(rad)+h*Math.abs(Math.sin(rad))),
        Math.ceil(h*Math.cos(rad)+w*Math.abs(Math.sin(rad))));
    const c=output.getContext("2d");
    c.fillStyle="white";
    c.fillRect(0,0,output.width,output.height);
    c.translate(output.width/2,output.height/2);
    c.rotate(rad);
    c.drawImage(canvas,-w/2,-h/2);
    canvas.width=1;
    return output;
}

async function retryDiscountLine(model,bitmap,charset,lines){
    let remaining=5;
    for(const line of lines){
        const norm=s=>s.normalize("NFKC").replace(/[¥￥\\\s,]/g,"").replace(/[−ー]/g,"-");
        const first=norm(line.text).match(/^(半額)?値(?:引)?-?(\d{1,7})$/);
        if(!first||remaining--<=0)continue;
        const expected=(first[1]||"")+"値引-"+first[2];
        const votes=[norm(line.text)];
        for(const pad of [1,3,6]){
            votes.push(norm(await readBox(model,bitmap,charset,line,pad)));
            if(votes.filter(v=>v===expected).length>=2){
                line.text=(first[1]||"")+"値引 -¥"+first[2];
                break;
            }
        }
    }
}

async function read(bitmap, enhanced) {
    if(enhanced) {
        try { bitmap=flattenPaper(bitmap); } catch { /* Original remains usable. */ }
    }

    const size = 800;
    const mean = [.485, .456, .406], deviation = [.229, .224, .225];
    const input = new OffscreenCanvas(size, size);
    const scale = size / Math.max(bitmap.width, bitmap.height);
    const ctx = input.getContext("2d", {willReadFrequently: true});
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(bitmap, 0, 0, bitmap.width * scale, bitmap.height * scale);
    const layout = await loadModel("layout", 40280965);
    const pixels = tensorFromCanvas(input, (value, channel) => (value - mean[channel]) / deviation[channel]);
    const dims = new runtime.Tensor("int64", BigInt64Array.of(BigInt(size), BigInt(size)), [1, 2]);
    let detections;
    let boxes;
    try {
        detections = await layout.run({images:pixels, orig_target_sizes:dims});
        boxes = selectBoxes(detections, bitmap, size);
    } finally {
        pixels.dispose();
        dims.dispose();
        if (detections) release(detections);
        await layout.release();
    }
    if (!boxes.length) throw new Error("No text lines");
    const charset = await fetch("./charset.json", {credentials:"same-origin"}).then(response => {
        if (!response.ok) throw new Error("Charset unavailable");
        return response.json();
    });
    const model = await loadModel("recognition", 37808553);
    try {
        const lines = [];
        for (const box of boxes) {
            const text = await readBox(model, bitmap, charset, box);
            if (text) lines.push({...box, text});
        }
        if(enhanced) {
            try { await retryDiscountLine(model,bitmap,charset,lines); } catch { /* Keep primary lines. */ }
        }
        self.postMessage({type:"primary", lines});
        const seen = lines.filter(line => /(?:[¥￥\\*]\s*\d|\d\s*[個コ][x×])/i.test(line.text) &&
            /[ぁ-龯]/.test(line.text) &&
            !/小計|合計|支払|税額|値引|お釣|現金|PayPay|点数|対象|取引/.test(line.text));
        const alternatives = [];
        for (const line of seen.slice(0, 16)) {
            const text = await readBox(model, bitmap, charset, line, 3);
            const money = await readBox(model, bitmap, charset, line, 2, .32, .68);
            alternatives.push({line:line.text, text, money});
        }
        self.postMessage({type:"complete", alternatives});
    } finally {
        await model.release();
    }
}

self.onmessage = async ({data}) => {
    const bitmap=data.bitmap || data;
    try {
        await read(bitmap, data.enhanced === true);
    } catch (error) {
        self.postMessage({type:"error", message:String(error)});
    } finally {
        bitmap.close();
    }
};
