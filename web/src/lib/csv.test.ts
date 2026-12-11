import { describe, expect, it } from "vitest";
import { transactionsCsv } from "./csv";

describe("csv", () => {
  it("signs amounts, escapes quotes and starts with a BOM", () => {
    const csv = transactionsCsv(
      [{ id: "1", type: "expense", amount: 31240, date: new Date(2026, 11, 11), monthId: "2026-12", envelopeId: "g1", memberId: "u", note: 'Шуферсаль "Деал"', tags: ["шабат"], pending: false }],
      new Map([["g1", "Продукты"]]), () => "Еда", () => "Анна", (t) => t,
    );
    expect(csv.startsWith("﻿Date,")).toBe(true);
    expect(csv).toContain('2026-12-11,expense,-312.40,Еда,Продукты,Анна,"Шуферсаль ""Деал""",#шабат');
  });
});
