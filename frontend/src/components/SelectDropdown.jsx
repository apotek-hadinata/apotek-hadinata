import React, { useState, useRef, useEffect, useMemo } from "react";
import { ChevronDown, Check } from "lucide-react";

const extractOptions = (children, optionsProp) => {
  if (Array.isArray(optionsProp)) {
    return optionsProp.map((opt) =>
      typeof opt === "object" && opt !== null
        ? { value: String(opt.value ?? ""), label: opt.label ?? String(opt.value ?? ""), disabled: Boolean(opt.disabled) }
        : { value: String(opt), label: String(opt), disabled: false }
    );
  }
  const items = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === "option") {
      items.push({
        value: String(child.props.value ?? ""),
        label: child.props.children,
        disabled: Boolean(child.props.disabled),
      });
    } else if (child.type === React.Fragment && child.props?.children) {
      items.push(...extractOptions(child.props.children));
    }
  });
  return items;
};

export const SelectDropdown = ({
  value,
  onChange,
  options,
  children,
  className = "",
  style,
  disabled = false,
  placeholder = "Pilih...",
  prefixIcon = null,
  "aria-label": ariaLabel,
  id,
}) => {
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const rootRef = useRef(null);

  const items = useMemo(() => extractOptions(children, options), [children, options]);
  const currentValue = String(value ?? "");
  const selectedItem = items.find((item) => item.value === currentValue) || items[0] || null;

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const handleToggle = () => {
    if (disabled) return;
    if (!open && rootRef.current) {
      const rect = rootRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setDropUp(spaceBelow < 240 && rect.top > spaceBelow);
      setAlignRight(window.innerWidth - rect.left < 260 && rect.right > 240);
    }
    setOpen((prev) => !prev);
  };

  const handleSelect = (item) => {
    if (item.disabled) return;
    setOpen(false);
    if (onChange) {
      onChange({ target: { value: item.value } });
    }
  };

  // Strip width/height overrides cleanly so wrapper & trigger align
  const wrapperClass = ["custom-select-wrap", className, open ? "is-open" : "", disabled ? "is-disabled" : ""]
    .filter(Boolean)
    .join(" ");

  return (
    <div ref={rootRef} className={wrapperClass} style={style}>
      <button
        id={id}
        type="button"
        className="custom-select-trigger"
        onClick={handleToggle}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        {prefixIcon && <span className="custom-select-prefix" aria-hidden="true">{prefixIcon}</span>}
        <span className="custom-select-value">
          {selectedItem ? selectedItem.label : placeholder}
        </span>
        <ChevronDown size={15} strokeWidth={1.8} className="custom-select-chevron" />
      </button>

      {open && (
        <div
          className={`custom-select-menu ${dropUp ? "is-up" : ""} ${alignRight ? "is-right" : ""}`}
          role="listbox"
          aria-label={ariaLabel}
        >
          {items.map((item) => {
            const isSelected = item.value === currentValue;
            return (
              <button
                key={item.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={item.disabled}
                className={`custom-select-option ${isSelected ? "is-selected" : ""}`}
                onClick={() => handleSelect(item)}
              >
                <span className="custom-select-option-label">{item.label}</span>
                {isSelected && <Check size={14} strokeWidth={2.2} className="custom-select-check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
