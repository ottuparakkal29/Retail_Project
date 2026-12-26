import { useState } from 'react';
import { ArrowRight, CheckCircle2, Circle } from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { normalisePhone } from '@/inventory/utils/format';
import { DELIVERY_SLOTS, DeliverySlot } from '@/lib/orders';

import { formatAddress, NewAddress, SavedAddress } from '../../data/addresses';
import { formatRupees } from '../../data/mockStoreData';
import { choice, ERROR, FOOTER, HEADING, INPUT, META, PRIMARY, SCROLL } from './styles';

export type SlotChoice = DeliverySlot | 'pickup';

export interface Contact {
  name: string;
  phone: string;
}

interface AddressStepProps {
  /** null until they have loaded. */
  addresses: SavedAddress[] | null;
  addressId: string | null;
  onSelectAddress: (id: string) => void;
  onSaveAddress: (address: NewAddress) => Promise<void>;
  onRemoveAddress: (id: string) => Promise<void>;
  /** Fills in a new address, and is who collects a pickup. */
  contact: Contact;
  onContactChange: (contact: Contact) => void;
  slot: SlotChoice;
  onSlotChange: (slot: SlotChoice) => void;
  preferences: string[];
  onPreferencesChange: (preferences: string[]) => void;
  note: string;
  onNoteChange: (note: string) => void;
  total: number;
  onContinue: () => void;
}

const PREFERENCES = [
  'Leave at front door',
  'Ring bell once',
  'Call on arrival',
  'Avoid plastic bag',
];

const SLOTS: { id: SlotChoice; title: string; subtitle: string; eta: string }[] = [
  ...DELIVERY_SLOTS,
  {
    id: 'pickup',
    title: 'Collect from Shop',
    subtitle: 'Pick it up yourself · No delivery fee',
    eta: 'When ready',
  },
];

export function AddressStep({
  addresses,
  addressId,
  onSelectAddress,
  onSaveAddress,
  onRemoveAddress,
  contact,
  onContactChange,
  slot,
  onSlotChange,
  preferences,
  onPreferencesChange,
  note,
  onNoteChange,
  total,
  onContinue,
}: AddressStepProps) {
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState('');
  const pickup = slot === 'pickup';
  const showForm = adding || addresses?.length === 0;

  function handleContinue() {
    if (pickup) {
      if (!contact.name.trim()) return setProblem('Enter your name.');
      if (!normalisePhone(contact.phone)) return setProblem('Enter a 10-digit phone number.');
    } else if (showForm) {
      return setProblem('Save your address first.');
    } else if (!addressId) {
      return setProblem('Choose an address.');
    }
    onContinue();
  }

  async function handleRemove(id: string) {
    setProblem('');
    try {
      await onRemoveAddress(id);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <>
      <div className={SCROLL}>
        <div className="flex items-center justify-between">
          <h3 className={HEADING}>1. {pickup ? 'Who Is Collecting' : 'Select Address'}</h3>
          {!pickup && !!addresses?.length && (
            <button
              type="button"
              onClick={() => {
                setAdding(!adding);
                setProblem('');
              }}
              className="py-1 text-xs font-bold text-[#15803D] hover:underline"
            >
              {adding ? 'Cancel' : '+ Add Address'}
            </button>
          )}
        </div>

        {pickup ? (
          <div className="grid gap-2 sm:grid-cols-2" onChange={() => setProblem('')}>
            <input
              type="text"
              aria-label="Your name"
              autoComplete="name"
              maxLength={100}
              value={contact.name}
              onChange={(e) => onContactChange({ ...contact, name: e.target.value })}
              placeholder="Your name"
              className={INPUT}
            />
            <input
              type="tel"
              aria-label="Phone number"
              autoComplete="tel"
              value={contact.phone}
              onChange={(e) => onContactChange({ ...contact, phone: e.target.value })}
              placeholder="Phone number"
              className={INPUT}
            />
          </div>
        ) : (
          <>
            {!addresses && (
              <p role="status" className={META}>
                Loading your addresses…
              </p>
            )}
            {!!addresses?.length && (
              <div role="radiogroup" aria-label="Address" className="space-y-3">
                {addresses.map((address) => {
                  const active = address.id === addressId;
                  return (
                    <div
                      key={address.id}
                      className={`relative rounded-[14px] border ${choice(active)}`}
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => {
                          onSelectAddress(address.id);
                          setProblem('');
                        }}
                        className="block w-full p-3.5 text-left"
                      >
                        <span className="flex items-center justify-between">
                          <span className="text-sm font-bold text-[#111827]">{address.label}</span>
                          {active ? (
                            <CheckCircle2
                              className="h-[18px] w-[18px] text-[#15803D]"
                              aria-hidden="true"
                            />
                          ) : (
                            <Circle
                              className="h-[18px] w-[18px] text-[#9CA3AF]"
                              aria-hidden="true"
                            />
                          )}
                        </span>
                        <span className={`mt-0.5 block ${META}`}>
                          {address.recipient} · {address.phone}
                        </span>
                        <span className={`mt-0.5 block break-words pr-16 ${META}`}>
                          {formatAddress(address)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemove(address.id)}
                        aria-label={`Remove address ${address.label}`}
                        className="absolute bottom-2 right-2 rounded-md px-1.5 py-1 text-[11px] font-semibold text-[#6B7280] hover:text-[#DC2626]"
                      >
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            {showForm && (
              <AddressForm
                contact={contact}
                onSave={async (address) => {
                  await onSaveAddress(address);
                  setAdding(false);
                  setProblem('');
                }}
              />
            )}
          </>
        )}

        <h3 className={`pt-3 ${HEADING}`}>2. Choose Delivery Slot</h3>
        <div role="radiogroup" aria-label="Delivery slot" className="space-y-3">
          {SLOTS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={slot === option.id}
              onClick={() => {
                onSlotChange(option.id);
                setProblem('');
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-[14px] border p-3.5 text-left ${choice(slot === option.id)}`}
            >
              <span>
                <span className="block text-sm font-bold text-[#111827]">{option.title}</span>
                <span className={`mt-0.5 block ${META}`}>{option.subtitle}</span>
              </span>
              <span className="shrink-0 text-xs font-bold text-[#15803D]">{option.eta}</span>
            </button>
          ))}
        </div>

        <h3 className={`pt-3 ${HEADING}`}>
          3. {pickup ? 'Note for the Shop' : 'Delivery Preferences'}
        </h3>
        {!pickup && (
          <div className="flex flex-wrap gap-2">
            {PREFERENCES.map((preference) => {
              const active = preferences.includes(preference);
              return (
                <button
                  key={preference}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onPreferencesChange(
                      active
                        ? preferences.filter((p) => p !== preference)
                        : [...preferences, preference]
                    )
                  }
                  className={`rounded-full border px-3 py-1.5 text-xs ${
                    active
                      ? 'border-[#15803D] bg-[#ECFDF5] font-bold text-[#14532D]'
                      : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#BBF7D0]'
                  }`}
                >
                  {active && '✓ '}
                  {preference}
                </button>
              );
            })}
          </div>
        )}
        <input
          type="text"
          aria-label="Note"
          maxLength={300}
          value={note}
          onChange={(e) => onNoteChange(e.target.value)}
          placeholder={
            pickup ? 'Optional note for the shop' : 'Optional note for rider (e.g., green gate)'
          }
          className={INPUT}
        />
      </div>

      <div className={FOOTER}>
        {problem && (
          <p role="alert" className={`mb-2.5 ${ERROR}`}>
            {problem}
          </p>
        )}
        <button type="button" onClick={handleContinue} className={PRIMARY}>
          Proceed to Payment • {formatRupees(total)}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </>
  );
}

function AddressForm({
  contact,
  onSave,
}: {
  contact: Contact;
  onSave: (address: NewAddress) => Promise<void>;
}) {
  const [draft, setDraft] = useState<NewAddress>({
    label: 'Home',
    recipient: contact.name,
    phone: contact.phone,
    line: '',
    landmark: '',
    pincode: '',
  });
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  const field = (key: keyof NewAddress, placeholder: string, extra = {}) => (
    <input
      type="text"
      aria-label={placeholder}
      value={draft[key]}
      onChange={(e) => {
        setDraft({ ...draft, [key]: e.target.value });
        setProblem('');
      }}
      placeholder={placeholder}
      className={INPUT}
      {...extra}
    />
  );

  async function handleSave() {
    if (saving) return;
    const phone = normalisePhone(draft.phone);
    const address = {
      label: draft.label.trim() || 'Saved',
      recipient: draft.recipient.trim(),
      phone: phone ?? '',
      line: draft.line.trim(),
      landmark: draft.landmark.trim(),
      pincode: draft.pincode.trim(),
    };
    if (!address.recipient) return setProblem('Enter the name.');
    if (!phone) return setProblem('Enter a 10-digit phone number.');
    if (address.line.length < 5) return setProblem('Enter your house and street.');
    if (!/^[1-9]\d{5}$/.test(address.pincode)) return setProblem('Enter a 6-digit pincode.');
    setSaving(true);
    try {
      await onSave(address);
    } catch (error) {
      setProblem(errorMessage(error));
      setSaving(false);
    }
  }

  return (
    <form
      noValidate
      className="space-y-2 rounded-[14px] border border-[#BBF7D0] bg-white p-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        void handleSave();
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        {field('recipient', 'Name', { autoComplete: 'name', maxLength: 100 })}
        {field('phone', 'Phone number', { type: 'tel', autoComplete: 'tel' })}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {field('label', 'Label (Home / Work)', { maxLength: 30 })}
        {field('pincode', 'Pincode', {
          inputMode: 'numeric',
          autoComplete: 'postal-code',
          maxLength: 6,
        })}
      </div>
      {field('line', 'House / Flat, Street Name', {
        autoComplete: 'street-address',
        maxLength: 300,
      })}
      {field('landmark', 'Nearby Landmark (optional)', { maxLength: 100 })}
      {problem && (
        <p role="alert" className={ERROR}>
          {problem}
        </p>
      )}
      <button type="submit" disabled={saving} className={`${PRIMARY} !h-11`}>
        {saving ? 'Saving…' : 'Save Address'}
      </button>
    </form>
  );
}
