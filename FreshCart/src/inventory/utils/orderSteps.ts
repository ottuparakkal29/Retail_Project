import { Order, OrderStatus } from '@/lib/orders';

export interface OrderStep {
  status: OrderStatus;
  label: string;
  /** Where the order is at this step. */
  place: string;
  /** What happened, for the history. */
  detail: string;
}

/** Who reads the text. */
type Viewer = 'shop' | 'customer';

const shopName = (order: Order) => order.business_profiles?.business_name ?? 'The shop';

/** The five steps an order goes through, in order. */
export function orderSteps(order: Order, viewer: Viewer = 'shop'): OrderStep[] {
  const isPickup = order.fulfillment_type === 'pickup';
  const isShop = viewer === 'shop';
  const shop = isShop ? 'Your shop' : shopName(order);
  const text = (forShop: string, forCustomer: string) => (isShop ? forShop : forCustomer);
  return [
    {
      status: 'pending',
      label: 'Ordered',
      place: 'FreshCart app',
      detail: text('The customer placed the order.', 'You placed the order.'),
    },
    {
      status: 'accepted',
      label: 'Accepted',
      place: shop,
      detail: text('You accepted the order.', `${shop} accepted your order.`),
    },
    {
      status: 'preparing',
      label: 'Packing',
      place: shop,
      detail: text('You started packing the items.', `${shop} started packing your items.`),
    },
    isPickup
      ? {
          status: 'ready_for_pickup',
          label: 'Ready for pickup',
          place: shop,
          detail: text(
            'Packed and waiting for the customer.',
            `Packed and waiting for you at ${shop}.`
          ),
        }
      : {
          status: 'out_for_delivery',
          label: 'On the way',
          place: 'Out for delivery',
          detail: text('Packed and sent to the customer.', 'Packed and on the way to you.'),
        },
    {
      status: 'delivered',
      label: isPickup ? 'Collected' : 'Delivered',
      place: isPickup ? shop : text('Customer’s address', 'Your address'),
      detail: isPickup
        ? text(
            'The customer collected it and paid in cash.',
            'You collected your order and paid in cash.'
          )
        : text(
            'Handed to the customer and paid in cash.',
            'You received your order and paid in cash.'
          ),
    },
  ];
}

/** When the order reached a step, or null for steps from before times were saved. */
export function stepTime(order: Order, status: OrderStatus): string | null {
  return status === 'pending' ? order.created_at : (order.status_times?.[status] ?? null);
}

export interface OrderEvent {
  label: string;
  detail: string;
  time: string | null;
}

/** Everything that has happened to the order, newest first. */
export function orderHistory(order: Order, viewer: Viewer = 'shop'): OrderEvent[] {
  const isShop = viewer === 'shop';
  const steps = orderSteps(order, viewer);
  const current = steps.findIndex((step) => step.status === order.status);
  // An order that ended early shows only the steps it is known to have reached.
  const events: OrderEvent[] = steps
    .filter((step, index) =>
      current === -1 ? stepTime(order, step.status) !== null : index <= current
    )
    .map((step) => ({ ...step, time: stepTime(order, step.status) }));
  if (order.status === 'rejected')
    events.push({
      label: isShop ? 'Rejected' : 'Not accepted',
      detail: `${isShop ? 'You rejected the order' : `${shopName(order)} could not take this order`}: ${
        order.rejection_reason ?? 'no reason given'
      }`,
      time: stepTime(order, 'rejected'),
    });
  if (order.status === 'cancelled')
    events.push({
      label: 'Cancelled',
      detail: isShop ? 'The customer cancelled the order.' : 'You cancelled the order.',
      time: stepTime(order, 'cancelled'),
    });
  return events.reverse();
}

/** What the shop presses to move the order on, or null when it is finished. */
export function nextStep(order: Order): { status: OrderStatus; label: string } | null {
  const isPickup = order.fulfillment_type === 'pickup';
  switch (order.status) {
    case 'pending':
      return { status: 'accepted', label: 'Accept order' };
    case 'accepted':
      return { status: 'preparing', label: 'Start packing' };
    case 'preparing':
      return isPickup
        ? { status: 'ready_for_pickup', label: 'Ready for pickup' }
        : { status: 'out_for_delivery', label: 'Send for delivery' };
    case 'ready_for_pickup':
      return { status: 'delivered', label: 'Collected, cash received' };
    case 'out_for_delivery':
      return { status: 'delivered', label: 'Mark delivered' };
    default:
      return null;
  }
}
