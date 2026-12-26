"use strict";

const CocartlyReceipt = (() => {
    const models = {ja: "jpn", en: "eng", ko: "kor", "zh-CN": "chi_sim", "zh-TW": "chi_tra", fr: "fra"};
    const modelNames = ["日本語", "English", "한국어", "简体中文", "繁體中文", "Français"];
    const byId = id => document.getElementById(id);
    const asset = name => new URL("js/lib/receipt-ocr/" + name, document.baseURI).href;
    const rows = [];
    const amountRetryLimit = 2500;
    let session, generation = 0;
    let ocrScript;

    function label(key) {
        const language = cocartlyReceiptLabels[getCocartlyLanguage()] || cocartlyReceiptLabels.ja;
        return language[cocartlyReceiptKeys.indexOf(key)];
    }

    function element(tag, text, className) {
        const node = document.createElement(tag);
        if (text) node.textContent = text;
        if (className) node.className = className;
        return node;
    }

    function field(key, input) {
        const node = element("label");
        node.append(element("span", label(key)), input);
        return node;
    }

    function option(value, text) {
        const item = element("option", text);
        item.value = value;
        return item;
    }

    function button(key, action) {
        const control = element("button", label(key), "receipt-action");
        control.type = "button";
        control.addEventListener("click", action);
        return control;
    }

    function status(key) {
        byId("receiptStatus").textContent = key ? label(key) : "";
    }

    function setScanMode(key) {
        const node = byId("receiptScanMode");
        if (node) node.textContent = key ? label(key) : "";
    }

    function permitted() {
        return canOpenCocartlyOutingCheck() && !CocartlyOwnerStorage.isWriteBlocked();
    }

    function isCurrent(token) {
        return token && token === session && permitted() &&
            CocartlyOwnerStorage.isCurrent(token.owner) && byId("receiptScreen")?.hidden === false;
    }

    function refresh() {
        const entry = byId("btnReceipt");
        if (!entry) return;
        entry.hidden = !permitted();
        entry.querySelector(".home-code-label").textContent = label("title");
        if (session && !isCurrent(session)) {
            clear();
            if (!byId("receiptScreen").hidden) openHome();
        }
    }

    function showPhotoFilename(name) {
        const caption = byId("receiptPhotoFilename");
        if (caption) caption.textContent = name || label("noFileSelected");
    }

    function clear() {
        CocartlySharing.consume("chkShareReceiptPrices");
        session?.amountReview?.abort();
        session?.photoAbort?.abort();
        setScanMode();
        showPhotoFilename();
        session = null;
        generation++;
        rows.length = 0;
        byId("receiptRows")?.replaceChildren();
        for (const id of ["receiptText", "receiptImage"]) {
            const input = byId(id);
            if (input) input.value = "";
        }
    }

    function populateStores(lines = []) {
        const select = byId("receiptStore");
        const current = select.value;
        const options = stores.filter(store => store.active !== false);
        const {order, selectedId} = CocartlyReceiptModels.storeOptions(options, lines);
        select.replaceChildren(option("", label("chooseStore")), ...order.map(store => option(store.id, getStoreDisplayName(store.id))));
        select.value = session.storeWasChosen ? (options.some(store => store.id === current) ? current : "") : selectedId;
    }

    const trialText={
        ja:["日本語の写真を補正","値引き候補を適用","値引きの対象商品と金額をレシートで確認してください。","補正あり","通常"],
        en:["Enhance Japanese receipts","Apply suggested discount","Check the item and discount against the receipt.","Enhanced","Standard"],
        fr:["Améliorer les tickets japonais","Appliquer la remise proposée","Vérifiez l’article et la remise sur le ticket.","Corrigé","Standard"],
        ko:["일본어 영수증 사진 보정","할인 후보 적용","영수증에서 할인 상품과 금액을 확인하세요.","보정","일반"],
        "zh-CN":["优化日文小票照片","应用建议的优惠","请核对小票上的优惠商品和金额。","已优化","标准"],
        "zh-TW":["加強日文收據照片","套用建議折扣","請核對收據上的折扣商品和金額。","已加強","標準"]
    };
    const trial=()=>trialText[getCocartlyLanguage()]||trialText.ja;
    function mountTrial(language) {
        byId("receiptR01")?.remove();
        const box=element("div");
        box.id="receiptR01";
        const wrap=element("label","","receipt-check");
        const toggle=element("input");
        toggle.type="checkbox";
        toggle.id="receiptEnhanced";
        toggle.checked=true;
        const mark=element("span","","receipt-check-mark");
        mark.setAttribute("aria-hidden","true");
        wrap.append(element("span",trial()[0]+" · R01"),toggle,mark);
        box.append(wrap);
        language.after(box);
        const sync=()=>{box.hidden=language.value!=="ja";};
        language.onchange=sync;
        sync();
    }

    // Only offer a discount for a unique, single, tax-inclusive line.
    // Never infer a discount from the balance or change stored data here.
    function inspectReceipt(parsed,text) {
        const compact=s=>s.normalize("NFKC").replace(/\s/g,"");
        const lines=text.split("\n").map(compact);
        const names=parsed.rows.map(r=>compact(r.name||""));
        const candidates=[];
        let sum=0, index=0;
        const first=lines.findIndex(l=>/^内(?:8|10).+¥/.test(l));
        if(first<0 || !parsed.rows.length || lines.slice(0,first).some(l=>/¥|値引|割引/.test(l)))return;
        for(let i=first;i<lines.length;i++){
            const line=lines[i];
            const total=line.match(/^合計¥?(\d{1,3}(?:,\d{3})+|\d{1,8})$/);
            if(total){
                if(index===parsed.rows.length && sum===Number(total[1].replaceAll(",","")) &&
                    lines.filter(l=>/^合計/.test(l)).length===1)
                    for(const [row,info] of candidates)row.reviewInfo=info;
                return;
            }
            if(/^買上点数\d+点$/.test(line)){
                if(parseInt(line.slice(4),10)!==parsed.rows.length)return;
                continue;
            }
            const product=line.match(/^(内(?:8|10).+)¥(\d{1,7})$/);
            const row=parsed.rows[index];
            if(!product||!row||names[index]!==product[1]||row.quantity!=="1"||
                row.receiptPricing?.basis!=="included"||Number(row.receiptPricing.price)!==Number(product[2]))return;
            const price=Number(product[2]);
            let weight=0,off=0;
            // Accept only a repeated copy of the exact rate after a complete unit.
            // The multiplication check below still has to match the printed price.
            const next=(lines[i+1]||"").replace(/^(\d{1,5}g[×x](\d{1,6})円\/100g)\2$/i,"$1");
            const g=next.match(/^(\d{1,5})g[×x](\d{1,6})円\/100g$/i);
            const rev=next.match(/^100g当り(\d{1,6})円(\d{1,5})g$/);
            const kg=next.match(/^(\d{1,2})\.(\d{3})kg[×x](\d{1,7})円\/kg$/i);
            if(g||rev||kg){
                weight=g?+g[1]:rev?+rev[2]:+kg[1]*1000+Number(kg[2]);
                const expected=weight*(g?+g[2]:rev?+rev[1]:+kg[3])/(kg?1000:100);
                if(!weight||!expected||![Math.floor(expected),Math.ceil(expected)].includes(price))return;
                i++;
            }
            const discount=lines[i+1]?.match(/^(半額)?値引-¥(\d{1,7})$/);
            if(discount){
                off=+discount[2];
                if(!off||off>=price||(discount[1]&&Math.abs(price-2*off)>1))return;
                i++;
            }
            if((off||weight)&&names.indexOf(product[1])===names.lastIndexOf(product[1]))
                candidates.push([row,{weight,price,off}]);
            sum+=price-off;
            index++;
        }
    }
    function open() {
        if (!permitted()) return;
        clear();
        hideAllScreens();
        byId("receiptScreen").hidden = false;
        session = {owner: CocartlyOwnerStorage.snapshot()};
        for (const item of byId("receiptScreen").querySelectorAll("[data-receipt]")) {
            item.textContent = label(item.dataset.receipt);
        }
        byId("receiptBack").textContent = t("code.backHome");
        const language = byId("receiptLanguage");
        language.replaceChildren(...Object.keys(models).map((key, index) => option(key, modelNames[index])));
        language.value = Object.hasOwn(models, getCocartlyLanguage()) ? getCocartlyLanguage() : "ja";
        mountTrial(language);
        byId("receiptDate").value = "";
        byId("receiptStore").value = "";
        populateStores();
        status();
        render();
        window.scrollTo(0, 0);
    }

    function loadOcr() {
        if (window.Tesseract) return Promise.resolve(window.Tesseract);
        if (!ocrScript) {
            ocrScript = new Promise((resolve, reject) => {
                const script = element("script");
                script.src = asset("tesseract.min.js");
                script.onload = () => resolve(window.Tesseract);
                script.onerror = reject;
                document.head.append(script);
            }).catch(error => {
                ocrScript = null;
                throw error;
            });
        }
        return ocrScript;
    }

    async function prepareReceiptImage(file, contrastImage = true) {
        const url = URL.createObjectURL(file);
        try {
            const image = new Image();
            image.src = url;
            await image.decode();
            const scale = Math.min(2, 2600 / Math.max(image.naturalWidth, image.naturalHeight));
            const canvas = element("canvas");
            canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
            const context = canvas.getContext("2d");
            if (!context) return file;
            context.fillStyle = "#fff";
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            if (!contrastImage) return canvas;
            const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
            for (let index = 0; index < pixels.data.length; index += 4) {
                const gray = (pixels.data[index] * 77 + pixels.data[index + 1] * 150 +
                    pixels.data[index + 2] * 29) / 256;
                const contrast = (gray - 128) * 1.25 + 128;
                pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = contrast;
            }
            context.putImageData(pixels, 0, 0);
            return canvas;
        } catch (_) {
            return file;
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    async function recognize(engine, language, image, isActive, timeout, findAmounts = false, reviewLines = false) {
        let worker, timer, retryTimer, resolveDeadline, primaryRead;
        let stopped = false;
        try {
            const deadline = new Promise((resolve, reject) => {
                resolveDeadline = resolve;
                timer = setTimeout(() => {
                    if (primaryRead) resolve(primaryRead);
                    else reject(new Error("OCR timeout"));
                }, timeout);
            });
            const work = async () => {
                worker = await engine.createWorker(language, 1, {
                    workerPath: asset("worker.min.js"),
                    corePath: asset("tesseract-core-lstm.wasm.js"),
                    langPath: "https://cdn.jsdelivr.net/npm/@tesseract.js-data/" + language + "@1.0.0/4.0.0_best_int",
                    workerBlobURL: false
                });
                if (stopped) {
                    await worker.terminate().catch(() => {});
                    return;
                }
                if (!isActive()) return;
                await worker.setParameters({tessedit_pageseg_mode: engine.PSM.SINGLE_BLOCK, preserve_interword_spaces: "1"});
                if (stopped || !isActive()) return;
                if (!findAmounts && !reviewLines) return worker.recognize(image);
                const output = {text:true, blocks:true};
                const full = await worker.recognize(image, {}, output);
                if (stopped || !isActive()) return;
                const parsed = CocartlyReceiptModels.parse(full.data.text.slice(0,20000));
                primaryRead = {data:full.data,parsed};
                if (reviewLines && !findAmounts) {
                    setScanMode("scanRetry");
                    retryTimer = setTimeout(() => resolveDeadline(primaryRead), 6500);
                    await worker.setParameters({tessedit_pageseg_mode:"7", preserve_interword_spaces:"1"});
                    const detected = (full.data.blocks || []).flatMap(block => block.paragraphs.flatMap(paragraph => paragraph.lines));
                    const eligible = detected.map(line => ({
                        bbox:line.bbox, row:CocartlyReceiptModels.parse(line.text || "").rows[0]
                    })).filter(({bbox,row}) => bbox && row?.name && row?.hint);
                    for (const {bbox,row} of eligible.slice(0, 8)) {
                        if (stopped || !isActive()) return primaryRead;
                        const rectangle = {
                            left:Math.max(0,bbox.x0-4), top:Math.max(0,bbox.y0-3),
                            width:Math.min(image.width,bbox.x1+4)-Math.max(0,bbox.x0-4),
                            height:Math.min(image.height,bbox.y1+3)-Math.max(0,bbox.y0-3)
                        };
                        if (rectangle.width<=0 || rectangle.height<=0) continue;
                        try {
                            const partial = await worker.recognize(image,{rectangle});
                            if (stopped || !isActive()) return primaryRead;
                            const retry = CocartlyReceiptModels.parse(partial.data.text || "").rows[0];
                            const item = parsed.rows.find(original => original.name === row.name &&
                                original.hint === row.hint && original.quantity === row.quantity);
                            if (item && retry?.name && retry.hint === row.hint && retry.quantity === row.quantity &&
                                CocartlyReceiptModels.normalize(retry.name) !== CocartlyReceiptModels.normalize(row.name)) {
                                item.ocrNames = [retry.name];
                            }
                        } catch {
                            break;
                        }
                    }
                    return primaryRead;
                }
                const targets = CocartlyReceiptModels.amountReviewTargets(parsed,full.data.blocks,image.width,image.height);
                if (targets.length) {
                    primaryRead.amountReviewDeadline = Date.now() + amountRetryLimit;
                    retryTimer = setTimeout(() => resolveDeadline(primaryRead), amountRetryLimit);
                }
                let recoveredWithoutAmount = false;
                for (const target of targets.reverse()) {
                    if (target.candidate.value===undefined && recoveredWithoutAmount) continue;
                    let agreed = true;
                    let confirmedAmount;
                    for (const method of ["0", "2"]) {
                        if (stopped || !isActive()) return;
                        try {
                            await worker.setParameters({thresholding_method:method});
                            if (stopped || !isActive()) return;
                            const partial = await worker.recognize(image,{rectangle:target.rectangle},output);
                            if (stopped || !isActive()) return;
                            const amount=CocartlyReceiptModels.amountAtReviewTarget(partial.data.blocks,target);
                            if (amount===null || (confirmedAmount!==undefined && amount!==confirmedAmount)) agreed=false;
                            confirmedAmount=amount;
                        } catch {
                            agreed = false;
                        }
                        if (!agreed) break;
                    }
                    if (agreed) {
                        parsed.rows.splice(target.afterIndex+1,0,{printedAmount:confirmedAmount});
                        if (target.candidate.value===undefined) recoveredWithoutAmount = true;
                    }
                }
                return primaryRead;
            };
            const result = await Promise.race([work(), deadline]);
            return findAmounts || reviewLines ? result : result?.data.text;
        } finally {
            stopped = true;
            clearTimeout(timer);
            clearTimeout(retryTimer);
            if (worker) await worker.terminate().catch(() => {});
        }
    }

    async function reviewMissingAmounts(engine, image, readout, isActive, own) {
        if (typeof BrowserAmountProbe === "undefined" || typeof image.getContext !== "function" ||
            !readout?.parsed.rows.length || !readout.data.blocks?.length) return;
        const deadline = readout.amountReviewDeadline ?? Date.now() + amountRetryLimit;
        if (deadline <= Date.now()) return;
        let worker, controller;
        let expired=false;
        try {
            const context=image.getContext("2d");
            if (!context) return;
            const lines=readout.data.blocks.flatMap(block=>block.paragraphs.flatMap(paragraph=>
                paragraph.lines.map(line=>line.words.filter(word=>word.bbox).map(({text,bbox})=>({text,...bbox})))));
            const plan=BrowserReceiptReconcile.inspect(context,lines);
            if (!plan?.slots.length || !isActive()) return;
            const remaining = deadline - Date.now();
            if (remaining <= 0) return;
            controller = new AbortController();
            own.amountReview = controller;
            const first=readout.parsed.rows;
            const rows=await BrowserAmountProbe.retryWithDeadline(first,async signal=>{
                const candidateWorker=await engine.createWorker("eng",1,{
                    workerPath:asset("worker.min.js"),corePath:asset("tesseract-core-lstm.wasm.js"),
                    langPath:"https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int",
                    workerBlobURL:false
                });
                if (expired || signal.aborted || !isActive()) {
                    await candidateWorker.terminate().catch(()=>{});
                    return first;
                }
                worker=candidateWorker;
                await worker.setParameters({tessedit_pageseg_mode:"7",tessedit_char_whitelist:"¥0123456789,"});
                const values=[];
                for (const slot of plan.slots) {
                    const candidates=new Set();
                    for (const [width,sigma] of [[3.2,0],[3.2,5],[4.2,9.5]]) {
                        if (!isActive() || signal.aborted) return first;
                        const sample=BrowserAmountProbe.cropForOcr(context,slot,width,sigma);
                        const {data}=await worker.recognize(sample);
                        const token=/^¥(\d{1,3}(?:,\d{3})+|\d+)$/.exec(data.text.trim());
                        if (token) candidates.add(Number(token[1].replaceAll(",","")));
                    }
                    values.push([...candidates]);
                }
                const verified=BrowserReceiptReconcile.finish(context,lines,plan,values);
                return BrowserReceiptReconcile.merge(first,verified);
            },remaining,controller);
            if (isActive()) readout.parsed.rows=rows;
        } catch {
            // The primary read remains available when this optional review fails.
        } finally {
            expired=true;
            if (own.amountReview === controller) own.amountReview = null;
            if (worker) await worker.terminate().catch(()=>{});
        }
    }

    async function readImage(input) {
        const file = input.files?.[0], own = session;
        input.value = "";
        if (!file || !isCurrent(own)) return;
        showPhotoFilename(file.name);
        if (!file.type.startsWith("image/") || file.size > 15 * 1024 * 1024) return status("readError");
        const run = ++generation;
        own.amountReview?.abort();
        own.photoAbort?.abort();
        own.photoAbort = new AbortController();
        own.verifiedCode = null;
        own.photoReadout = null;
        own.amountNotes = [];
        own.parsedText = "";
        own.storeWasChosen = false;
        own.reading = true;
        const lang = models[byId("receiptLanguage").value] || "jpn";
        const textInput = byId("receiptText");
        textInput.value = "";
        byId("receiptDate").value = "";
        populateStores();
        rows.length = 0;
        render();
        const isActive = () => isCurrent(own) && run === generation;
        status("reading");
        try {
            setScanMode("scanPhoto");
            const photoOcr = typeof CocartlyReceiptPhotoOcr === "undefined" ? null : CocartlyReceiptPhotoOcr;
            if (lang === "jpn" && photoOcr) {
                const colorImage = await prepareReceiptImage(file, false);
                if (!isActive()) return;
                const enhanced = !!byId("receiptEnhanced")?.checked;
                const ndl = await photoOcr.japanese(colorImage, own.photoAbort.signal, () => {
                    if (isActive()) setScanMode("scanRetry");
                }, enhanced);
                if (!isActive()) return;
                if (ndl && textInput.value === "") {
                    const text = photoOcr.format(ndl).slice(0, 20000);
                    const parsed = CocartlyReceiptModels.parse(text);
                    if(enhanced) inspectReceipt(parsed,text);
                    photoOcr.addAlternatives(parsed, ndl.alternatives);
                    if (parsed.rows.some(row => row.name)) {
                        textInput.value = text;
                        own.photoReadout = {text, parsed};
                        showParsed(parsed);
                        setScanMode("scanJapanese");
                        const mode=byId("receiptScanMode");
                        if(mode)mode.textContent+=" · R01 "+trial()[enhanced?3:4]+
                            (enhanced && /値引|値\s*[-¥]|割引|半額/.test(text)?" · "+trial()[2]:"");
                        return;
                    }
                }
                if (textInput.value !== "") return;
                setScanMode("scanFallback");
            }
            const engine = await loadOcr();
            if (!isActive()) return;
            const image = await prepareReceiptImage(file);
            if (!isActive()) return;
            const findAmounts = lang === "jpn" && !!image.width && !!image.height;
            const reviewLines = lang !== "jpn" && !!photoOcr && typeof image.getContext === "function";
            const readout = await recognize(engine, lang, image, isActive, 60000, findAmounts, reviewLines);
            const text = findAmounts || reviewLines ? readout?.data.text : readout;
            if (!isActive()) return;
            if (typeof text !== "string") return status("readError");
            if (findAmounts) await reviewMissingAmounts(engine,image,readout,isActive,own);
            if (!isActive()) return;
            if (textInput.value !== "") return status("empty");
            own.storeWasChosen = false;
            byId("receiptDate").value = "";
            textInput.value = text;
            const parsed = readout?.parsed || CocartlyReceiptModels.parse(text.slice(0, 20000));
            if (parsed.rows.some(row => row.printedAmount !== undefined || row.ocrNames?.length)) own.photoReadout = {text, parsed};
            showParsed(parsed);
            setScanMode(lang === "jpn" && photoOcr ? "scanFallback" : "scanStandard");
            if (lang !== "jpn" || parsed.rows.length || !CocartlyReceiptModels.codeForCorroboration(text)) return;

            // The second model contributes only a corroborated product code.
            status("reading");
            try {
                const supplemental = await recognize(engine, "eng", image, isActive, 12000);
                if (!isActive() || textInput.value !== text) return;
                const code = supplemental ? CocartlyReceiptModels.corroborateCode(text, supplemental) : "";
                if (code) {
                    own.verifiedCode = {text, code};
                    if (rows.length === 0) {
                        rows.push(draft({code, quantity: ""}));
                        render();
                    }
                }
            } catch {
                // Keep the Japanese readout available if the second model fails.
            } finally {
                if (isActive()) status(rows.length ? "" : "empty");
            }
        } catch {
            if (isActive()) {
                setScanMode();
                status("readError");
            }
        } finally {
            if (isActive()) {
                own.reading = false;
                byId("receiptSave").disabled = !rows.length;
            }
        }
    }

    function parse() {
        if (!isCurrent(session) || session.reading) return;
        const text = byId("receiptText").value;
        if (session.photoReadout?.text === text) return showParsed(session.photoReadout.parsed);
        session.photoReadout = null;
        const parsed = CocartlyReceiptModels.parse(text.slice(0, 20000));
        const verification = session.verifiedCode;
        if (!parsed.rows.length && verification?.text === text) {
            parsed.rows.push({code: verification.code, quantity: ""});
        }
        showParsed(parsed);
    }

    function showParsed(parsed) {
        session.parsedText = byId("receiptText").value;
        if (parsed.date) byId("receiptDate").value = parsed.date;
        populateStores(parsed.lines);
        session.amountNotes = [];
        rows.length = 0;
        for (const item of parsed.rows) {
            if (item.printedAmount !== undefined && !item.name) {
                if (Number.isSafeInteger(item.printedAmount) && item.printedAmount > 0) {
                    session.amountNotes.push(item.printedAmount);
                }
            } else {
                rows.push(draft(item));
            }
        }
        render();
        status(rows.length ? "" : "empty");
    }

    function draft(item = {}) {
        const code = CocartlyReceiptModels.barcode(item.code);
        const barcodeMatches = code ? products.filter(product => product.active !== false &&
            CocartlyReceiptModels.barcode(product.janCode || product.jan) === code) : [];
        return {reviewInfo:item.reviewInfo, printed: item.name || "", name: item.name || "", language: byId("receiptLanguage").value,
            quantity: item.quantity ?? "1",
            unitPrice: item.receiptPricing?.price ?? (item.unitPrice || ""),
            taxBasis: item.receiptPricing?.basis || (item.unitPrice ? "included" : ""),
            taxRate: item.receiptPricing?.rate || "", discount: "none", discountLine: "", discountRate: "", hint: item.printedAmount === undefined
                ? item.hint : label("reviewPrintedAmount") + " " + item.printedAmount + " JPY", search: item.name || "", selection: "", code: item.code || "", barcodeMatches,
            include: false, remember: false, ocrNames:item.ocrNames || [], ocrAmounts:item.ocrAmountAlternatives || []};
    }

    function add() {
        if (!isCurrent(session) || session.reading || rows.length >= 80) return;
        rows.push(draft());
        render();
        status();
    }

    function changeStore() {
        if (!isCurrent(session)) return;
        session.storeWasChosen = true;
        for (const row of rows) {
            row.include = false;
            row.remember = false;
        }
        render();
    }

    function choices(row, suggestion) {
        const storeId = byId("receiptStore").value;
        const matched = CocartlyReceiptModels.candidates(products, row.search, row.printed, storeId);
        const selected = products.find(product => product.id === row.selection && product.active !== false);
        const barcodeMatches = row.barcodeMatches || [];
        const originalSearch = row.search === row.printed;
        const remembered = originalSearch ? CocartlyReceiptModels.rememberedCandidates(products, row.printed, storeId) : [];
        const proposed = suggestion && originalSearch ? [suggestion] : [];
        return [...new Map([...barcodeMatches, ...(selected ? [selected] : []), ...remembered, ...proposed, ...matched].map(product => [product.id, product])).values()];
    }

    function productName(product) {
        return [product.name, [product.volume, product.unit].filter(Boolean).join(" "), product.storeId ? getStoreDisplayName(product.storeId) : ""].filter(Boolean).join(" · ");
    }

    function render() {
        const cards = rows.map(row => {
            const card = element("article", "", "receipt-card");
            const remembered = CocartlyReceiptModels.rememberedCandidates(products, row.printed, byId("receiptStore").value);
            const suggestion = row.code || !row.printed || remembered.length > 1 ? null :
                remembered[0] || CocartlyReceiptModels.suggestedProduct(row.printed, products);
            if (row.printed) card.append(element("h3", row.printed));
            if (suggestion && CocartlyReceiptModels.normalize(suggestion.name) !== CocartlyReceiptModels.normalize(row.printed)) {
                card.append(element("p", label("suggestedProduct") + " " + productName(suggestion), "receipt-hint"));
            }
            if (row.hint) card.append(element("p", row.hint, "receipt-hint"));
            for (const amount of row.ocrAmounts) {
                card.append(element("p", label("reviewPrintedAmount") + " ¥" + amount, "receipt-hint"));
            }
            if (!row.printed && row.code) card.append(element("p", label("number") + ": " + row.code, "receipt-hint"));
            const select = element("select");
            select.setAttribute("aria-label", label("existing"));
            const updateOptions = () => {
                select.replaceChildren(option("", label("chooseProduct")),
                    ...choices(row, suggestion).map(product => option(product.id, productName(product))), option("new", label("new")));
                select.value = row.selection;
            };
            updateOptions();
            select.addEventListener("change", () => { row.selection = select.value; });
            const search = element("input");
            search.type = "search";
            search.value = row.search;
            search.addEventListener("input", () => {
                row.search = search.value;
                updateOptions();
            });

            const name = element("input");
            name.value = row.name;
            name.maxLength = 160;
            name.addEventListener("input", () => { row.name = name.value; });
            if (!row.barcodeMatches.length && !remembered.length) {
                const contextual = typeof CocartlyReceiptPhotoOcr === "undefined" ? [] :
                    CocartlyReceiptPhotoOcr.suggestions(row.printed, row.language);
                const suggestions = [...new Set([
                    ...CocartlyReceiptModels.productNameSuggestions(row.printed, row.language, products),
                    ...contextual, ...row.ocrNames
                ])].slice(0,5);
                for (const candidate of suggestions) {
                    const applyName = element("button", label("suggestedProduct") + " " + candidate, "receipt-action");
                    applyName.type = "button";
                    applyName.addEventListener("click", () => {
                        if (!isCurrent(session) || session.reading) return;
                        row.name = candidate;
                        name.value = candidate;
                        row.include = false;
                        render();
                    });
                    card.append(applyName);
                }
            }
            const number = element("input");
            number.type = "text";
            number.inputMode = "numeric";
            number.value = row.code;
            number.addEventListener("input", () => { row.code = number.value; row.barcodeMatches = []; });
            const photo = element("input");
            photo.type = "file";
            photo.accept = "image/*";
            photo.addEventListener("change", () => readBarcodeImage(row, photo));
            const barcodeDetails = element("details");
            barcodeDetails.append(element("summary", label("barcode")), field("barcodeImage", photo), field("number", number),
                button("barcode", () => matchBarcode(row, number.value)));
            const quantity = decimal(row, "quantity", "1");
            const price = decimal(row, "unitPrice", "0");
            const fields = element("div", "", "receipt-numbers");
            fields.append(field("quantity", quantity), field("baseUnit", price));
            card.append(field("search", search), select, field("name", name), barcodeDetails, fields, pricingFields(row, quantity, price, name), check(row, "remember"), check(row, "include"));
            return card;
        });
        const notes = (session?.amountNotes || []).map(amount =>
            element("p", label("reviewPrintedAmount") + " " + amount + " JPY", "receipt-hint"));
        byId("receiptRows").replaceChildren(...cards, ...notes);
        byId("receiptSave").disabled = !rows.length || !!session?.reading;
    }

    function decimal(row, key, min) {
        const input = element("input");
        input.type = "number";
        input.min = min;
        input.step = key === "quantity" ? "1" : "0.01";
        input.inputMode = key === "quantity" ? "numeric" : "decimal";
        input.value = row[key];
        input.addEventListener("input", () => { row[key] = input.value; });
        return input;
    }

    function effectiveUnit(row) {
        const numeric = raw => /^\d+(?:\.\d{1,2})?$/.test(raw) ? Number(raw) : NaN;
        const quantity = Number(row.quantity);
        const unit = numeric(row.unitPrice);
        if (!Number.isSafeInteger(quantity) || quantity <= 0 || !Number.isFinite(unit)) return null;
        const rate = row.taxBasis === "included" ? 0 : row.taxBasis === "excluded" ? numeric(row.taxRate) : NaN;
        if (!(rate >= 0 && rate <= 100)) return null;
        const subtotal = unit * quantity;
        if (!Number.isSafeInteger(Math.round(subtotal * 100))) return null;
        const percent = row.discount === "percent" ? numeric(row.discountRate) : 0;
        if (!(percent >= 0 && percent <= 100)) return null;
        const discount = row.discount === "amount" ? numeric(row.discountLine) : subtotal * percent / 100;
        if (!(discount >= 0 && discount <= subtotal)) return null;
        return Number(((subtotal - discount) * (1 + rate / 100) / quantity).toFixed(6));
    }

    function pricingFields(row, quantity, price, name) {
        const panel = element("div", "", "receipt-pricing");
        const tax = element("select");
        tax.replaceChildren(option("", label("taxUnknown")), option("included", label("taxIncluded")),
            option("excluded", label("taxExcluded")));
        tax.value = row.taxBasis;
        const discount = element("select");
        discount.replaceChildren(option("none", label("discountNone")), option("amount", label("discountFixed")),
            option("percent", label("discountPercent")));
        discount.value = row.discount;
        const rate = decimal(row, "taxRate", "0");
        rate.max = "100";
        const fixed = decimal(row, "discountLine", "0");
        const percent = decimal(row, "discountRate", "0");
        percent.max = "100";
        const rateField = field("taxRate", rate);
        const fixedField = field("discountLine", fixed);
        const percentField = field("discountRate", percent);
        const result = element("p", "", "receipt-hint");
        result.setAttribute("aria-live", "polite");
        function update() {
            rateField.hidden = row.taxBasis !== "excluded";
            fixedField.hidden = row.discount !== "amount";
            percentField.hidden = row.discount !== "percent";
            const value = effectiveUnit(row);
            result.textContent = value === null ? "" : label("effectiveUnit") + " " + value;
        }
        tax.addEventListener("change", () => { row.taxBasis = tax.value; update(); });
        discount.addEventListener("change", () => { row.discount = discount.value; update(); });
        for (const input of [quantity, price, rate, fixed, percent]) input.addEventListener("change", update);
        const info=row.reviewInfo;
        if(info){
            const hint=element("p","","receipt-hint");
            const apply=element("button",trial()[1]+" −¥"+info.off,"receipt-action");
            apply.type="button";
            apply.style.whiteSpace="normal";
            apply.style.overflowWrap="anywhere";
            function syncOffer(){
                const same=Number(quantity.value)===1 && Number(price.value)===info.price && tax.value==="included" &&
                    row.name===row.printed;
                apply.hidden=!(same && info.off && discount.value==="none");
                apply.style.display=apply.hidden?"none":"";
                hint.textContent=same && info.weight ? info.weight+" g · ¥"+
                    (effectiveUnit(row)===null?"—":Number((effectiveUnit(row)*100/info.weight).toFixed(2)))+" / 100 g":"";
            }
            apply.addEventListener("click",()=>{
                syncOffer();
                if(apply.hidden)return;
                row.discount=discount.value="amount";
                row.discountLine=fixed.value=String(info.off);
                update();
                syncOffer();
            });
            for(const input of [quantity,price,tax,discount,fixed,percent]){
                input.addEventListener("input",syncOffer);
                input.addEventListener("change",syncOffer);
            }
            name?.addEventListener("input",syncOffer);
            syncOffer();
            panel.append(hint);
            if(info.off)panel.append(apply);
        }
        panel.append(field("taxBasis", tax), rateField, field("discount", discount), fixedField, percentField,
            element("p", label("lineDiscountGuide"), "receipt-hint"), result);
        update();
        return panel;
    }

    function check(row, key) {
        const input = element("input");
        input.type = "checkbox";
        input.checked = row[key];
        input.addEventListener("change", () => { row[key] = input.checked; });
        const item = field(key, input);
        item.className = "receipt-check";
        const mark = element("span", "", "receipt-check-mark");
        mark.setAttribute("aria-hidden", "true");
        item.append(mark);
        return item;
    }

    function matchBarcode(row, value) {
        if (!isCurrent(session) || !rows.includes(row)) return;
        const code = CocartlyReceiptModels.barcode(value);
        if (!code) return status("invalid");
        const matches = products.filter(product => product.active !== false &&
            CocartlyReceiptModels.barcode(product.janCode || product.jan) === code);
        row.code = value;
        row.barcodeMatches = matches;
        row.selection = matches.length === 1 ? matches[0].id : "";
        row.include = false;
        render();
        status(matches.length > 1 ? "ambiguous" : matches.length === 0 ? "notFound" : "");
    }

    async function readBarcodeImage(row, input) {
        const own = session, image = input.files?.[0];
        input.value = "";
        if (!image || !isCurrent(own)) return;
        if (!image.type.startsWith("image/") || image.size > 15 * 1024 * 1024) return status("readError");
        const url = URL.createObjectURL(image);
        let reader;
        try {
            const formats = new Map([[ZXing.DecodeHintType.POSSIBLE_FORMATS, [
                ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8, ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.UPC_E
            ]]]);
            reader = new ZXing.BrowserMultiFormatReader(formats);
            const result = await reader.decodeFromImageUrl(url);
            if (isCurrent(own)) matchBarcode(row, result.getText());
        } catch {
            if (isCurrent(own)) status("readError");
        } finally {
            reader?.reset();
            URL.revokeObjectURL(url);
        }
    }

    function save() {
        if (!isCurrent(session) || session.reading) return;
        const store = findStore(byId("receiptStore").value);
        const date = purchaseDateTimestamp(byId("receiptDate").value);
        const chosen = rows.filter(row => row.include);
        const valid = row => row.quantity !== "" && Number.isSafeInteger(Number(row.quantity)) && Number(row.quantity) > 0 &&
            (row.selection === "new" ? row.name.trim() !== "" && (!row.code || CocartlyReceiptModels.barcode(row.code)) :
                products.some(product => product.id === row.selection && product.active !== false));
        if (!store || store.active === false || !date || !chosen.length || !chosen.every(valid)) return status("invalid");
        if (chosen.some(row => effectiveUnit(row) === null)) return status("priceInvalid");
        const country = store.country || "JP";
        if (!["JP", "US", "CA", "AU", "KR", "CN", "TW"].includes(country) ||
            !CocartlyReceiptModels.receiptCurrencyAllows(session.parsedText, getCurrencyByCountry(country))) {
            return status("currencyMismatch");
        }
        const savedPurchases = [];
        try {
            runCocartlyDataOperation(() => {
                for (const row of chosen) {
                    const unitPrice = effectiveUnit(row);
                    let product = products.find(item => item.id === row.selection);
                    if (row.selection === "new") {
                        const code = CocartlyReceiptModels.barcode(row.code);
                        if (code && products.some(item => item.active !== false &&
                            CocartlyReceiptModels.barcode(item.janCode || item.jan) === code)) throw new Error("Existing product barcode");
                        product = createProduct({name: row.name.trim(), storeId: store.id,
                            janCode: row.code.normalize("NFKC").replace(/[^0-9]/g, ""), shared: false,
                            categoryId: "", makerId: "", volume: "", unit: ""});
                        product.purchasedAt = date;
                        product.price = String(unitPrice);
                        addProduct(product);
                    }
                    const alias = CocartlyReceiptModels.normalize(row.printed);
                    if (row.remember && alias) {
                        const old = Array.isArray(product.receiptAliases) ? product.receiptAliases : [];
                        const aliases = old.filter(entry => entry?.storeId !== store.id || entry.label !== alias);
                        product = {...product, receiptAliases: [{storeId: store.id, label: alias}, ...aliases].slice(0, 20)};
                        if (!updateProduct(product)) throw new Error("Could not remember product");
                    }
                    const purchase = addPriceHistory(product.id, store.id, unitPrice, Number(row.quantity), "", "", null, date);
                    if (!purchase) {
                        throw new Error("Could not record purchase");
                    }
                    savedPurchases.push(purchase);
                }
            });
        } catch {
            return status("saveError");
        }
        // Drop saved drafts so a second tap cannot write the same rows again.
        for (let index = rows.length - 1; index >= 0; index--) {
            if (rows[index].include) rows.splice(index, 1);
        }
        byId("receiptText").value = "";
        session.verifiedCode = null;
        session.photoReadout = null;
        session.amountNotes = [];
        generation++;
        render();
        status("saved");
        if (CocartlySharing.consume("chkShareReceiptPrices")) {
            CocartlySharing.reviewPurchases(savedPurchases);
        }
    }

    function back() { clear(); openHome(); }
    window.addEventListener("cocartly-auth-owner-changing", clear);
    return {open, refresh, back, readImage, parse, add, changeStore, save};
})();
