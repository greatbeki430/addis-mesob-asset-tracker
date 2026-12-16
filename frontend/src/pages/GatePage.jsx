// ============================================================
// FILE:   frontend/src/pages/GatePage.jsx
// STATUS: UPDATED - existing file, replace its whole content with this
// ============================================================
import { useI18n } from "../i18n/LanguageContext.jsx";
import PageHeader from "../components/ui/PageHeader.jsx";
import GateDesk from "../components/gate/GateDesk.jsx";

export default function GatePage() {
  const { t } = useI18n();

  return (
    <>
      <PageHeader title={t("gate.title")} subtitle={t("gate.subtitle")} />
      <GateDesk />
    </>
  );
}
