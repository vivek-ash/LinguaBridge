import type { ComponentProps, ReactElement } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/** Tooltip for icon-only controls. The control keeps its own aria-label. */
export function Tip({
  label,
  side,
  disabled,
  children,
}: {
  label: string;
  side?: ComponentProps<typeof TooltipContent>['side'];
  disabled?: boolean;
  children: ReactElement;
}) {
  if (disabled) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  );
}
