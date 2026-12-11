/** v1 stores two names; Russian UI shows nameRu, others nameEn (v2 keeps a single name). */
export function localName(x: { nameEn: string; nameRu: string }, lang: string): string {
  return (lang === "ru" ? x.nameRu || x.nameEn : x.nameEn || x.nameRu) || "—";
}

export const MEMBER_COLORS = ["#3d7a5f", "#c98a6b", "#6f8fb3", "#9b7bb8"];

export function initials(name: string): string {
  return name.trim().charAt(0).toUpperCase() || "?";
}
