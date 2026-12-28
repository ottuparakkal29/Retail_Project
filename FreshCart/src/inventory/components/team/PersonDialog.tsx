import React, { useState } from 'react';
import { Check, KeyRound, Plus, Trash2, UserPen, UserPlus } from 'lucide-react';

import {
  addDeliveryPerson,
  DeliveryPerson,
  removeDeliveryPerson,
  resetDeliveryCode,
  setDeliveryOnline,
  updateDeliveryPerson,
  VEHICLES,
} from '@/lib/delivery';

import { errorMessage } from '../../api';
import { normalisePhone } from '../../utils/format';
import { Dialog } from './Dialog';
import { JoinCode } from './JoinCode';
import { GREEN, INPUT, LABEL, PLAIN } from './styles';

interface PersonDialogProps {
  /** Without a person it adds a new one. */
  person?: DeliveryPerson;
  shopName: string;
  onChanged: () => Promise<void>;
  onClose: () => void;
}

export const PersonDialog: React.FC<PersonDialogProps> = ({
  person,
  shopName,
  onChanged,
  onClose,
}) => {
  const [name, setName] = useState(person?.name ?? '');
  const [phone, setPhone] = useState(person?.phone ?? '');
  const [vehicle, setVehicle] = useState(person?.vehicle_type ?? (person ? '' : 'Scooter'));
  const [plate, setPlate] = useState(person?.vehicle_number ?? '');
  const [online, setOnline] = useState(person?.online ?? true);
  const [asking, setAsking] = useState<'code' | 'remove' | null>(null);
  const [newCode, setNewCode] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  /** Resolves to true when saved. */
  const run = async (work: () => Promise<void>): Promise<boolean> => {
    setSaving(true);
    setProblem('');
    let saved = true;
    try {
      await work();
    } catch (error) {
      saved = false;
      setProblem(errorMessage(error));
    }
    // Also after a mistake, because the first of two steps can have been saved.
    await onChanged();
    setSaving(false);
    return saved;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const digits = normalisePhone(phone);
    if (!name.trim()) return setProblem('Enter the name.');
    if (!digits) return setProblem('Enter a 10-digit phone number.');
    const details = {
      name: name.trim(),
      phone: digits,
      vehicleType: vehicle || null,
      vehicleNumber: plate.trim() || null,
    };
    if (person) {
      const saved = await run(async () => {
        await updateDeliveryPerson(person.id, details);
        if (online !== person.online) await setDeliveryOnline(person.id, online);
      });
      if (saved) onClose();
    } else {
      await run(async () => setNewCode((await addDeliveryPerson(details, online)).code));
    }
  };

  if (newCode) {
    return (
      <Dialog
        title={`${name.trim()} is added`}
        detail="One last step: send them this code."
        Icon={Check}
        onClose={onClose}
      >
        <JoinCode code={newCode} />
        <p className="mt-3 text-[13px] text-slate-600">
          They open the delivery page, sign in and enter it. The code works once. You can also find
          it on their card.
        </p>
        <button type="button" onClick={onClose} className={`mt-5 w-full ${GREEN}`}>
          Done
        </button>
      </Dialog>
    );
  }

  return (
    <Dialog
      title={person ? `Manage ${person.name}` : 'Add Deliveryman'}
      detail={person ? `Delivery partner of ${shopName}` : `Register a new partner for ${shopName}`}
      Icon={person ? UserPen : UserPlus}
      onClose={onClose}
    >
      <form
        noValidate
        onSubmit={handleSubmit}
        onChange={() => setProblem('')}
        className="space-y-4"
      >
        <label className={LABEL}>
          Full Name
          <input
            type="text"
            autoFocus={!person}
            autoComplete="off"
            maxLength={60}
            placeholder="e.g., Vishnu Prasad"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={INPUT}
          />
        </label>
        <label className={LABEL}>
          Phone Number
          <input
            type="tel"
            autoComplete="off"
            placeholder="e.g., 98470 55123"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={INPUT}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className={LABEL}>
            Vehicle Type
            <select value={vehicle} onChange={(e) => setVehicle(e.target.value)} className={INPUT}>
              <option value="">Not set</option>
              {VEHICLES.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </label>
          <label className={LABEL}>
            Vehicle Number
            <input
              type="text"
              autoComplete="off"
              maxLength={15}
              placeholder="KL-48-E-1043"
              value={plate}
              onChange={(e) => setPlate(e.target.value)}
              className={`${INPUT} uppercase placeholder:normal-case`}
            />
          </label>
        </div>
        <div
          role="group"
          aria-labelledby="person-status"
          className="grid grid-cols-2 gap-x-3 gap-y-1.5"
        >
          <p id="person-status" className={`col-span-2 ${LABEL}`}>
            {person ? 'Status' : 'Initial Status'}
          </p>
          {[
            { value: true, label: 'Online & Available' },
            { value: false, label: person ? 'Offline today' : 'Start Offline' },
          ].map(({ value, label }) => (
            <button
              key={label}
              type="button"
              aria-pressed={online === value}
              onClick={() => setOnline(value)}
              className={`h-11 rounded-xl border text-[13px] font-semibold transition-colors ${
                online === value
                  ? 'border-[#16A34A] bg-[#F0FDF4] text-[#14532D] ring-1 ring-[#16A34A]'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="rounded-xl bg-slate-50 px-3.5 py-3 text-[13px] text-slate-600">
          {person
            ? 'Someone offline gets no new orders. They finish the ones they already have.'
            : 'After adding, you get a 6-digit code to share, so they can join on the delivery page. Customers see this name and phone number while an order is on the way.'}
        </p>
        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {problem}
          </p>
        )}
        <div className="flex justify-end gap-2.5">
          <button type="button" onClick={onClose} className={PLAIN}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={GREEN}>
            {!person && <Plus className="h-4 w-4" />}
            {saving ? 'Saving…' : person ? 'Save changes' : 'Add to Fleet'}
          </button>
        </div>
      </form>

      {person && (
        <div className="mt-6 border-t border-slate-200 pt-4">
          {asking ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-700">
                {asking === 'code'
                  ? 'They are signed out of your shop until they enter the new code.'
                  : 'They can no longer see your orders.'}
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    const saved = await run(() =>
                      asking === 'code'
                        ? resetDeliveryCode(person.id)
                        : removeDeliveryPerson(person.id)
                    );
                    if (saved) onClose();
                    else setAsking(null);
                  }}
                  className="h-11 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {asking === 'code' ? 'Yes, make a new code' : 'Yes, remove'}
                </button>
                <button type="button" onClick={() => setAsking(null)} className={PLAIN}>
                  Go back
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              <button type="button" onClick={() => setAsking('code')} className={PLAIN}>
                <KeyRound className="h-4 w-4" />
                New code
              </button>
              <button
                type="button"
                onClick={() => setAsking('remove')}
                className={`${PLAIN} !text-red-700`}
              >
                <Trash2 className="h-4 w-4" />
                Remove
              </button>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
};
