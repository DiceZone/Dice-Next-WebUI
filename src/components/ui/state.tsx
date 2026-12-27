import * as React from 'react';
import { Loader2 } from 'lucide-react';
import { SkinLoader } from '@/components/skin/skin-loader';
import { cn } from '@/lib/utils';

/** Centered spinner for the loading phase of a page or section. */
export const LoadingState: React.FC<{ className?: string }> = ({ className }) => (
  <div className={cn('flex justify-center py-16', className)}>
    <span data-skin="loading" className="contents"><SkinLoader /><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></span>
  </div>
);
