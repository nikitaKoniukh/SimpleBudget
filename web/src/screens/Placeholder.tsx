import { useTranslation } from "react-i18next";

export function Placeholder({ titleKey }: { titleKey: string }) {
  const { t } = useTranslation();
  return (
    <div>
      <h1 className="font-display text-[26px] font-semibold tracking-tight">{t(titleKey)}</h1>
      <p className="panel mt-4 p-5 text-muted">{t("soon")}</p>
    </div>
  );
}
