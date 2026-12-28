import React, { useEffect, useState } from 'react';
import { FileCheck2, Upload } from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { INPUT, LABEL } from '@/inventory/components/team/styles';

import { BUSINESS_TYPES, DISTRICTS, loadTaluks, ShopDetails } from './accountApi';

interface ShopFieldsProps {
  shop: ShopDetails;
  licence: File | null;
  disabled: boolean;
  onChange: (values: Partial<ShopDetails>) => void;
  onLicence: (file: File | null) => void;
}

const HEAD = 'text-xs font-semibold uppercase tracking-wide text-slate-500 sm:col-span-2';
// Otherwise a screen reader reads out every choice as part of the label.
const SELECTS = {
  district: 'District',
  taluk: 'Taluk',
  village: 'Village',
};
const OPTIONAL = <span className="font-normal text-slate-500">(optional)</span>;

/** The boxes about a shop, for signing up and for sending the details again. */
export const ShopFields: React.FC<ShopFieldsProps> = ({
  shop,
  licence,
  disabled,
  onChange,
  onLicence,
}) => {
  // null until the places of the chosen district have loaded.
  const [places, setPlaces] = useState<{
    district: string;
    taluks: Map<string, string[]>;
  } | null>(null);
  const [problem, setProblem] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!shop.district) return;
    let cancelled = false;
    loadTaluks(shop.district).then(
      (taluks) => {
        if (cancelled) return;
        setPlaces({ district: shop.district, taluks });
        setProblem('');
      },
      (error) => {
        if (!cancelled) setProblem(errorMessage(error));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [shop.district, attempt]);

  const taluks = places?.district === shop.district ? places.taluks : null;
  const text = (key: keyof ShopDetails, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <input
      type="text"
      maxLength={100}
      autoComplete="off"
      disabled={disabled}
      value={shop[key]}
      onChange={(e) => onChange({ [key]: e.target.value })}
      className={INPUT}
      {...props}
    />
  );
  const select = (
    key: 'district' | 'taluk' | 'village',
    options: string[],
    waiting: string,
    after: Partial<ShopDetails> = {}
  ) => (
    <select
      aria-label={SELECTS[key]}
      disabled={disabled || options.length === 0}
      value={options.includes(shop[key]) ? shop[key] : ''}
      onChange={(e) => onChange({ ...after, [key]: e.target.value })}
      className={`${INPUT} disabled:text-slate-500`}
    >
      <option value="" disabled>
        {options.length === 0 ? waiting : 'Choose'}
      </option>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );

  return (
    <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <p className={LABEL}>I am a</p>
        <div role="group" aria-label="I am a" className="mt-1.5 grid grid-cols-[auto_auto_auto] gap-2 sm:grid-cols-3">
          {BUSINESS_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={shop.business_type === type}
              disabled={disabled}
              onClick={() => onChange({ business_type: type })}
              className={`h-11 rounded-xl border px-1 text-xs font-semibold transition-colors sm:text-[13px] ${
                shop.business_type === type
                  ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {type}
            </button>
          ))}
        </div>
      </div>
      <p className={`${HEAD} mt-2`}>Your business</p>
      <label className={`${LABEL} sm:col-span-2`}>
        Business name
        {text('business_name', { autoComplete: 'organization' })}
      </label>
      <label className={LABEL}>
        Owner’s name
        {text('contact_name', { autoComplete: 'name' })}
      </label>
      <label className={LABEL}>
        Phone number
        {text('contact_phone', { type: 'tel', autoComplete: 'tel', maxLength: 20 })}
      </label>

      <p className={`${HEAD} mt-2`}>Where it is</p>
      <label className={LABEL}>
        District
        {select('district', DISTRICTS, '', { taluk: '', village: '' })}
      </label>
      <label className={LABEL}>
        Taluk
        {select(
          'taluk',
          [...(taluks?.keys() ?? [])],
          shop.district ? 'Loading…' : 'Choose the district first',
          { village: '' }
        )}
      </label>
      <label className={LABEL}>
        Village
        {select('village', taluks?.get(shop.taluk) ?? [], 'Choose the taluk first')}
      </label>
      <label className={LABEL}>
        Address
        {text('address', {
          maxLength: 300,
          placeholder: 'Building, street, pincode',
          autoComplete: 'street-address',
        })}
      </label>
      {problem && (
        <p role="alert" className="text-[13px] text-red-700 sm:col-span-2">
          {problem}{' '}
          <button
            type="button"
            onClick={() => setAttempt(attempt + 1)}
            className="font-semibold underline"
          >
            Try again
          </button>
        </p>
      )}

      <p className={`${HEAD} mt-2`}>Licence and tax</p>
      <label className={LABEL}>
        Licence number
        {text('license_number', { maxLength: 50 })}
      </label>
      <label className={LABEL}>
        GST number {OPTIONAL}
        {text('gstin', {
          maxLength: 15,
          placeholder: '32ABCDE1234F1Z5',
          onChange: (e) => onChange({ gstin: e.target.value.toUpperCase() }),
        })}
      </label>
      <label className={LABEL}>
        FSSAI number {OPTIONAL}
        {text('fssai_number', { maxLength: 14, inputMode: 'numeric', placeholder: '14 digits' })}
      </label>
      <label className={`${LABEL} min-w-0`}>
        Licence photo or PDF
        <span className="mt-1.5 flex h-11 w-full cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-400 bg-slate-50 px-3 text-sm font-medium text-slate-700 transition-colors focus-within:border-[#15803D] focus-within:ring-4 focus-within:ring-[#16A34A]/15 hover:bg-white">
          {licence ? (
            <FileCheck2 className="h-4 w-4 shrink-0 text-[#15803D]" aria-hidden="true" />
          ) : (
            <Upload className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          )}
          <span className="truncate">{licence ? licence.name : 'Choose a file'}</span>
          <input
            type="file"
            accept="image/*,application/pdf"
            disabled={disabled}
            onChange={(e) => onLicence(e.target.files?.[0] ?? licence)}
            className="sr-only"
          />
        </span>
      </label>
    </div>
  );
};
