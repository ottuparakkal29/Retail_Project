import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Factory,
  Image as ImageIcon,
  Mail,
  MapPin,
  MessageSquareText,
  MessageSquareWarning,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  TriangleAlert,
  Truck,
  Warehouse,
} from 'lucide-react';

import { errorMessage } from '@/inventory/api';
import { Dialog } from '@/inventory/components/team/Dialog';
import { useClosing } from '@/inventory/components/team/useClosing';
import { ToastBanner } from '@/storefront/components/ToastBanner';

import {
  Business,
  BusinessDocument,
  decideBusiness,
  formatDay,
  formatWhen,
  initialsOf,
  loadBusinesses,
  locationOf,
  typeOf,
  useDocumentLinks,
} from './businessApi';
import { DocumentImage, PhotoDialog } from './PhotoDialog';
import { useToast } from './useToast';

type Status = Business['status'];
type Icon = React.ComponentType<{ className?: string }>;

const REFRESH_MS = 30000;
const NO_DOCUMENTS: BusinessDocument[] = [];

const TYPE_ICONS: Record<string, Icon> = {
  Manufacturer: Factory,
  Wholesaler: Warehouse,
  Distributor: Truck,
  Retailer: Store,
};

const SECTIONS: {
  id: Status;
  tab: string;
  Icon: Icon;
  color: string;
  active: string;
  avatar: string;
}[] = [
  {
    id: 'pending',
    tab: 'Pending Approval',
    Icon: Clock,
    color: 'text-[#57534E]',
    active: 'bg-white text-[#1C1917] shadow-xs',
    avatar: 'border-[#E5E7EB] bg-[#FAFAF9] text-[#44403C]',
  },
  {
    id: 'rejected',
    tab: 'Waiting List',
    Icon: TriangleAlert,
    color: 'text-[#B45309]',
    active: 'bg-[#FFFBEB] text-[#92400E] ring-1 ring-[#FDE68A] shadow-xs',
    avatar: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
  },
  {
    id: 'approved',
    tab: 'Approved',
    Icon: CheckCircle2,
    color: 'text-[#15803D]',
    active: 'bg-[#F0FDF4] text-[#14532D] ring-1 ring-[#86EFAC] shadow-xs',
    avatar: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]',
  },
];

const ISSUE_PRESETS = [
  'Uploaded photo is blurry or unreadable. Please upload a clearer photo in bright light.',
  'Trade license photo is cropped or angled. Please capture all four corners flat.',
  'Shop/factory signboard does not match the registered business name.',
  'Wrong document uploaded. Please attach a valid GST certificate or trade license.',
  'License appears expired. Please upload the renewed copy.',
];

/** For the admin: checks the shops that signed up, with their photos and licences. */
export const AdminApprovals: React.FC = () => {
  // null until they have loaded.
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [problem, setProblem] = useState('');
  const [section, setSection] = useState<Status>('pending');
  const [typeFilter, setTypeFilter] = useState('All');
  const [searchText, setSearchText] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);
  /** The shop to inform, with the photos already marked. */
  const [informing, setInforming] = useState<{ id: string; marked: string[] } | null>(null);
  const [reopeningId, setReopeningId] = useState('');
  const [busy, setBusy] = useState(false);
  // State updates too late to stop a second click in the same moment; a ref does not.
  const busyRef = useRef(false);
  const { toast, show, dismiss } = useToast();
  const detailRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(
    () =>
      loadBusinesses().then(
        (loaded) => {
          // A decision that is being saved brings the newer state itself.
          if (busyRef.current) return;
          setBusinesses(loaded);
          setProblem('');
        },
        (error) => setProblem(errorMessage(error))
      ),
    []
  );
  useEffect(() => {
    void refresh();
    const check = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const timer = window.setInterval(check, REFRESH_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [refresh]);

  const all = useMemo(() => businesses ?? [], [businesses]);
  const countOf = (status: Status) => all.filter((b) => b.status === status).length;
  const ofType = (type: string) => all.filter((b) => typeOf(b) === type).length;
  const search = searchText.trim().toLowerCase();
  const visible = all.filter(
    (business) =>
      business.status === section &&
      (typeFilter === 'All' || typeOf(business) === typeFilter) &&
      (!search ||
        [
          business.business_name,
          business.contact_name,
          business.contact_phone,
          business.gstin,
          locationOf(business),
        ].some((text) => text?.toLowerCase().includes(search)))
  );
  const selected = visible.find(({ id }) => id === selectedId) ?? visible[0];
  const documents = selected?.documents ?? NO_DOCUMENTS;
  const links = useDocumentLinks(documents);
  const toInform = all.find(({ id }) => id === informing?.id);

  const openSection = (status: Status) => {
    setSection(status);
    setReopeningId('');
  };

  const select = (id: string) => {
    setSelectedId(id);
    setReopeningId('');
    // On a phone the details are below the list.
    if (window.matchMedia('(max-width: 1023px)').matches)
      window.requestAnimationFrame(() =>
        detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      );
  };

  /** Resolves to a problem, or null when it is saved. */
  const decide = async (
    business: Business,
    decision: 'approve' | 'inform' | 'reopen',
    done: string,
    message?: string,
    documentIds?: string[]
  ): Promise<string | null> => {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    try {
      const saved = await decideBusiness(business.id, decision, message, documentIds);
      setBusinesses((prev) => (prev ?? []).map((b) => (b.id === saved.id ? saved : b)));
      setReopeningId('');
      show(done);
      return null;
    } catch (error) {
      return errorMessage(error);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const decideNow = async (...args: Parameters<typeof decide>) => {
    const failed = await decide(...args);
    if (failed) show(failed, 'info');
  };
  const approve = (business: Business) =>
    decideNow(business, 'approve', `${business.business_name} is approved. Its shop is open now.`);

  const copyNotice = (business: Business) => {
    const text = `Hi ${business.contact_name ?? ''}, reminder from FreshCart about ${business.business_name}: ${business.issue_note ?? 'Please upload the requested document again.'}`;
    navigator.clipboard.writeText(text).then(
      () => show(`Notice copied for ${business.business_name}.`),
      () => show('This browser could not copy the notice.', 'info')
    );
  };

  const TypeIcon = selected ? TYPE_ICONS[typeOf(selected)] : Store;
  const sectionName = SECTIONS.find(({ id }) => id === section)!.tab;
  const kpis = [
    {
      label: 'Pending Approval',
      value: countOf('pending'),
      detail: 'Ready for photo review',
      Icon: Clock,
      box: 'border-[#E5E7EB] bg-white',
      text: 'text-[#78716C]',
      number: 'text-[#1C1917]',
      icon: 'text-[#57534E]',
    },
    {
      label: 'Waiting List',
      value: countOf('rejected'),
      detail: 'Informed of an issue',
      Icon: TriangleAlert,
      box: 'border-[#FDE68A] bg-[#FFFBEB]',
      text: 'text-[#92400E]',
      number: 'text-[#78350F]',
      icon: 'text-[#B45309]',
    },
    {
      label: 'Approved Partners',
      value: countOf('approved'),
      detail: 'Verified & live',
      Icon: CheckCircle2,
      box: 'border-[#BBF7D0] bg-[#F0FDF4]',
      text: 'text-[#166534]',
      number: 'text-[#14532D]',
      icon: 'text-[#15803D]',
    },
    {
      label: 'All Businesses',
      value: all.length,
      detail: `${ofType('Manufacturer')} Mfg · ${ofType('Wholesaler')} Whl · ${ofType('Distributor')} Dst · ${ofType('Retailer')} Ret`,
      Icon: Building2,
      box: 'border-[#E5E7EB] bg-white',
      text: 'text-[#78716C]',
      number: 'text-[#1C1917]',
      icon: 'text-[#15803D]',
    },
  ];

  return (
    <div className="mx-auto w-full max-w-[1320px] px-4 py-6 sm:px-6 sm:py-8">
      <section className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="flex items-center gap-2 text-xs font-medium text-[#57534E]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
            <span className="font-semibold text-[#1C1917]">FreshCart</span>
            <span aria-hidden="true">·</span>
            Partner Verification Desk
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#1C1917] sm:text-3xl">
            Business Approvals
          </h1>
          <p className="mt-1 text-xs text-[#78716C] sm:text-sm">
            Check the photos and licences of new businesses. Inform them of any issue to move them
            to the Waiting List.
          </p>
        </div>
        <div
          role="group"
          aria-label="Show businesses"
          className="no-scrollbar inline-flex max-w-full items-center gap-1 self-start overflow-x-auto rounded-xl border border-[#E5E7EB] bg-[#F5F5F4] p-1 lg:self-auto"
        >
          {SECTIONS.map(({ id, tab, Icon, color, active }) => (
            <button
              key={id}
              type="button"
              aria-pressed={section === id}
              onClick={() => openSection(id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-all sm:px-3.5 ${
                section === id ? active : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 max-sm:hidden ${color}`} aria-hidden="true" />
              {tab}
              <span className={`font-mono text-[11px] font-bold tabular-nums ${color}`}>
                {countOf(id)}
              </span>
            </button>
          ))}
        </div>
      </section>

      {problem && (
        <p
          role="alert"
          className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {problem}{' '}
          <button type="button" onClick={() => void refresh()} className="font-semibold underline">
            Try again
          </button>
        </p>
      )}

      <section aria-label="Summary" className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {kpis.map(({ label, value, detail, Icon, box, text, number, icon }) => (
          <div key={label} className={`rounded-2xl border p-4 sm:p-5 ${box}`}>
            <div className={`flex items-center justify-between gap-2 text-xs font-medium ${text}`}>
              {label}
              <Icon className={`h-4 w-4 shrink-0 ${icon}`} aria-hidden="true" />
            </div>
            <p className={`mt-2 font-mono text-2xl font-bold tabular-nums sm:text-3xl ${number}`}>
              {businesses ? value : '–'}
            </p>
            <p className={`mt-1 text-xs tabular-nums ${text}`}>{detail}</p>
          </div>
        ))}
      </section>

      <section className="mt-6 grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white lg:col-span-5">
          <div className="border-b border-[#F5F5F4] p-4 sm:p-5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A8A29E]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search business, owner, GST…"
                aria-label="Search businesses"
                className="h-11 w-full rounded-xl border border-[#E5E7EB] bg-[#FAFAF9] pl-10 pr-4 text-sm text-[#1C1917] placeholder:text-[#78716C] focus:border-[#15803D] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#15803D]/15"
              />
            </div>
            <div
              role="group"
              aria-label="Kind of business"
              className="mt-3 flex flex-wrap items-center gap-1 rounded-lg bg-[#F5F5F4] p-0.5"
            >
              {['All', 'Manufacturer', 'Wholesaler', 'Distributor', 'Retailer'].map((type) => (
                <button
                  key={type}
                  type="button"
                  aria-pressed={typeFilter === type}
                  onClick={() => setTypeFilter(type)}
                  className={`flex-1 whitespace-nowrap rounded-md px-1 py-1.5 sm:px-2 text-[11px] font-semibold transition-all ${
                    typeFilter === type
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          {visible.length === 0 ? (
            <div role="status" className="px-6 py-12 text-center">
              <ShieldCheck className="mx-auto mb-2 h-6 w-6 text-[#A8A29E]" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#1C1917]">
                {businesses ? `No businesses in ${sectionName}` : 'Loading businesses…'}
              </p>
              {businesses && (
                <p className="mt-1 text-xs text-[#78716C]">
                  {search || typeFilter !== 'All'
                    ? 'Try another search or kind of business.'
                    : 'New ones show up here by themselves.'}
                </p>
              )}
            </div>
          ) : (
            <ul aria-label="Businesses" className="divide-y divide-[#F5F5F4]">
              {visible.map((business) => {
                const isSelected = selected?.id === business.id;
                const flagged = business.documents.filter((d) => d.flagged_issue).length;
                return (
                  <li key={business.id}>
                    <button
                      type="button"
                      aria-current={isSelected || undefined}
                      onClick={() => select(business.id)}
                      className={`flex w-full items-start gap-3.5 px-4 py-4 text-left transition-colors sm:px-5 ${
                        isSelected ? 'bg-[#F0FDF4]/80' : 'hover:bg-[#FAFAF9]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-xs font-bold ${
                          SECTIONS.find(({ id }) => id === business.status)!.avatar
                        }`}
                      >
                        {initialsOf(business.business_name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-2">
                          <span className="truncate text-sm font-bold text-[#1C1917]">
                            {business.business_name}
                          </span>
                          <ChevronRight
                            className={`h-4 w-4 shrink-0 ${isSelected ? 'text-[#15803D]' : 'text-[#D6D3D1]'}`}
                            aria-hidden="true"
                          />
                        </span>
                        <span className="mt-0.5 block text-[11px] text-[#57534E]">
                          {typeOf(business)}
                          {business.contact_name && ` · ${business.contact_name}`}
                        </span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[11px] tabular-nums text-[#78716C]">
                          <span className="inline-flex items-center gap-1">
                            <ImageIcon className="h-3 w-3" aria-hidden="true" />
                            {business.documents.length}{' '}
                            {business.documents.length === 1 ? 'photo' : 'photos'}
                          </span>
                          <span aria-hidden="true">·</span>
                          {business.status === 'rejected' && flagged > 0
                            ? `${flagged} flagged`
                            : business.status === 'approved'
                              ? 'Verified'
                              : formatDay(business.submitted_at)}
                        </span>
                        {business.issue_note && (
                          <span className="mt-1.5 line-clamp-1 block text-[11px] font-medium text-[#B45309]">
                            Issue: {business.issue_note}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div
          ref={detailRef}
          className="scroll-mt-20 rounded-2xl border border-[#E5E7EB] bg-white lg:col-span-7"
        >
          {!selected ? (
            <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
              <Building2 className="mb-3 h-8 w-8 text-[#A8A29E]" aria-hidden="true" />
              <p className="text-sm font-bold text-[#1C1917]">Select a business to inspect</p>
              <p className="mt-1 text-xs text-[#78716C]">
                See its photos, then approve it or inform it of an issue.
              </p>
            </div>
          ) : (
            <article
              key={selected.id}
              aria-label={selected.business_name}
              className="animate-modal-fade p-5 sm:p-6"
            >
              <div className="flex flex-col gap-4 border-b border-[#F5F5F4] pb-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#15803D]">
                    <TypeIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    {typeOf(selected)}
                    <span className="font-normal tabular-nums text-[#78716C]">
                      {selected.status === 'approved'
                        ? selected.approved_at && `Approved ${formatWhen(selected.approved_at)}`
                        : selected.status === 'rejected'
                          ? `Waiting list since ${formatWhen(selected.informed_at)}`
                          : `Submitted ${formatWhen(selected.submitted_at)}`}
                    </span>
                  </p>
                  <h2 className="mt-1 break-words text-xl font-bold text-[#1C1917]">
                    {selected.business_name}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#57534E]">
                    Owner:{' '}
                    <strong className="text-[#1C1917]">
                      {selected.contact_name ?? 'Not given'}
                    </strong>
                    {selected.reupload_count > 0 && ` · Sent again (${selected.reupload_count})`}
                  </p>
                </div>
                {selected.contact_phone && (
                  <a
                    href={`tel:${selected.contact_phone.replace(/\s+/g, '')}`}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-[#F5F5F4]"
                  >
                    <Phone className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                    Call Owner
                  </a>
                )}
              </div>

              <dl className="mt-4 grid grid-cols-1 gap-3 border-b border-[#F5F5F4] pb-5 text-xs sm:grid-cols-2">
                <Fact Icon={Phone} label="Phone" value={selected.contact_phone} isCode />
                <Fact Icon={ShieldCheck} label="GST number" value={selected.gstin} isCode />
                <Fact
                  Icon={ShieldCheck}
                  label="Licence number"
                  value={selected.license_number}
                  isCode
                />
                <Fact
                  Icon={ShieldCheck}
                  label="FSSAI number"
                  value={selected.fssai_number}
                  isCode
                />
                <Fact Icon={Mail} label="Email" value={selected.contact_email} />
                <Fact Icon={MapPin} label="Location" value={locationOf(selected)} />
              </dl>

              {selected.status === 'rejected' && (
                <div className="mt-5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="flex items-center gap-2 text-xs font-bold text-[#92400E]">
                      <TriangleAlert className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
                      Informed of an issue, on the Waiting List
                    </p>
                    <button
                      type="button"
                      onClick={() => copyNotice(selected)}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#FCD34D] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#92400E] transition-colors hover:bg-[#FEF3C7]"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      Copy Notice
                    </button>
                  </div>
                  <p className="mt-2 break-words text-xs leading-relaxed text-[#78350F]">
                    {selected.issue_note}
                  </p>
                </div>
              )}

              {selected.status === 'approved' && (
                <div className="mt-5 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="flex items-center gap-2 text-xs font-semibold text-[#14532D]">
                      <CheckCircle2 className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                      Verified {typeOf(selected)}, active on FreshCart
                    </p>
                    {reopeningId !== selected.id && (
                      <button
                        type="button"
                        onClick={() => setReopeningId(selected.id)}
                        className="text-[11px] font-semibold text-[#166534] underline underline-offset-2 hover:text-[#14532D]"
                      >
                        Move to Pending
                      </button>
                    )}
                  </div>
                  {reopeningId === selected.id && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#BBF7D0] pt-3">
                      <p className="min-w-0 flex-1 basis-56 text-xs text-[#14532D]">
                        The shop closes until you approve it again. Customers cannot order from it.
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setReopeningId('')}
                          className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-semibold text-[#57534E] hover:bg-[#F5F5F4]"
                        >
                          Keep open
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void decideNow(
                              selected,
                              'reopen',
                              `${selected.business_name} is back in Pending Approval.`
                            )
                          }
                          className="h-9 rounded-lg bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                        >
                          Close this shop
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {selected.applicant_reply && (
                <div className="mt-4 rounded-xl border border-[#E5E7EB] bg-[#FAFAF9] p-4">
                  <p className="flex items-center gap-2 text-xs font-semibold text-[#1C1917]">
                    <MessageSquareText className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                    Owner’s reply
                  </p>
                  <p className="mt-1.5 break-words text-xs leading-relaxed text-[#57534E]">
                    {selected.applicant_reply}
                  </p>
                </div>
              )}

              <div className="mt-5">
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <h3 className="text-sm font-bold text-[#1C1917]">
                    Uploaded Photos &amp; Documents ({documents.length})
                  </h3>
                  {documents.length > 0 && (
                    <span className="text-[11px] text-[#78716C]">
                      Click one to see it full size
                    </span>
                  )}
                </div>
                {documents.length === 0 && (
                  <p className="mt-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs font-medium text-[#92400E]">
                    This business has not sent any photo or licence.
                  </p>
                )}
                <ul aria-label="Photos" className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {documents.map((document, index) => (
                    <li
                      key={document.id}
                      className={`overflow-hidden rounded-xl border bg-[#FAFAF9] ${
                        document.flagged_issue ? 'border-[#F59E0B]' : 'border-[#E5E7EB]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setPhotoIndex(index)}
                        aria-label={`Open ${document.label}`}
                        className="group relative block aspect-[16/10] w-full overflow-hidden bg-[#F5F5F4]"
                      >
                        <DocumentImage
                          document={document}
                          link={links.get(document.path)}
                          canOpen
                        />
                      </button>
                      <div className="p-3">
                        <p className="break-words text-xs font-bold text-[#1C1917]">
                          {document.label}
                        </p>
                        <p className="mt-0.5 text-[11px] tabular-nums text-[#78716C]">
                          {document.category} · {formatDay(document.uploaded_at)}
                        </p>
                        {document.flagged_issue && (
                          <p className="mt-2 flex items-start gap-1 text-[11px] font-semibold text-[#B45309]">
                            <TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className="min-w-0 break-words">{document.flagged_issue}</span>
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              {selected.status !== 'approved' && (
                <div className="mt-6 flex flex-col gap-2.5 border-t border-[#F5F5F4] pt-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setInforming({
                        id: selected.id,
                        marked: documents.filter((d) => d.flagged_issue).map((d) => d.id),
                      })
                    }
                    className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-4 text-xs font-semibold text-[#92400E] transition-colors hover:bg-[#FEF3C7] disabled:opacity-50"
                  >
                    <MessageSquareWarning className="h-4 w-4" aria-hidden="true" />
                    {selected.status === 'pending' ? 'Inform Issue & Waitlist' : 'Update Issue'}
                  </button>
                  {selected.status === 'rejected' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void decideNow(
                          selected,
                          'reopen',
                          `${selected.business_name} is back in Pending Approval.`
                        )
                      }
                      className="inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 text-xs font-semibold text-[#15803D] transition-colors hover:bg-[#DCFCE7] disabled:opacity-50"
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      Move to Pending
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void approve(selected)}
                    className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#15803D] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#166534] disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    {selected.status === 'pending' ? `Approve ${typeOf(selected)}` : 'Approve Now'}
                  </button>
                </div>
              )}
            </article>
          )}
        </div>
      </section>

      {informing && toInform && (
        <InformDialog
          business={toInform}
          marked={informing.marked}
          onSend={(message, ids) =>
            decide(
              toInform,
              'inform',
              `${toInform.business_name} is informed and on the Waiting List.`,
              message,
              ids
            )
          }
          onClose={() => setInforming(null)}
        />
      )}

      {selected && photoIndex !== null && documents[photoIndex] && (
        <PhotoDialog
          documents={documents}
          index={photoIndex}
          links={links}
          detail={`${selected.business_name} · ${documents[photoIndex].category} · ${formatDay(documents[photoIndex].uploaded_at)}`}
          onShow={setPhotoIndex}
          onClose={() => setPhotoIndex(null)}
          footer={(document) =>
            document.flagged_issue ? (
              <span className="min-w-0 break-words font-semibold text-[#FCD34D]">
                Flagged: {document.flagged_issue}
              </span>
            ) : (
              selected.status !== 'approved' && (
                <button
                  type="button"
                  onClick={() => {
                    setPhotoIndex(null);
                    setInforming({ id: selected.id, marked: [document.id] });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#B45309] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#92400E]"
                >
                  <MessageSquareWarning className="h-3.5 w-3.5" aria-hidden="true" />
                  Flag Issue on This Photo
                </button>
              )
            )
          }
        />
      )}
      <ToastBanner toast={toast} onDismiss={dismiss} />
    </div>
  );
};

const Fact: React.FC<{ Icon: Icon; label: string; value: string | null; isCode?: boolean }> = ({
  Icon,
  label,
  value,
  isCode = false,
}) => (
  <div className="flex items-start gap-2">
    <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#A8A29E]" />
    <div className="min-w-0">
      <dt className="text-[11px] text-[#78716C]">{label}</dt>
      <dd
        className={`break-words text-[#1C1917] ${
          value && isCode ? 'font-mono font-semibold tabular-nums' : 'font-medium'
        }`}
      >
        {value || 'Not given'}
      </dd>
    </div>
  </div>
);

const InformDialog: React.FC<{
  business: Business;
  marked: string[];
  /** Resolves to a problem, or null when it is sent. */
  onSend: (message: string, documentIds: string[]) => Promise<string | null>;
  onClose: () => void;
}> = ({ business, marked: markedBefore, onSend, onClose }) => {
  const { leaving, close } = useClosing(onClose);
  const links = useDocumentLinks(business.documents);
  const [message, setMessage] = useState(business.issue_note ?? '');
  const [marked, setMarked] = useState(markedBefore);
  const [problem, setProblem] = useState('');
  const [sending, setSending] = useState(false);

  const type = (text: string) => {
    setMessage(text);
    setProblem('');
  };
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (message.trim().length < 8)
      return setProblem('Write a short message about what needs to be fixed.');
    setSending(true);
    const failed = await onSend(message.trim(), marked);
    if (!failed) return close();
    setProblem(failed);
    setSending(false);
  };

  return (
    <Dialog
      title="Inform Issue & Move to Waiting List"
      detail={[business.business_name, business.contact_name].filter(Boolean).join(' · ')}
      Icon={MessageSquareWarning}
      leaving={leaving}
      onClose={close}
    >
      <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {business.documents.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-semibold text-[#44403C]">Which photos have an issue?</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {business.documents.map((document) => {
                const isMarked = marked.includes(document.id);
                return (
                  <button
                    key={document.id}
                    type="button"
                    aria-pressed={isMarked}
                    onClick={() =>
                      setMarked(
                        isMarked
                          ? marked.filter((id) => id !== document.id)
                          : [...marked, document.id]
                      )
                    }
                    className={`flex items-center gap-2.5 rounded-xl border p-2 text-left transition-colors ${
                      isMarked
                        ? 'border-[#F59E0B] bg-[#FFFBEB]'
                        : 'border-[#E5E7EB] bg-[#FAFAF9] hover:bg-white'
                    }`}
                  >
                    <span className="h-10 w-12 shrink-0 overflow-hidden rounded-md bg-[#F5F5F4]">
                      <DocumentImage document={document} link={links.get(document.path)} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-bold text-[#1C1917]">
                        {document.label}
                      </span>
                      <span className="block text-[11px] text-[#78716C]">
                        {isMarked ? 'Must be uploaded again' : 'Tap to flag'}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div>
          <p className="mb-1.5 text-xs font-semibold text-[#44403C]">Quick reasons</p>
          <div className="flex flex-wrap gap-1.5">
            {ISSUE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => type(preset)}
                className="rounded-lg border border-[#E5E7EB] bg-[#FAFAF9] px-2.5 py-1.5 text-left text-[11px] font-medium text-[#57534E] transition-colors hover:border-[#FCD34D] hover:bg-[#FFFBEB] hover:text-[#92400E]"
              >
                {preset.split('.')[0]}
              </button>
            ))}
          </div>
        </div>
        <label className="block text-xs font-semibold text-[#44403C]">
          Message to {business.contact_name ?? 'the owner'}
          <textarea
            rows={3}
            maxLength={500}
            disabled={sending}
            value={message}
            onChange={(e) => type(e.target.value)}
            placeholder="What must be uploaded again or changed?"
            className="no-scrollbar mt-1.5 w-full rounded-xl border border-[#D6D3D1] bg-[#FAFAF9] p-3 text-sm font-normal text-[#1C1917] placeholder:text-[#78716C] focus:border-[#B45309] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#B45309]/15"
          />
        </label>
        {problem && (
          <p role="alert" className="text-xs font-medium text-[#DC2626]">
            {problem}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={sending}
            onClick={close}
            className="h-11 rounded-xl border border-[#E5E7EB] bg-white px-4 text-xs font-semibold text-[#57534E] transition-colors hover:bg-[#F5F5F4]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={sending}
            className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl bg-[#B45309] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#92400E] disabled:opacity-60"
          >
            <MessageSquareWarning className="h-4 w-4" aria-hidden="true" />
            {sending ? 'Sending…' : 'Inform & Move to Waiting List'}
          </button>
        </div>
      </form>
    </Dialog>
  );
};
