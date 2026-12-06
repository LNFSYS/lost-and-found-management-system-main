import { useId, useState, type InputHTMLAttributes } from "react";
import { CalendarDays } from "lucide-react";
import "./incident-date-time-field.css";

/** Keep the visible format independent of the browser's date-input locale. */
export function IncidentDateTimeField({ type = "datetime-local", ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { type?: "datetime-local" | "date" | "time" }) {
  const [error, setError] = useState("");
  const errorId = useId();
  const value = typeof props.value === "string" ? props.value : "";
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value);
  const display = type === "time" ? value || "hh:mm" : match
    ? `${match[3]}/${match[2]}/${match[1].slice(-2)}${type === "date" ? "" : ` · ${match[4]}:${match[5]}`}`
    : type === "date" ? "dd/mm/yy" : "dd/mm/yy · hh:mm";
  return <div className="incident-date-time">
    <span className="incident-date-time__display" aria-hidden="true">{display}<CalendarDays size={18} /></span>
    <input {...props} type={type} aria-invalid={Boolean(error)} aria-describedby={[props["aria-describedby"], error ? errorId : ""].filter(Boolean).join(" ") || undefined}
      onInvalid={event => {
        // Suppress browser focus/scroll and show the reason beside the field instead.
        event.preventDefault();
        const validity = event.currentTarget.validity;
        setError(validity.badInput || validity.valueMissing
          ? "Vui lòng nhập đầy đủ ngày và giờ hợp lệ."
          : validity.rangeUnderflow
            ? "Thời gian phải từ mốc tối thiểu cho phép trở đi."
            : validity.rangeOverflow
              ? "Thời gian không được vượt quá mốc tối đa cho phép."
              : "Ngày giờ không hợp lệ. Vui lòng kiểm tra lại.");
        props.onInvalid?.(event);
      }}
      onChange={event => { setError(""); props.onChange?.(event); }} onClick={event => {
      props.onClick?.(event);
      if (!event.defaultPrevented) {
        try { event.currentTarget.showPicker?.(); } catch { /* Native keyboard editing remains available. */ }
      }
    }} />
    {error && <small id={errorId} className="incident-date-time__error" role="alert">{error}</small>}
  </div>;
}
