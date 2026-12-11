import { useRef, useState } from 'react';
import { FileText, Image as ImageIcon, UploadCloud, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

const MAX_BYTES = 5 * 1024 * 1024;

interface FileUploadFieldProps {
  accept: 'image' | 'document';
  multiple?: boolean;
  maxFiles?: number;
  selectedFiles: File[];
  onFilesChange: (files: File[]) => void;
  uploadProgress?: number | null;
  disabled?: boolean;
  label?: string;
  helperText?: string;
}

export function FileUploadField({
  accept,
  multiple = true,
  maxFiles = 4,
  selectedFiles,
  onFilesChange,
  uploadProgress = null,
  disabled = false,
  label,
  helperText,
}: FileUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const acceptAttr =
    accept === 'image' ? '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp' : '.pdf,.jpg,.jpeg,.png,.webp';

  const allowedTypes =
    accept === 'image'
      ? ['image/jpeg', 'image/png', 'image/webp']
      : ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

  const handleSelect = (fileList: FileList | null) => {
    if (!fileList) return;
    setLocalError(null);
    const incoming = Array.from(fileList);
    const valid: File[] = [];

    for (const file of incoming) {
      if (!allowedTypes.includes(file.type)) {
        setLocalError(
          accept === 'image'
            ? `"${file.name}" rejected. Use JPG, PNG, or WEBP images.`
            : `"${file.name}" rejected. Use PDF, JPG, PNG, or WEBP files.`
        );
        continue;
      }
      if (file.size > MAX_BYTES) {
        setLocalError(`"${file.name}" exceeds the 5 MB file size limit.`);
        continue;
      }
      valid.push(file);
    }

    if (multiple) {
      const merged = [...selectedFiles, ...valid].slice(0, maxFiles);
      onFilesChange(merged);
    } else if (valid[0]) {
      onFilesChange([valid[0]]);
    }

    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  const removeFile = (idx: number) => {
    onFilesChange(selectedFiles.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-2">
      {label ? <p className="text-sm font-medium text-navy-900">{label}</p> : null}

      <div
        className={`flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-center transition-colors ${
          disabled ? 'opacity-60' : 'hover:border-emerald-500'
        }`}
      >
        <UploadCloud className="h-6 w-6 text-emerald-600" />
        <p className="mt-2 text-xs font-medium text-navy-900">
          {accept === 'image'
            ? 'Upload resource photos (JPG, PNG, WEBP up to 5 MB)'
            : 'Upload PDF or image documents (up to 5 MB)'}
        </p>
        {helperText ? <p className="mt-0.5 text-[11px] text-slate-500">{helperText}</p> : null}

        <input
          ref={inputRef}
          type="file"
          accept={acceptAttr}
          multiple={multiple}
          disabled={disabled}
          className="hidden"
          onChange={(e) => handleSelect(e.target.files)}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          Choose File{multiple ? 's' : ''}
        </Button>
      </div>

      {localError ? <p className="text-xs text-red-600">{localError}</p> : null}

      {uploadProgress !== null && uploadProgress > 0 ? (
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] font-medium text-slate-600">
            <span>Uploading...</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full bg-emerald-600 transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      ) : null}

      {selectedFiles.length > 0 ? (
        <ul className="space-y-1.5">
          {selectedFiles.map((file, idx) => (
            <li
              key={`${file.name}-${idx}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <span className="flex items-center gap-2 truncate text-navy-900">
                {file.type.startsWith('image/') ? (
                  <ImageIcon className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <FileText className="h-4 w-4 shrink-0 text-navy-700" />
                )}
                <span className="truncate">{file.name}</span>
                <span className="shrink-0 text-slate-400">
                  ({Math.max(1, Math.round(file.size / 1024))} KB)
                </span>
              </span>
              <button
                type="button"
                onClick={() => removeFile(idx)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                aria-label={`Remove ${file.name}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
