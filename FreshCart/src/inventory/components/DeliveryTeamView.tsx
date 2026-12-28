import React, { lazy, Suspense, useState } from 'react';
import { Bike, Check, Copy, UserPlus } from 'lucide-react';

import {
  addDeliveryPerson,
  DeliveryPerson,
  DeliveryTeam,
  Place,
  removeDeliveryPerson,
  resetDeliveryCode,
  saveShopPin,
  toPlace,
} from '@/lib/delivery';

import { errorMessage } from '../api';
import { normalisePhone } from '../utils/format';

const PinPicker = lazy(() => import('@/delivery/components/PinPicker'));

interface DeliveryTeamViewProps {
  /** null until it has loaded. */
  team: DeliveryTeam | null;
  problem: string;
  onChanged: () => Promise<void>;
}

const CARD = 'rounded-lg border border-slate-200 bg-white p-4 sm:p-5';
const INPUT =
  'mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15';
const GREEN =
  'inline-flex items-center justify-center gap-2 rounded-md bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-60';
const PLAIN =
  'inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60';

/** The shop's delivery people and the shop's place on the map. */
export const DeliveryTeamView: React.FC<DeliveryTeamViewProps> = ({ team, problem, onChanged }) => (
  <div className="space-y-6">
    <div className="animate-rise-in">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Delivery Team</h1>
      <p className="mt-1 text-sm text-slate-600">
        Add the people who deliver your orders. You choose one of them when you send an order.
      </p>
    </div>
    {!team ? (
      <p role={problem ? 'alert' : 'status'} className={`text-sm text-slate-600 ${CARD}`}>
        {problem || 'Loading your team…'}
      </p>
    ) : (
      <div className="animate-rise-in grid items-start gap-6 lg:grid-cols-2">
        <section className={CARD}>
          <h2 className="text-base font-semibold text-slate-900">Your people</h2>
          {team.people.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">
              Nobody yet. Until you add someone, your shop delivers its own orders.
            </p>
          ) : (
            <ul aria-label="Delivery people" className="mt-2 divide-y divide-slate-200">
              {team.people.map((person) => (
                <PersonRow key={person.id} person={person} onChanged={onChanged} />
              ))}
            </ul>
          )}
          <AddForm onChanged={onChanged} />
        </section>
        <ShopPin saved={toPlace(team.shop_lat, team.shop_lng)} onChanged={onChanged} />
      </div>
    )}
  </div>
);

const PersonRow: React.FC<{ person: DeliveryPerson; onChanged: () => Promise<void> }> = ({
  person,
  onChanged,
}) => {
  const [asking, setAsking] = useState<'code' | 'remove' | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const [copied, setCopied] = useState(false);

  const run = async (work: () => Promise<void>) => {
    setSaving(true);
    setProblem('');
    try {
      await work();
    } catch (error) {
      setProblem(errorMessage(error));
    }
    await onChanged();
    setAsking(null);
    setSaving(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        `Join my shop on FreshCart: open ${window.location.origin}/delivery, sign in and enter the code ${person.code}`
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setProblem('It could not be copied. Read the code to them.');
    }
  };

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold text-slate-900">{person.name}</p>
          <p className="text-[13px] text-slate-600">
            <span className="font-mono">{person.phone}</span> ·{' '}
            {person.joined
              ? person.open_orders > 0
                ? `Delivering ${person.open_orders} ${person.open_orders === 1 ? 'order' : 'orders'}`
                : 'Joined, free now'
              : 'Has not joined yet'}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              // Someone who has not joined loses nothing with a new code.
              person.joined ? setAsking('code') : void run(() => resetDeliveryCode(person.id))
            }
            className={PLAIN}
          >
            New code
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => setAsking('remove')}
            className={`${PLAIN} hover:border-red-300 hover:text-red-700`}
          >
            Remove
          </button>
        </div>
      </div>
      {person.code && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5">
          <p className="text-[13px] text-emerald-900">
            Join code{' '}
            <b
              className="ml-1 font-mono text-lg tracking-widest"
              aria-label={`Code ${person.code}`}
            >
              {person.code}
            </b>
          </p>
          <button type="button" onClick={() => void copy()} className={PLAIN}>
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied' : 'Copy message'}
          </button>
        </div>
      )}
      {asking && (
        <div className="mt-3 flex flex-wrap items-center gap-2.5 rounded-md bg-slate-50 px-3.5 py-3 text-[13px] text-slate-700">
          <span className="grow">
            {asking === 'code'
              ? 'They are signed out of your shop until they enter the new code.'
              : 'They can no longer see your orders.'}
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              void run(() =>
                asking === 'code' ? resetDeliveryCode(person.id) : removeDeliveryPerson(person.id)
              )
            }
            className="rounded-md bg-red-700 px-3 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-60"
          >
            {asking === 'code' ? 'Yes, make a new code' : 'Yes, remove'}
          </button>
          <button type="button" onClick={() => setAsking(null)} className={PLAIN}>
            Go back
          </button>
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {problem}
        </p>
      )}
    </li>
  );
};

const AddForm: React.FC<{ onChanged: () => Promise<void> }> = ({ onChanged }) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const digits = normalisePhone(phone);
    if (!name.trim()) return setProblem('Enter the name.');
    if (!digits) return setProblem('Enter a 10-digit phone number.');
    setSaving(true);
    setProblem('');
    try {
      await addDeliveryPerson(name.trim(), digits);
      setName('');
      setPhone('');
      await onChanged();
    } catch (error) {
      setProblem(errorMessage(error));
    }
    setSaving(false);
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="mt-4 border-t border-slate-200 pt-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium text-slate-700">
          Name
          <input
            type="text"
            maxLength={60}
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={INPUT}
          />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Phone number
          <input
            type="tel"
            autoComplete="off"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={INPUT}
          />
        </label>
      </div>
      {problem && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {problem}
        </p>
      )}
      <button type="submit" disabled={saving} className={`mt-3 w-full sm:w-auto ${GREEN}`}>
        <UserPlus className="h-4 w-4" />
        {saving ? 'Adding…' : 'Add delivery person'}
      </button>
      <p className="mt-3 flex gap-2 text-[13px] text-slate-600">
        <Bike className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        The customer sees this name and phone number while the order is on the way.
      </p>
    </form>
  );
};

const ShopPin: React.FC<{ saved: Place | null; onChanged: () => Promise<void> }> = ({
  saved,
  onChanged,
}) => {
  const [moved, setMoved] = useState<Place | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!moved) return;
    setSaving(true);
    setProblem('');
    try {
      await saveShopPin(moved);
      await onChanged();
      setMoved(null);
    } catch (error) {
      setProblem(errorMessage(error));
    }
    setSaving(false);
  };

  return (
    <section className={CARD}>
      <h2 className="text-base font-semibold text-slate-900">Your shop on the map</h2>
      <p className="mb-4 mt-1 text-sm text-slate-600">
        {saved
          ? 'Customers see your shop here when they follow an order.'
          : 'Set this once, while you are at the shop, so that customers can follow an order.'}
      </p>
      <Suspense fallback={<div className="h-72 rounded-xl bg-slate-100" />}>
        <PinPicker kind="shop" value={moved ?? saved} onChange={setMoved} />
      </Suspense>
      {problem && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {problem}
        </p>
      )}
      {moved && (
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className={`mt-3 w-full sm:w-auto ${GREEN}`}
        >
          {saving ? 'Saving…' : 'Save shop location'}
        </button>
      )}
    </section>
  );
};
