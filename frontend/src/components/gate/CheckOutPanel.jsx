// ============================================================
// FILE:   frontend/src/components/gate/CheckOutPanel.jsx
// STATUS: UPDATED - existing file, replace its whole content with this
// ============================================================
import { useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Info,
  ScanLine,
  Search,
  ShieldX,
  UserSearch,
} from "lucide-react";

import api, { getErrorMessage } from "../../api/client.js";
import { useI18n } from "../../i18n/LanguageContext.jsx";
import Badge from "../ui/Badge.jsx";
import { AssetCard, EmployeeCard } from "./Cards.jsx";
import QrScanButton from "./QrScanButton.jsx";

// Big red card: this item is NOT allowed to leave the building
function DeniedCard({ title, children }) {
  const { t } = useI18n();
  return (
    <div className="denied-card" role="alert">
      <ShieldX size={34} />
      <div>
        <h4>{title}</h4>
        {children}
        <p>{t("checkout.deniedAdvice")}</p>
      </div>
    </div>
  );
}

export default function CheckOutPanel() {
  const { t, rich, tType, fmt } = useI18n();
  const serialRef = useRef(null);
  const employeeRef = useRef(null);

  // ----- step 1: the asset -----
  const [serial, setSerial] = useState("");
  const [asset, setAsset] = useState(null);
  const [openLog, setOpenLog] = useState(null);
  const [ownerItemsOut, setOwnerItemsOut] = useState(0);
  const [assetError, setAssetError] = useState("");
  const [notRegistered, setNotRegistered] = useState(false);
  const [assetBusy, setAssetBusy] = useState(false);

  // ----- step 2: who takes it (only typed by hand for shared assets / someone else) -----
  const [manual, setManual] = useState(false);
  const [empCode, setEmpCode] = useState("");
  const [employee, setEmployee] = useState(null);
  const [itemsOut, setItemsOut] = useState(0);
  const [empError, setEmpError] = useState("");
  const [empBusy, setEmpBusy] = useState(false);

  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState(null);

  const clearPerson = () => {
    setManual(false);
    setEmpCode("");
    setEmployee(null);
    setItemsOut(0);
    setEmpError("");
  };

  const clearAsset = () => {
    setAsset(null);
    setOpenLog(null);
    setOwnerItemsOut(0);
    setAssetError("");
    setNotRegistered(false);
    clearPerson();
  };

  const resetAll = () => {
    setSerial("");
    clearAsset();
    setNote("");
    setTimeout(() => serialRef.current?.focus(), 50);
  };

  // `scanned` is the raw text of a QR code / barcode; without it the typed serial is used
  const lookupAsset = async (scanned) => {
    const fromScan = typeof scanned === "string";
    const code = (fromScan ? scanned : serial).trim();
    if (!code) return;
    setAssetBusy(true);
    clearAsset();
    setReceipt(null);
    try {
      const res = await api.get(
        `/assets/lookup/${encodeURIComponent(code.slice(0, 500))}`,
      );
      const found = res.data.asset;
      setSerial(found.serialNumber);
      setAsset(found);
      setOpenLog(res.data.openLog);
      setOwnerItemsOut(res.data.ownerItemsOut || 0);
      // Select the text (so the next scan replaces it) - but never steal focus from another field
      setTimeout(() => {
        if (document.activeElement === serialRef.current)
          serialRef.current.select();
      }, 50);
      // Shared asset or deactivated owner: the guard has to say who takes it
      const ownerOk = found.assignedTo && found.assignedTo.isActive;
      if (found.isActive && found.status === "in_office" && !ownerOk) {
        setManual(true);
        setTimeout(() => employeeRef.current?.focus(), 50);
      }
    } catch (err) {
      if (fromScan) setSerial(code.slice(0, 60));
      setAssetError(getErrorMessage(err));
      setNotRegistered(err.response?.status === 404);
      navigator.vibrate?.([200, 100, 200]);
    } finally {
      setAssetBusy(false);
    }
  };

  const lookupEmployee = async () => {
    const code = empCode.trim();
    if (!code) return;
    setEmpBusy(true);
    setEmpError("");
    try {
      const res = await api.get(
        `/employees/lookup/${encodeURIComponent(code)}`,
      );
      setEmployee(res.data.employee);
      setItemsOut(res.data.itemsOut);
    } catch (err) {
      setEmployee(null);
      setEmpError(getErrorMessage(err));
    } finally {
      setEmpBusy(false);
    }
  };

  const onEnter = (fn) => (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      fn();
    }
  };

  // ----- what the screen is allowed to do right now -----
  const owner = asset?.assignedTo || null;
  const ownerActive = Boolean(owner && owner.isActive);
  const assetReady = Boolean(
    asset && asset.isActive && asset.status === "in_office",
  );
  const manualMode = assetReady && (manual || !ownerActive);
  const person = !assetReady ? null : manualMode ? employee : owner;
  // Somebody other than the owner takes an assigned asset -> a note is mandatory
  const noteRequired = Boolean(
    manualMode && owner && employee && employee._id !== owner._id,
  );
  const canSubmit =
    assetReady &&
    person &&
    (!noteRequired || note.trim().length > 0) &&
    !submitting;

  const useSomeoneElse = () => {
    clearPerson();
    setManual(true);
    setTimeout(() => employeeRef.current?.focus(), 50);
  };

  const submit = async () => {
    setSubmitting(true);
    try {
      const res = await api.post("/gate/check-out", {
        assetId: asset._id,
        note,
        // For the assigned owner nothing else is sent - the server uses the asset's owner
        ...(manualMode && employee ? { employeeId: employee._id } : {}),
      });
      toast.success(t("checkout.toast"));
      setReceipt(res.data);
      resetAll();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const step2Hint = !assetReady
    ? t("checkout.employeeHint")
    : manualMode
      ? t("checkout.employeeHint")
      : t("checkout.ownerAuto");

  return (
    <div className="gate-grid">
      {/* Step 1 - asset */}
      <section className="card step-card">
        <div className="step-card__head">
          <span className="step-no">1</span>
          <div>
            <h3>{t("checkout.assetTitle")}</h3>
            <p>{t("gate.scanHint")}</p>
          </div>
        </div>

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
                if (asset || assetError) clearAsset();
              }}
              onKeyDown={onEnter(lookupAsset)}
              autoFocus
              autoCapitalize="characters"
              autoComplete="off"
            />
          </div>
          <div className="input-action__btns">
            <QrScanButton onScan={lookupAsset} disabled={assetBusy} />
            <button
              className="btn btn-primary btn-lg"
              onClick={() => lookupAsset()}
              disabled={assetBusy || !serial.trim()}
            >
              <Search size={18} /> {assetBusy ? "…" : t("common.find")}
            </button>
          </div>
        </div>

        {assetError &&
          (notRegistered ? (
            <DeniedCard title={t("checkout.deniedTitle")}>
              <p>{assetError}</p>
            </DeniedCard>
          ) : (
            <div className="alert alert-danger">{assetError}</div>
          ))}

        {asset && (
          <>
            <AssetCard asset={asset} />
            {!asset.isActive && (
              <DeniedCard title={t("checkout.deniedTitle")}>
                <p>{t("checkout.assetDeactivated")}</p>
              </DeniedCard>
            )}
            {asset.status === "checked_out" && openLog && (
              <div className="alert alert-warning">
                <AlertTriangle size={18} />
                <div>
                  {rich("checkout.alreadyOutside", {
                    name: <b>{openLog.employeeSnapshot.fullName}</b>,
                    date: fmt.fullDateTime(openLog.checkOutAt),
                    tab: <b>{t("gate.tabReturn")}</b>,
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Step 2 - who takes it / confirm */}
      <section
        className={`card step-card ${!assetReady ? "step-card--disabled" : ""}`}
      >
        <div className="step-card__head">
          <span className="step-no">2</span>
          <div>
            <h3>
              {assetReady && !manualMode
                ? t("checkout.ownerBadge")
                : t("checkout.employeeTitle")}
            </h3>
            <p>{step2Hint}</p>
          </div>
        </div>

        {/* The asset has an owner: show them, one tap confirms */}
        {assetReady && !manualMode && owner && (
          <>
            <EmployeeCard
              employee={owner}
              extra={
                <>
                  <div className="info-card__note">
                    <Badge tone="info">{t("checkout.ownerBadge")}</Badge>
                  </div>
                  {ownerItemsOut > 0 && (
                    <div className="info-card__note">
                      {t("checkout.holding", { count: ownerItemsOut })}
                    </div>
                  )}
                </>
              }
            />
            <button type="button" className="link-btn" onClick={useSomeoneElse}>
              {t("checkout.someoneElse")}
            </button>
          </>
        )}

        {/* Shared asset, deactivated owner, or someone else: type the employee ID */}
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

            <div className="input-action">
              <div className="input-icon">
                <UserSearch size={18} />
                <input
                  ref={employeeRef}
                  className="input input--lg"
                  placeholder={t("checkout.employeePlaceholder")}
                  aria-label={t("checkout.employeePlaceholder")}
                  value={empCode}
                  onChange={(e) => {
                    setEmpCode(e.target.value);
                    if (employee) {
                      setEmployee(null);
                      setItemsOut(0);
                    }
                  }}
                  onKeyDown={onEnter(lookupEmployee)}
                  autoCapitalize="characters"
                  autoComplete="off"
                />
              </div>
              <button
                className="btn btn-primary btn-lg"
                onClick={lookupEmployee}
                disabled={empBusy || !empCode.trim()}
              >
                <Search size={18} /> {empBusy ? "…" : t("common.find")}
              </button>
            </div>

            {empError && <div className="alert alert-danger">{empError}</div>}
            {employee && (
              <EmployeeCard
                employee={employee}
                extra={
                  itemsOut > 0 && (
                    <div className="info-card__note">
                      {t("checkout.holding", { count: itemsOut })}
                    </div>
                  )
                }
              />
            )}

            {ownerActive && (
              <button type="button" className="link-btn" onClick={clearPerson}>
                {t("checkout.useOwner")}
              </button>
            )}
          </>
        )}

        {assetReady && (
          <div className="field">
            <label htmlFor="co-note">
              {noteRequired
                ? `${t("checkout.noteRequired")} *`
                : t("common.noteOptional")}
            </label>
            <input
              id="co-note"
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                noteRequired
                  ? t("checkout.noteRequiredPlaceholder")
                  : t("checkout.notePlaceholder")
              }
              maxLength={300}
              required={noteRequired}
            />
          </div>
        )}

        <button
          className="btn btn-primary btn-lg btn-block"
          onClick={submit}
          disabled={!canSubmit}
        >
          <ArrowUpRight size={20} />{" "}
          {submitting ? t("common.recording") : t("checkout.confirm")}
        </button>
      </section>

      {/* Receipt of the last action */}
      {receipt && (
        <section className="card receipt receipt--out">
          <CheckCircle2 size={22} />
          <div>
            <strong>
              {t("checkout.receiptTitle", {
                serial: receipt.assetSnapshot.serialNumber,
                name: receipt.employeeSnapshot.fullName,
              })}
            </strong>
            <span>
              {t("checkout.receiptText", {
                type: tType(receipt.assetSnapshot.type),
                time: fmt.dateTime(receipt.checkOutAt),
              })}
            </span>
          </div>
        </section>
      )}
    </div>
  );
}
