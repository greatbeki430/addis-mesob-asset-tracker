// ============================================================
// FILE:   frontend/src/components/gate/GateDesk.jsx
// STATUS: NEW file - create it at this path
// ============================================================
import { useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Info,
  ScanLine,
  Search,
  ShieldX,
} from "lucide-react";

import api, { getErrorMessage } from "../../api/client.js";
import { useI18n } from "../../i18n/LanguageContext.jsx";
import { hoursSince } from "../../utils/format.js";
import Badge from "../ui/Badge.jsx";
import EmployeePicker from "../ui/EmployeePicker.jsx";
import { AssetCard, EmployeeCard } from "./Cards.jsx";
import QrScanButton from "./QrScanButton.jsx";

/**
 * The whole gate job on ONE screen:
 *   1. scan (or type) the asset
 *   2. the system knows if it is inside (-> check-out) or outside (-> return)
 *   3. press the one big button
 * The employee is never typed: the asset's owner is used automatically.
 */
export default function GateDesk() {
  const { t, tType, fmt } = useI18n();
  const serialRef = useRef(null);

  const [serial, setSerial] = useState("");
  const [result, setResult] = useState(null); // { asset, openLog, ownerItemsOut }
  const [error, setError] = useState("");
  const [notRegistered, setNotRegistered] = useState(false);
  const [busy, setBusy] = useState(false);

  // Only used when the asset has no (active) owner, or somebody else takes it
  const [manual, setManual] = useState(false);
  const [picked, setPicked] = useState(null);
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState(null); // { kind: "out" | "in", log }

  const clearResult = () => {
    setResult(null);
    setError("");
    setNotRegistered(false);
    setManual(false);
    setPicked(null);
    setNote("");
    setShowNote(false);
  };

  const resetAll = () => {
    setSerial("");
    clearResult();
    setTimeout(() => serialRef.current?.focus(), 50);
  };

  // `scanned` is the raw text of a QR code / barcode; without it the typed serial is used
  const lookup = async (scanned) => {
    const fromScan = typeof scanned === "string";
    const code = (fromScan ? scanned : serial).trim();
    if (!code) return;
    setBusy(true);
    clearResult();
    setReceipt(null);
    try {
      const res = await api.get(
        `/assets/lookup/${encodeURIComponent(code.slice(0, 500))}`,
      );
      setSerial(res.data.asset.serialNumber);
      setResult({
        asset: res.data.asset,
        openLog: res.data.openLog,
        ownerItemsOut: res.data.ownerItemsOut || 0,
      });
      // Select the text (so the next scan replaces it) - but never steal focus from another field
      setTimeout(() => {
        if (document.activeElement === serialRef.current)
          serialRef.current.select();
      }, 50);
    } catch (err) {
      if (fromScan) setSerial(code.slice(0, 60));
      setError(getErrorMessage(err));
      setNotRegistered(err.response?.status === 404);
      navigator.vibrate?.([200, 100, 200]);
    } finally {
      setBusy(false);
    }
  };

  // ----- what to show, decided from the asset itself -----
  const asset = result?.asset || null;
  const openLog = result?.openLog || null;
  const mode = !asset
    ? null
    : asset.status === "checked_out"
      ? "return"
      : !asset.isActive
        ? "denied"
        : "out";

  const owner = asset?.assignedTo || null;
  const ownerActive = Boolean(owner && owner.isActive);
  const manualMode = mode === "out" && (manual || !ownerActive);
  const person = mode !== "out" ? null : manualMode ? picked : owner;
  // Somebody other than the owner takes an assigned asset -> a note is mandatory
  const noteRequired = Boolean(
    manualMode && owner && picked && picked._id !== owner._id,
  );
  const canSubmitOut =
    mode === "out" && person && (!noteRequired || note.trim().length > 0);

  const submitOut = async () => {
    setSubmitting(true);
    try {
      const res = await api.post("/gate/check-out", {
        assetId: asset._id,
        note,
        // For the assigned owner nothing else is sent - the server uses the asset's owner
        ...(manualMode && picked ? { employeeId: picked._id } : {}),
      });
      toast.success(t("checkout.toast"));
      setReceipt({ kind: "out", log: res.data });
      resetAll();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const submitReturn = async () => {
    setSubmitting(true);
    try {
      const res = await api.post("/gate/check-in", {
        assetId: asset._id,
        note,
      });
      toast.success(t("return.toast"));
      setReceipt({ kind: "in", log: res.data });
      resetAll();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const noteField = (required) => (
    <div className="field">
      <label htmlFor="gd-note">
        {required
          ? `${t("checkout.noteRequired")} *`
          : t("common.noteOptional")}
      </label>
      <input
        id="gd-note"
        className="input"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={
          required
            ? t("checkout.noteRequiredPlaceholder")
            : t("checkout.notePlaceholder")
        }
        maxLength={300}
        required={required}
      />
    </div>
  );

  const receiptNames = receipt && {
    serial: receipt.log.assetSnapshot.serialNumber,
    name: receipt.log.employeeSnapshot.fullName,
  };
  const receiptType = receipt && tType(receipt.log.assetSnapshot.type);

  return (
    <div className="gate-desk">
      <section className="card gate-desk__card">
        {/* 1. scan or type */}
        <div className="input-action">
          <div className="input-icon">
            <ScanLine size={18} />
            <input
              ref={serialRef}
              className="input input--lg"
              placeholder={t("gate.serialPlaceholder")}
              aria-label={t("gate.serialPlaceholder")}
              value={serial}
              onChange={(e) => {
                setSerial(e.target.value);
                // Typing a different code invalidates the asset that is on screen
                if (result || error) clearResult();
              }}
              onKeyDown={(e) =>
                e.key === "Enter" && (e.preventDefault(), lookup())
              }
              autoFocus
              autoCapitalize="characters"
              autoComplete="off"
            />
          </div>
          <div className="input-action__btns">
            <QrScanButton primary onScan={lookup} disabled={busy} />
            <button
              className="btn btn-outline btn-lg"
              onClick={() => lookup()}
              disabled={busy || !serial.trim()}
            >
              <Search size={18} /> {busy ? "…" : t("common.find")}
            </button>
          </div>
        </div>
        {!asset && !error && (
          <p className="gate-desk__hint">{t("gate.scanHint")}</p>
        )}

        {/* not registered */}
        {error &&
          (notRegistered ? (
            <div className="denied-card" role="alert">
              <ShieldX size={34} />
              <div>
                <h4>{t("checkout.deniedTitle")}</h4>
                <p>{error}</p>
                <p>{t("checkout.deniedAdvice")}</p>
              </div>
            </div>
          ) : (
            <div className="alert alert-danger">{error}</div>
          ))}

        {/* 2. the system decides: out, return or denied */}
        {asset && <AssetCard asset={asset} />}

        {mode === "denied" && (
          <div className="denied-card" role="alert">
            <ShieldX size={34} />
            <div>
              <h4>{t("checkout.deniedTitle")}</h4>
              <p>{t("checkout.assetDeactivated")}</p>
              <p>{t("checkout.deniedAdvice")}</p>
            </div>
          </div>
        )}

        {/* ---------- inside the office -> check-out ---------- */}
        {mode === "out" && (
          <>
            <div className="gate-status gate-status--in">
              <ArrowUpRight size={20} /> {t("gate.statusIn")}
            </div>

            {!manualMode && owner && (
              <>
                <EmployeeCard
                  employee={owner}
                  extra={
                    <>
                      <div className="info-card__note">
                        <Badge tone="info">{t("checkout.ownerBadge")}</Badge>
                      </div>
                      {result.ownerItemsOut > 0 && (
                        <div className="info-card__note">
                          {t("checkout.holding", {
                            count: result.ownerItemsOut,
                          })}
                        </div>
                      )}
                    </>
                  }
                />
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setManual(true)}
                >
                  {t("checkout.someoneElse")}
                </button>
              </>
            )}

            {manualMode && (
              <>
                <div className="alert alert-info">
                  <Info size={18} />
                  <div>
                    {!owner
                      ? t("checkout.noOwner")
                      : !ownerActive
                        ? t("checkout.ownerInactive", { name: owner.fullName })
                        : t("checkout.notOwnerInfo", { name: owner.fullName })}
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="gd-person">{t("gate.whoTakes")}</label>
                  <EmployeePicker
                    inputId="gd-person"
                    value={picked}
                    onChange={setPicked}
                    placeholder={t("gate.pickPlaceholder")}
                    autoFocus
                  />
                </div>
                {ownerActive && (
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setManual(false);
                      setPicked(null);
                    }}
                  >
                    {t("checkout.useOwner")}
                  </button>
                )}
              </>
            )}

            {noteRequired || showNote ? (
              noteField(noteRequired)
            ) : (
              <button
                type="button"
                className="link-btn"
                onClick={() => setShowNote(true)}
              >
                {t("gate.addNote")}
              </button>
            )}

            <button
              className="btn btn-primary btn-xl btn-block"
              onClick={submitOut}
              disabled={!canSubmitOut || submitting}
            >
              <ArrowUpRight size={22} />{" "}
              {submitting ? t("common.recording") : t("checkout.confirm")}
            </button>
          </>
        )}

        {/* ---------- outside -> return ---------- */}
        {mode === "return" && (
          <>
            <div className="gate-status gate-status--out">
              <ArrowDownLeft size={20} /> {t("gate.statusOut")}
            </div>

            {openLog && (
              <>
                <EmployeeCard snapshot={openLog.employeeSnapshot} />
                <div className="detail-list">
                  <div>
                    <span>{t("return.takenOut")}</span>
                    <b>{fmt.fullDateTime(openLog.checkOutAt)}</b>
                  </div>
                  <div>
                    <span>{t("return.timeOutside")}</span>
                    <b>
                      <Clock size={14} />{" "}
                      {fmt.hours(hoursSince(openLog.checkOutAt))}
                    </b>
                  </div>
                  {openLog.checkOutNote && (
                    <div>
                      <span>{t("common.note")}</span>
                      <b>{openLog.checkOutNote}</b>
                    </div>
                  )}
                </div>
              </>
            )}

            {showNote ? (
              <div className="field">
                <label htmlFor="gd-note">{t("return.conditionNote")}</label>
                <input
                  id="gd-note"
                  className="input"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t("return.notePlaceholder")}
                  maxLength={300}
                />
              </div>
            ) : (
              <button
                type="button"
                className="link-btn"
                onClick={() => setShowNote(true)}
              >
                {t("gate.addNote")}
              </button>
            )}

            <button
              className="btn btn-success btn-xl btn-block"
              onClick={submitReturn}
              disabled={submitting}
            >
              <ArrowDownLeft size={22} />{" "}
              {submitting ? t("common.recording") : t("return.confirm")}
            </button>
          </>
        )}
      </section>

      {/* what just happened */}
      {receipt && (
        <section
          className={`card receipt ${receipt.kind === "out" ? "receipt--out" : "receipt--in"}`}
        >
          <CheckCircle2 size={22} />
          <div>
            <strong>
              {receipt.kind === "out"
                ? t("checkout.receiptTitle", receiptNames)
                : t("return.receiptTitle", receiptNames)}
            </strong>
            <span>
              {receipt.kind === "out"
                ? t("checkout.receiptText", {
                    type: receiptType,
                    time: fmt.dateTime(receipt.log.checkOutAt),
                  })
                : t("return.receiptText", {
                    type: receiptType,
                    time: fmt.dateTime(receipt.log.checkInAt),
                  })}
            </span>
          </div>
        </section>
      )}
    </div>
  );
}
