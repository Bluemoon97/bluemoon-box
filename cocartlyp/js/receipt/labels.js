"use strict";

const cocartlyReceiptLabels = {
    ja: ["レシート読取", "写真を撮る・選ぶ", "レシートの言語", "読取結果", "商品候補を表示", "購入先", "購入日", "商品名", "数量", "税込単価", "登録済み商品", "新しく登録", "バーコードで確認", "バーコードの画像を選択", "バーコード番号", "確認して保存", "この明細を保存", "読み取り中…", "読み取れませんでした。写真を変えるか、明細を入力してください。", "確認する明細がありません。", "購入先・日付と、選択した明細の商品・数量・税込単価を確認してください。", "購入履歴に保存しました。", "保存できませんでした。", "同じバーコードの商品が複数あります。商品を選んでください。", "このバーコードの登録済み商品はありません。", "レシート画像は端末内で処理します。数量と税込単価を確認してください。", "商品候補を検索", "この表記を次回の候補に使う", "購入先を選択", "商品を選択", "明細を追加", "レシートと購入先の通貨を確認してください。対応外の通貨はレシートから保存できません。", "要確認の明細金額（参考）", "商品名の候補"],
    en: ["Scan Receipt", "Take or choose photo", "Receipt language", "Recognized text", "Show item suggestions", "Store", "Purchase date", "Product name", "Quantity", "Unit price incl. tax", "Registered product", "Register new", "Check barcode", "Choose barcode image", "Barcode number", "Save reviewed items", "Save this item", "Reading…", "Could not read it. Try another photo or enter the items.", "There are no items to review.", "Check the store, date, product, quantity and tax-included unit price of selected items.", "Saved to purchase history.", "Could not save.", "Multiple products use this barcode. Choose the product.", "No registered product uses this barcode.", "Receipt images are processed on this device. Check quantities and tax-included unit prices.", "Search registered products", "Suggest this match next time", "Choose a store", "Choose a product", "Add item", "Check the receipt and store currencies. Receipts in unsupported currencies cannot be saved.", "Printed line amount to verify", "Suggested product"],
    ko: ["영수증 스캔", "사진 찍기·선택", "영수증 언어", "인식 결과", "상품 후보 보기", "구매처", "구매일", "상품명", "수량", "세금 포함 단가", "등록된 상품", "새로 등록", "바코드 확인", "바코드 사진 선택", "바코드 번호", "확인한 항목 저장", "이 항목 저장", "읽는 중…", "읽을 수 없습니다. 다른 사진을 선택하거나 내역을 입력하세요.", "확인할 항목이 없습니다.", "구매처, 날짜와 선택한 상품의 이름, 수량, 세금 포함 단가를 확인하세요.", "구매 이력에 저장했습니다.", "저장하지 못했습니다.", "같은 바코드의 상품이 여러 개입니다. 상품을 선택하세요.", "이 바코드로 등록된 상품이 없습니다.", "영수증 사진은 이 기기에서 처리합니다. 수량과 세금 포함 단가를 확인하세요.", "등록 상품 검색", "다음에 이 상품을 후보로 제안", "구매처 선택", "상품 선택", "항목 추가", "영수증과 구매처의 통화를 확인하세요. 지원하지 않는 통화의 영수증은 저장할 수 없습니다.", "확인이 필요한 명세 금액", "상품명 후보"],
    "zh-CN": ["扫描小票", "拍摄或选择照片", "小票语言", "识别结果", "显示商品建议", "购买门店", "购买日期", "商品名称", "数量", "含税单价", "已登记商品", "新建商品", "核对条码", "选择条码图片", "条码号码", "保存已确认明细", "保存此明细", "正在识别…", "无法识别。请换一张照片或手动填写。", "没有可确认的明细。", "请核对门店、日期及所选商品、数量和含税单价。", "已保存到购买记录。", "保存失败。", "有多个商品使用此条码，请选择。", "没有使用此条码的已登记商品。", "小票照片在此设备上处理，请核对数量和含税单价。", "搜索已登记商品", "下次推荐此匹配", "选择门店", "选择商品", "添加明细", "请核对小票与门店的货币。不支持的货币无法通过小票保存。", "待核对的明细金额", "商品名称建议"],
    "zh-TW": ["掃描收據", "拍攝或選擇相片", "收據語言", "辨識結果", "顯示商品建議", "購買店家", "購買日期", "商品名稱", "數量", "含稅單價", "已登錄商品", "新增商品", "核對條碼", "選擇條碼圖片", "條碼號碼", "儲存已確認明細", "儲存此明細", "辨識中…", "無法辨識。請更換相片或手動填寫。", "沒有可確認的明細。", "請確認店家、日期及所選商品、數量和含稅單價。", "已儲存至購買紀錄。", "無法儲存。", "多個商品使用此條碼，請選擇商品。", "沒有使用此條碼的已登錄商品。", "收據相片會在此裝置上處理，請確認數量與含稅單價。", "搜尋已登錄商品", "下次建議此配對", "選擇店家", "選擇商品", "新增明細", "請核對收據與店家的貨幣。不支援的貨幣無法從收據儲存。", "待核對的明細金額", "商品名稱建議"],
    fr: ["Scanner un ticket", "Prendre ou choisir une photo", "Langue du ticket", "Texte reconnu", "Afficher les articles proposés", "Magasin", "Date d’achat", "Nom du produit", "Quantité", "Prix unitaire TTC", "Produit enregistré", "Créer un produit", "Vérifier le code-barres", "Choisir une image du code-barres", "Numéro du code-barres", "Enregistrer les lignes vérifiées", "Enregistrer cette ligne", "Lecture en cours…", "Lecture impossible. Essayez une autre photo ou saisissez les articles.", "Aucune ligne à vérifier.", "Vérifiez le magasin, la date, le produit, la quantité et le prix unitaire TTC des lignes choisies.", "Achats enregistrés.", "Enregistrement impossible.", "Plusieurs produits ont ce code-barres. Choisissez le bon produit.", "Aucun produit enregistré ne correspond à ce code-barres.", "L’image du ticket est traitée sur cet appareil. Vérifiez les quantités et les prix unitaires TTC.", "Rechercher un produit enregistré", "Proposer cette correspondance la prochaine fois", "Choisir un magasin", "Choisir un produit", "Ajouter une ligne", "Vérifiez les devises du ticket et du magasin. Les tickets en devise non prise en charge ne peuvent pas être enregistrés.", "Montant de la ligne à vérifier", "Produit suggéré"]
};

const cocartlyReceiptKeys = ["title", "photo", "language", "text", "parse", "store", "date", "name", "quantity", "unitPrice", "existing", "new", "barcode", "barcodeImage", "number", "save", "include", "reading", "readError", "empty", "invalid", "saved", "saveError", "ambiguous", "notFound", "guide", "search", "remember", "chooseStore", "chooseProduct", "add", "currencyMismatch", "reviewPrintedAmount", "suggestedProduct"];

const cocartlyReceiptScanLabels = {
  "ja": [
    "レシートは購入後なるべく早めに、丸印やメモを書き込む前に撮影すると読み取りやすくなります。",
    "写真を読み取っています…",
    "明細を絞って読み直しています…",
    "日本語OCRで確認しました",
    "標準OCRで確認しました",
    "日本語OCRの準備ができなかったため、標準OCRで確認しました。初回は通信の良い場所でお試しください。"
  ],
  "en": [
    "For a clearer scan, take the photo soon after purchase and before adding notes or circles.",
    "Reading the photo…",
    "Rechecking item lines…",
    "Read with Japanese OCR",
    "Read with standard OCR",
    "Japanese OCR was unavailable. Standard OCR was used. Try again on a good connection."
  ],
  "ko": [
    "구매 후 가능한 한 빨리, 메모하거나 동그라미를 치기 전에 촬영하면 더 잘 인식됩니다.",
    "사진을 읽는 중…",
    "상품 내역을 다시 확인하는 중…",
    "일본어 OCR로 읽었습니다",
    "표준 OCR로 읽었습니다",
    "일본어 OCR을 준비하지 못해 표준 OCR로 읽었습니다. 연결이 안정적인 곳에서 다시 시도해 주세요."
  ],
  "zh-CN": [
    "建议在购物后尽早拍照，并在圈画或写备注前拍摄，以便识别。",
    "正在识别照片…",
    "正在复查商品明细…",
    "已使用日语 OCR 识别",
    "已使用标准 OCR 识别",
    "日语 OCR 暂不可用，已改用标准 OCR。请在网络稳定时重试。"
  ],
  "zh-TW": [
    "建議購物後儘早拍照，並在圈畫或寫備註前拍攝，以便辨識。",
    "正在辨識相片…",
    "正在複查商品明細…",
    "已使用日文 OCR 辨識",
    "已使用標準 OCR 辨識",
    "日文 OCR 暫時無法使用，已改用標準 OCR。請在網路穩定時重試。"
  ],
  "fr": [
    "Pour une lecture plus nette, photographiez le ticket peu après l’achat, avant d’y écrire ou d’entourer des éléments.",
    "Lecture de la photo…",
    "Vérification des lignes d’achat…",
    "Lu avec l’OCR japonais",
    "Lu avec l’OCR standard",
    "L’OCR japonais était indisponible. L’OCR standard a été utilisé. Réessayez avec une connexion stable."
  ]
};
for (const [locale, labels] of Object.entries(cocartlyReceiptScanLabels)) cocartlyReceiptLabels[locale].push(...labels);
cocartlyReceiptKeys.push("captureGuide", "scanPhoto", "scanRetry", "scanJapanese", "scanStandard", "scanFallback");

const cocartlyReceiptPriceLabels = {
  "ja": [
    "単価",
    "税区分",
    "選択してください",
    "税込",
    "税抜",
    "税率（%）",
    "商品ごとの値引き",
    "なし",
    "金額OFF",
    "割合OFF",
    "この明細の値引額",
    "値引率（%）",
    "保存する税込単価",
    "単価・数量・税区分・税率・値引きを確認してください。",
    "値引きはこの明細分を入力してください。レシート全体の割引はここでは配分しません。"
  ],
  "en": [
    "Unit price",
    "Tax basis",
    "Select tax basis",
    "Tax included",
    "Tax excluded",
    "Tax rate (%)",
    "Item discount",
    "None",
    "Amount off",
    "Percent off",
    "Discount amount for this line",
    "Discount rate (%)",
    "Tax-inclusive unit price to save",
    "Check unit price, quantity, tax and discount.",
    "Enter the discount for this line. Receipt-wide discounts are not allocated here."
  ],
  "ko": [
    "단가",
    "세금 구분",
    "선택해 주세요",
    "세금 포함",
    "세금 별도",
    "세율 (%)",
    "상품별 할인",
    "없음",
    "금액 할인",
    "비율 할인",
    "이 항목의 할인 금액",
    "할인율 (%)",
    "저장할 세금 포함 단가",
    "단가, 수량, 세금 및 할인을 확인해 주세요.",
    "이 항목의 할인만 입력하세요. 영수증 전체 할인은 여기서 배분하지 않습니다."
  ],
  "zh-CN": [
    "单价",
    "税费类型",
    "请选择",
    "含税",
    "未税",
    "税率（%）",
    "商品折扣",
    "无",
    "金额优惠",
    "比例优惠",
    "本行优惠金额",
    "优惠比例（%）",
    "要保存的含税单价",
    "请核对单价、数量、税费和折扣。",
    "请输入本行的优惠。整张小票的优惠不会在此分摊。"
  ],
  "zh-TW": [
    "單價",
    "稅別",
    "請選擇",
    "含稅",
    "未稅",
    "稅率（%）",
    "商品折扣",
    "無",
    "金額折抵",
    "百分比折扣",
    "此明細的折抵金額",
    "折扣比例（%）",
    "要儲存的含稅單價",
    "請確認單價、數量、稅別及折扣。",
    "請輸入此明細的折扣。整張收據的折扣不會在此分攤。"
  ],
  "fr": [
    "Prix unitaire",
    "Type de prix",
    "Sélectionner",
    "TTC",
    "HT",
    "Taux de taxe (%)",
    "Remise sur l’article",
    "Aucune",
    "Montant déduit",
    "Pourcentage déduit",
    "Remise sur cette ligne",
    "Taux de remise (%)",
    "Prix unitaire TTC à enregistrer",
    "Vérifiez le prix, la quantité, la taxe et la remise.",
    "Saisissez la remise de cette ligne. La remise sur tout le ticket n’est pas répartie ici."
  ]
};
for (const [locale, labels] of Object.entries(cocartlyReceiptPriceLabels)) cocartlyReceiptLabels[locale].push(...labels);
cocartlyReceiptKeys.push("baseUnit", "taxBasis", "taxUnknown", "taxIncluded", "taxExcluded", "taxRate", "discount", "discountNone", "discountFixed", "discountPercent", "discountLine", "discountRate", "effectiveUnit", "priceInvalid", "lineDiscountGuide");

const cocartlyReceiptPhotoPickerLabels = {
    ja: ["ファイルを選択", "ファイル未選択"],
    en: ["Choose file", "No file selected"],
    ko: ["파일 선택", "선택한 파일 없음"],
    "zh-CN": ["选择文件", "未选择文件"],
    "zh-TW": ["選擇檔案", "未選擇檔案"],
    fr: ["Choisir un fichier", "Aucun fichier sélectionné"]
};
for (const [locale, labels] of Object.entries(cocartlyReceiptPhotoPickerLabels)) {
    cocartlyReceiptLabels[locale].push(...labels);
}
cocartlyReceiptKeys.push("chooseFile", "noFileSelected");
