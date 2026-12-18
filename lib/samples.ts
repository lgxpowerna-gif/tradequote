import type { Lang } from "./i18n";

/** One-click realistic documents so a new visitor sees a finished Québec quote, not an empty form. */
export type SampleId = "roofing" | "plumbing" | "electrical";
type L = Record<Lang, string>;
const t = (fr: string, en: string, zh: string, ar: string): L => ({ fr, en, zh, ar });

export type Sample = {
  id: SampleId;
  label: L;
  depositPct: number;
  jobSite: L;
  client: { name: string; address: string; city: string; email: string; phone: string };
  notes: L;
  items: { description: L; quantity: number; unitPrice: number }[];
  /** Applied only to empty Québec business fields. A filled profile is never replaced. */
  company: { name: string; address: string; city: string; email: string; phone: string; bn: string; gst: string; qst: string; rbq: string; interac: string };
};

const COMPANY = {
  name: "Toitures Nordique inc.",
  address: "120, boul. Industriel",
  city: "Saint-Jérôme (Québec)  J7Y 4B7",
  email: "soumissions@toitures-nordique.example",
  phone: "450 555-0142",
  bn: "1145678901",
  gst: "123456789 RT0001",
  qst: "1234567890 TQ0001",
  rbq: "5678-1234-01",
  interac: "paiements@toitures-nordique.example",
};

export const SAMPLES: Sample[] = [
  {
    id: "roofing",
    label: t("Toiture", "Roofing", "屋顶", "أسقف"),
    depositPct: 30,
    company: COMPANY,
    client: { name: "Résidence Tremblay", address: "245, rue des Érables", city: "Laval (Québec)  H7N 2K4", email: "client@example.com", phone: "450 555-0198" },
    jobSite: t("245, rue des Érables, Laval — bungalow, env. 18 carrés", "245 rue des Érables, Laval — bungalow, about 18 squares", "245 rue des Érables, Laval", "245 rue des Érables, Laval"),
    notes: t(
      "Soumission valide 30 jours. Acompte de 30 % à l'acceptation, solde à la fin des travaux, par virement Interac. Début selon la météo et l'accès au toit. Le contreplaqué pourri découvert à l'arrachage est facturé en extra, après votre accord. Garantie du fabricant sur les bardeaux. Main-d'œuvre garantie 5 ans.",
      "Quote valid for 30 days. 30% deposit on acceptance, balance when the work is done, by Interac e-Transfer. Start date depends on weather and roof access. Rotted decking found at tear-off is billed as an extra, after your approval.",
      "报价 30 天内有效。接受时支付 30% 定金，完工后以 Interac 支付余款。开工取决于天气和屋顶通道。拆除时发现的腐烂屋面板需经您同意后另行计费。",
      "عرض السعر صالح لمدة 30 يومًا. دفعة مقدمة 30% عند القبول، والباقي عند انتهاء العمل عبر Interac. بدء العمل حسب الطقس والوصول إلى السقف."
    ),
    items: [
      { description: t("Arrachage et disposition de l'ancien bardeau d'asphalte (par carré)", "Tear-off and disposal of existing asphalt shingles (per square)", "拆除并清运旧沥青瓦（每平方）", "إزالة والتخلص من الألواح الإسفلتية القديمة (لكل مربع)"), quantity: 18, unitPrice: 85 },
      { description: t("Membrane autocollante glace et eau — avant-toits, noues et pénétrations (par rouleau)", "Ice and water shield — eaves, valleys and penetrations (per roll)", "防冰防水卷材 — 檐口、天沟和穿透处（每卷）", "غشاء الجليد والماء — الأفاريز والأودية (لكل لفة)"), quantity: 4, unitPrice: 89 },
      { description: t("Sous-couche synthétique (par rouleau)", "Synthetic underlayment (per roll)", "合成防水垫层（每卷）", "طبقة سفلية اصطناعية (لكل لفة)"), quantity: 3, unitPrice: 72 },
      { description: t("Bardeaux d'asphalte architecturaux, pose comprise (par carré de 100 pi²)", "Architectural asphalt shingles, installation included (per 100 sq. ft.)", "建筑级沥青瓦，含安装（每 100 平方英尺）", "ألواح أسفلتية معمارية، التركيب مشمول (لكل 100 قدم مربعة)"), quantity: 18, unitPrice: 165 },
      { description: t("Bardeaux de faîte et d'arête (par paquet)", "Ridge and hip cap shingles (per bundle)", "屋脊和斜脊瓦（每捆）", "ألواح التلّة والحواف (لكل حزمة)"), quantity: 4, unitPrice: 58 },
      { description: t("Solins, larmiers et collet de cheminée", "Flashing, drip edge and chimney collar", "泛水板、滴水边和烟囱围板", "ألواح الحماية وحافة التقطير وطوق المدخنة"), quantity: 1, unitPrice: 425 },
      { description: t("Évents de toit et ventilation (par unité)", "Roof vents (each)", "屋顶通风口（每个）", "فتحات تهوية السقف (لكل وحدة)"), quantity: 3, unitPrice: 49 },
      { description: t("Conteneur et disposition des débris", "Dumpster and debris disposal", "垃圾箱和废料清运", "حاوية والتخلص من المخلفات"), quantity: 1, unitPrice: 495 },
      { description: t("Main-d'œuvre — équipe de pose (par heure)", "Labour — installation crew (per hour)", "人工 — 安装班组（每小时）", "اليد العاملة — فريق التركيب (لكل ساعة)"), quantity: 36, unitPrice: 68 },
    ],
  },
  {
    id: "plumbing",
    label: t("Plomberie", "Plumbing", "水管", "سباكة"),
    depositPct: 0,
    company: { ...COMPANY, name: "Plomberie des Laurentides inc." },
    client: { name: "Martin Gagnon", address: "88, rue Saint-Georges", city: "Saint-Jérôme (Québec)  J7Z 5B2", email: "client@example.com", phone: "450 555-0174" },
    jobSite: t("88, rue Saint-Georges, Saint-Jérôme — sous-sol", "88 rue Saint-Georges, Saint-Jérôme — basement", "88 rue Saint-Georges, Saint-Jérôme", "88 rue Saint-Georges, Saint-Jérôme"),
    notes: t(
      "Soumission valide 30 jours. Paiement à la fin des travaux, par virement Interac. Le chauffe-eau existant est retiré et disposé. Les correctifs de plomberie cachés derrière les murs, s'il y en a, sont soumis avant d'être faits.",
      "Quote valid for 30 days. Payment when the work is done, by Interac e-Transfer. The existing water heater is removed and disposed of. Hidden plumbing behind walls, if any, is quoted before it is done.",
      "报价 30 天内有效。完工后以 Interac 付款。现有热水器拆除并清运。墙内隐藏的水管问题会先报价再施工。",
      "عرض السعر صالح لمدة 30 يومًا. الدفع عند انتهاء العمل عبر Interac. يُزال سخّان الماء الحالي. أي سباكة مخفية خلف الجدران تُسعَّر قبل تنفيذها."
    ),
    items: [
      { description: t("Appel de service et diagnostic", "Service call and diagnostic", "上门服务和诊断", "زيارة خدمة وتشخيص"), quantity: 1, unitPrice: 129 },
      { description: t("Chauffe-eau électrique 60 gal, haute efficacité, fourni et posé", "60 gal high-efficiency electric water heater, supplied and installed", "60 加仑高效电热水器，供货并安装", "سخان ماء كهربائي 60 غالون عالي الكفاءة، توريد وتركيب"), quantity: 1, unitPrice: 1145 },
      { description: t("Groupe de sécurité, valves d'arrêt et raccords", "Relief valve, shutoff valves and fittings", "安全阀、截止阀和接头", "صمام الأمان وصمامات الإغلاق والوصلات"), quantity: 1, unitPrice: 186 },
      { description: t("Main-d'œuvre — plombier compagnon (par heure)", "Labour — journeyperson plumber (per hour)", "人工 — 水管技工（每小时）", "اليد العاملة — سباك (لكل ساعة)"), quantity: 4, unitPrice: 98 },
      { description: t("Retrait et disposition de l'ancien appareil", "Removal and disposal of the old unit", "拆除并清运旧设备", "إزالة والتخلص من الجهاز القديم"), quantity: 1, unitPrice: 85 },
    ],
  },
  {
    id: "electrical",
    label: t("Électricité", "Electrical", "电工", "كهرباء"),
    depositPct: 40,
    company: { ...COMPANY, name: "Électricité Rive-Nord inc." },
    client: { name: "Sophie Lavoie", address: "16, avenue du Parc", city: "Blainville (Québec)  J7C 3K8", email: "client@example.com", phone: "450 555-0160" },
    jobSite: t("16, avenue du Parc, Blainville — panneau principal", "16 avenue du Parc, Blainville — main panel", "16 avenue du Parc, Blainville", "16 avenue du Parc, Blainville"),
    notes: t(
      "Soumission valide 30 jours. Acompte de 40 % à l'acceptation pour commander le panneau, solde après l'inspection. Permis municipal inclus. Les correctifs hors panneau (câblage dans les murs, prises ajoutées) ne sont pas compris.",
      "Quote valid for 30 days. 40% deposit on acceptance to order the panel, balance after inspection. Municipal permit included. Work beyond the panel (in-wall wiring, added receptacles) is not included.",
      "报价 30 天内有效。接受时支付 40% 定金以订购配电盘，检验后付余款。含市政许可。配电盘以外的工程不含在内。",
      "عرض السعر صالح لمدة 30 يومًا. دفعة مقدمة 40% عند القبول لطلب اللوحة، والباقي بعد الفحص. التصريح البلدي مشمول. الأعمال خارج اللوحة غير مشمولة."
    ),
    items: [
      { description: t("Remplacement du panneau électrique 200 A, fourni et posé", "200 A electrical panel replacement, supplied and installed", "更换 200 安配电盘，供货并安装", "استبدال لوحة كهربائية 200 أمبير، توريد وتركيب"), quantity: 1, unitPrice: 2480 },
      { description: t("Disjoncteurs, câble et conduits", "Breakers, cable and conduit", "断路器、电缆和线管", "قواطع وكابل وأنابيب"), quantity: 1, unitPrice: 640 },
      { description: t("Main-d'œuvre — maître électricien (par heure)", "Labour — master electrician (per hour)", "人工 — 电工师傅（每小时）", "اليد العاملة — كهربائي معلم (لكل ساعة)"), quantity: 14, unitPrice: 105 },
      { description: t("Mise à la terre et correctifs pour conformité", "Grounding and code corrections", "接地和合规整改", "التأريض وتصحيحات المطابقة"), quantity: 1, unitPrice: 275 },
      { description: t("Demande de permis et présence à l'inspection", "Permit application and inspection attendance", "许可申请和检验到场", "طلب التصريح والحضور للفحص"), quantity: 1, unitPrice: 195 },
    ],
  },
];

export const sampleById = (id: string) => SAMPLES.find((s) => s.id === id);
