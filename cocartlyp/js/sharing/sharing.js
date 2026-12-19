"use strict";

const CocartlySharing = (() => {
    const currencies = { JP: "JPY", US: "USD", CA: "CAD", AU: "AUD", KR: "KRW", CN: "CNY", TW: "TWD" };

    function consume(id) {
        const checkbox = document.getElementById(id);
        if (!checkbox) return false;
        const selected = checkbox.checked;
        checkbox.checked = false;
        return Boolean(COCARTLY_SHARING_PREVIEW && selected);
    }

    function offerPurchase(available) {
        const checkbox = document.getElementById("chkSharePurchasePrice");
        checkbox.checked = false;
        checkbox.closest("[data-contribution-enabled]").hidden = !COCARTLY_SHARING_PREVIEW || !available;
    }

    function normalizeCode(value) {
        const code = String(value ?? "").trim();
        if (!/^(\d{8}|\d{12,14})$/.test(code)) return "";
        const total = Array.from(code).reverse().reduce((sum, digit, index) =>
            sum + Number(digit) * (index % 2 ? 3 : 1), 0);
        return total % 10 === 0 ? code : "";
    }

    function productReport(product) {
        return {
            kind: "product",
            code: normalizeCode(product.janCode || product.jan),
            name: product.name,
            category: categories.find(category => category.id === product.categoryId)?.name || "",
            size: product.volume ? [product.volume, product.unit].filter(Boolean).join(" ") : ""
        };
    }

    function purchaseReport(history) {
        const product = findProduct(history.productId);
        const store = findStore(history.storeId);
        if (!product || !store) return null;
        return {
            kind: "price",
            code: normalizeCode(product.janCode || product.jan),
            country: store.country || "JP",
            region: (store.region || "").trim(),
            city: (store.city || "").trim(),
            store: (store.name || "").trim(),
            date: purchaseDateInputValue(history.purchasedAt),
            price: history.price,
            currency: history.currency,
            quantity: history.quantity
        };
    }

    function reportValid(report) {
        if (!report?.code) return false;
        if (report.kind === "product") return Boolean(report.name && report.category);
        return Boolean(report.date && (report.region || report.city) && report.store &&
            currencies[report.country] === report.currency && Number.isFinite(report.price) &&
            Number.isInteger(report.quantity) && report.quantity > 0);
    }

    function renderReport({report, recordId, editing}) {
        const row = document.createElement("div");
        row.className = "contribution-row";
        const isPrice = report.kind === "price";
        const description = document.createElement("p");
        description.textContent = t(isPrice ? "contribution.priceFields" : "contribution.productFields");
        row.append(description);

        const fields = isPrice
            ? [
                ["code", report.code], ["country", report.country], ["region", report.region],
                ["city", report.city], ["storeName", report.store], ["date", report.date],
                ["price", report.quantity > 1 && report.price !== Number(report.price.toFixed(["JPY","KRW"].includes(report.currency) ? 0 : 2))
                    ? purchaseAmounts.labels()[4] + " ≈ " + report.price.toFixed(2) + " " + report.currency
                    : formatCurrencyPrice(report.price, report.currency)], ["quantity", report.quantity]
            ]
            : [
                ["code", report.code], ["name", report.name],
                ["category", report.category], ["size", report.size]
            ];
        const list = document.createElement("ul");
        for (const [key, value] of fields) {
            if (value === "") continue;
            const item = document.createElement("li");
            item.textContent = t("contribution." + key) + "： " + value;
            list.append(item);
        }
        row.append(list);

        const send = document.createElement("button");
        send.type = "button";
        send.textContent = t("contribution.send");
        const status = document.createElement("p");
        status.setAttribute("role", "status");

        let discount;
        if (isPrice) {
            const label = document.createElement("label");
            label.textContent = t("contribution.discount");
            discount = document.createElement("select");
            for (const type of ["", "none", "store", "personal", "unknown"]) {
                const option = document.createElement("option");
                option.value = type;
                option.textContent = t("contribution." + (type || "choose"));
                discount.append(option);
            }
            label.append(discount);
            row.append(label);
            send.disabled = true;
            discount.addEventListener("change", () => { send.disabled = !discount.value; });
        }

        send.addEventListener("click", () => {
            send.disabled = true;
            if (discount) discount.disabled = true;
            status.textContent = t("shared.previewOnly");
        });
        const verification = document.createElement("p");
        verification.className = "share-guidance";
        verification.textContent = t(isPrice ? "contribution.verifyPrice" : "contribution.verifyProduct");
        row.append(verification);
        if (editing) {
            const note = document.createElement("p");
            note.className = "share-guidance";
            note.textContent = t("contribution.editNote");
            row.append(note);
        }
        row.append(send, status);
        return row;
    }

    function refreshLanguage() {
        const elements = document.querySelectorAll(
            '[data-contribution-enabled] [data-i18n], #contributionDialog [data-i18n]'
        );
        for (const element of elements) element.textContent = t(element.dataset.i18n);
    }

    function review(reports) {
        if (!COCARTLY_SHARING_PREVIEW || !reports.length) return;
        refreshLanguage();
        const dialog = document.getElementById("contributionDialog");
        if (dialog.open) return;
        const list = document.getElementById("contributionReports");
        const valid = reports.filter(entry => entry.recordId && reportValid(entry.report));
        list.replaceChildren(...valid.map(renderReport));
        document.getElementById("contributionSkipped").hidden = valid.length === reports.length;
        dialog.showModal();
    }

    if (COCARTLY_SHARING_PREVIEW) {
        for (const element of document.querySelectorAll("[data-contribution-enabled]")) {
            element.hidden = false;
        }
    }

    return {
        consume,
        offerPurchase,
        refreshLanguage,
        reviewProduct(product, editing = false) {
            review([{report: productReport(product), recordId: product.id, editing}]);
        },
        reviewPurchases(histories, editing = false) {
            review(histories.map(history => ({
                report: purchaseReport(history), recordId: history.id, editing
            })));
        }
    };
})();
