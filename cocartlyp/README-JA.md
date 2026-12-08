# Premium 1.2.0（レシートあり）開発版差分
同梱の index.html、css/style.css、js/app.js、js/history.js、js/i18n.js、service-worker.js、js/receipt/app.js を対象の1.2.0の同じ相対パスに置き換えます。
js/contact/contact.js、js/sharing/sharing.js、js/sharing/sharing-config.js は新規追加です。
開発用フォルダ全体を置き換える必要はありません。OCRモデルと既存のクラウド接続設定はそのまま使います。
商品登録、手入力の購入確定、レシートの購入確定で確認します。レシートは共有にチェックした場合だけ、保存成功後に共有の確認画面が開きます。
問い合わせと共有はプレビュー用です。送信操作で外部へデータは送られません。
