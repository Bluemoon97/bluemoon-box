"use strict";

const CocartlyReceiptModels = (() => {
    function normalize(value) {
        return String(value ?? "").normalize("NFKC").toLowerCase()
            .replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60))
            .replace(/[^\p{L}\p{N}]/gu, "");
    }

    function dateFromText(text) {
        const match = text.match(/\b(20\d{2})\s*(?:[年/.\-])\s*(\d{1,2})\s*(?:[月/.\-])\s*(\d{1,2})/);
        if (!match) {
            const numeric = text.match(/^\s*(\d{1,2})[/.](\d{1,2})[/.](20\d{2})(?=\s|$)/m);
            if (!numeric) return "";
            const [, first, second, year] = numeric;
            if ((Number(first) > 12) === (Number(second) > 12)) return "";
            const [month, day] = Number(first) > 12 ? [second, first] : [first, second];
            const iso = year + "-" + month.padStart(2, "0") + "-" + day.padStart(2, "0");
            return purchaseDateTimestamp(iso) ? iso : "";
        }
        const day = [match[1], match[2].padStart(2, "0"), match[3].padStart(2, "0")].join("-");
        if (!purchaseDateTimestamp(day)) return "";

        // Japanese receipts sometimes include the weekday, which can expose a misread month or day.
        const afterDate = text.slice(match.index + match[0].length);
        const weekday = afterDate.match(/^日[^\S\r\n]*\(([日月火水木金土])(?:曜(?:日)?)?\)/)?.[1];
        if (weekday && "日月火水木金土"[new Date(day + "T00:00:00Z").getUTCDay()] !== weekday) return "";
        return day;
    }

    const totalLine = /^(?:[★*#※:・【\[(\s]*)(?:合\s*計(?:金額)?|お買上金額|お支払(?:い)?(?:額|金額)|grand total|total(?:\s+(?:ttc|due))?|합계|총액|總計|总计|소계|小计|合计|实付|實付|sous[ -]total)\s*(?:[】\])]\s*)?(?=[:¥$€₩\d]|(?:NT|US|CA?|AU?)\$|$)/i;
    const nonItemLine = /(?:小\s*計|外\s*税|内\s*税|消\s*費\s*税|軽減税|税対象|対象額|標準税率|税率|税抜合計|税込対象|お預|お釣|釣銭|現金|値引|割引|カード|ポイント|領収|レシート|領収書|登録番号|取引番号|伝票|レジ|担当|電話|会員|お買上点数|お買い上げ|ありがとうございます|subtotal|tva\b|\b(?:tax|discount|change|payment|cash|card|receipt|register|transaction|points|tel|vat)\b|세금|找零|稅額|税额)/i;
    const paymentLine = /^(?:PayPay|JPQR|決済番号|会員番号|payment\s+(?:id|ref(?:erence)?))(?=\s|[:#]|$)/i;
    const referenceLine = /^(?:取\s*引\s*(?:I\s*D|識別番号)|承\s*認\s*(?:I\s*D|番\s*号)|端\s*末\s*(?:I\s*D|番\s*号)|transaction\s*(?:id|ref(?:erence)?)|(?:id|référence)\s+de\s+transaction|거래\s*(?:id|번호)|交易\s*(?:id|编号|編號|号码|號碼))(?=\s|[:#=\d-]|$)/i;
    const summaryStart = /^[（(【\[]?\s*(?:(?:税\s*込|税\s*抜)\s*)?(?:小\s*計|外\s*税(?:額|対象)?|内\s*税(?:額)?|(?:内\s*)?消\s*費\s*税(?:額)?|subtotal\b)/i;
    const localizedAdjustment = /^(?:부가세|优惠|優惠|折扣|割引|値引|remise)(?=\s|[:¥$€₩\d-]|$)/i;
    const money = String.raw`(?:(?:NT|US|CA?|AU?)\$|[¥$€₩])?\s*(\d+(?:[.,]\d{1,3})*)`;
    const suffix = String.raw`\s*(?:円|元|원|€)?\s*(税込|税抜)?\s*[※*]?\s*`;
    const quantityFirst = new RegExp(String.raw`^(.*?)\s*(\d{1,3})\s*(?:個|点|本|pcs?)?\s*[x×*]\s*@?\s*${money}${suffix}$`, "i");
    const priceFirst = new RegExp(String.raw`^(.*?)\s*@?\s*${money}\s*@?\s*(?:[x×*]\s*)?(\d{1,3})\s*(?:個|点|本|pcs?)${suffix}$`, "i");
    const itemPrice = new RegExp(String.raw`^(.+?)\s+${money}${suffix}$`);

    function nameLike(text) {
        return (text.match(/\p{L}/gu) || []).length >= 2 &&
            !/^(?:[A-Z]\d{4,}|\d|〒)/i.test(text) &&
            !/。\s*。/.test(text) &&
            !/\d{2,4}[-:]\d{2,4}[-:]\d{2,4}|\d{1,2}:\d{2}|\d+[.-]?\d*\s*%|@/.test(text);
    }

    const printedDate = /\b20\d{2}\s*[年/.\-]\s*\d{1,2}\s*[月/.\-]\s*\d{1,2}/;
    const posLine = /\bPOS\s*[:#]\s*\d+\s*$/i;
    const terminalLine = /^店\s*\d[\d\s]*[^\p{L}\p{N}]*(?:レジ|レツ)\s*\d/i;
    const subtotalLine = /^[（(【\[]?\s*小\s*計\s*[）)】\]]?\s*(\d{1,3})\s*点\s*[¥]?\s*(\d+)\s*(?:円)?$/;
    const taxBaseLine = /^外\s*税\s*対\s*象\s*[（(]?\s*\d{1,2}\s*(?:[%め])\s*[）)]?\s*[¥]?\s*(\d+)\s*(?:円)?$/;
    const countedLine = /^\s*\d{1,9}\s*[@]?\s*[x×*]\s*(\d{1,3})\s*個(?:\s*\d{1,9})?\s*$/i;
    const printedYenDetail = /^(\d{1,9})\s*@\s*[x×]\s*(\d{1,3})\s*個\s*¥\s*(\d{1,12})$/i;
    const barcodeLine = /^(\d{13})(?:\s*\(\d{1,8}\))?$/;
    const incompleteBarcodeLine = /^(\d{12})(?:\s*\(\d{1,8}\))?$/;
    const countPrefix = /^\d{1,9}\s*@?\s*[x×]\s*[1-9]\d{0,2}\s*個/i;

    // Produce a review candidate only when independent printed fields agree.
    function recoverOneItem(details, summary) {
        const counts = details.map(line => line.match(countedLine)).filter(Boolean);
        const codes = details.map(line => line.match(barcodeLine)?.[1]).filter(code => barcode(code));
        const subtotals = summary.map(line => line.match(subtotalLine)).filter(Boolean);
        const taxBases = summary.map(line => line.match(taxBaseLine)).filter(Boolean);
        if (counts.length !== 1 || codes.length !== 1 || subtotals.length !== 1 || taxBases.length !== 1) return null;
        const quantity = Number(counts[0][1]);
        const total = Number(subtotals[0][2]);
        if (quantity < 1 || quantity !== Number(subtotals[0][1]) || total <= 0 ||
            !Number.isSafeInteger(total) || total !== Number(taxBases[0][1]) || total % quantity !== 0) return null;
        return {name: "", quantity: String(quantity), hint: quantity + " × " + total / quantity,
            unitPrice: "", code: codes[0]};
    }

    const damagedYenSuffix = /\s+[\\#y]\s*(\d{1,6})$/i;

    function normalizeJapaneseOcrLine(line) {
        // Keep these repairs confined to receipt-shaped price fields.
        return line.replace(/^(?:[A-Z]{1,3}|[A-Z]、|ヾ|届)\s+(?=\d{6}(?:※|\s+#s!))/i, "")
            .replace(/^[A-Z]{1,3}\s+(?=外\s*(?:8|10)\s)/i, "")
            .replace(/^\s*[ぁ-ゖァ-ヶ一-龯][^\d\r\n]{0,6}\s+"(?=[1-9]\d{0,2}個\s*[x×])/i, "(")
            .replace(/^(?:いい|[A-Z]{1,3})\s+(?=[1-9]\d{0,2}(?:個|コ)\s*[x×]\s*単\d)/i, "")
            .replace(/^[ぁ-ゖ]\s+(?=[1-9]\d{0,2}個\s*[x×]\s*\d+\)$)/i, "(")
            .replace(/(個\s*[x×]\s*)(\d+\))$/i, "$1@$2")
            .replace(damagedYenSuffix, " ¥$1");
    }

    function parse(text) {
        const clean = String(text).normalize("NFKC");
        const lines = clean.split(/\r?\n/).map(line => line.trim()
            .replace(/\s+[_=][_.=]{0,3}(?=\s+(?:[¥$€₩]\s*)?\d+(?:[.,]\d{1,3})*(?:\s*(?:円|元|원|€|税込|税抜|TTC))?$)/i, "")
            .replace(/(?<=[一-龯])\s+["“”]\s*(?=\d+(?:[.,]\d{1,3})*(?:\s*元)?$)/u, " "))
            .filter(Boolean);
        const rows = [];
        let pending = "";
        let previous = null;
        const details = [];
        const summary = [];
        let inSummary = false;
        // The first dated header lines are store/address metadata, not item candidates.
        const dateIndex = lines.findIndex(line => printedDate.test(line));
        const firstDetail = lines.findIndex(line => /[¥$€₩@]|\d\s*(?:個|点|本)\s*[x×*]/i.test(line) &&
            !nonItemLine.test(line) && !referenceLine.test(line) && !summaryStart.test(line) && !totalLine.test(line) && !printedDate.test(line));
        const start = dateIndex >= 0 && (firstDetail < 0 || dateIndex < firstDetail) ? dateIndex + 1 : 0;
        const japaneseText = /[ぁ-ゖァ-ヶ]/.test(clean);
        const receiptLines = lines.slice(start, 250);
        const detailLines = japaneseText ? receiptLines.map(normalizeJapaneseOcrLine) : receiptLines;
        const hasExternalTaxPrefix = detailLines.some(line => /^外\s*(?:8|10)\s/.test(line));
        for (const [index, line] of detailLines.entries()) {
            if (totalLine.test(line) || paymentLine.test(line) || summaryStart.test(line)) {
                inSummary = true;
            }
            if (inSummary) {
                summary.push(line);
                continue;
            }
            const damagedReference = japaneseText &&
                (/^[A-Z]{1,3}\s+0\d{5,}\s+\d{6,}$/.test(line) ||
                    /^(?:[A-Z]{1,3}\s+)?(?:\|\s+)?(?:レシート|ウェト)\s*No\s*:\s*\d+$/i.test(line));
            if (damagedReference || referenceLine.test(line) || printedDate.test(line) || terminalLine.test(line) || posLine.test(line) || localizedAdjustment.test(line) || nonItemLine.test(line)) {
                pending = "";
                previous = null;
                continue;
            }
            details.push(line);

            if (barcodeLine.test(line)) {
                const code = line.match(barcodeLine)[1];
                if (previous && !previous.code && barcode(code)) previous.code = code;
                previous = null;
                pending = "";
                continue;
            }

            const continuation = line.match(/^\(?\s*([1-9]\d{0,2})\s*(?:個|コ)\s*[x×]\s*(?:@|単)\s*(\d+)\s*(?:¥\s*(\d+))?\)?$/i);
            if (continuation && (/^\(/.test(line) || /単/.test(line))) {
                const [, quantity, amount, total] = continuation;
                const productTotal = Number(quantity) * Number(amount);
                if (previous && !pending && ["", "1"].includes(previous.quantity) && Number(previous.hint) === productTotal && !total) {
                    Object.assign(previous, {quantity, hint: quantity + " × " + amount, unitPrice: "", ...(previous.receiptPricing && {receiptPricing: {...previous.receiptPricing, price: String(Number(amount))}})});
                } else if (pending && total && Number(total) === productTotal) {
                    previous = {name: pending, quantity, hint: quantity + " × " + amount, unitPrice: ""};
                    rows.push(previous);
                } else if (previous && !pending && !total) {
                    Object.assign(previous, {quantity: "", unitPrice: "", ...(previous.receiptPricing && {receiptPricing: undefined})});
                    previous = null;
                } else {
                    previous = null;
                }
                pending = "";
                continue;
            }
            if (japaneseText && /^[A-Z]{1,3}\s+外[8B]/i.test(receiptLines[index]) && !/¥\d+$/.test(line)) {
                pending = "";
                previous = null;
                continue;
            }
            const nameLine = hasExternalTaxPrefix && /¥\d+$/.test(line)
                ? line.replace(/^8\s+(?=\p{L})/u, "") : line;
            const itemText = nameLine.replace(/^外\s*(?:8|10)\s+(?=\p{L})/u, "")
                .replace(/^\d{6}(?:※\s*|\s+#s!\s*)(?=\p{L})/iu, "")
                .replace(/\s+特\s+(?=¥)/, " ");

            const printedDetail = line.match(printedYenDetail);
            if (printedDetail) {
                const [, amount, quantity, lineTotal] = printedDetail;
                if (pending && Number(amount) > 0 && Number(quantity) > 0 &&
                    Number(amount) * Number(quantity) === Number(lineTotal)) {
                    previous = {name: pending, quantity, hint: quantity + " × " + amount, unitPrice: ""};
                    const code = receiptLines[index + 1]?.match(barcodeLine)?.[1];
                    if (barcode(code)) previous.code = code;
                    rows.push(previous);
                } else {
                    previous = null;
                }
                pending = "";
                continue;
            }

            const damagedPriceFirst = japaneseText && /^\d{1,6}[A-Z]\s*[x×]\s*_?\s*[1-9]\d{0,2}\s*個\s*¥\d{1,6}$/i.test(line);
            if (pending && damagedPriceFirst) {
                rows.push({name: pending, quantity: "", unitPrice: ""});
                pending = "";
                previous = null;
                continue;
            }

            const forward = line.match(quantityFirst);
            const reverse = !forward && /[@x×*]/i.test(line) ? line.match(priceFirst) : null;
            if (forward || reverse) {
                const [, printed, quantity, amount, tax] = forward ||
                    [null, reverse[1], reverse[3], reverse[2], reverse[4]];
                const name = printed.trim();
                const fields = {quantity, hint: quantity + " × " + amount,
                    unitPrice: tax === "税込" && /^\d+$/.test(amount) ? amount : ""};
                if (Number(quantity) === 0) {
                    pending = "";
                    previous = null;
                    continue;
                }
                if (nameLike(name) || (!name && pending)) {
                    previous = {name: name || pending, ...fields};
                    rows.push(previous);
                } else if (!name && previous) {
                    const lineAmount = /^\d+$/.test(previous.hint) ? Number(previous.hint) : null;
                    if (lineAmount !== null && /^\d+$/.test(amount) && lineAmount === Number(quantity) * Number(amount)) {
                        Object.assign(previous, fields, previous.receiptPricing && {receiptPricing: {...previous.receiptPricing, price: amount}});
                    } else {
                        Object.assign(previous, {quantity: "", unitPrice: "", ...(previous.receiptPricing && {receiptPricing: undefined})});
                        previous = null;
                    }
                } else {
                    previous = null;
                }
                pending = "";
                continue;
            }

            // Receipt identifiers can follow a damaged label with no currency marker.
            if (/\s\d{13,14}$/.test(line)) {
                pending = "";
                previous = null;
                continue;
            }
            const item = itemText.match(itemPrice);
            if (item && !/[¥$€₩]/.test(item[1]) && nameLike(item[1])) {
                const uncertainQuantity = japaneseText && damagedYenSuffix.test(receiptLines[index]);
                previous = {name: item[1], quantity: uncertainQuantity ? "" : "1", hint: item[2],
                    unitPrice: item[3] === "税込" && /^\d+$/.test(item[2]) ? item[2] : ""};
                const taxPrefix = line.match(/^(外|内)\s*(8|10)\s+(?=\p{L})/u);
                if (!uncertainQuantity && (taxPrefix || item[3] === "税込" || item[3] === "税抜") &&
                    /^\d+(?:,\d{3})*$/.test(item[2])) {
                    previous.receiptPricing = {price: item[2].replaceAll(",", ""),
                        basis: item[3] === "税込" || (!item[3] && taxPrefix?.[1] === "内") ? "included" : "excluded",
                        rate: taxPrefix?.[2] || ""};
                }
                rows.push(previous);
                pending = "";
                continue;
            }

            // A standalone name is used only when followed by a quantity × price line.
            pending = nameLike(itemText) ? itemText : "";
            previous = null;
        }
        if (!rows.length) {
            const recovered = recoverOneItem(details, summary) || recoverCodeForReview(lines, details);
            if (recovered) rows.push(recovered);
        }
        return {date: dateFromText(clean), lines, rows: rows.slice(0, 80)};
    }

    function singlePrintedCode(text) {
        const lines = String(text).slice(0, 20000).normalize("NFKC").split(/\r?\n/);
        const codes = new Set(lines.map(line => line.trim().match(barcodeLine)?.[1]).filter(Boolean));
        return codes.size === 1 ? codes.values().next().value : "";
    }

    function recoverCodeForReview(lines, details) {
        const code = singlePrintedCode(lines.join("\n"));
        if (!barcode(code)) return null;
        const codeIndex = lines.findIndex(line => line.match(barcodeLine)?.[1] === code);
        if (codeIndex < 1 || lines.filter(line => line.match(barcodeLine)?.[1] === code).length !== 1 ||
            !details.includes(lines[codeIndex])) return null;

        // The nearby quantity line supports treating this number as an item code.
        const beforeCode = lines[codeIndex - 1];
        if (countedLine.test(beforeCode) || printedYenDetail.test(beforeCode) ||
            !countPrefix.test(beforeCode)) return null;
        return {name: "", quantity: "", unitPrice: "", code};
    }

    function codeForCorroboration(text) {
        const lines = String(text).slice(0, 20000).normalize("NFKC").split(/\r?\n/)
            .map(line => line.trim()).filter(Boolean);
        const fields = lines.map((line, index) => {
            const complete = line.match(barcodeLine)?.[1];
            if (complete) return complete;
            return countPrefix.test(lines[index - 1] || "") ? line.match(incompleteBarcodeLine)?.[1] : "";
        }).filter(Boolean);
        return fields.length === 1 ? fields[0] : "";
    }

    function corroborateCode(primary, supplemental) {
        const observed = codeForCorroboration(primary);
        const code = singlePrintedCode(supplemental);
        if (!observed || !barcode(code)) return "";
        if (observed.length === 12) {
            return !barcode(observed) && code.slice(1) === observed ? code : "";
        }
        if (observed === code) return code;
        if (barcode(observed)) return "";
        const differences = [...observed].filter((digit, index) => digit !== code[index]);
        return differences.length === 1 ? code : "";
    }

    function receiptCurrencyAllows(text, currency) {
        const symbols = {US$: ["USD"], C$: ["CAD"], CA$: ["CAD"], A$: ["AUD"], AU$: ["AUD"],
            NT$: ["TWD"], "$": ["USD", "CAD", "AUD", "TWD"], "¥": ["JPY", "CNY"], "₩": ["KRW"], "€": ["EUR"]};
        const raw = String(text).slice(0, 20000).normalize("NFKC");
        const matches = raw.matchAll(/(?:(NT\$|US\$|CA?\$|AU?\$|[$¥₩€])\s*\d|\d[\t ]*(€|円|元|원)(?!\p{L}))/giu);
        for (const match of matches) {
            const token = (match[1] || match[2]).toUpperCase();
            const allowed = symbols[token] || {円: ["JPY"], 元: ["CNY"], 원: ["KRW"]}[token];
            if (!allowed.includes(currency)) return false;
        }
        return true;
    }

    function positionedYen(blocks) {
        return (blocks || []).flatMap(block => block.paragraphs.flatMap(paragraph => paragraph.lines))
            .flatMap(line => line.words.flatMap(({text, bbox}) => {
                const amount = text.trim().normalize("NFKC").match(/^[—-]?[¥\\#y](\d{1,3}(?:,\d{3})+|\d+)[)\-]?$/i);
                return amount && bbox ? [{value: Number(amount[1].replaceAll(",", "")), ...bbox}] : [];
            }));
    }

    function amountReviewTargets(parsed, blocks, width, height) {
        if (!Number.isFinite(width) || !Number.isFinite(height)) return [];
        const subtotalLine = parsed.lines.find(line => /^小\s*計/.test(line));
        const subtotalValue = subtotalLine?.match(/(\d{1,3}(?:,\d{3})+|\d+)\s*[。.)]?$/)?.[1];
        if (!subtotalValue) return [];
        const subtotal = Number(subtotalValue.replaceAll(",", ""));
        const amounts = positionedYen(blocks);
        if (amounts.length < 3 || amounts.length > 200) return [];
        const tolerance = width * 0.019;
        const clusters = amounts.map(a => amounts.filter(b => Math.abs(a.x1 - b.x1) <= tolerance));
        const column = clusters.sort((a,b) => b.length-a.length)[0];
        if (clusters.some(other => other.length === column.length && !other.some(row => column.includes(row)))) return [];
        column.sort((a,b) => a.y0-b.y0);
        const possible = column.flatMap((row,index) => row.value === subtotal &&
            column.slice(0,index).reduce((sum,item)=>sum+item.value,0) === subtotal ? [index] : []);
        const details = possible.length === 1 ? column.slice(0,possible[0]) : column;
        const originals = parsed.rows.map(row => {
            const match = row.hint?.match(/^(?:(\d+) × )?(\d+)$/);
            return match ? Number(match[1] || 1) * Number(match[2]) : null;
        });
        const knownTotal = originals.reduce((sum,amount)=>sum+(amount||0),0);
        const remaining = subtotal-knownTotal;
        const geometricalLines = (blocks || []).flatMap(block=>block.paragraphs.flatMap(paragraph=>paragraph.lines))
            .filter(line => line.bbox && Number.isFinite(line.bbox.y0) &&
                Number.isFinite(line.bbox.y1) && line.bbox.y1>line.bbox.y0);
        const centerOfLine = line => (line.bbox.y0+line.bbox.y1)/2;
        const sizeLines = geometricalLines.filter(line => {
                const text = line.words.map(word=>word.text).join(" ").normalize("NFKC");
                return /[ぁ-ゖァ-ヶ]/u.test(text) && /\d\s*(?:ml|l|kg|g|cm|mm)\b/i.test(text) &&
                    !/[x×]\s*(?:@|単|\d)/i.test(text) && line.bbox;
            });
        return originals.slice(0,-1).flatMap((before,index) => {
            const after = originals[index+1];
            if (!before || !after || before === after || originals.filter(v=>v===before).length !== 1 ||
                originals.filter(v=>v===after).length !== 1) return [];
            const first = details.flatMap((row,i)=>row.value===before?[i]:[]);
            const last = details.flatMap((row,i)=>row.value===after?[i]:[]);
            if (first.length!==1 || last.length!==1) return [];
            const previous = details[first[0]];
            const next = details[last[0]];
            let candidate;
            if (possible.length===1 && last[0]-first[0]===2) {
                candidate = details[first[0]+1];
            } else if (possible.length===0 && remaining>0 && last[0]-first[0]===1) {
                const inGap = line => centerOfLine(line)>previous.y1 && centerOfLine(line)<next.y0;
                const likely = sizeLines.filter(inGap);
                if (likely.length===1) {
                    const line = likely[0];
                    const center = centerOfLine(line);
                    const others = geometricalLines.filter(other => other!==line && inGap(other)).map(centerOfLine);
                    if (others.some(other=>Math.abs(other-center)<(line.bbox.y1-line.bbox.y0)/4)) return [];
                    const y0 = Math.max(previous.y1,line.bbox.y0,...others.filter(other=>other<center).map(other=>(other+center)/2));
                    const y1 = Math.min(next.y0,line.bbox.y1,...others.filter(other=>other>center).map(other=>(other+center)/2));
                    candidate = {y0,y1,x1:(previous.x1+next.x1)/2,maxValue:remaining};
                }
            }
            if (!candidate || candidate.y1<=candidate.y0) return [];
            const top = Math.max(0,details[first[0]].y0-12);
            const right = Math.min(width,candidate.x1+10);
            const bottom = Math.min(height,details[last[0]].y1+12);
            const left = Math.max(0,Math.floor(right-width*0.277));
            const rectangle = {left,top,width:right-left,height:bottom-top};
            return [{afterIndex:index, candidate, tolerance, rectangle}];
        }).slice(0,2);
    }

    function amountAtReviewTarget(blocks, target) {
        const expected = target.candidate;
        const hits = positionedYen(blocks).filter(row => {
            const center = (row.y0+row.y1)/2;
            return center >= expected.y0 && center <= expected.y1 && Math.abs(row.x1-expected.x1)<=target.tolerance;
        });
        if (hits.length!==1) return null;
        const value=hits[0].value;
        if (!Number.isSafeInteger(value) || value<=0) return null;
        return (expected.value===undefined ? value<=expected.maxValue : value===expected.value) ? value : null;
    }

    function storeOptions(stores, lines) {
        const header = [];
        const fragments = [];
        for (const line of lines.slice(0, 12)) {
            if (printedDate.test(line) || /(?:[¥$€₩]\s*\d|\d\s*円)/.test(line)) break;
            header.push(normalize(line));
            fragments.push(...line.split(/\s+/).map(normalize));
        }
        const phrases = new Set(header);
        for (let index = 1; index < header.length; index++) {
            phrases.add(header[index - 1] + header[index]);
        }
        const namedStores = stores.map(store => ({store, name: normalize(store.name)}));
        const exact = namedStores.filter(({name}) => name && phrases.has(name));
        const nearby = namedStores.filter(({name}) => [...header, ...fragments].some(part => part.length >= 3 && name.includes(part)));
        const order = [...new Set([...exact, ...nearby, ...namedStores])].map(({store}) => store);
        return {order, selectedId: exact.length === 1 ? exact[0].store.id : ""};
    }

    function score(query, name) {
        if (!query || !name) return 0;
        if (query === name) return 30;
        if (query.length > 2 && (name.includes(query) || (name.length > 2 && query.includes(name)))) return 20;
        const pairs = new Set();
        for (let index = 1; index < query.length; index++) pairs.add(query.slice(index - 1, index + 1));
        const overlap = [...pairs].filter(pair => name.includes(pair)).length;
        return overlap >= 2 ? overlap / Math.max(1, pairs.size) * 10 : 0;
    }

    const defaultProductNames = [
        { // 食品
            "ja": "無調整豆乳|調製豆乳|焼きそば|うどん|絹ごし豆腐|納豆|食パン|鶏むね肉|冷凍餃子|温玉豚キムチサラダ|だしの旨み香る和風ポテ",
            "en": "TOFU|WHITE BREAD|CHICKEN BREAST|FROZEN DUMPLINGS|WHITE RICE|PASTA|EGGS|PLAIN YOGURT|BUTTER|SOY SAUCE",
            "fr": "TOFU|PAIN DE MIE|BLANC DE POULET|RAVIOLIS SURGELÉS|RIZ BLANC|PÂTES|ŒUFS|YAOURT NATURE|BEURRE|SAUCE SOJA",
            "ko": "두부|식빵|닭가슴살|냉동만두|흰쌀|달걀|플레인요거트|버터|간장|콩나물",
            "zh-CN": "豆腐|白面包|鸡胸肉|速冻饺子|大米|面条|鸡蛋|原味酸奶|黄油|酱油",
            "zh-TW": "豆腐|白吐司|雞胸肉|冷凍水餃|白米|麵條|雞蛋|原味優格|奶油|醬油",
        },
        { // 飲料
            "ja": "アイスコーヒー|炭酸水|ミネラルウォーター|りんごジュース|オレンジジュース|緑茶|麦茶|全脂牛乳|オーツミルク|紅茶",
            "en": "ICED COFFEE|SPARKLING WATER|MINERAL WATER|APPLE JUICE|ORANGE JUICE|GREEN TEA|BLACK TEA|WHOLE MILK|OAT MILK|COLA",
            "fr": "CAFÉ GLACÉ|EAU GAZEUSE|EAU MINÉRALE|JUS DE POMME|JUS DE POIRE|JUS D’ORANGE|THÉ VERT|LAIT ENTIER|BOISSON À L’AVOINE|COLA",
            "ko": "아이스커피|탄산수|생수|사과주스|오렌지주스|녹차|보리차|딸기우유|초코우유|콜라",
            "zh-CN": "冰咖啡|气泡水|矿泉水|苹果汁|橙汁|绿茶|全脂牛奶|燕麦奶|豆浆|可乐",
            "zh-TW": "冰咖啡|氣泡水|礦泉水|蘋果汁|柳橙汁|綠茶|全脂鮮乳|燕麥奶|豆漿|可樂",
        },
        { // お菓子
            "ja": "ポテトチップス|せんべい|チョコレート|グミ|バタークッキー|ウエハース|キャラメル|ポップコーン|ビスケット|のど飴",
            "en": "POTATO CHIPS|CHOCOLATE BAR|GUMMY BEARS|BUTTER COOKIES|WAFERS|CARAMEL CANDY|POPCORN|BISCUITS|RICE CRACKERS|PRETZELS",
            "fr": "CHIPS DE POMME DE TERRE|TABLETTE DE CHOCOLAT|BONBONS GÉLIFIÉS|BISCUITS AU BEURRE|GAUFRETTES|CARAMELS|POP-CORN|SABLÉS|GALETTES DE RIZ|BRETZELS",
            "ko": "감자칩|초콜릿|젤리|버터쿠키|웨하스|캐러멜|팝콘|비스킷|쌀과자|프레첼",
            "zh-CN": "薯片|原味薯片|海苔薯片|巧克力|软糖|黄油曲奇|威化饼干|焦糖糖果|爆米花|米饼",
            "zh-TW": "洋芋片|原味洋芋片|海苔洋芋片|巧克力|軟糖|奶油餅乾|威化餅|焦糖糖果|爆米花|米果",
        },
        { // お酒
            "ja": "缶ビール|瓶ビール|黒ビール|チューハイ|ハイボール|日本酒|焼酎|梅酒|赤ワイン|白ワイン",
            "en": "LAGER BEER|DARK BEER|BOTTLED BEER|CIDER|SAKE|SHOCHU|PLUM WINE|WHISKY|RED WINE|WHITE WINE",
            "fr": "BIÈRE BLONDE|BIÈRE BRUNE|BIÈRE EN BOUTEILLE|CIDRE|SAKÉ|SHOCHU|VIN DE PRUNE|WHISKY|VIN ROUGE|VIN BLANC",
            "ko": "캔맥주|병맥주|흑맥주|사과사이다|사케|소주|매실주|위스키|레드와인|화이트와인",
            "zh-CN": "罐装啤酒|瓶装啤酒|黑啤酒|苹果酒|清酒|烧酒|梅酒|威士忌|红葡萄酒|白葡萄酒",
            "zh-TW": "罐裝啤酒|瓶裝啤酒|黑啤酒|蘋果酒|清酒|燒酎|梅酒|威士忌|紅葡萄酒|白葡萄酒",
        },
        { // 日用品
            "ja": "キッチンラップ|アルミホイル|トイレットペーパー|ティッシュペーパー|キッチンペーパー|ごみ袋|保存袋|スポンジ|綿棒|ハンガー",
            "en": "CLING FILM|ALUMINIUM FOIL|TOILET PAPER|FACIAL TISSUES|PAPER TOWELS|TRASH BAGS|FREEZER BAGS|KITCHEN SPONGE|COTTON SWABS|CLOTHES HANGERS",
            "fr": "FILM ALIMENTAIRE|PAPIER ALUMINIUM|PAPIER TOILETTE|MOUCHOIRS EN PAPIER|ESSUIE-TOUT|SACS-POUBELLE|SACS DE CONGÉLATION|ÉPONGE DE CUISINE|COTONS-TIGES|CINTRES",
            "ko": "주방용랩|알루미늄호일|화장지|각티슈|키친타월|쓰레기봉투|냉동보관봉투|주방스펀지|면봉|옷걸이",
            "zh-CN": "保鲜膜|铝箔纸|卫生纸|抽纸|厨房纸巾|垃圾袋|密封保鲜袋|厨房海绵|棉签|衣架",
            "zh-TW": "保鮮膜|鋁箔紙|衛生紙|面紙|廚房紙巾|垃圾袋|夾鏈袋|廚房海綿|棉花棒|衣架",
        },
        { // 洗剤・衛生用品
            "ja": "食器用洗剤|洗濯洗剤|柔軟剤|漂白剤|浴室用洗剤|トイレ用洗剤|ハンドソープ|歯磨き粉|歯ブラシ|除菌シート",
            "en": "DISHWASHING LIQUID|LAUNDRY DETERGENT|FABRIC SOFTENER|BLEACH|BATHROOM CLEANER|TOILET CLEANER|HAND SOAP|TOOTHPASTE|TOOTHBRUSH|DISINFECTANT WIPES",
            "fr": "LIQUIDE VAISSELLE|LESSIVE|ASSOUPLISSANT|EAU DE JAVEL|NETTOYANT SALLE DE BAIN|NETTOYANT WC|SAVON POUR LES MAINS|DENTIFRICE|BROSSE À DENTS|LINGETTES DÉSINFECTANTES",
            "ko": "주방세제|세탁세제|섬유유연제|표백제|욕실세정제|변기세정제|핸드워시|치약|칫솔|소독티슈",
            "zh-CN": "洗洁精|洗衣液|衣物柔顺剂|漂白剂|浴室清洁剂|洁厕剂|洗手液|牙膏|牙刷|消毒湿巾",
            "zh-TW": "洗碗精|洗衣精|衣物柔軟精|漂白水|浴室清潔劑|馬桶清潔劑|洗手乳|牙膏|牙刷|消毒濕紙巾",
        },
        { // 医薬品
            "ja": "解熱鎮痛薬|かぜ薬|胃腸薬|目薬|鼻炎薬|せき止め薬|絆創膏|消毒液|湿布|経口補水液",
            "en": "PAIN RELIEF TABLETS|COLD MEDICINE|ANTACID TABLETS|EYE DROPS|ALLERGY TABLETS|COUGH SYRUP|ADHESIVE BANDAGES|ANTISEPTIC SOLUTION|MEDICATED PATCHES|ORAL REHYDRATION SOLUTION",
            "fr": "COMPRIMÉS ANTIDOULEUR|MÉDICAMENT CONTRE LE RHUME|COMPRIMÉS ANTIACIDES|COLLYRE|COMPRIMÉS ANTIALLERGIQUES|SIROP POUR LA TOUX|PANSEMENTS ADHÉSIFS|SOLUTION ANTISEPTIQUE|PATCHS MÉDICAMENTEUX|SOLUTION DE RÉHYDRATATION ORALE",
            "ko": "해열진통제|감기약|제산제|안약|알레르기약|기침약|반창고|소독액|약용파스|경구수분보충액",
            "zh-CN": "解热镇痛药|感冒药|抗酸片|滴眼液|抗过敏药|止咳糖浆|创可贴|消毒液|药用贴膏|口服补液盐",
            "zh-TW": "解熱鎮痛藥|感冒藥|制酸錠|眼藥水|抗過敏藥|止咳糖漿|OK繃|消毒液|藥用貼布|口服電解質補充液",
        },
        { // 化粧品・美容
            "ja": "化粧水|乳液|美容液|洗顔フォーム|クレンジングオイル|日焼け止め|ハンドクリーム|リップクリーム|シャンプー|コンディショナー",
            "en": "FACIAL TONER|FACE MOISTURISER|FACE SERUM|FACIAL CLEANSER|CLEANSING OIL|SUNSCREEN|HAND CREAM|LIP BALM|SHAMPOO|CONDITIONER",
            "fr": "LOTION TONIQUE|CRÈME HYDRATANTE|SÉRUM VISAGE|NETTOYANT VISAGE|HUILE DÉMAQUILLANTE|CRÈME SOLAIRE|CRÈME MAINS|BAUME À LÈVRES|SHAMPOING|APRÈS-SHAMPOING",
            "ko": "토너|로션|세럼|폼클렌저|클렌징오일|선크림|핸드크림|립밤|샴푸|컨디셔너",
            "zh-CN": "爽肤水|面部乳液|精华液|洗面奶|卸妆油|防晒霜|护手霜|润唇膏|洗发水|护发素",
            "zh-TW": "化妝水|臉部乳液|精華液|洗面乳|卸妝油|防曬乳|護手霜|護唇膏|洗髮精|潤髮乳",
        },
        { // 衣料品
            "ja": "靴下|ストッキング|半袖シャツ|長袖シャツ|下着|パジャマ|ジーンズ|ベルト|手袋|帽子",
            "en": "SOCKS|TIGHTS|SHORT SLEEVE SHIRT|LONG SLEEVE SHIRT|UNDERWEAR|PYJAMAS|JEANS|BELT|GLOVES|CAP",
            "fr": "CHAUSSETTES|COLLANTS|CHEMISE À MANCHES COURTES|CHEMISE À MANCHES LONGUES|SOUS-VÊTEMENTS|PYJAMA|JEAN|CEINTURE|GANTS|CASQUETTE",
            "ko": "양말|스타킹|반팔셔츠|긴팔셔츠|속옷|잠옷|청바지|벨트|장갑|모자",
            "zh-CN": "袜子|连裤袜|短袖衬衫|长袖衬衫|内衣|睡衣|牛仔裤|皮带|手套|帽子",
            "zh-TW": "襪子|褲襪|短袖襯衫|長袖襯衫|內衣|睡衣|牛仔褲|皮帶|手套|帽子",
        },
        { // ベビー用品
            "ja": "紙おむつ|おしりふき|粉ミルク|哺乳瓶|哺乳瓶ブラシ|ベビーソープ|ベビーシャンプー|離乳食|よだれかけ|おしゃぶり",
            "en": "BABY DIAPERS|BABY WIPES|INFANT FORMULA|BABY BOTTLE|BOTTLE BRUSH|BABY SOAP|BABY SHAMPOO|BABY FOOD|BABY BIB|PACIFIER",
            "fr": "COUCHES BÉBÉ|LINGETTES BÉBÉ|LAIT INFANTILE|BIBERON|GOUPILLON|SAVON POUR BÉBÉ|SHAMPOING BÉBÉ|PETIT POT BÉBÉ|BAVOIR|TÉTINE",
            "ko": "아기기저귀|아기물티슈|분유|젖병|젖병솔|아기비누|아기샴푸|이유식|턱받이|공갈젖꼭지",
            "zh-CN": "婴儿纸尿裤|婴儿湿巾|婴儿配方奶粉|奶瓶|奶瓶刷|婴儿香皂|婴儿洗发水|婴儿辅食|围兜|安抚奶嘴",
            "zh-TW": "嬰兒尿布|嬰兒濕紙巾|嬰兒配方奶粉|奶瓶|奶瓶刷|嬰兒香皂|嬰兒洗髮精|嬰兒副食品|圍兜|安撫奶嘴",
        },
        { // ペット用品
            "ja": "ドッグフード|キャットフード|犬用おやつ|猫用おやつ|猫砂|ペットシーツ|犬用シャンプー|猫用おもちゃ|首輪|リード",
            "en": "DOG FOOD|CAT FOOD|DOG TREATS|CAT TREATS|CAT LITTER|PUPPY PADS|DOG SHAMPOO|CAT TOY|PET COLLAR|DOG LEASH",
            "fr": "CROQUETTES POUR CHIEN|CROQUETTES POUR CHAT|FRIANDISES POUR CHIEN|FRIANDISES POUR CHAT|LITIÈRE POUR CHAT|TAPIS ÉDUCATEUR|SHAMPOING POUR CHIEN|JOUET POUR CHAT|COLLIER POUR ANIMAL|LAISSE POUR CHIEN",
            "ko": "강아지사료|고양이사료|강아지간식|고양이간식|고양이모래|배변패드|강아지샴푸|고양이장난감|반려동물목줄|강아지리드줄",
            "zh-CN": "狗粮|猫粮|狗零食|猫零食|猫砂|宠物尿垫|狗用香波|猫玩具|宠物项圈|狗牵引绳",
            "zh-TW": "狗飼料|貓飼料|狗零食|貓零食|貓砂|寵物尿布墊|狗用洗毛精|貓玩具|寵物項圈|狗牽繩",
        },
        { // 文具・雑貨
            "ja": "ボールペン|シャープペンシル|消しゴム|ノート|付箋|はさみ|スティックのり|セロハンテープ|封筒|クリアファイル",
            "en": "BALLPOINT PEN|MECHANICAL PENCIL|ERASER|NOTEBOOK|STICKY NOTES|SCISSORS|GLUE STICK|CLEAR TAPE|ENVELOPES|DOCUMENT FOLDER",
            "fr": "STYLO-BILLE|PORTE-MINE|GOMME|CAHIER|NOTES ADHÉSIVES|CISEAUX|BÂTON DE COLLE|RUBAN ADHÉSIF|ENVELOPPES|CHEMISE PORTE-DOCUMENTS",
            "ko": "볼펜|샤프펜슬|지우개|공책|점착메모지|가위|고체풀|투명테이프|봉투|클리어파일",
            "zh-CN": "圆珠笔|自动铅笔|橡皮擦|笔记本|便利贴|剪刀|固体胶|透明胶带|信封|文件夹",
            "zh-TW": "原子筆|自動鉛筆|橡皮擦|筆記本|便利貼|剪刀|口紅膠|透明膠帶|信封|資料夾",
        },
        { // 家電・電池
            "ja": "アルカリ乾電池|充電池|ボタン電池|延長コード|電源タップ|充電ケーブル|充電器|LED電球|イヤホン|携帯扇風機",
            "en": "ALKALINE BATTERIES|RECHARGEABLE BATTERIES|COIN CELL BATTERY|EXTENSION CORD|POWER STRIP|CHARGING CABLE|USB CHARGER|LED BULB|EARPHONES|PORTABLE FAN",
            "fr": "PILES ALCALINES|PILES RECHARGEABLES|PILE BOUTON|RALLONGE ÉLECTRIQUE|MULTIPRISE|CÂBLE DE CHARGE|CHARGEUR USB|AMPOULE LED|ÉCOUTEURS|VENTILATEUR PORTABLE",
            "ko": "알카라인건전지|충전지|버튼전지|연장코드|멀티탭|충전케이블|USB충전기|LED전구|이어폰|휴대용선풍기",
            "zh-CN": "碱性电池|充电电池|纽扣电池|延长线|插线板|充电线|USB充电器|LED灯泡|耳机|便携风扇",
            "zh-TW": "鹼性電池|充電電池|鈕扣電池|電源延長線|電源排插|充電線|充電纜線|USB充電器|LED燈泡|耳機|便攜風扇",
        },
        { // その他
            "ja": "折りたたみ傘|携帯用カイロ|防災用ホイッスル|レジャーシート|保冷バッグ|ギフトバッグ|植木鉢|園芸用手袋|荷造りひも|収納ボックス",
            "en": "FOLDING UMBRELLA|HAND WARMERS|EMERGENCY WHISTLE|PICNIC MAT|COOLER BAG|GIFT BAG|PLANT POT|GARDENING GLOVES|PACKING TWINE|STORAGE BOX",
            "fr": "PARAPLUIE PLIANT|CHAUFFERETTES|SIFFLET DE SECOURS|TAPIS DE PIQUE-NIQUE|SAC ISOTHERME|SAC CADEAU|POT DE FLEURS|GANTS DE JARDINAGE|FICELLE D’EMBALLAGE|BOÎTE DE RANGEMENT",
            "ko": "접이식우산|휴대용핫팩|비상호루라기|피크닉매트|보냉가방|선물가방|화분|원예용장갑|포장끈|수납상자",
            "zh-CN": "折叠伞|暖手贴|应急哨|野餐垫|保冷袋|礼品袋|花盆|园艺手套|打包绳|收纳盒",
            "zh-TW": "摺疊傘|暖暖包|緊急哨|野餐墊|保冷袋|禮品袋|花盆|園藝手套|打包繩|收納盒",
        },
    ];
    const receiptProductNames = Object.fromEntries(
        Object.keys(defaultProductNames[0]).map(language => [language, defaultProductNames
            .flatMap(category => category[language].split("|"))
            .map(name => ({name, key: normalize(name)}))])
    );
    const confusedLetters = {
        ja: ["旨音"],
        en: ["0o", "1i", "1l", "5s"],
        fr: ["0o", "1i", "1l", "5s"],
        ko: ["유큐", "과괴"],
        "zh-CN": ["薯署", "苔台", "汁什", "果杲"],
        "zh-TW": ["芋宇", "蘋萍", "汁什", "果杲"]
    };
    const sizeAtEnd = /\s*(\d+(?:[.,]\d+)?\s*(?:ml|cl|kg|cm|mm|g|l|oz|毫升|公克|克|個|个|팩|개))$/i;

    function nameDistance(source, target, language) {
        const confusion = confusedLetters[language] || [];
        let previous = Array.from({length: target.length + 1}, (_, index) => index * 10);
        for (let i = 1; i <= source.length; i++) {
            const current = [i * 10];
            for (let j = 1; j <= target.length; j++) {
                const a = source[i - 1], b = target[j - 1];
                const sameBase = a.normalize("NFD")[0] === b.normalize("NFD")[0];
                const similar = sameBase || confusion.some(pair => pair === a + b || pair === b + a);
                current.push(Math.min(previous[j] + 10, current[j - 1] + 10,
                    previous[j - 1] + (a === b ? 0 : similar ? 2 : 10)));
            }
            previous = current;
        }
        return previous[target.length];
    }

    function productNameSuggestions(source, language, items = []) {
        if (!Object.hasOwn(receiptProductNames, language) || !source || source.length > 160) return [];
        const original = source.normalize("NFKC");
        const size = original.match(sizeAtEnd);
        const title = size ? original.slice(0, size.index) : original;
        // Isolated digits may be a model number or an incomplete capacity.
        if (/(?<![a-z0-9])\d+(?![a-z0-9])/i.test(title)) return [];
        const query = normalize(title);
        if (query.length < 3) return [];
        const entries = receiptProductNames[language];
        if (entries.some(entry => entry.key === query) || items.some(item =>
            item.active !== false && [normalize(item.name), normalize(item.name + " " + (item.volume ?? "") + (item.unit ?? ""))]
                .some(known => known === query || known === normalize(source)))) return [];
        const limit = Math.min(15, query.length * 2 + 2);
        const ranked = entries.filter(entry => Math.abs(entry.key.length - query.length) * 10 <= limit)
            .map(entry => ({...entry, distance: nameDistance(query, entry.key, language)}))
            .filter(entry => entry.distance <= limit)
            .sort((a, b) => a.distance - b.distance);
        return ranked.filter(entry => entry.distance <= ranked[0].distance + 2)
            .map(entry => entry.name + (size ? " " + size[1] : ""));
    }

    function rememberedCandidates(items, printed, storeId) {
        const alias = normalize(printed);
        if (!storeId || !alias) return [];
        return items.filter(item => item.active !== false && Array.isArray(item.receiptAliases) &&
            item.receiptAliases.some(match => match?.storeId === storeId && match?.label === alias));
    }

    function candidates(items, query, printed, storeId) {
        const search = normalize(query), alias = normalize(printed);
        return items.filter(item => item.active !== false).map(item => {
            const nameScore = score(search, normalize(item.name));
            const remembered = query === printed && alias && Array.isArray(item.receiptAliases) &&
                item.receiptAliases.some(match => match?.storeId === storeId && match?.label === alias);
            return {item, rank: nameScore + (remembered ? 100 : 0)};
        }).filter(row => row.rank > 0).sort((a, b) =>
            b.rank - a.rank || Number(b.item.storeId === storeId && !!storeId) - Number(a.item.storeId === storeId && !!storeId)
        ).slice(0, 8).map(row => row.item);
    }

    function substringDistance(name, text) {
        let previous = Array(text.length + 1).fill(0);
        for (let i = 1; i <= name.length; i++) {
            const current = [i];
            for (let j = 1; j <= text.length; j++) {
                current.push(Math.min(previous[j] + 1, current[j - 1] + 1,
                    previous[j - 1] + Number(name[i - 1] !== text[j - 1])));
            }
            previous = current;
        }
        return Math.min(...previous);
    }

    function pairs(text) {
        return new Set(Array.from({length: Math.max(0, text.length - 1)}, (_, index) =>
            text.slice(index, index + 2)));
    }

    function suggestedProduct(printed, items) {
        const query = normalize(printed);
        if (query.length > 160 || !/[ぁ-ゖァ-ヶ一-龯]/.test(query)) return null;
        const observedPairs = pairs(query);
        const ranked = items.filter(item => item.active !== false)
            .map(item => ({item, name: normalize(item.name)}))
            .filter(row => row.name.length >= 5 && row.name.length <= 160)
            .map(({item, name}) => {
                const matching = [...pairs(name)].filter(pair => observedPairs.has(pair)).length;
                return {item, name, matching};
            })
            .filter(row => row.matching >= 2)
            .map(({item, name, matching}) => ({
                item, matching, distance: substringDistance(name, query), length: name.length
            }))
            .sort((a, b) => a.distance - b.distance || b.matching - a.matching);
        const [best, rival] = ranked;
        if (!best || best.distance > 2 || best.distance / best.length > .25 || best.matching < 3) return null;
        if (rival && (rival.distance === best.distance ||
            (rival.distance - best.distance === 1 && best.matching - rival.matching < 2))) return null;
        return best.item;
    }

    function barcode(value) {
        const digits = String(value ?? "").normalize("NFKC").replace(/[ -]/g, "");
        if (!/^\d{8}$|^\d{12,14}$/.test(digits)) return "";
        const sum = [...digits.slice(0, -1)].reverse().reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 1 : 3), 0);
        return (10 - sum % 10) % 10 === Number(digits.at(-1)) ? digits.padStart(14, "0") : "";
    }

    return {normalize, foodSuggestions: productNameSuggestions, productNameSuggestions, rememberedCandidates, amountReviewTargets, amountAtReviewTarget, receiptCurrencyAllows, storeOptions, parse, candidates, suggestedProduct, barcode, codeForCorroboration, corroborateCode};
})();
