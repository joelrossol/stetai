"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Rating } from "@/lib/catalog";
import { Icon } from "./icons";
import { useStore } from "./store";

export const RATE_CLASS: Record<string, string> = {
  Strong: "ok",
  Addressed: "ok",
  Solid: "so",
  "Needs work": "nw",
  Flagged: "nw",
  "Must fix": "mf",
};
export const Rate = ({ value }: { value: Rating | "Addressed" | "Flagged" }) => (
  <span className={`rate ${RATE_CLASS[value]}`}>{value}</span>
);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
/** Calendar dates have no time zone, so they're read as local days. */
export const day = (s: string): Date => (s.length === 10 ? new Date(`${s}T00:00:00`) : new Date(s));
export function shortDate(s: string | null): string {
  if (!s) return "";
  const d = day(s);
  const y = d.getFullYear() === new Date().getFullYear() ? "" : `, ${d.getFullYear()}`;
  return `${MONTHS[d.getMonth()]} ${d.getDate()}${y}`;
}
export function when(s: string): string {
  const mid = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const n = Math.round((mid(day(s)) - mid(new Date())) / 864e5);
  return n === 0 ? "Today" : n === -1 ? "Yesterday" : shortDate(s);
}
export const clock = (s: string): string => new Date(s).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** A text box that grows with its words. */
export function AutoText({
  value,
  onChange,
  onEnter,
  className,
  placeholder,
  label,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  onEnter?: () => void;
  className?: string;
  placeholder?: string;
  label: string;
  autoFocus?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      el.style.height = "0";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    // Widths and fonts change after the first draw.
    const ro = new ResizeObserver(fit);
    if (ref.current?.parentElement) ro.observe(ref.current.parentElement);
    void document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [value]);
  return (
    <textarea
      ref={ref}
      className={`auto ${className ?? ""}`}
      rows={1}
      value={value}
      placeholder={placeholder}
      aria-label={label}
      autoFocus={autoFocus}
      spellCheck
      onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onEnter?.();
        }
      }}
    />
  );
}

/** A modal that uses the browser's own dialog, so focus and Escape behave. */
export function Dialog({
  onClose,
  label,
  id,
  children,
}: {
  onClose: () => void;
  label: string;
  id?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    const back = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    d.querySelector<HTMLElement>("[data-first]")?.focus();
    // Taking the dialog off the page closes it. Focus goes back to whatever opened it.
    return () => void (back?.isConnected && back.focus({ preventScroll: true }));
  }, []);
  const down = useRef(false);
  const outside = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  return (
    <dialog
      ref={ref}
      id={id}
      aria-label={label}
      onClose={onClose}
      onPointerDown={(e) => (down.current = outside(e))}
      onPointerUp={(e) => down.current && outside(e) && onClose()}
    >
      {children}
    </dialog>
  );
}

/** A small menu that opens under its button and closes when you click away. */
export function Menu({
  button,
  label,
  className,
  children,
  buttonClass,
}: {
  button: React.ReactNode;
  label?: string;
  className?: string;
  buttonClass?: string;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref}>
      <button type="button" className={buttonClass} aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        {button}
      </button>
      {open && <div className={`menu ${className ?? ""}`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

export function Toast() {
  const toast = useStore((s) => s.toast);
  const set = useStore((s) => s.set);
  if (!toast) return null;
  return (
    <div id="toast" role="status">
      <span>{toast.text}</span>
      {toast.action && (
        <button
          onClick={() => {
            set({ toast: null });
            toast.run?.();
          }}
        >
          {toast.action}
        </button>
      )}
    </div>
  );
}

export const IconButton = ({
  icon,
  label,
  onClick,
  pressed,
  className,
  disabled,
}: {
  icon: string;
  label: string;
  onClick?: () => void;
  pressed?: boolean;
  className?: string;
  disabled?: boolean;
}) => (
  <button
    type="button"
    className={`ic ${className ?? ""}`}
    aria-label={label}
    title={label}
    aria-pressed={pressed}
    onClick={onClick}
    disabled={disabled}
  >
    <Icon name={icon} />
  </button>
);

export function Seg<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: [T, React.ReactNode, string?][];
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={`seg ${className ?? ""}`} role="group" aria-label={label}>
      {options.map(([v, text, aria]) => (
        <button key={v} type="button" aria-pressed={value === v} aria-label={aria} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export const Wait = ({ text }: { text: string }) => (
  <div className="waiting">
    <p className="muted">{text}</p>
    <div className="wait">
      <i style={{ width: "92%" }} />
      <i style={{ width: "76%" }} />
      <i style={{ width: "58%" }} />
    </div>
  </div>
);

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
