// Dev-only v2 sample data (?demo). Not in production builds.
import type { Bill, Debt, Envelope, Group, IncomeSource, Period, Tx } from "./client";
import { monthIdOf } from "../lib/month";

const g = (id: string, name: string, color: string, kind: Group["kind"], order: number, icon = "category"): Group =>
  ({ id, name, color, icon, kind, order, archived: false });
const e = (id: string, groupId: string, name: string, order: number, extra: Partial<Envelope> = {}): Envelope =>
  ({ id, groupId, name, order, archived: false, includeInTotal: true, ...extra });

export const demoGroups: Group[] = [
  g("home", "Дом и счета", "#a5d6a7", "monthly", 0, "home"), g("food", "Еда", "#81c784", "spend", 1, "groceries"),
  g("cafe", "Кафе и рестораны", "#ffb74d", "spend", 2, "coffee"), g("car", "Машина и бензин", "#90caf9", "spend", 3, "directions_car"),
  g("kids", "Дети · кружки", "#ce93d8", "spend", 4, "child_care"), g("save", "Копилки", "#ffcc80", "savings", 5, "savings"),
];
export const demoEnvelopes: Envelope[] = [
  e("rent", "home", "Аренда", 0, { recurring: { day: 1, amount: 450000, since: "2026-01", lastPosted: monthIdOf(new Date()) } }),
  e("elec", "home", "Электричество", 1, { recurring: { day: Math.min(28, new Date().getDate() + 2), amount: 48000, since: "2026-01" } }), e("groc", "food", "Продукты", 0),
  e("cafe1", "cafe", "Кафе", 0), e("fuel", "car", "Бензин", 0), e("club", "kids", "Кружки", 0), e("water", "home", "Вода", 2), e("arnona", "home", "Арнона", 3),
  e("rest", "cafe", "Рестораны", 1), e("park", "car", "Стоянка", 1), e("school", "kids", "Школа", 1),
  e("trip", "save", "Отпуск 2027", 0, { target: 3000000, balance: 1840000 }),
  e("cushion", "save", "Подушка", 1, { target: 4000000, balance: 2850000 }),
];
export const demoSources: IncomeSource[] = [{ id: "sal", name: "Зарплата", order: 0, archived: false }];
export const demoBills: Bill[] = [
  { id: "b1", name: "Электричество", amount: 48000, dayOfMonth: 14, active: true },
  { id: "b2", name: "Арнона", amount: 72000, dayOfMonth: 20, active: true },
];
export const demoDebts: Debt[] = [{ id: "car", name: "Кредит на машину", kind: "installment", original: 7500000,
  monthlyPayment: 125000, totalInstallments: 60, dueDay: 10, status: "active", order: 0, remaining: 4230000, paidInstallments: 23 }];

const m = monthIdOf(new Date());
const d = (day: number, h = 12) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, day, h);
let i = 0;
const t = (type: Tx["type"], amount: number, day: number, extra: Partial<Tx> = {}): Tx =>
  ({ id: `t${i++}`, type, amount, date: d(day), monthId: m, memberId: "u1", tags: [], pending: false, ...extra });

export const demoTx: Tx[] = [
  t("income", 1280000, 1, { sourceId: "sal", memberId: "u1" }), t("income", 1170000, 2, { sourceId: "sal", memberId: "u2" }),
  t("expense", 680000, 1, { envelopeId: "rent", memberId: "shared" }),
  t("expense", 31240, 11, { envelopeId: "groc", memberId: "u2", note: "Шуферсаль #шабат", tags: ["шабат"] }),
  t("expense", 3800, 11, { envelopeId: "cafe1", note: "Арома" }),
  t("expense", 4850, 10, { envelopeId: "fuel", note: "Паз, Холон" }),
  t("expense", 28490, 4, { envelopeId: "groc", memberId: "u2", note: "Рами Леви #шабат", tags: ["шабат"] }),
  t("expense", 90200, 6, { envelopeId: "cafe1", memberId: "u2", note: "День рождения" }),
  t("expense", 135000, 3, { envelopeId: "club", memberId: "u2", note: "Плавание #дети", tags: ["дети"] }),
  t("expense", 220000, 8, { envelopeId: "groc", note: "Закупка на месяц" }),
  t("deposit", 150000, 5, { envelopeId: "trip" }), t("deposit", 240000, 5, { envelopeId: "cushion" }),
  t("loanPayment", 125000, 10, { debtId: "car" }),
];

export const demoPeriod: Period = {
  id: m, status: "active", leftoverFromPrior: 0,
  plan: { rent: { amount: 680000 }, elec: { amount: 48000 }, groc: { amount: 400000 }, cafe1: { amount: 80000 }, fuel: { amount: 120000 }, club: { amount: 150000 } },
};

// Previous months for statistics (summaries only).
import { shiftMonth } from "../lib/month";
const hist = (k: number, income: number, spent: number, saved: number, debtPaid: number): Period => ({
  id: shiftMonth(m, -k), status: "closed", leftoverFromPrior: 0, plan: demoPeriod.plan,
  summary: { income, spent, saved, debtPaid, planned: 1478000, remaining: income - spent - saved - debtPaid,
    byEnvelope: { groc: { spent: 410000, saved: 0 }, cafe1: { spent: 72000, saved: 0 }, rent: { spent: 680000, saved: 0 } },
    byMember: { u1: Math.round(spent * 0.46), u2: Math.round(spent * 0.54) } },
});
export const demoHistory: Period[] = [
  hist(1, 3187800, 1981755, 941200, 103600), hist(2, 3124900, 1851400, 941200, 103600),
  hist(3, 3549000, 1966000, 1149200, 103600), hist(4, 2943000, 1509100, 941200, 638600), hist(5, 2980000, 2150000, 600000, 103600),
  // Older years like the imported books: grows ~6%/yr, seasonal, no income before 2025.
  ...Array.from({ length: 12 * 7 }, (_, i) => {
    const k = i + 6, id = shiftMonth(m, -k), year = Number(id.slice(0, 4)), mon = Number(id.slice(5));
    const f = Math.pow(1.06, year - 2019) * (1 + 0.12 * Math.sin(mon / 1.9) + (mon === 8 ? 0.35 : 0));
    const env = { rent: 380000 * Math.pow(1.04, year - 2019), groc: 160000 * f, cafe1: 30000 * f * (year > 2021 ? 1.6 : 1), fuel: 55000 * f, club: year > 2020 ? 70000 * f : 0, elec: 45000 * f };
    const byEnvelope = Object.fromEntries(Object.entries(env).filter(([, v]) => v > 0).map(([k2, v]) => [k2, { spent: Math.round(v), saved: 0 }]));
    const spent = Object.values(byEnvelope).reduce((a2, v) => a2 + v.spent, 0);
    const income = year >= 2025 ? Math.round(spent * 1.35) : 0;
    return { id, status: "closed", leftoverFromPrior: 0, plan: {}, imported: year < 2025 ? "numbers" : undefined, incomeTracked: year < 2025 ? false : undefined,
      summary: { income, spent, saved: 0, debtPaid: year < 2023 ? 92500 : 0, planned: 0, remaining: income - spent, byEnvelope, byMember: {} } } as Period;
  }),
];
