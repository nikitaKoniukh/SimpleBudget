// Dev-only sample data: open http://localhost:5173/?demo to see screens without signing in.
// Tree-shaken from production builds (DEMO is false there).
import type { MonthData } from "../lib/budget";
import type { Household, Loan, PotBalance, RecurringBill } from "./types";

export const DEMO = import.meta.env.DEV && new URLSearchParams(location.search).has("demo");

export const demoHousehold: Household = {
  id: "demo",
  name: "Семья Конюх",
  memberIds: ["u1", "u2"],
  inviteCode: "K7Q29M",
  currency: "ILS",
  createdBy: "u1",
  memberProfiles: { u1: { name: "Никита", role: "owner" }, u2: { name: "Анна", role: "editor" } },
};

const cat = (id: string, ru: string, en: string, color: number, type: "spend" | "monthly" | "savings", sortOrder: number) =>
  ({ id, nameRu: ru, nameEn: en, colorValue: color, iconKey: "category", type, sortOrder });
const sub = (id: string, categoryId: string, ru: string, en: string, targetAmount?: number) =>
  ({ id, categoryId, nameRu: ru, nameEn: en, sortOrder: 0, archived: false, includeInTotal: true, targetAmount });
const ex = (s: string, amount: number) => ({ id: `${s}-${amount}`, subcategoryId: s, amount, date: "2026-12-05" });

export const demoMonth: MonthData = {
  categories: [
    cat("home", "Дом и счета", "Home & bills", 0xffa5d6a7, "monthly", 0),
    cat("food", "Продукты", "Groceries", 0xff81c784, "spend", 1),
    cat("cafe", "Кафе и рестораны", "Eating out", 0xffffb74d, "spend", 2),
    cat("car", "Машина и бензин", "Car & fuel", 0xff4db6ac, "spend", 3),
    cat("kids", "Дети · кружки", "Kids", 0xffce93d8, "spend", 4),
    cat("save", "Копилки", "Savings", 0xffffcc80, "savings", 5),
  ],
  subcategories: [
    sub("rent", "home", "Аренда", "Rent"), sub("groc", "food", "Продукты", "Groceries"),
    sub("cafe1", "cafe", "Кафе", "Cafe"), sub("fuel", "car", "Бензин", "Fuel"),
    sub("club", "kids", "Кружки", "Clubs"),
    sub("trip", "save", "Отпуск 2027", "Holiday 2027", 30000), sub("cushion", "save", "Подушка", "Safety net", 40000),
  ],
  plans: [
    { subcategoryId: "rent", planned: 9060 }, { subcategoryId: "groc", planned: 4000 },
    { subcategoryId: "cafe1", planned: 800 }, { subcategoryId: "fuel", planned: 1200 }, { subcategoryId: "club", planned: 1500 },
  ],
  expenses: [ex("rent", 8090), ex("groc", 3180), ex("cafe1", 940), ex("fuel", 610), ex("club", 1360)],
  deposits: [ex("trip", 1500), ex("cushion", 2400)],
  income: [{ id: "i1", sourceId: "s1", amount: 12800 }, { id: "i2", sourceId: "s2", amount: 11700 }],
  loanPayments: [{ id: "lp", loanId: "car", amount: 1250, date: "2026-12-10" }],
  leftoverFromPrior: 0,
};

export const demoBalances: PotBalance[] = [
  { subcategoryId: "trip", openingBalance: 16900, deposited: 1500, withdrawn: 0, balance: 18400 },
  { subcategoryId: "cushion", openingBalance: 26100, deposited: 2400, withdrawn: 0, balance: 28500 },
];

export const demoBills: RecurringBill[] = [
  { id: "b1", name: "Электричество", amount: 480, dayOfMonth: 14 },
  { id: "b2", name: "Арнона", amount: 720, dayOfMonth: 20 },
  { id: "b3", name: "Интернет", amount: 99, dayOfMonth: 2 },
];

export const demoLoans: Loan[] = [
  { id: "car", name: "Кредит на машину", type: "installment", originalAmount: 75000, remainingBalance: 42300,
    monthlyPayment: 1250, totalInstallments: 60, paidInstallments: 23, dueDayOfMonth: 10, status: "active", sortOrder: 0 },
];
