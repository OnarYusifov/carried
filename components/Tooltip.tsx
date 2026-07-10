import { CircleHelp } from "lucide-react";
import {
  Tooltip as ReuiTooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export default function Tooltip({ text }: { text: string }) {
  return (
    <ReuiTooltip>
      <TooltipTrigger
        aria-label="Explain this metric"
        className="ml-1.5 inline-flex size-6 items-center justify-center text-muted-foreground transition-[color,transform] duration-150 hover:text-foreground active:scale-[0.96]"
      >
        <CircleHelp aria-hidden="true" className="size-4" />
      </TooltipTrigger>
      <TooltipContent className="max-w-72 border border-border bg-popover text-popover-foreground">
        {text}
      </TooltipContent>
    </ReuiTooltip>
  );
}
