import React from "react";
import { CheckCircle2, Circle } from "lucide-react";
import { getPasswordRuleChecks } from "../utils/inputSanitizers";

/**
 * Tampil otomatis mulai ketikan pertama pada form kata sandi baru (atau saat submit gagal),
 * memperbarui status centang secara langsung saat pengguna mengetik.
 */
export const PasswordRulesAlert = ({ password = "", visible = false }) => {
  const hasTyped = String(password || "").length > 0;
  if (!visible && !hasTyped) return null;
  const rules = getPasswordRuleChecks(password);

  return (
    <div className="pwd-rules-alert" role="status" aria-live="polite">
      {rules.map((rule) => {
        const stateClass = rule.passed
          ? "is-passed"
          : visible
          ? "is-missing"
          : "is-pending";
        return (
          <div key={rule.key} className={`pwd-rule-item ${stateClass}`}>
            {rule.passed ? (
              <CheckCircle2 size={15} strokeWidth={2.2} className="pwd-rule-icon" />
            ) : (
              <Circle size={15} strokeWidth={2} className="pwd-rule-icon" />
            )}
            <span>{rule.label}</span>
          </div>
        );
      })}
    </div>
  );
};
