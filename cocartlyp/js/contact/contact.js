"use strict";

const CocartlyContact = (() => {
    const dialog = document.getElementById("cocartlyContactDialog");
    const form = document.getElementById("cocartlyContactForm");
    const message = document.getElementById("cocartlyContactStatus");
    const sendButton = document.getElementById("cocartlyContactSend");
    const content = document.getElementById("cocartlyContactMessage");
    let statusKey = "";

    function setStatus(key) {
        statusKey = key;
        message.textContent = key ? t(key) : "";
    }

    function refreshLanguage() {
        const text = document.querySelectorAll("[data-contact-key]");
        for (const element of text) element.textContent = t(element.dataset.contactKey);
        setStatus(statusKey);
    }

    for (const button of document.querySelectorAll("[data-open-cocartly-contact]")) {
        button.addEventListener("click", () => {
            refreshLanguage();
            dialog.showModal();
        });
    }

    document.getElementById("cocartlyContactClose").addEventListener("click", () => dialog.close());
    content.addEventListener("input", () => {
        content.setCustomValidity("");
        if (!sendButton.disabled && statusKey) setStatus("");
    });

    form.addEventListener("submit", event => {
        event.preventDefault();
        if (sendButton.disabled || !form.reportValidity()) return;
        const body = content.value.trim();
        if (!body) {
            content.setCustomValidity(t("contact.empty"));
            content.reportValidity();
            return;
        }

        form.reset();
        setStatus("shared.previewOnly");
    });

    return { refreshLanguage };
})();
