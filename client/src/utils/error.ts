import axios from 'axios';

export function getApiErrorMessage(error: unknown, fallback = 'Something went wrong'): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as
      | { message?: string; details?: Record<string, string[]> }
      | undefined;
    if (data?.details) {
      const firstFieldErrors = Object.values(data.details).flat();
      if (firstFieldErrors.length > 0) {
        return firstFieldErrors[0];
      }
    }
    if (data?.message) {
      return data.message;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}
