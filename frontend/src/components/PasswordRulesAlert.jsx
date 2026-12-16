import React from "react";
import { CheckCircle2, Circle } from "lucide-react";
import { getPasswordRuleChecks } from "../utils/inputSanitizers";

/**
 * Tampil hanya saat validasi kata sandi gagal (error), lalu memperbarui status centang
 * secara langsung saat pengguna memperbaiki kata sandi.
 */
export const PasswordRulesAlert = ({ password = "", visible = false }) => {
  if (!visible) return null;
  const rules = getPasswordRuleChecks(password);

  return (
    <div className="pwd-rules-alert" role="alert" aria-live="polite">
      {rules.map((rule) => (
        <div
          key={rule.key}
          className={`pwd-rule-item ${rule.passed ? "is-passed" : "is-missing"}`}
        >
          {rule.passed ? (
            <CheckCircle2 size={15} strokeWidth={2.2} className="pwd-rule-icon" />
          ) : (
            <Circle size={15} strokeWidth={2} className="pwd-rule-icon" />
          )}
          <span>{rule.label}</span>
        </div>
      ))}
    </div>
  );
};
