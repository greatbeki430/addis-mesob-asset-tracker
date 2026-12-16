// ============================================================
// FILE:   frontend/src/components/gate/QrScanButton.jsx
// STATUS: UPDATED - existing file, replace its whole content with this
// ============================================================
import { lazy, Suspense, useState } from "react";
import { ScanQrCode } from "lucide-react";

import { useI18n } from "../../i18n/LanguageContext.jsx";

// The scanner library (~350 KB) is only downloaded the first time someone taps "Scan"
const QrScannerModal = lazy(() => import("./QrScannerModal.jsx"));

/**
 * "Scan" button. Opens the camera; calls onScan(text) with whatever the QR code / barcode contains.
 */
export default function QrScanButton({
  onScan,
  disabled = false,
  primary = false,
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className={`btn ${primary ? "btn-primary" : "btn-outline"} btn-lg`}
        onClick={() => setOpen(true)}
        disabled={disabled}
      >
        <ScanQrCode size={18} /> {t("scan.button")}
      </button>
      {open && (
        <Suspense fallback={null}>
          <QrScannerModal
            onClose={() => setOpen(false)}
            onResult={(text) => {
              setOpen(false);
              onScan(text);
            }}
          />
        </Suspense>
      )}
    </>
  );
}
