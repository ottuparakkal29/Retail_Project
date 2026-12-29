import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Crosshair,
  House,
  LoaderCircle,
  Mail,
  MapPin,
  MapPinned,
  Navigation,
  Phone,
  RotateCcw,
  Save,
  Tag,
  Trash2,
  User,
} from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { normalisePhone } from '@/inventory/utils/format';
import { prepareImage } from '@/inventory/utils/image';
import { locationProblem, Place, toPlace } from '@/lib/delivery';

import { Account, saveProfile } from '../data/account';
import { AddressBook } from '../data/useAddressBook';
import { useSlidingPage } from '../useSlidingPage';
import type { PinLabel } from './ProfileMap';

const ProfileMap = lazy(() => import('./ProfileMap'));

const PHOTO_SIDE = 512;
const BOX =
  'h-11 w-full rounded-xl border border-[#D6D3D1] bg-[#FAFAF9] px-3 text-sm font-medium text-[#1C1917] transition-colors placeholder:font-normal placeholder:text-[#78716C] focus:border-[#15803D] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#15803D]/15 disabled:opacity-60';
const TITLE = 'mb-1.5 block text-xs font-semibold text-[#44403C]';
const HEAD_ICON =
  'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]';

const LABELS: { value: PinLabel; Icon: typeof House }[] = [
  { value: 'Home', Icon: House },
  { value: 'Work', Icon: Briefcase },
  { value: 'Other', Icon: Tag },
];

interface Form {
  username: string;
  name: string;
  phone: string;
  label: string;
  line: string;
  city: string;
  pincode: string;
  landmark: string;
}

interface CustomerProfilePageProps {
  account: Account;
  addressBook: AddressBook;
  /** Loads the account again after it was saved. */
  onSaved: () => Promise<void>;
  onToast: (text: string, tone?: 'success' | 'info') => void;
  onTrackOrders: () => void;
  /** Called when the page has finished sliding away. */
  onClose: () => void;
}

function initials(name: string): string {
  const [first = '', second = ''] = name.trim().split(/\s+/);
  return (second ? `${[...first][0]}${[...second][0]}` : first.slice(0, 2)).toUpperCase() || 'CU';
}

const rounded = ({ lat, lng }: Place): Place => ({
  lat: Number(lat.toFixed(6)),
  lng: Number(lng.toFixed(6)),
});

export function CustomerProfilePage({
  account,
  addressBook,
  onSaved,
  onToast,
  onTrackOrders,
  onClose,
}: CustomerProfilePageProps) {
  const wantsOrders = useRef(false);
  const handleClosed = useCallback(() => {
    onClose();
    if (wantsOrders.current) onTrackOrders();
  }, [onClose, onTrackOrders]);
  const { goBack, backRef, pageClass } = useSlidingPage('freshcartProfile', handleClosed);

  const { addresses, selected: address } = addressBook;
  const saved: Form = {
    username: account.username,
    name: account.name,
    phone: account.phone,
    label: address?.label ?? 'Home',
    // Typed when they signed up, before there were saved addresses.
    line: address?.line ?? (addresses ? account.address : ''),
    city: address?.city ?? '',
    pincode: address?.pincode ?? '',
    landmark: address?.landmark ?? '',
  };
  // Only what the customer changed, so that nothing they type is lost when the rest loads.
  const [edits, setEdits] = useState<Partial<Form>>({});
  const form = { ...saved, ...edits };
  /** A new photo; null takes the photo away, undefined keeps it. */
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null | undefined>(undefined);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState<'' | 'profile' | 'place'>('');
  // State updates too late to stop a second click in the same moment; a ref does not.
  const busy = useRef(false);
  const problemRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (problem) problemRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [problem]);
  // The browser keeps the picture in memory until its address is given back.
  const photoUrl = photo?.url;
  useEffect(
    () => () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
    },
    [photoUrl]
  );

  const savedPlace = toPlace(address?.lat, address?.lng);
  const [movedPlace, setMovedPlace] = useState<Place | null>(null);
  const [newNote, setNewNote] = useState<string | null>(null);
  const [placeStatus, setPlaceStatus] = useState('');
  const [locating, setLocating] = useState(false);
  const [copied, setCopied] = useState(false);
  const place = movedPlace ?? savedPlace;
  const note = newNote ?? address?.pin_note ?? '';
  const isPlaceSaved = !!savedPlace && !movedPlace && note.trim() === (address?.pin_note ?? '');

  const isDirty =
    photo !== undefined ||
    (Object.keys(edits) as (keyof Form)[]).some((key) => form[key].trim() !== saved[key].trim());
  const avatar = photo === undefined ? account.avatarUrl : photo?.url;
  const username = form.username.trim().replace(/^@+/, '').toLowerCase();
  const pinLabel = LABELS.find(({ value }) => value === form.label)?.value ?? 'Other';
  const missing = [
    !form.name.trim() && 'Name',
    !form.phone.trim() && 'Phone',
    !!addresses && !form.line.trim() && 'Address',
    !!addresses && !form.pincode.trim() && 'PIN code',
  ].filter(Boolean);

  const change = (values: Partial<Form>) => {
    setEdits((prev) => ({ ...prev, ...values }));
    setProblem('');
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const blob = await prepareImage(file, PHOTO_SIDE);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
      onToast('Photo ready. Press Save Profile to keep it.', 'info');
    } catch (error) {
      onToast(errorMessage(error), 'info');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy.current) return;
    if (!isDirty) return onToast('Everything is saved already.', 'info');
    const phone = normalisePhone(form.phone);
    const line = form.line.trim();
    const pincode = form.pincode.trim();
    const city = form.city.trim();
    const landmark = form.landmark.trim();
    // An address is needed only once a part of it is typed.
    const hasAddress =
      !!address ||
      ['line', 'pincode', 'city', 'landmark'].some((key) => edits[key as keyof Form]?.trim());
    if (username && !/^[a-z0-9_.]{3,30}$/.test(username))
      return setProblem('A username has 3 to 30 letters, numbers, dots or _.');
    if (form.name.trim().length < 2) return setProblem('Enter your name.');
    if (!phone) return setProblem('Enter a 10-digit phone number.');
    if (hasAddress && line.length < 5) return setProblem('Enter your house and street.');
    if (hasAddress && !/^[1-9]\d{5}$/.test(pincode)) return setProblem('Enter a 6-digit PIN code.');
    if (hasAddress && !addresses)
      return setProblem('Your addresses are still loading. Try again in a moment.');
    busy.current = true;
    setSaving('profile');
    setProblem('');
    try {
      const name = form.name.trim();
      await saveProfile(account, { username, name, phone, photo: photo && photo.blob });
      if (hasAddress) {
        const parts = { label: form.label.trim() || 'Home', line, city, pincode, landmark };
        if (address) {
          // An address for someone else keeps their name and number.
          const isOwn = address.recipient === account.name && address.phone === account.phone;
          await addressBook.update(
            address.id,
            isOwn ? { ...parts, recipient: name, phone } : parts
          );
        } else
          await addressBook.add({
            ...parts,
            recipient: name,
            phone,
            lat: movedPlace?.lat ?? null,
            lng: movedPlace?.lng ?? null,
            pin_note: note.trim(),
          });
      }
      if (hasAddress && !address) {
        setMovedPlace(null);
        setNewNote(null);
      }
      await onSaved();
      setEdits({});
      setPhoto(undefined);
      onToast('Your profile is saved.');
    } catch (error) {
      setProblem(errorMessage(error));
    }
    busy.current = false;
    setSaving('');
  };

  const move = (to: Place) => {
    setMovedPlace(rounded(to));
    setPlaceStatus('Pin moved. Press Save Location to keep this place.');
  };

  const findMe = () => {
    if (!navigator.geolocation) return setPlaceStatus(locationProblem(null));
    setLocating(true);
    setPlaceStatus('Finding you…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        setMovedPlace(rounded({ lat: coords.latitude, lng: coords.longitude }));
        setPlaceStatus('Found you. Press Save Location to keep this place.');
      },
      (error) => {
        setLocating(false);
        setPlaceStatus(locationProblem(error));
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const savePlace = async () => {
    if (busy.current) return;
    if (!place) return setPlaceStatus('Tap the map or use your GPS to set the pin first.');
    if (!address)
      return setPlaceStatus(
        'Fill in your address and press Save Profile. The pin is saved with it.'
      );
    if (isPlaceSaved) return setPlaceStatus('This location is saved already.');
    busy.current = true;
    setSaving('place');
    try {
      await addressBook.update(address.id, { ...place, pin_note: note.trim() });
      setMovedPlace(null);
      setNewNote(null);
      setPlaceStatus('Delivery location saved.');
      onToast('Your delivery location is saved.');
    } catch (error) {
      setPlaceStatus(errorMessage(error));
    }
    busy.current = false;
    setSaving('');
  };

  const copyPlace = () => {
    if (!place) return;
    const text = `${place.lat.toFixed(6)}, ${place.lng.toFixed(6)}`;
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      },
      () => onToast(text, 'info')
    );
  };

  const field = (
    key: Exclude<keyof Form, 'label'>,
    title: React.ReactNode,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
    mark?: React.ReactNode
  ) => (
    <label className="block">
      <span className={TITLE}>{title}</span>
      <span className="relative block">
        {mark && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#A8A29E]"
          >
            {mark}
          </span>
        )}
        <input
          type="text"
          maxLength={100}
          disabled={!!saving}
          value={form[key]}
          onChange={(e) => change({ [key]: e.target.value })}
          {...props}
          className={`${BOX} ${mark ? 'pl-9' : ''} ${props.className ?? ''}`}
        />
      </span>
    </label>
  );
  const optional = <span className="font-normal text-[#78716C]">(optional)</span>;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-profile-title"
      className={`${pageClass} no-scrollbar text-[#1C1917]`}
    >
      <header className="sticky top-0 z-20 border-b border-[#E5E7EB] bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center px-4 sm:px-6">
          <button
            ref={backRef}
            type="button"
            onClick={goBack}
            className="-ml-2 inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-semibold text-[#44403C] transition-colors hover:bg-[#F0FDF4] hover:text-[#15803D]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to the shop
          </button>
        </div>
      </header>

      <main className="animate-rise-in mx-auto max-w-[1200px] px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1
              id="customer-profile-title"
              className="font-display text-2xl font-extrabold tracking-tight sm:text-[28px]"
            >
              My Profile
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              Your contact details, delivery address and the pin at your door.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              wantsOrders.current = true;
              goBack();
            }}
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 text-xs font-semibold text-[#15803D] transition-colors hover:bg-[#DCFCE7]"
          >
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            Track My Order
          </button>
        </div>

        <section
          aria-label="Overview"
          className="mt-6 flex flex-col gap-5 rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:p-6"
        >
          <div className="flex min-w-0 items-center gap-4">
            <div className="relative shrink-0">
              {avatar ? (
                <img
                  src={avatar}
                  alt="Your profile photo"
                  className="h-18 w-18 rounded-2xl border border-[#E5E7EB] object-cover"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-18 w-18 items-center justify-center rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] font-display text-xl font-extrabold text-[#15803D]"
                >
                  {initials(form.name || username)}
                </span>
              )}
              <label className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-[#15803D] text-white shadow-sm transition-colors focus-within:ring-3 focus-within:ring-[#15803D]/30 hover:bg-[#166534]">
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                <input
                  type="file"
                  accept="image/*"
                  aria-label="Upload profile photo"
                  disabled={!!saving}
                  onChange={(e) => {
                    void pickPhoto(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                  className="sr-only"
                />
              </label>
            </div>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="min-w-0 break-words text-lg font-bold">
                  {form.name || 'Customer'}
                </span>
                {username && (
                  <span className="font-mono text-xs font-medium text-[#78716C]">@{username}</span>
                )}
              </p>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#57534E]">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-[#A8A29E]" aria-hidden="true" />
                  <span className="truncate">{account.email}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Phone className="h-3.5 w-3.5 text-[#A8A29E]" aria-hidden="true" />
                  {form.phone || 'No phone added'}
                </span>
              </p>
              {avatar && (
                <button
                  type="button"
                  disabled={!!saving}
                  onClick={() => setPhoto(account.avatarUrl ? null : undefined)}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#78716C] hover:text-[#DC2626]"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  Remove photo
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-col items-start gap-1 border-t border-[#F5F5F4] pt-4 text-xs sm:items-end sm:border-t-0 sm:pt-0">
            {savedPlace ? (
              <>
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#15803D]">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Delivery location saved
                </span>
                <span className="text-[#57534E]">
                  {[address?.label, address?.city].filter(Boolean).join(' · ')}
                </span>
              </>
            ) : (
              addresses && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#B45309]">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  Location pin not saved yet
                </span>
              )
            )}
          </div>
        </section>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            noValidate
            aria-label="Account and address"
            onSubmit={(e) => void handleSave(e)}
            className="rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-xs sm:p-6"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#F5F5F4] pb-4">
              <div className="flex items-center gap-2.5">
                <span className={HEAD_ICON}>
                  <User className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-bold">Account &amp; Address</h2>
                  <p className="text-xs text-[#78716C]">Used for your orders and delivery calls</p>
                </div>
              </div>
              {isDirty && (
                <span className="text-right text-[11px] font-semibold text-[#B45309]">
                  Unsaved changes
                </span>
              )}
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {field(
                'username',
                <>Username {optional}</>,
                {
                  maxLength: 31,
                  autoCapitalize: 'none',
                  autoComplete: 'username',
                  placeholder: 'anjali_menon',
                },
                <span className="font-mono text-sm">@</span>
              )}
              {field('name', 'Full Name', { autoComplete: 'name', placeholder: 'Anjali Menon' })}
              <label className="block">
                <span className={TITLE}>Email Address</span>
                <span className="relative block">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A8A29E]"
                    aria-hidden="true"
                  />
                  <input
                    type="email"
                    readOnly
                    value={account.email}
                    className={`${BOX} !bg-[#F5F5F4] pl-9 !text-[#57534E]`}
                  />
                </span>
                <span className="mt-1 block text-[11px] text-[#78716C]">You sign in with it</span>
              </label>
              {field(
                'phone',
                'Phone Number',
                { type: 'tel', maxLength: 20, autoComplete: 'tel', className: 'tabular-nums' },
                <Phone className="h-4 w-4" />
              )}
              <div className="sm:col-span-2">
                <p className={TITLE}>Address Label</p>
                <div role="group" aria-label="Address label" className="grid grid-cols-3 gap-2">
                  {LABELS.map(({ value, Icon }) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={pinLabel === value}
                      disabled={!!saving}
                      onClick={() => pinLabel !== value && change({ label: value })}
                      className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                        pinLabel === value
                          ? 'border-[#15803D] bg-[#F0FDF4] text-[#14532D] shadow-xs'
                          : 'border-[#E5E7EB] bg-white text-[#57534E] hover:bg-[#FAFAF9]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {value}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block sm:col-span-2">
                <span className={TITLE}>Delivery Address</span>
                <textarea
                  rows={3}
                  maxLength={300}
                  autoComplete="street-address"
                  disabled={!!saving}
                  value={form.line}
                  onChange={(e) => change({ line: e.target.value })}
                  placeholder="House number, flat, street name, locality…"
                  className={`${BOX} no-scrollbar !h-auto resize-none py-2.5 leading-relaxed`}
                />
              </label>
              {field('city', 'City / Area', { placeholder: 'Chelakkara, Thrissur' })}
              {field('pincode', 'PIN Code', {
                inputMode: 'numeric',
                autoComplete: 'postal-code',
                // Room for a pasted "680 586".
                maxLength: 12,
                placeholder: '680586',
                className: 'font-mono tabular-nums',
                onChange: (e) => change({ pincode: e.target.value.replace(/\D/g, '').slice(0, 6) }),
              })}
              <div className="sm:col-span-2">
                {field('landmark', <>Landmark {optional}</>, {
                  placeholder: 'Near temple, gate color, shop name…',
                })}
              </div>
            </div>

            {missing.length > 0 && !problem && (
              <p className="mt-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs font-medium text-[#92400E]">
                Still missing: {missing.join(', ')}.
              </p>
            )}
            {problem && (
              <p
                ref={problemRef}
                role="alert"
                className="mt-4 scroll-my-24 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
              >
                {problem}
              </p>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-[#F5F5F4] pt-4">
              {isDirty && (
                <button
                  type="button"
                  disabled={!!saving}
                  onClick={() => {
                    setEdits({});
                    setPhoto(undefined);
                    setProblem('');
                  }}
                  className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E5E7EB] bg-white px-4 text-xs font-semibold text-[#57534E] transition-colors hover:bg-[#F5F5F4] hover:text-[#1C1917]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset
                </button>
              )}
              <button
                type="submit"
                disabled={!!saving}
                className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl bg-[#15803D] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {saving === 'profile' ? 'Saving…' : 'Save Profile'}
              </button>
            </div>
          </form>

          <section
            aria-label="Saved delivery location"
            className="flex flex-col rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-xs sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F5F5F4] pb-4">
              <div className="flex items-center gap-2.5">
                <span className={HEAD_ICON}>
                  <MapPinned className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-bold">Saved Delivery Location</h2>
                  <p className="text-xs text-[#78716C]">Tap the map or drag the pin to your gate</p>
                </div>
              </div>
              {isPlaceSaved ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D]">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Saved
                </span>
              ) : (
                <span className="text-[11px] font-semibold text-[#B45309]">Pin not saved</span>
              )}
            </div>

            <div className="relative isolate mt-4 h-[290px] w-full overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F0FDF4]">
              <Suspense fallback={null}>
                <ProfileMap value={place} label={pinLabel} onChange={move} />
              </Suspense>
              <button
                type="button"
                onClick={findMe}
                disabled={locating}
                className="absolute bottom-3 left-3 z-10 inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold shadow-md transition-colors hover:bg-[#F0FDF4] hover:text-[#15803D] disabled:opacity-70"
              >
                {locating ? (
                  <LoaderCircle
                    className="h-3.5 w-3.5 animate-spin text-[#15803D]"
                    aria-hidden="true"
                  />
                ) : (
                  <Crosshair className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                )}
                {locating ? 'Locating…' : 'Use Current GPS'}
              </button>
            </div>
            <p role="status" className="mt-2.5 min-h-4 text-xs font-medium text-[#57534E]">
              {placeStatus}
            </p>

            <label className="mt-3 block">
              <span className={TITLE}>Location Note {optional}</span>
              <input
                type="text"
                maxLength={100}
                disabled={!!saving}
                value={note}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="e.g., Main Gate, Rose Garden Lane"
                className={BOX}
              />
            </label>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#FAFAF9] px-4 py-3">
              <dl className="grid grid-cols-2 gap-x-6">
                {(['lat', 'lng'] as const).map((key) => (
                  <div key={key}>
                    <dt className="text-[11px] font-semibold text-[#78716C]">
                      {key === 'lat' ? 'Latitude' : 'Longitude'}
                    </dt>
                    <dd className="font-mono text-xs font-semibold tabular-nums">
                      {place ? place[key].toFixed(6) : 'Not set'}
                    </dd>
                  </div>
                ))}
              </dl>
              <button
                type="button"
                disabled={!place}
                onClick={copyPlace}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[11px] font-semibold text-[#57534E] transition-colors hover:bg-[#F5F5F4] hover:text-[#1C1917] disabled:opacity-50"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-[#15803D]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3" aria-hidden="true" />
                )}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-5">
              <span className="text-[11px] text-[#78716C]">
                The rider sees this pin on the map.
              </span>
              <button
                type="button"
                disabled={!!saving}
                onClick={() => void savePlace()}
                className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl bg-[#15803D] px-6 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#166534] disabled:opacity-60"
              >
                <MapPin className="h-4 w-4" aria-hidden="true" />
                {saving === 'place' ? 'Saving…' : 'Save Location'}
              </button>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
