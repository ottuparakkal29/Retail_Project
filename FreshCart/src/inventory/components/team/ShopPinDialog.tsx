import React, { lazy, Suspense, useState } from 'react';
import { MapPin } from 'lucide-react';

import { Place, saveShopPin } from '@/lib/delivery';

import { errorMessage } from '../../api';
import { Dialog } from './Dialog';
import { GREEN, PLAIN } from './styles';

const PinPicker = lazy(() => import('@/delivery/components/PinPicker'));

interface ShopPinDialogProps {
  saved: Place | null;
  onChanged: () => Promise<void>;
  onClose: () => void;
}

export const ShopPinDialog: React.FC<ShopPinDialogProps> = ({ saved, onChanged, onClose }) => {
  const [moved, setMoved] = useState<Place | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!moved) return;
    setSaving(true);
    try {
      await saveShopPin(moved);
    } catch (error) {
      setProblem(errorMessage(error));
      setSaving(false);
      return;
    }
    await onChanged();
    onClose();
  };

  return (
    <Dialog
      title="Your shop on the map"
      detail="Do this while you are at the shop. Directions and live tracking start from here."
      Icon={MapPin}
      onClose={onClose}
    >
      <Suspense fallback={<div className="h-72 rounded-xl bg-slate-100" />}>
        <PinPicker kind="shop" value={moved ?? saved} onChange={setMoved} />
      </Suspense>
      {problem && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {problem}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2.5">
        <button type="button" onClick={onClose} className={PLAIN}>
          Cancel
        </button>
        <button
          type="button"
          disabled={!moved || saving}
          onClick={() => void save()}
          className={GREEN}
        >
          {saving ? 'Saving…' : 'Save shop location'}
        </button>
      </div>
    </Dialog>
  );
};
