import { useCallback, useState } from 'react';
import { useToast } from '@/context/ToastContext';
import {
  type AnalyticsQueryParams,
  downloadAnalyticsCsv,
} from '@/services/analytics.service';
import type { AnalyticsRangePreset } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

export function useAnalyticsFilters() {
  const { addToast } = useToast();
  const [range, setRange] = useState<AnalyticsRangePreset>('6m');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState('');
  const [exporting, setExporting] = useState<string | null>(null);

  const buildQueryParams = useCallback((): AnalyticsQueryParams => {
    const validCustom = startDate || endDate;
    if (validCustom) {
      return {
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
        ...(category ? { category } : {}),
      };
    }
    return {
      range: range === 'custom' ? '6m' : range,
      ...(category ? { category } : {}),
    };
  }, [range, startDate, endDate, category]);

  const handleRangeChange = (preset: Exclude<AnalyticsRangePreset, 'custom'>) => {
    setRange(preset);
    setStartDate('');
    setEndDate('');
  };

  const handleStartDateChange = (val: string) => {
    setStartDate(val);
    if (val || endDate) setRange('custom');
  };

  const handleEndDateChange = (val: string) => {
    setEndDate(val);
    if (startDate || val) setRange('custom');
  };

  const handleReset = () => {
    setRange('6m');
    setStartDate('');
    setEndDate('');
    setCategory('');
  };

  const handleExport = async (dataset: 'donations' | 'requests' | 'distributions') => {
    setExporting(dataset);
    try {
      await downloadAnalyticsCsv(dataset, buildQueryParams());
      addToast({ variant: 'success', title: `Exported ${dataset} report CSV` });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Export failed',
        description: getApiErrorMessage(err, 'Unable to download report'),
      });
    } finally {
      setExporting(null);
    }
  };

  return {
    range,
    startDate,
    endDate,
    category,
    exporting,
    setCategory,
    buildQueryParams,
    handleRangeChange,
    handleStartDateChange,
    handleEndDateChange,
    handleReset,
    handleExport,
  };
}
