import { Toaster as Sonner } from "sonner";

import { useTheme } from "@/lib/theme";

/**
 * Sonner hands focus back to the previous element only when the toast loses it, which pulls focus
 * out of whatever field is clicked next. Letting go right after a toast button is used avoids that.
 */
function releaseFocus(event: React.MouseEvent<HTMLElement>) {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && event.currentTarget.contains(focused)) focused.blur();
}

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <div className="contents" onClick={releaseFocus}>
      <Sonner
        theme={theme as ToasterProps["theme"]}
        className="toaster group z-51"
        toastOptions={{
          classNames: {
            toast:
              "group toast !rounded-xl group-[.toaster]:!bg-popover group-[.toaster]:!text-popover-foreground group-[.toaster]:!border-border group-[.toaster]:shadow-lg",
            description: "group-[.toast]:!text-muted-foreground",
            actionButton: "group-[.toast]:!bg-primary group-[.toast]:!text-primary-foreground",
            cancelButton: "group-[.toast]:!bg-muted group-[.toast]:!text-foreground",
          },
        }}
        {...props}
      />
    </div>
  );
};

export { Toaster };
