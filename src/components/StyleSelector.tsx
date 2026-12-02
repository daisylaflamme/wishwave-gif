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
  options: readonly StyleOption[];
  value: string;
  onChange: (value: string) => void;
  /** Extra content under the options (e.g. a credit line). */
  children?: ReactNode;
  columns?: "2-3" | "3";
}

/**
 * Accessible single-choice picker: a radio group (arrow keys move and select,
 * Tab enters/leaves the group) rendered as cards with visible labels.
 */
export function StyleSelector({ label, options, value, onChange, children, columns = "2-3" }: StyleSelectorProps) {
  const labelId = useId();
  return (
    <div className="space-y-3">
      <div id={labelId} className="text-sm font-medium text-foreground">
        {label}
      </div>
      <RadioGroupPrimitive.Root
        aria-labelledby={labelId}
        value={value}
        onValueChange={onChange}
        className={cn("grid gap-3", columns === "3" ? "grid-cols-3" : "grid-cols-2 md:grid-cols-3")}
      >
        {options.map((option) => {
          const descId = `${labelId}-${option.id}-desc`;
          return (
            <RadioGroupPrimitive.Item
              key={option.id}
              value={option.id}
              aria-describedby={descId}
              className={cn(
                "flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all text-center",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                "data-[state=checked]:border-primary data-[state=checked]:bg-primary/5 data-[state=checked]:shadow-md",
                "data-[state=unchecked]:border-border data-[state=unchecked]:hover:border-primary/30 data-[state=unchecked]:hover:bg-muted/50",
              )}
            >
              <span className="text-2xl" aria-hidden>
                {option.icon}
              </span>
              <span className="font-medium text-sm text-foreground">{option.label}</span>
              <span id={descId} className="text-xs text-muted-foreground">
                {option.description}
              </span>
            </RadioGroupPrimitive.Item>
          );
        })}
      </RadioGroupPrimitive.Root>
      {children}
    </div>
  );
}
