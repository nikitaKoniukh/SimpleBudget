import { useMemo } from "react";
import { useCollection, useDocument } from "./hooks";
import {
  parseBill, parseCategory, parseEntry, parseIncome, parseLoan, parseLoanPayment,
  parseMonth, parsePlan, parsePotBalance, parseSubcategory,
} from "./parse";
import type { MonthData } from "../lib/budget";
import { DEMO, demoBalances, demoBills, demoLoans, demoMonth } from "./demo";

/** Everything the month screens read, live, from the v1 layout. */
export function useMonth(hid: string | null, monthId: string) {
  // DEMO is a load-time constant, so hook order never changes between renders.
  if (DEMO) return { loading: false, error: undefined, exists: true, data: demoMonth, bills: demoBills, loans: demoLoans, potBalances: demoBalances };
  return useLiveMonth(hid, monthId);
}

function useLiveMonth(hid: string | null, monthId: string) {
  const h = hid ? `households/${hid}` : null;
  const m = h ? `${h}/months/${monthId}` : null;

  const month = useDocument(m, parseMonth);
  const exists = month.data !== null;
  const sub = (name: string) => (m && exists ? `${m}/${name}` : null);

  const categories = useCollection(h && `${h}/categories`, parseCategory);
  const subcategories = useCollection(h && `${h}/subcategories`, parseSubcategory);
  const bills = useCollection(h && `${h}/recurringBills`, parseBill);
  const loans = useCollection(h && `${h}/loans`, parseLoan);
  const plans = useCollection(sub("plans"), parsePlan);
  const expenses = useCollection(sub("expenses"), parseEntry);
  const deposits = useCollection(sub("deposits"), parseEntry);
  const income = useCollection(sub("incomeEntries"), parseIncome);
  const potBalances = useCollection(sub("potBalances"), parsePotBalance);
  const loanPayments = useCollection(sub("loanPayments"), parseLoanPayment);

  const all = [month, categories, subcategories, bills, loans, plans, expenses, deposits, income, potBalances, loanPayments];
  const loading = all.some((x) => x.loading);
  const error = all.find((x) => x.error)?.error;

  const data: MonthData = useMemo(
    () => ({
      categories: categories.data,
      subcategories: subcategories.data,
      plans: plans.data,
      expenses: expenses.data,
      deposits: deposits.data,
      income: income.data,
      loanPayments: loanPayments.data,
      leftoverFromPrior: month.data?.leftoverFromPrior ?? 0,
    }),
    [categories.data, subcategories.data, plans.data, expenses.data, deposits.data, income.data, loanPayments.data, month.data],
  );

  return { loading, error, exists, data, bills: bills.data, loans: loans.data, potBalances: potBalances.data };
}
