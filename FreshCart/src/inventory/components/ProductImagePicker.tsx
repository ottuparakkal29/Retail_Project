import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';

import { prepareProductImage } from '../utils/image';

interface ProductImagePickerProps {
  image: Blob | null;
  onChange: (image: Blob | null) => void;
}

export const ProductImagePicker: React.FC<ProductImagePickerProps> = ({ image, onChange }) => {
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrl = useMemo(() => (image ? URL.createObjectURL(image) : null), [image]);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setError('');
    try {
      onChange(await prepareProductImage(file));
    } catch (err) {
      setError((err as Error).message);
    }
    // Lets the same file be picked again after removing it.
    input.value = '';
  };

  return (
    <div>
      <span className="block text-xs font-medium text-slate-700">Product Image</span>
      <div className="mt-1 flex items-center gap-4">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          aria-label={image ? 'Change product image' : 'Add product image'}
          className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-dashed border-slate-300 bg-slate-50 text-slate-400 hover:border-emerald-600 hover:text-emerald-700 transition-colors"
        >
          {previewUrl ? (
            <img src={previewUrl} alt="Product preview" className="h-full w-full object-cover" />
          ) : (
            <ImagePlus className="h-6 w-6" />
          )}
        </button>
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              {image ? 'Change image' : 'Choose image'}
            </button>
            {image && (
              <button
                type="button"
                onClick={() => onChange(null)}
                className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500">Optional. JPG, PNG or WebP.</p>
          {error && (
            <p role="alert" className="text-xs text-red-600">
              {error}
            </p>
          )}
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFile}
        className="hidden"
        aria-label="Product image file"
      />
    </div>
  );
};
