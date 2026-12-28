export function ProgressBar({ done, from, to }: { done: number; from: string; to: string }) {
  return (
    <div className="px-4 py-3.5">
      <div className="h-1.5 overflow-hidden rounded-full bg-stone-200">
        <div
          style={{ transform: `scaleX(${done})` }}
          className="h-full origin-left rounded-full bg-[#16A34A] transition-transform duration-1000 ease-out motion-reduce:transition-none"
        />
      </div>
      <p className="mt-2.5 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-stone-500">
        <span>
          From <b className="font-semibold text-stone-900">{from}</b>
        </span>
        <span>
          To <b className="font-semibold text-stone-900">{to}</b>
        </span>
      </p>
    </div>
  );
}
