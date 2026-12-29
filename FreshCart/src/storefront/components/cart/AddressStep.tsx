import { lazy, Suspense, useState } from 'react';
import { ArrowRight, Check, Clock, House, MapPin, Plus, Store, Trash2, X } from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { normalisePhone } from '@/inventory/utils/format';
import { Place, toPlace } from '@/lib/delivery';
import { DELIVERY_SLOTS, DeliverySlot } from '@/lib/orders';

import { formatAddress, NewAddress, SavedAddress } from '../../data/addresses';
import { CheckoutLayout, Summary } from './CheckoutLayout';
import { choice, ERROR, HEADING, INPUT, META, OUTLINE, PRIMARY } from './styles';

const PinPicker = lazy(() => import('@/delivery/components/PinPicker'));

export type SlotChoice = DeliverySlot | 'pickup';

export interface Contact {
  name: string;
  phone: string;
}

interface AddressStepProps {
  summary: Summary;
  /** null until they have loaded. */
  addresses: SavedAddress[] | null;
  addressId: string | null;
  onSelectAddress: (id: string) => void;
  onSaveAddress: (address: NewAddress) => Promise<void>;
  onSetPin: (id: string, pin: Place) => Promise<void>;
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
  onContinue: () => void;
}

const PREFERENCES = [
  'Leave at front door',
  'Ring bell once',
  'Call on arrival',
  'Avoid plastic bag',
];

export const SLOTS: { id: SlotChoice; title: string; subtitle: string; eta: string }[] = [
  ...DELIVERY_SLOTS,
  {
    id: 'pickup',
    title: 'Collect from Shop',
    subtitle: 'Pick it up yourself · No delivery fee',
    eta: 'When ready',
  },
];

export function AddressStep({
  summary,
  addresses,
  addressId,
  onSelectAddress,
  onSaveAddress,
  onSetPin,
  onRemoveAddress,
  contact,
  onContactChange,
  slot,
  onSlotChange,
  preferences,
  onPreferencesChange,
  note,
  onNoteChange,
  onContinue,
}: AddressStepProps) {
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState('');
  const pickup = slot === 'pickup';
  const showForm = adding || addresses?.length === 0;
  const chosen = addresses?.find((address) => address.id === addressId);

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
    <CheckoutLayout
      summary={summary}
      problem={problem}
      action={
        <>
          Proceed to Payment
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </>
      }
      onAction={handleContinue}
      footnote={`Secure checkout · Pay cash ${pickup ? 'at the shop' : 'on delivery'}`}
    >
      <div className="flex items-center justify-between">
        <h3 className={HEADING}>1. {pickup ? 'Who Is Collecting' : 'Select Delivery Address'}</h3>
        {!pickup && !!addresses?.length && (
          <button
            type="button"
            onClick={() => {
              setAdding(!adding);
              setProblem('');
            }}
            className="flex items-center gap-1.5 py-1 text-xs font-bold text-[#15803D] hover:underline"
          >
            {adding ? (
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {adding ? 'Cancel' : 'Add New Address'}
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
            <div role="radiogroup" aria-label="Address" className="grid gap-3 sm:grid-cols-2">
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
                      className="block h-full w-full p-4 text-left"
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-bold text-[#111827]">
                          <House
                            className="h-3.5 w-3.5 shrink-0 text-[#15803D]"
                            aria-hidden="true"
                          />
                          <span className="truncate">{address.label}</span>
                        </span>
                        <span
                          aria-hidden="true"
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                            active ? 'bg-[#15803D] text-white' : 'border border-[#D1D5DB]'
                          }`}
                        >
                          {active && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                        </span>
                      </span>
                      <span className="mt-1.5 block break-words text-xs font-semibold text-[#111827]">
                        {address.recipient} · +91 {address.phone.slice(0, 5)}{' '}
                        {address.phone.slice(5)}
                      </span>
                      <span className={`mt-1 block break-words pr-6 leading-[18px] ${META}`}>
                        {formatAddress(address)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemove(address.id)}
                      aria-label={`Remove address ${address.label}`}
                      className="absolute bottom-2 right-2 rounded-md p-2 text-[#9CA3AF] hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          {!showForm && chosen && <AddressPin key={chosen.id} address={chosen} onSave={onSetPin} />}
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
      <div role="radiogroup" aria-label="Delivery slot" className="space-y-2.5">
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
            className={`flex w-full items-center gap-3 rounded-[14px] border px-4 py-3.5 text-left ${choice(slot === option.id)}`}
          >
            <span
              className={`flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] ${
                slot === option.id ? 'bg-[#15803D] text-white' : 'bg-[#ECFDF5] text-[#15803D]'
              }`}
            >
              {option.id === 'pickup' ? (
                <Store className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Clock className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-[#111827]">{option.title}</span>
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
                    ? 'border-[#15803D] bg-[#ECFDF5] font-semibold text-[#14532D]'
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
          pickup
            ? 'Optional note for the shop'
            : 'Optional note for rider (e.g., gate code, green gate)'
        }
        className={INPUT}
      />
    </CheckoutLayout>
  );
}

function Map(props: { value: Place | null; onChange: (place: Place) => void }) {
  return (
    <Suspense fallback={<div className="h-72 rounded-xl bg-stone-100" />}>
      <PinPicker kind="home" {...props} />
    </Suspense>
  );
}

/** Adds or changes the pin of a saved address. */
function AddressPin({
  address,
  onSave,
}: {
  address: SavedAddress;
  onSave: (id: string, pin: Place) => Promise<void>;
}) {
  const saved = toPlace(address.lat, address.lng);
  const [open, setOpen] = useState(false);
  const [moved, setMoved] = useState<Place | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!moved || saving) return;
    setSaving(true);
    setProblem('');
    try {
      await onSave(address.id, moved);
      setMoved(null);
      setOpen(false);
    } catch (error) {
      setProblem(errorMessage(error));
    }
    setSaving(false);
  }

  return (
    <div className="space-y-3 rounded-[14px] border border-[#E5E7EB] bg-white p-3.5">
      <div className="flex items-center gap-2.5">
        <MapPin className="h-4 w-4 shrink-0 text-[#15803D]" aria-hidden="true" />
        <p className={`min-w-0 flex-1 ${META}`}>
          {saved
            ? 'The rider can see this address on the map.'
            : 'Help the rider find you, and follow your order on a map.'}
        </p>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            setMoved(null);
          }}
          className="shrink-0 py-1 text-xs font-bold text-[#15803D] hover:underline"
        >
          {open ? 'Close' : saved ? 'Change' : 'Add location'}
        </button>
      </div>
      {open && <Map value={moved ?? saved} onChange={setMoved} />}
      {problem && (
        <p role="alert" className={ERROR}>
          {problem}
        </p>
      )}
      {open && moved && (
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className={`${PRIMARY} !h-11`}
        >
          {saving ? 'Saving…' : 'Save location'}
        </button>
      )}
    </div>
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
    city: '',
    pincode: '',
    lat: null,
    lng: null,
    pin_note: '',
  });
  const [showMap, setShowMap] = useState(false);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  const field = (
    key: Exclude<keyof NewAddress, 'lat' | 'lng'>,
    placeholder: string,
    extra = {}
  ) => (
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
      city: draft.city.trim(),
      pincode: draft.pincode.trim(),
      lat: draft.lat,
      lng: draft.lng,
      pin_note: draft.pin_note,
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
      {showMap ? (
        <Map
          value={toPlace(draft.lat, draft.lng)}
          onChange={({ lat, lng }) => setDraft((prev) => ({ ...prev, lat, lng }))}
        />
      ) : (
        <button type="button" onClick={() => setShowMap(true)} className={`w-full ${OUTLINE}`}>
          <MapPin className="mr-2 h-4 w-4 text-[#15803D]" aria-hidden="true" />
          Set location on map (optional)
        </button>
      )}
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
