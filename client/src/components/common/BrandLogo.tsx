import { HeartHandshake } from 'lucide-react';
import { cn } from '@/lib/utils';

interface BrandLogoProps {
  dark?: boolean;
  className?: string;
}

export function BrandLogo({ dark = false, className }: BrandLogoProps) {
  return (
    <div className={cn('inline-flex items-center gap-2.5', className)}>
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-sm">
        <HeartHandshake className="h-5 w-5" />
      </div>
      <div className="flex flex-col leading-none">
        <span
          className={cn(
            'text-lg font-bold tracking-tight',
            dark ? 'text-white' : 'text-navy-900'
          )}
        >
          Donate<span className="text-emerald-600">X</span>
        </span>
        <span
          className={cn(
            'text-[10px] font-medium uppercase tracking-wider',
            dark ? 'text-slate-300' : 'text-slate-500'
          )}
        >
          Resource Platform
        </span>
      </div>
    </div>
  );
}
