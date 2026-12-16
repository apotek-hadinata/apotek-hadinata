import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  HelpCircle,
  X,
} from "lucide-react";
import { PasswordRulesAlert } from "../components/PasswordRulesAlert";
import { isStrongPassword } from "../utils/inputSanitizers";

const DialogContext = createContext(null);

export const DialogProvider = ({ children }) => {
  const [dialog, setDialog] = useState(null);
  const [singleVal, setSingleVal] = useState("");
  const [multiVals, setMultiVals] = useState({});
  const [promptPwdError, setPromptPwdError] = useState(false);
  const [toasts, setToasts] = useState([]);
  const resolverRef = useRef(null);

  const showToast = useCallback((message, type = "info") => {
    if (!message) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message: String(message), type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const closeDialog = useCallback((result) => {
    if (resolverRef.current) {
      resolverRef.current(result);
      resolverRef.current = null;
    }
    setDialog(null);
    setPromptPwdError(false);
  }, []);

  useEffect(() => {
    if (!dialog) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        closeDialog(dialog.kind === "confirm" ? false : null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialog, closeDialog]);

  const confirm = useCallback(
    ({
      title = "Konfirmasi Tindakan",
      message = "",
      confirmText = "Ya, Lanjutkan",
      cancelText = "Batal",
      variant = "primary",
    } = {}) =>
      new Promise((resolve) => {
        if (resolverRef.current) {
          resolverRef.current(false);
        }
        resolverRef.current = resolve;
        setDialog({
          kind: "confirm",
          title,
          message,
          confirmText,
          cancelText,
          variant,
        });
      }),
    []
  );

  const prompt = useCallback(
    ({
      title = "Masukkan Informasi",
      message = "",
      fields = null,
      defaultValue = "",
      placeholder = "",
      inputType = "text",
      confirmText = "Simpan",
      cancelText = "Batal",
      variant = "primary",
    } = {}) =>
      new Promise((resolve) => {
        if (resolverRef.current) {
          resolverRef.current(null);
        }
        resolverRef.current = resolve;
        if (Array.isArray(fields) && fields.length > 0) {
          const initial = {};
          fields.forEach((f) => {
            initial[f.name] = f.defaultValue ?? "";
          });
          setMultiVals(initial);
        } else {
          setSingleVal(defaultValue ?? "");
        }
        setPromptPwdError(false);
        setDialog({
          kind: "prompt",
          title,
          message,
          fields,
          placeholder,
          inputType,
          confirmText,
          cancelText,
          variant,
        });
      }),
    []
  );

  const handleSubmitPrompt = (e) => {
    e.preventDefault();
    if (dialog?.fields && Array.isArray(dialog.fields)) {
      closeDialog({ ...multiVals });
    } else {
      if (dialog?.inputType === "password" && !isStrongPassword(singleVal.trim())) {
        setPromptPwdError(true);
        return;
      }
      closeDialog(singleVal);
    }
  };

  const getDialogIcon = () => {
    if (!dialog) return null;
    if (dialog.variant === "danger") {
      return (
        <div className="ml-dialog-icon-ring danger">
          <AlertTriangle size={24} />
        </div>
      );
    }
    if (dialog.variant === "warning") {
      return (
        <div className="ml-dialog-icon-ring warning">
          <AlertCircle size={24} />
        </div>
      );
    }
    return (
      <div className="ml-dialog-icon-ring primary">
        <HelpCircle size={24} />
      </div>
    );
  };

  const getToastIcon = (type) => {
    if (type === "success") return <CheckCircle2 size={16} strokeWidth={2} />;
    if (type === "error") return <AlertCircle size={16} strokeWidth={2} />;
    if (type === "warning") return <AlertTriangle size={16} strokeWidth={2} />;
    return <Info size={16} strokeWidth={2} />;
  };

  return (
    <DialogContext.Provider value={{ showToast, confirm, prompt }}>
      {children}

      {/* Floating Modern Toasts */}
      {toasts.length > 0 && (
        <div className="ml-toast-stack" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`ml-toast-item ${t.type}`}>
              <span className="ml-toast-icon">{getToastIcon(t.type)}</span>
              <span style={{ flex: 1, fontSize: "0.84rem", fontWeight: 500, color: "#0f172a", lineHeight: 1.45 }}>
                {t.message}
              </span>
              <button
                type="button"
                className="ml-toast-close"
                onClick={() => dismissToast(t.id)}
                aria-label="Tutup notifikasi"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Modern Animated Confirm / Prompt Modal */}
      {dialog && (
        <div
          className="modal-overlay"
          style={{ zIndex: 2000 }}
          onClick={() => closeDialog(dialog.kind === "confirm" ? false : null)}
        >
          <div
            className="modal-container ml-dialog-card"
            onClick={(e) => e.stopPropagation()}
          >
            {dialog.kind === "confirm" ? (
              <div className="ml-confirm-shell">
                <div className="modal-body ml-confirm-body">
                  {getDialogIcon()}
                  <h3 className="ml-confirm-title">{dialog.title}</h3>
                  {dialog.message && <p className="ml-confirm-msg">{dialog.message}</p>}
                </div>

                <div className="modal-footer ml-confirm-footer">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => closeDialog(false)}
                  >
                    {dialog.cancelText}
                  </button>
                  <button
                    type="button"
                    className={`btn ${dialog.variant === "danger" ? "btn-danger" : "btn-primary"}`}
                    onClick={() => closeDialog(true)}
                    autoFocus
                  >
                    {dialog.confirmText}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitPrompt}>
                <div className="modal-header">
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                    <span
                      className={`ml-dialog-icon-mini ${dialog.variant === "danger" ? "danger" : "primary"}`}
                    >
                      {dialog.variant === "danger" ? <AlertTriangle size={16} /> : <HelpCircle size={16} />}
                    </span>
                    <h3>{dialog.title}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => closeDialog(null)}
                    aria-label="Tutup"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="modal-body">
                  {dialog.message && (
                    <p
                      style={{
                        fontSize: "0.85rem",
                        color: "#64748b",
                        lineHeight: 1.5,
                        margin: "0 0 14px",
                        whiteSpace: "pre-line",
                      }}
                    >
                      {dialog.message}
                    </p>
                  )}

                  {Array.isArray(dialog.fields) && dialog.fields.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                      {dialog.fields.map((f, idx) => (
                        <div key={f.name} className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">{f.label}</label>
                          <input
                            type={f.type || "text"}
                            required={Boolean(f.required)}
                            className="form-input"
                            placeholder={f.placeholder || ""}
                            value={multiVals[f.name] ?? ""}
                            onChange={(e) =>
                              setMultiVals((prev) => ({ ...prev, [f.name]: e.target.value }))
                            }
                            autoFocus={idx === 0}
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <input
                        type={dialog.inputType || "text"}
                        className="form-input"
                        placeholder={dialog.placeholder || ""}
                        value={singleVal}
                        onChange={(e) => setSingleVal(e.target.value)}
                        autoFocus
                      />
                      {dialog.inputType === "password" && (
                        <PasswordRulesAlert password={singleVal} visible={promptPwdError} />
                      )}
                    </div>
                  )}
                </div>

                <div className="modal-footer" style={{ padding: "14px 24px" }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: "9px 18px" }}
                    onClick={() => closeDialog(null)}
                  >
                    {dialog.cancelText}
                  </button>
                  <button
                    type="submit"
                    className={`btn ${dialog.variant === "danger" ? "btn-danger" : "btn-primary"}`}
                    style={{ padding: "9px 20px" }}
                  >
                    {dialog.confirmText}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
};

export const useDialog = () => {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error("useDialog must be used within DialogProvider");
  }
  return ctx;
};
