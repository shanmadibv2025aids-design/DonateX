import { Calendar, Download, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import type { AnalyticsRangePreset } from '@/types';

const PRESET_OPTIONS: { label: string; value: Exclude<AnalyticsRangePreset, 'custom'> }[] = [
  { label: '7D', value: '7d' },
  { label: '30D', value: '30d' },
  { label: '90D', value: '90d' },
  { label: '6M', value: '6m' },
  { label: '1Y', value: '1y' },
  { label: 'All Time', value: 'all' },
];

const DEFAULT_CATEGORIES = [
  'Food',
  'Clothes',
  'Books and Education',
  'Medical Supplies',
  'Electronics',
  'Other',
];

interface AnalyticsFilterBarProps {
  range: AnalyticsRangePreset;
  startDate: string;
  endDate: string;
  category: string;
  exportOptions: { label: string; dataset: 'donations' | 'requests' | 'distributions' }[];
  exporting?: string | null;
  onRangeChange: (preset: Exclude<AnalyticsRangePreset, 'custom'>) => void;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  onCategoryChange: (val: string) => void;
  onReset: () => void;
  onExport: (dataset: 'donations' | 'requests' | 'distributions') => void;
}

export function AnalyticsFilterBar({
  range,
  startDate,
  endDate,
  category,
  exportOptions,
  exporting,
  onRangeChange,
  onStartDateChange,
  onEndDateChange,
  onCategoryChange,
  onReset,
  onExport,
}: AnalyticsFilterBarProps) {
  return (
    <Card className="mb-6">
      <CardContent className="pt-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                <Calendar className="h-3.5 w-3.5" />
                Window:
              </span>
              {PRESET_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onRangeChange(opt.value)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    range === opt.value
                      ? 'bg-[#0B192C] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <Label htmlFor="analytics-start" className="text-xs text-slate-600">
                  From Date
                </Label>
                <Input
                  id="analytics-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => onStartDateChange(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="analytics-end" className="text-xs text-slate-600">
                  To Date
                </Label>
                <Input
                  id="analytics-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => onEndDateChange(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="analytics-category" className="text-xs text-slate-600">
                  Category Filter
                </Label>
                <Select
                  id="analytics-category"
                  value={category}
                  onChange={(e) => onCategoryChange(e.target.value)}
                >
                  <option value="">All Categories</option>
                  {DEFAULT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex items-end">
                <Button type="button" variant="outline" size="sm" onClick={onReset}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </Button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {exportOptions.map((opt) => (
              <Button
                key={opt.dataset}
                type="button"
                variant="outline"
                size="sm"
                disabled={Boolean(exporting)}
                onClick={() => onExport(opt.dataset)}
              >
                <Download className="h-3.5 w-3.5 text-emerald-600" />
                {exporting === opt.dataset ? 'Exporting...' : opt.label}
              </Button>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
