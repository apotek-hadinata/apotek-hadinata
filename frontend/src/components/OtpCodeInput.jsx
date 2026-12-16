import React, { useRef, useEffect } from "react";

export const OtpCodeInput = ({
  value = "",
  onChange,
  length = 6,
  disabled = false,
  hasError = false,
  autoFocus = true,
  idPrefix = "otp-digit",
}) => {
  const inputsRef = useRef([]);
  const digits = Array.from({ length }, (_, idx) => value[idx] || "");

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputsRef.current[0]?.focus();
    }
  }, [autoFocus, disabled]);

  const updateValue = (nextDigits, focusIndex) => {
    const joined = nextDigits.join("").replace(/\D/g, "").slice(0, length);
    onChange(joined);
    if (typeof focusIndex === "number" && focusIndex >= 0 && focusIndex < length) {
      requestAnimationFrame(() => {
        inputsRef.current[focusIndex]?.focus();
        inputsRef.current[focusIndex]?.select?.();
      });
    }
  };

  const handleChange = (index, raw) => {
    const clean = String(raw || "").replace(/\D/g, "");
    if (!clean) {
      const next = [...digits];
      next[index] = "";
      updateValue(next);
      return;
    }

    const next = [...digits];
    let cursor = index;
    for (const ch of clean) {
      if (cursor >= length) break;
      next[cursor] = ch;
      cursor += 1;
    }
    const targetFocus = Math.min(cursor, length - 1);
    updateValue(next, targetFocus);
  };

  const handleKeyDown = (index, e) => {
    if (e.key === "Backspace") {
      if (digits[index]) {
        const next = [...digits];
        next[index] = "";
        updateValue(next);
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = "";
        updateValue(next, index - 1);
      }
      e.preventDefault();
    } else if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < length - 1) {
      e.preventDefault();
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    const pasted = (e.clipboardData?.getData("text") || "").replace(/\D/g, "").slice(0, length);
    if (!pasted) return;
    e.preventDefault();
    const next = Array.from({ length }, (_, idx) => pasted[idx] || "");
    updateValue(next, Math.min(pasted.length, length - 1));
  };

  return (
    <div className="otp-boxes-row" onPaste={handlePaste} role="group" aria-label="Kode OTP 6 digit">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            inputsRef.current[index] = el;
          }}
          id={`${idPrefix}-${index}`}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={length}
          disabled={disabled}
          value={digit}
          aria-label={`Digit OTP ke-${index + 1}`}
          className={`otp-box-input ${digit ? "is-filled" : ""} ${hasError ? "is-invalid" : ""}`}
          onChange={(e) => handleChange(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  );
};
