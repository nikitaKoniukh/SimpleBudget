// Mirrors the v1 Firestore documents written by the Flutter app (lib/models/models.dart).
// Read-only in the web app until the v2 migration.

export type MemberRole = "owner" | "editor" | "viewer";

export interface AppUser {
  id: string;
  email: string;
  displayName?: string;
  householdIds: string[];
  activeHouseholdId?: string;
  localeCode: string;
}

export interface Household {
  id: string;
  name: string;
  memberIds: string[];
  inviteCode: string;
  currency: string;
  createdBy?: string;
  memberProfiles: Record<string, { name: string; role: MemberRole }>;
}

export type CategoryType = "spend" | "monthly" | "savings";

export interface Category {
  id: string;
  nameEn: string;
  nameRu: string;
  colorValue: number;
  iconKey: string;
  type: CategoryType;
  sortOrder: number;
  targetAmount?: number;
}

export interface Subcategory {
  id: string;
  categoryId: string;
  nameEn: string;
  nameRu: string;
  sortOrder: number;
  archived: boolean;
  targetAmount?: number;
  targetDate?: string;
  includeInTotal: boolean;
}

export interface BudgetMonth {
  id: string; // yyyy-MM
  status: string;
  incomeTotal: number;
  spentTotal: number;
  plannedTotal: number;
  depositTotal: number;
  leftoverFromPrior: number;
  cashLeft: number;
  savingsThroughMonth: number;
  debtPaidTotal: number;
}

export interface MonthPlan {
  subcategoryId: string;
  planned: number;
  nameEn?: string;
  nameRu?: string;
}

/** Expense, deposit and income entry share this shape (income uses sourceId). */
export interface Entry {
  id: string;
  subcategoryId: string;
  amount: number;
  date: string;
  note?: string;
  createdBy?: string;
  createdByName?: string;
}

export interface IncomeEntry {
  id: string;
  sourceId: string;
  amount: number;
  note?: string;
  createdAt?: string;
  createdBy?: string;
  createdByName?: string;
}

export interface PotBalance {
  subcategoryId: string;
  openingBalance: number;
  deposited: number;
  withdrawn: number;
  balance: number;
}

export interface RecurringBill {
  id: string;
  name: string;
  amount: number;
  dayOfMonth: number;
  subcategoryId?: string;
}

export interface Loan {
  id: string;
  name: string;
  type: "installment" | "balance";
  originalAmount: number;
  remainingBalance: number;
  monthlyPayment?: number;
  totalInstallments?: number;
  paidInstallments?: number;
  dueDayOfMonth?: number;
  status: "active" | "paidOff" | "archived";
  sortOrder: number;
}

export interface LoanPayment {
  id: string;
  loanId: string;
  amount: number;
  date: string;
}
