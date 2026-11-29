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

async function read(bitmap) {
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

self.onmessage = async ({data:bitmap}) => {
    try {
        await read(bitmap);
    } catch (error) {
        self.postMessage({type:"error", message:String(error)});
    } finally {
        bitmap.close();
    }
};
