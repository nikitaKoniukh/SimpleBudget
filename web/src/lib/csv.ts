import type { Tx } from "../v2/client";

const esc = (v: string) => (/[",\n;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** Excel-friendly CSV (UTF-8 BOM so Hebrew and Russian open correctly). */
export function transactionsCsv(
  txs: Tx[], names: Map<string, string>, groupOf: (envId?: string) => string, who: (uid: string) => string, typeLabel: (t: string) => string,
): string {
  const head = ["Date", "Type", "Amount", "Category", "Subcategory / Source", "Who", "Note", "Tags"];
  const rows = txs.map((x) => {
    const d = x.date;
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const signed = x.type === "income" || x.type === "adjustment" ? x.amount : -x.amount;
    return [date, typeLabel(x.type), (signed / 100).toFixed(2), groupOf(x.envelopeId),
      names.get(x.envelopeId ?? x.sourceId ?? x.debtId ?? "") ?? "", who(x.memberId), x.note ?? "", x.tags.map((t) => `#${t}`).join(" ")];
  });
  return "﻿" + [head, ...rows].map((r) => r.map((c) => esc(String(c))).join(",")).join("\r\n");
}

export function download(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
