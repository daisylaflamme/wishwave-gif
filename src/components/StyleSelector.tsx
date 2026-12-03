import { useId, type ReactNode } from "react";
import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";
import { cn } from "@/lib/utils";

interface StyleOption {
  id: string;
  label: string;
  icon: string;
  description: string;
}

interface StyleSelectorProps {
  label: string;
  /** One short line under the label; screen readers hear it as the group's description. */
  hint?: string;
  options: readonly StyleOption[];
  value: string;
  onChange: (value: string) => void;
  /** Small pill buttons instead of cards. */
  compact?: boolean;
  /** Extra content under the options (e.g. a credit line). */
  children?: ReactNode;
  columns?: "2-3" | "3";
  /**
   * Optional control shown under an option's card (e.g. a Listen button). It sits
   * next to the radio, not inside it, because buttons can't be nested.
   */
  renderAccessory?: (option: StyleOption) => ReactNode;
}

/**
 * Accessible single-choice picker: a radio group (arrow keys move and select,
 * Tab enters/leaves the group) with visible labels, shown as cards or, with
 * `compact`, as pills.
 */
export function StyleSelector({
  label,
  hint,
  options,
  value,
  onChange,
  compact = false,
  children,
  columns = "2-3",
  renderAccessory,
}: StyleSelectorProps) {
  const labelId = useId();
  return (
    <div className={compact ? "space-y-2" : "space-y-3"}>
      <div>
        <div id={labelId} className="text-sm font-medium text-foreground">
          {label}
        </div>
        {hint && (
          <p id={`${labelId}-hint`} className="mt-0.5 text-xs text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
      <RadioGroupPrimitive.Root
        aria-labelledby={labelId}
        aria-describedby={hint ? `${labelId}-hint` : undefined}
        value={value}
        onValueChange={onChange}
        className={cn(
          compact ? "flex flex-wrap gap-2" : "grid gap-3",
          !compact && (columns === "3" ? "grid-cols-3" : "grid-cols-2 md:grid-cols-3"),
        )}
      >
        {options.map((option) => {
          const descId = `${labelId}-${option.id}-desc`;
          const item = (
            <RadioGroupPrimitive.Item
              key={option.id}
              value={option.id}
              aria-describedby={descId}
              title={compact ? option.description : undefined}
              className={cn(
                "transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                compact
                  ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium data-[state=checked]:border-primary data-[state=checked]:bg-primary/10 data-[state=checked]:text-foreground data-[state=checked]:shadow-sm data-[state=unchecked]:border-border data-[state=unchecked]:bg-background data-[state=unchecked]:hover:border-primary/30 data-[state=unchecked]:hover:bg-muted/50 data-[state=unchecked]:text-foreground/80"
                  : "flex flex-col items-center gap-2 p-4 rounded-xl border-2 text-center data-[state=checked]:border-primary data-[state=checked]:bg-primary/5 data-[state=checked]:shadow-md data-[state=unchecked]:border-border data-[state=unchecked]:hover:border-primary/30 data-[state=unchecked]:hover:bg-muted/50",
              )}
            >
              <span className={compact ? "text-sm leading-none" : "text-2xl"} aria-hidden>
                {option.icon}
              </span>
              <span className={compact ? undefined : "font-medium text-sm text-foreground"}>{option.label}</span>
              <span id={descId} className={compact ? "sr-only" : "text-xs text-muted-foreground"}>
                {option.description}
              </span>
            </RadioGroupPrimitive.Item>
          );
          if (!renderAccessory || compact) return item;
          return (
            <div key={option.id} className="flex flex-col gap-1.5 [&>button[role=radio]]:w-full [&>button[role=radio]]:flex-1">
              {item}
              {renderAccessory(option)}
            </div>
          );
        })}
      </RadioGroupPrimitive.Root>
      {children}
    </div>
  );
}
