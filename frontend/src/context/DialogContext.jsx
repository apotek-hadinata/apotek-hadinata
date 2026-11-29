import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  HelpCircle,
  X,
} from "lucide-react";

const DialogContext = createContext(null);

export const DialogProvider = ({ children }) => {
  const [dialog, setDialog] = useState(null);
  const [singleVal, setSingleVal] = useState("");
  const [multiVals, setMultiVals] = useState({});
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
    if (type === "success") return <CheckCircle2 size={18} color="#24aeb1" />;
    if (type === "error") return <AlertCircle size={18} color="#dc2626" />;
    if (type === "warning") return <AlertTriangle size={18} color="#d97706" />;
    return <Info size={18} color="#24aeb1" />;
  };

  return (
    <DialogContext.Provider value={{ showToast, confirm, prompt }}>
      {children}

      {/* Floating Modern Toasts */}
      {toasts.length > 0 && (
        <div className="ml-toast-stack" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`ml-toast-item ${t.type}`}>
              <span style={{ flexShrink: 0, display: "inline-flex" }}>{getToastIcon(t.type)}</span>
              <span style={{ flex: 1, fontSize: "0.86rem", fontWeight: 600, color: "#1d2a38", lineHeight: 1.4 }}>
                {t.message}
              </span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Tutup notifikasi"
                style={{
                  background: "none",
                  border: "none",
                  color: "#9ba3b4",
                  cursor: "pointer",
                  padding: "2px",
                  display: "inline-flex",
                }}
              >
                <X size={15} />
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
              <>
                <div className="modal-body" style={{ textAlign: "center", padding: "28px 26px 22px" }}>
                  {getDialogIcon()}
                  <h3
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: "1.18rem",
                      fontWeight: 700,
                      color: "#1d2a38",
                      marginBottom: "8px",
                    }}
                  >
                    {dialog.title}
                  </h3>
                  {dialog.message && (
                    <p
                      style={{
                        fontSize: "0.9rem",
                        color: "#7d879c",
                        lineHeight: 1.6,
                        whiteSpace: "pre-line",
                      }}
                    >
                      {dialog.message}
                    </p>
                  )}
                </div>

                <div
                  className="modal-footer"
                  style={{ justifyContent: "center", gap: "10px", padding: "14px 24px" }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ borderRadius: "30px", padding: "9px 22px" }}
                    onClick={() => closeDialog(false)}
                  >
                    {dialog.cancelText}
                  </button>
                  <button
                    type="button"
                    className={`btn ${dialog.variant === "danger" ? "btn-danger" : "btn-primary"}`}
                    style={{ borderRadius: "30px", padding: "9px 24px" }}
                    onClick={() => closeDialog(true)}
                    autoFocus
                  >
                    {dialog.confirmText}
                  </button>
                </div>
              </>
            ) : (
              <form onSubmit={handleSubmitPrompt}>
                <div className="modal-header">
                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <span
                      className={`ml-dialog-icon-mini ${dialog.variant === "danger" ? "danger" : "primary"}`}
                    >
                      {dialog.variant === "danger" ? <AlertTriangle size={17} /> : <HelpCircle size={17} />}
                    </span>
                    <h3
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: "1.06rem",
                        fontWeight: 700,
                        color: "#1d2a38",
                      }}
                    >
                      {dialog.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => closeDialog(null)}
                    aria-label="Tutup"
                    style={{
                      background: "#f3f5f9",
                      border: "none",
                      borderRadius: "50%",
                      width: "30px",
                      height: "30px",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      cursor: "pointer",
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>

                <div className="modal-body" style={{ padding: "20px 24px" }}>
                  {dialog.message && (
                    <p
                      style={{
                        fontSize: "0.87rem",
                        color: "#7d879c",
                        lineHeight: 1.55,
                        marginBottom: "14px",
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
                    </div>
                  )}
                </div>

                <div className="modal-footer" style={{ padding: "14px 24px" }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ borderRadius: "30px", padding: "8px 20px" }}
                    onClick={() => closeDialog(null)}
                  >
                    {dialog.cancelText}
                  </button>
                  <button
                    type="submit"
                    className={`btn ${dialog.variant === "danger" ? "btn-danger" : "btn-primary"}`}
                    style={{ borderRadius: "30px", padding: "8px 22px" }}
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
