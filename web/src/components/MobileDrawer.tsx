import { useEffect } from "react";

/**
 * Lightweight left slide-in drawer for mobile. Self-contained (no extra
 * dependency): a tap-to-dismiss backdrop plus an animated panel. Only rendered
 * below the md breakpoint by its caller.
 */
export function MobileDrawer({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  // Lock background scroll and allow Esc to close while open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 md:hidden">
      <button
        type="button"
        aria-label="Close menu"
        onClick={onClose}
        className="absolute inset-0 bg-black/50 duration-200 animate-in fade-in"
      />
      <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r shadow-xl duration-200 animate-in slide-in-from-left">
        {children}
      </div>
    </div>
  );
}
