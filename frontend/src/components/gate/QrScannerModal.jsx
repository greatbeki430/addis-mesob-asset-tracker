// ============================================================
// FILE:   frontend/src/components/gate/QrScannerModal.jsx
// STATUS: NEW file - create it at this path
// ============================================================
import { useEffect, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { CameraOff, ImageUp, RefreshCw } from "lucide-react";

import { useI18n } from "../../i18n/LanguageContext.jsx";
import Modal from "../ui/Modal.jsx";

const READER_ID = "mesob-qr-reader";

// QR codes + the 1-D / 2-D barcodes that are common on laptop and tablet labels
const FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.DATA_MATRIX,
];

// Start / stop calls run one after another, so React's double effect in development
// (or a quick close + re-open) can never leave two cameras fighting over the same element.
let queue = Promise.resolve();
const enqueue = (job) => {
  queue = queue.then(job, job);
  return queue;
};

const stopScanner = async (scanner) => {
  if (!scanner) return;
  try {
    if (scanner.isScanning) await scanner.stop();
  } catch {
    /* already stopped */
  }
  try {
    scanner.clear();
  } catch {
    /* element already removed */
  }
};

// Turn the many different camera errors into one of three messages
const errorKind = (err) => {
  const text = `${err?.name || ""} ${err?.message || ""} ${String(err)}`;
  if (/NotAllowed|Permission|denied/i.test(text)) return "denied";
  if (
    /NotFound|DevicesNotFound|no camera|Requested device not found/i.test(text)
  )
    return "noCamera";
  return "failed";
};

export default function QrScannerModal({ onResult, onClose }) {
  const { t } = useI18n();
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("starting"); // starting | scanning | error
  const [error, setError] = useState("");
  const [photoError, setPhotoError] = useState("");
  const handled = useRef(false);
  const fileRef = useRef(null);

  // Keep the latest callback without restarting the camera when the parent re-renders
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const deliver = (text) => {
    if (handled.current) return;
    handled.current = true;
    navigator.vibrate?.(80);
    onResultRef.current(String(text));
  };

  useEffect(() => {
    let cancelled = false;
    let scanner = null;
    handled.current = false;
    setStatus("starting");
    setError("");

    if (!window.isSecureContext) {
      setError("insecure");
      setStatus("error");
      return undefined;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("noCamera");
      setStatus("error");
      return undefined;
    }

    enqueue(async () => {
      if (cancelled) return;
      scanner = new Html5Qrcode(READER_ID, {
        formatsToSupport: FORMATS,
        useBarCodeDetectorIfSupported: true,
        verbose: false,
      });
      try {
        await scanner.start(
          { facingMode: "environment" }, // the back camera
          {
            fps: 10,
            aspectRatio: 1,
            // wide, short box so long 1-D barcodes fit as well as square QR codes
            qrbox: (w, h) => ({
              width: Math.floor(w * 0.85),
              height: Math.floor(h * 0.7),
            }),
          },
          (text) => deliver(text),
          () => {
            /* "no code in this frame" - ignore */
          },
        );
        if (cancelled) await stopScanner(scanner);
        else setStatus("scanning");
      } catch (err) {
        if (!cancelled) {
          setError(errorKind(err));
          setStatus("error");
        }
      }
    });

    return () => {
      cancelled = true;
      enqueue(() => stopScanner(scanner));
    };
  }, [attempt]);

  // Fallback when the live camera is not available: read the code from a photo instead
  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoError("");
    const reader = new Html5Qrcode(READER_ID, {
      formatsToSupport: FORMATS,
      useBarCodeDetectorIfSupported: true,
      verbose: false,
    });
    try {
      deliver(await reader.scanFile(file, false));
    } catch {
      setPhotoError(t("scan.photoFailed"));
    } finally {
      try {
        reader.clear();
      } catch {
        /* nothing to clear */
      }
    }
  };

  const errorText = {
    denied: t("scan.denied"),
    noCamera: t("scan.noCamera"),
    insecure: t("scan.insecure"),
    failed: t("scan.failed"),
  }[error];

  return (
    <Modal open title={t("scan.title")} onClose={onClose} size="md">
      <div className="scanner">
        {/* The camera element must always exist; it is only hidden while showing an error */}
        <div
          id={READER_ID}
          className={`scanner__view ${status === "error" ? "scanner__view--hidden" : ""}`}
        />

        {status !== "error" && (
          <div className="scanner__status" role="status">
            <span className="scanner__pulse" aria-hidden="true" />
            {status === "starting" ? t("scan.starting") : t("scan.hint")}
          </div>
        )}

        {status === "error" && (
          <div className="scanner__error" role="alert">
            <CameraOff size={40} />
            <p>{errorText}</p>
            {photoError && (
              <div className="alert alert-danger">{photoError}</div>
            )}
            <div className="scanner__actions">
              {error !== "insecure" && error !== "noCamera" && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setAttempt((n) => n + 1)}
                >
                  <RefreshCw size={16} /> {t("common.tryAgain")}
                </button>
              )}
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => fileRef.current?.click()}
              >
                <ImageUp size={16} /> {t("scan.fromPhoto")}
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={onPhoto}
            />
          </div>
        )}
      </div>
    </Modal>
  );
}
