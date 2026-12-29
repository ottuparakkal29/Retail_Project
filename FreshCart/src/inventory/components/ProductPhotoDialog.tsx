import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, ImagePlus } from 'lucide-react';

import { errorMessage } from '../api';
import { Product } from '../types/inventory';
import { prepareProductImage } from '../utils/image';
import { DialogButtons } from './repacking/LooseDialog';
import { Dialog } from './team/Dialog';
import { PLAIN } from './team/styles';
import { useClosing } from './team/useClosing';

interface ProductPhotoDialogProps {
  product: Product;
  /** Rejects when it could not be saved. */
  onSave: (product: Product, photo: Blob) => Promise<void>;
  onClose: () => void;
}

/** Adds a photo to a product, or puts another one in its place. */
export const ProductPhotoDialog: React.FC<ProductPhotoDialogProps> = ({
  product,
  onSave,
  onClose,
}) => {
  const { leaving, close } = useClosing(onClose);
  // Not saved yet.
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  // State updates too late to stop a second click in the same moment; a ref does not.
  const savingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Lets the same file be picked again.
    e.target.value = '';
    if (!file) return;
    setProblem('');
    setPreparing(true);
    try {
      setPhoto(await prepareProductImage(file));
    } catch (error) {
      setProblem(errorMessage(error));
    }
    setPreparing(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || preparing) return;
    if (!photo) return setProblem('Choose a photo first.');
    savingRef.current = true;
    setSaving(true);
    setProblem('');
    try {
      await onSave(product, photo);
      close();
    } catch (error) {
      setProblem(errorMessage(error));
      savingRef.current = false;
      setSaving(false);
    }
  };

  const shown = preview ?? product.image_url;
  const isBusy = saving || preparing;
  return (
    <Dialog
      title={product.image_url ? 'Change photo' : 'Add photo'}
      detail={product.name}
      Icon={Camera}
      leaving={leaving}
      onClose={saving ? () => {} : close}
    >
      <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => inputRef.current?.click()}
          aria-label={shown ? 'Choose another photo' : 'Choose a photo'}
          className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-slate-600 transition-colors hover:border-[#15803D] hover:text-[#15803D]"
        >
          {shown ? (
            <img src={shown} alt={product.name} className="h-full w-full object-contain" />
          ) : (
            <span className="flex flex-col items-center gap-2 text-sm font-medium">
              <ImagePlus className="h-8 w-8" aria-hidden="true" />
              Choose a photo
            </span>
          )}
        </button>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            {photo ? 'Save to show this photo.' : 'Customers see it in your online shop.'}
          </p>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => inputRef.current?.click()}
            className={PLAIN}
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            {preparing ? 'Preparing…' : shown ? 'Choose another' : 'Choose photo'}
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleFile(e)}
          className="hidden"
          aria-label="Photo file"
        />
        <DialogButtons problem={problem} saving={saving} label="Save Photo" onCancel={close} />
      </form>
    </Dialog>
  );
};
