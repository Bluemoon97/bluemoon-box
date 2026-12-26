"use strict";

const CocartlyReceiptPhotoOcr = (() => {
    function japanese(image, signal, progress, enhanced = false) {
        if (typeof createImageBitmap !== "function" || typeof Worker !== "function" || signal.aborted) {
            return Promise.resolve(null);
        }
        return new Promise(resolve => {
            let worker, primary, finished = false, retryTimer;
            const timer = setTimeout(finish, 60000);
            function finish(result = primary) {
                if (finished) return;
                finished = true;
                clearTimeout(timer);
                clearTimeout(retryTimer);
                signal.removeEventListener("abort", cancel);
                worker?.terminate();
                resolve(result || null);
            }
            function cancel() { finish(null); }
            signal.addEventListener("abort", cancel, {once:true});
            createImageBitmap(image).then(bitmap => {
                if (finished || signal.aborted) return bitmap.close();
                try {
                    worker = new Worker(new URL("./js/lib/receipt-ndl/worker.js?r01", document.baseURI));
                    worker.onmessage = ({data}) => {
                        if (data.type === "primary") {
                            primary = {lines:data.lines, alternatives:[]};
                            progress();
                            retryTimer = setTimeout(finish, 7000);
                        } else if (data.type === "complete" && primary) {
                            finish({...primary, alternatives:data.alternatives});
                        } else if (data.type === "error") finish();
                    };
                    worker.onerror = () => finish();
                    worker.postMessage(enhanced ? {bitmap, enhanced:true} : bitmap, [bitmap]);
                } catch {
                    bitmap.close();
                    finish();
                }
            }, () => finish());
        });
    }

    function suggestions(raw, language) {
        if (language !== "ja") return [];
        const name = String(raw || "").normalize("NFKC");
        const rules = [
            [/鮫$/, "餃子", /(?:うす皮|薄皮|羽根つき|焼き).*肉鮫$/, /切身|切り身|刺身|フカ/],
            [/[冒音]み/, "旨み", /(?:だし|出汁).*香/],
            [/^[腎冒]辛/, "旨辛", /(?:うどん|ラーメン|焼きそば|鍋)/],
            [/[思音](?=キムチ)/, "旨", /(?:めちゃ|濃厚|熟成).*キムチ/],
            [/トイレット[ベペ]ー[バパ]/, "トイレットペーパ", /トイレット/],
            [/キッヂンラップ/, "キッチンラップ", /キッヂンラップ/],
            [/極ぶりん/, "極ぷりん", /極ぶりん/],
            [/ヌードルピック$/, "ヌードルビッグ", /ヌードルピック/],
            [/タマコサラタロール/, "タマゴサラダロール", /サラタロール/],
        ];
        return [...new Set(rules.filter(([from,, cue, veto]) =>
            cue.test(name) && from.test(name) && !veto?.test(name)).map(([from,to]) => name.replace(from,to)))];
    }

    function japaneseText(text) {
        return text.normalize("NFKC").replace(/[\\￥]+\s*(?=\d)/g, " ¥")
            .replace(/([*※]\s*\d{1,6})[■□]$/, "$1")
            .replace(/(?<=[ぁ-龯])\s*[*※](?=\s*\d+[,\d]*$)/, " ¥")
            .replace(/^(外|内)(8|10)(?=[ぁ-龯])/, "$1$2 ")
            .replace(/^(?!20\d{2}年)\d{4,6}[※◆]?(?=[ぁ-龯A-Z#])/, "")
            .replace(/([ぁ-龯])([※*]+)\s*¥/g, "$1 ¥")
            .replace(/(¥[\d,]+)外$/, "$1 税抜")
            .replace(/(?<=[ぁ-龯])([\d,]+)軽$/, " ¥$1")
            .replace(/特(?=\s*¥)/, "");
    }

    function format(data) {
        const grouped = [];
        const sorted = data.lines.map(line => ({...line, y:line.top+line.height/2})).sort((a,b) => a.y-b.y);
        for (const line of sorted) {
            const group = grouped.at(-1);
            if (group && Math.abs(group[0].y-line.y) <= 12) group.push(line);
            else grouped.push([line]);
        }
        const lines = grouped.map(group => japaneseText(group.sort((a,b) => a.left-b.left).map(r=>r.text).join(" ")));
        for (let i=1;i<lines.length;i++) {
            const unitFirst = lines[i].match(/^\s*(\d{2,5})[0@]?\s*[x×]\s*(\d+)\s*[個コ]\s*¥\s*([\d,]+)\s*$/i);
            const totalValue = value => Number(value?.replaceAll(",", ""));
            if (unitFirst && /[ぁ-龯]/.test(lines[i-1]) && !/¥|レジ|担当|合計|小計/.test(lines[i-1])) {
                const [, unit, quantity, total] = unitFirst;
                const recovered = [unit,/[089]$/.test(unit) ? unit.slice(0,-1) : ""]
                    .find(price => price && Number(price)*Number(quantity)===totalValue(total));
                if (recovered) lines[i] = recovered+"@ × "+quantity+"個 ¥"+totalValue(total);
            }
            const quantityFirst = lines[i].match(/^\s*(\d+)\s*[個コ]\s*[x×]\s*単\s*([\d,]+)\s*$/i);
            if (quantityFirst && /^\s*¥?\s*[\d,]+\s*$/.test(lines[i+1] || "") &&
                /[ぁ-龯]/.test(lines[i-1]) && !/¥|レジ|担当|合計|小計/.test(lines[i-1])) {
                const [, quantity, unit] = quantityFirst;
                const total = totalValue(lines[i+1].replace(/¥/g,""));
                if (Number(quantity)*totalValue(unit)===total && total>0) {
                    lines[i] = totalValue(unit)+"@ × "+quantity+"個 ¥"+total;
                    lines.splice(i+1,1);
                }
            }
        }
        const summary = lines.findIndex(line => /^(?:商品点数|商品合計)(?:\s|\d|[(:¥]|$)/.test(line));
        return (summary >= 0 ? lines.slice(0, summary) : lines).join("\n");
    }

    function addAlternatives(parsed, alternatives) {
        const retries = new Map();
        for (const alternative of alternatives) {
            const read = CocartlyReceiptModels.parse(japaneseText(alternative.line)).rows[0];
            const second = CocartlyReceiptModels.parse(japaneseText(alternative.text)).rows[0];
            if (!read?.name || !read.quantity || !read.hint) continue;
            const key = JSON.stringify([read.name, read.quantity, read.hint]);
            const detail = retries.get(key) || {names:[], amounts:[]};
            if (second?.name && read.hint === second.hint && read.quantity === second.quantity) {
                detail.names.push(second.name);
            }
            const printed = alternative.money?.normalize("NFKC").match(/^[¥\\]\s*(\d{1,3}(?:,\d{3})+|\d{1,6})$/);
            if (printed && /^[\d,]+$/.test(read.hint) &&
                Number(printed[1].replaceAll(",","")) !== Number(read.hint.replaceAll(",",""))) {
                detail.amounts.push(printed[1]);
            }
            retries.set(key,detail);
        }
        for (const row of parsed.rows) {
            const detail = retries.get(JSON.stringify([row.name,row.quantity,row.hint]));
            if (!detail) continue;
            const original = CocartlyReceiptModels.normalize(row.name);
            row.ocrNames = detail.names.filter(name =>
                CocartlyReceiptModels.normalize(name) !== original &&
                !suggestions(name, "ja").some(correction => CocartlyReceiptModels.normalize(correction) === original));
            row.ocrAmountAlternatives = [...new Set(detail.amounts)];
        }
    }

    return {japanese,format,addAlternatives,suggestions};
})();
