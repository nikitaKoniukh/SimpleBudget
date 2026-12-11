import type {
  AppUser, BudgetMonth, Category, Entry, Household, IncomeEntry, Loan, LoanPayment,
  MemberRole, MonthPlan, PotBalance, RecurringBill, Subcategory,
} from "./types";

type Raw = Record<string, unknown>;

const num = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const optNum = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const optStr = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function parseUser(id: string, m: Raw): AppUser {
  const ids = strList(m.householdIds);
  let active = optStr(m.activeHouseholdId);
  if (!active || !ids.includes(active)) active = ids[0];
  return {
    id,
    email: str(m.email),
    displayName: optStr(m.displayName),
    householdIds: ids,
    activeHouseholdId: active,
    localeCode: str(m.localeCode, "ru"),
  };
}

export function parseHousehold(id: string, m: Raw): Household {
  const profiles: Household["memberProfiles"] = {};
  const raw = m.memberProfiles;
  if (raw && typeof raw === "object") {
    for (const [uid, v] of Object.entries(raw as Raw)) {
      const p = (v ?? {}) as Raw;
      profiles[uid] = { name: str(p.name), role: str(p.role, "editor") as MemberRole };
    }
  }
  return {
    id,
    name: str(m.name, "Household"),
    memberIds: strList(m.memberIds),
    inviteCode: str(m.inviteCode),
    currency: str(m.currency, "ILS"),
    createdBy: optStr(m.createdBy),
    memberProfiles: profiles,
  };
}

export const parseCategory = (id: string, m: Raw): Category => ({
  id,
  nameEn: str(m.nameEn),
  nameRu: str(m.nameRu),
  colorValue: num(m.colorValue, 0xffbdbdbd),
  iconKey: str(m.iconKey) || "category",
  type: (["spend", "monthly", "savings"].includes(str(m.type)) ? str(m.type) : "spend") as Category["type"],
  sortOrder: num(m.sortOrder),
  targetAmount: optNum(m.targetAmount),
});

export const parseSubcategory = (id: string, m: Raw): Subcategory => ({
  id,
  categoryId: str(m.categoryId),
  nameEn: str(m.nameEn),
  nameRu: str(m.nameRu),
  sortOrder: num(m.sortOrder),
  archived: m.archived === true,
  targetAmount: optNum(m.targetAmount),
  targetDate: optStr(m.targetDate),
  includeInTotal: m.includeInTotal !== false,
});

export const parseMonth = (id: string, m: Raw): BudgetMonth => ({
  id,
  status: str(m.status, "active"),
  incomeTotal: num(m.incomeTotal),
  spentTotal: num(m.spentTotal),
  plannedTotal: num(m.plannedTotal),
  depositTotal: num(m.depositTotal),
  leftoverFromPrior: num(m.leftoverFromPrior),
  cashLeft: num(m.cashLeft),
  savingsThroughMonth: num(m.savingsThroughMonth),
  debtPaidTotal: num(m.debtPaidTotal),
});

export const parsePlan = (id: string, m: Raw): MonthPlan => ({
  subcategoryId: id,
  planned: num(m.planned),
  nameEn: optStr(m.nameEn),
  nameRu: optStr(m.nameRu),
});

export const parseEntry = (id: string, m: Raw): Entry => ({
  id,
  subcategoryId: str(m.subcategoryId),
  amount: num(m.amount),
  date: str(m.date),
  note: optStr(m.note),
  createdBy: optStr(m.createdBy),
  createdByName: optStr(m.createdByName),
});

export const parseIncome = (id: string, m: Raw): IncomeEntry => ({
  id,
  sourceId: str(m.sourceId),
  amount: num(m.amount),
  note: optStr(m.note),
  createdAt: optStr(m.createdAt),
  createdBy: optStr(m.createdBy),
  createdByName: optStr(m.createdByName),
});

export function parsePotBalance(id: string, m: Raw): PotBalance {
  const openingBalance = num(m.openingBalance);
  const deposited = num(m.deposited);
  const withdrawn = num(m.withdrawn);
  return {
    subcategoryId: id,
    openingBalance,
    deposited,
    withdrawn,
    balance: optNum(m.balance) ?? openingBalance + deposited - withdrawn,
  };
}

export const parseBill = (id: string, m: Raw): RecurringBill => ({
  id,
  name: str(m.name),
  amount: num(m.amount),
  dayOfMonth: num(m.dayOfMonth, 1),
  subcategoryId: optStr(m.subcategoryId),
});

export const parseLoan = (id: string, m: Raw): Loan => ({
  id,
  name: str(m.name),
  type: str(m.type) === "installment" ? "installment" : "balance",
  originalAmount: num(m.originalAmount),
  remainingBalance: num(m.remainingBalance),
  monthlyPayment: optNum(m.monthlyPayment),
  totalInstallments: optNum(m.totalInstallments),
  paidInstallments: optNum(m.paidInstallments),
  dueDayOfMonth: optNum(m.dueDayOfMonth),
  status: (["active", "paidOff", "archived"].includes(str(m.status)) ? str(m.status) : "active") as Loan["status"],
  sortOrder: num(m.sortOrder),
});

export const parseLoanPayment = (id: string, m: Raw): LoanPayment => ({
  id,
  loanId: str(m.loanId),
  amount: num(m.amount),
  date: str(m.date),
});
