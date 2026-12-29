// Capital letters, numbers and ":" keep the QR code small enough for a narrow receipt.
const PREFIX = 'FCBILL:';

/** What the QR code on a bill says. The id is the one of the saved bill or online order. */
export const billCode = (id: string) => PREFIX + id.replaceAll('-', '').toUpperCase();

/** The id in a scanned bill code, or null for anything else. */
export function readBillCode(text: string): string | null {
  // A USB scanner set to another keyboard may type the ":" as something else.
  // FRESHCART_INV:<id> is the longer way to write the same code.
  const id = /^(?:FCBILL|FRESHCART.?INV).?([0-9A-F]{32})$/i
    .exec(text.trim().replace(/[-\s]/g, ''))?.[1]
    .toLowerCase();
  return id ? id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5') : null;
}
