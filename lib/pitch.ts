import type { Lang } from "./i18n";

/** Landing copy. Québec French is the voice of the product; other languages translate it. */
export const pitch: Record<Lang, {
  kicker: string;
  title: string;
  sub: string;
  compare: string;
  examples: string;
  loaded: string;
  emptyPreview: string;
}> = {
  fr: {
    kicker: "Couvreurs, plombiers, électriciens, rénovateurs",
    title: "Une soumission nette. Une facture TPS/TVQ correcte.",
    sub: "Votre licence RBQ, la TPS à 5 % et la TVQ à 9,975 % sur le PDF que votre client reçoit. Vous le faites du camion, sans créer de compte. Vos prix et vos clients restent dans ce navigateur.",
    compare: "Plannit et Jobber coûtent souvent de 49 $ à 199 $ par mois : ils vendent l'horaire, le dispatch et la CRM. Si vous voulez une soumission qui a l'air d'un contrat et une facture conforme, Pro est à 19 $/mois ou 190 $/an. Vous annulez quand vous voulez.",
    examples: "Voir un exemple réel",
    loaded: "Exemple chargé. Remplacez l'entreprise, le RBQ et le client avant d'envoyer.",
    emptyPreview: "Ajoutez une ligne, ou chargez un exemple pour voir le total avec la TPS et la TVQ.",
  },
  en: {
    kicker: "Roofers, plumbers, electricians, renovators",
    title: "A clean quote. GST and QST done right.",
    sub: "Your RBQ licence, 5% GST and 9.975% QST on the PDF your client actually sees. No account. Your prices and clients stay in this browser.",
    compare: "Plannit and Jobber often run $49 to $199 a month because they sell scheduling, dispatch and a CRM. If what you need is a quote that looks like a contract and a proper invoice, Pro is $19/month or $190/year. Cancel anytime.",
    examples: "Load a realistic example",
    loaded: "Example loaded. Replace the business, the RBQ number and the client before you send it.",
    emptyPreview: "Add a line, or load an example to see the total with GST and QST.",
  },
  zh: {
    kicker: "屋顶、水管、电工、装修",
    title: "干净的报价单。GST 和 QST 算对。",
    sub: "PDF 上印有 RBQ 执照、5% GST 和 9.975% QST。无需账户。价格和客户只保存在此浏览器中。",
    compare: "Plannit 和 Jobber 通常每月 49 至 199 加元，因为它们还卖排程、调度和 CRM。如果您要的是像样的报价单和合规发票，Pro 为每月 19 加元或每年 190 加元。可随时取消。",
    examples: "查看真实示例",
    loaded: "示例已载入。发送前请替换企业、RBQ 号码和客户。",
    emptyPreview: "添加一行，或载入示例以查看含税总计。",
  },
  ar: {
    kicker: "أسقف، سباكة، كهرباء، ترميم",
    title: "عرض سعر واضح. GST وQST محسوبان بشكل صحيح.",
    sub: "رخصة RBQ وGST 5% وQST 9.975% على ملف PDF الذي يراه عميلك. بدون حساب. أسعارك وعملاؤك يبقون في هذا المتصفح.",
    compare: "Plannit وJobber غالبًا بين 49 و199 دولارًا شهريًا لأنهما يبيعان الجدولة والتوزيع وإدارة العملاء. إذا كنت تريد عرض سعر يبدو كعقد وفاتورة مطابقة، فـ Pro بـ 19 دولارًا شهريًا أو 190 دولارًا سنويًا. يمكنك الإلغاء في أي وقت.",
    examples: "عرض مثال واقعي",
    loaded: "تم تحميل المثال. استبدل المؤسسة ورقم RBQ والعميل قبل الإرسال.",
    emptyPreview: "أضف بندًا، أو حمّل مثالًا لرؤية الإجمالي مع الضرائب.",
  },
};
