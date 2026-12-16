// ============================================================
// FILE:   frontend/src/components/ui/EmployeePicker.jsx
// STATUS: UPDATED - existing file, replace its whole content with this
// ============================================================
import { useEffect, useId, useRef, useState } from "react";
import { Search, X } from "lucide-react";

import api from "../../api/client.js";
import useDebounce from "../../hooks/useDebounce.js";
import { useI18n } from "../../i18n/LanguageContext.jsx";
import { initials } from "../../utils/format.js";

/**
 * Search-as-you-type employee selector (used to choose an asset's owner).
 *   value:    the selected employee object ({ _id, fullName, employeeId, department, isActive }) or null
 *   onChange: called with the employee, or null when cleared
 * Uses GET /employees/search, which security officers may call too (the gate desk uses this picker).
 */
export default function EmployeePicker({
  value,
  onChange,
  inputId,
  placeholder,
  autoFocus = false,
}) {
  const { t } = useI18n();
  const listId = useId();
  const rootRef = useRef(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const debounced = useDebounce(query.trim(), 250);

  // Search only while the box is open and the user typed something
  useEffect(() => {
    if (!open || debounced.length < 1) {
      setResults([]);
      return undefined;
    }
    let ignore = false;
    setLoading(true);
    api
      .get("/employees/search", { params: { q: debounced, limit: 6 } })
      .then((res) => {
        if (!ignore) {
          setResults(res.data);
          setActive(0);
        }
      })
      .catch(() => !ignore && setResults([]))
      .finally(() => !ignore && setLoading(false));
    return () => {
      ignore = true;
    };
  }, [debounced, open]);

  // Close the list when clicking elsewhere
  useEffect(() => {
    const onDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target))
        setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, []);

  const choose = (employee) => {
    onChange(employee);
    setQuery("");
    setResults([]);
    setOpen(false);
  };

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      // Never submit the surrounding form from here
      e.preventDefault();
      if (results[active]) choose(results[active]);
    } else if (e.key === "Escape") {
      if (open) e.stopPropagation(); // close the list, not the dialog
      setOpen(false);
    }
  };

  if (value) {
    return (
      <div className="picker__chip">
        <div className="avatar">{initials(value.fullName)}</div>
        <div className="picker__chip-body">
          <b>{value.fullName}</b>
          <small>
            {value.employeeId}
            {value.department ? ` · ${value.department}` : ""}
            {value.isActive === false ? ` · ${t("badge.inactive")}` : ""}
          </small>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => onChange(null)}
          aria-label={t("assets.ownerClear")}
          title={t("assets.ownerClear")}
        >
          <X size={18} />
        </button>
      </div>
    );
  }

  return (
    <div className="picker" ref={rootRef}>
      <div className="input-icon">
        <Search size={16} />
        <input
          id={inputId}
          className="input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={placeholder || t("assets.ownerPlaceholder")}
          autoFocus={autoFocus}
          autoComplete="off"
          role="combobox"
          aria-expanded={open && debounced.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
        />
      </div>
      {open && debounced.length > 0 && (
        <ul className="picker__list" id={listId} role="listbox">
          {results.map((employee, index) => (
            <li key={employee._id} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={index === active}
                className="picker__item"
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(employee)}
              >
                <span className="avatar avatar--sm">
                  {initials(employee.fullName)}
                </span>
                <span>
                  <b>{employee.fullName}</b>
                  <small>
                    {employee.employeeId}
                    {employee.department ? ` · ${employee.department}` : ""}
                  </small>
                </span>
              </button>
            </li>
          ))}
          {!loading && results.length === 0 && (
            <li className="picker__empty">{t("assets.ownerNone")}</li>
          )}
          {loading && results.length === 0 && (
            <li className="picker__empty">{t("common.loading")}</li>
          )}
        </ul>
      )}
    </div>
  );
}
