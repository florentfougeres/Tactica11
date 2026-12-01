import { useEffect, useRef, type ReactNode } from "react";

interface Props {
  label: string;
  onClose: () => void;
  // false while the dialog must stay up (e.g. an export in progress):
  // Escape and backdrop clicks are then ignored.
  dismissible?: boolean;
  className?: string;
  children: ReactNode;
}

// Every app modal is a native <dialog> opened with showModal(): the browser
// handles Escape, the focus trap, the inert page behind and the ::backdrop.
// Floating menus opened from inside must portal into the dialog (FmSelect
// does) or they would land in the inert page.
export default function Modal({ label, onClose, dismissible = true, className = "", children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  const dismissibleRef = useRef(dismissible);
  useEffect(() => {
    onCloseRef.current = onClose;
    dismissibleRef.current = dismissible;
  });

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const opener = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    // The browser may close the dialog on its own (a repeated Escape skips
    // the cancel event): hand that to React, or reopen while locked.
    const onNativeClose = () => {
      if (dismissibleRef.current) onCloseRef.current();
      else d.showModal();
    };
    d.addEventListener("close", onNativeClose);
    return () => {
      d.removeEventListener("close", onNativeClose);
      // Removing an open dialog from the DOM doesn't restore focus by itself.
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`modal glass ${className}`}
      aria-label={label}
      onCancel={(e) => {
        if (!dismissibleRef.current) e.preventDefault();
      }}
      onPointerDown={(e) => {
        // A press on the ::backdrop targets the dialog itself, outside its box.
        if (e.target !== e.currentTarget || !dismissibleRef.current) return;
        const r = e.currentTarget.getBoundingClientRect();
        const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        if (outside) onCloseRef.current();
      }}
    >
      {children}
    </dialog>
  );
}
