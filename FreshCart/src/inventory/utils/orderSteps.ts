import { Order, OrderStatus } from '@/lib/orders';

export interface OrderStep {
  status: OrderStatus;
  label: string;
  /** Where the order is at this step. */
  place: string;
  /** What happened, for the history. */
  detail: string;
}

/** The five steps an order goes through, in order. */
export function orderSteps(order: Order): OrderStep[] {
  const isPickup = order.fulfillment_type === 'pickup';
  return [
    {
      status: 'pending',
      label: 'Ordered',
      place: 'FreshCart app',
      detail: 'The customer placed the order.',
    },
    {
      status: 'accepted',
      label: 'Accepted',
      place: 'Your shop',
      detail: 'You accepted the order.',
    },
    {
      status: 'preparing',
      label: 'Packing',
      place: 'Your shop',
      detail: 'You started packing the items.',
    },
    isPickup
      ? {
          status: 'ready_for_pickup',
          label: 'Ready for pickup',
          place: 'Your shop',
          detail: 'Packed and waiting for the customer.',
        }
      : {
          status: 'out_for_delivery',
          label: 'On the way',
          place: 'Out for delivery',
          detail: 'Packed and sent to the customer.',
        },
    {
      status: 'delivered',
      label: isPickup ? 'Collected' : 'Delivered',
      place: isPickup ? 'Your shop' : 'Customer’s address',
      detail: isPickup
        ? 'The customer collected it and paid in cash.'
        : 'Handed to the customer and paid in cash.',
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
export function orderHistory(order: Order): OrderEvent[] {
  const steps = orderSteps(order);
  const current = steps.findIndex((step) => step.status === order.status);
  // An order that ended early shows only the steps it is known to have reached.
  const events: OrderEvent[] = steps
    .filter((step, index) =>
      current === -1 ? stepTime(order, step.status) !== null : index <= current
    )
    .map((step) => ({ ...step, time: stepTime(order, step.status) }));
  if (order.status === 'rejected')
    events.push({
      label: 'Rejected',
      detail: `You rejected the order: ${order.rejection_reason ?? 'no reason given'}`,
      time: stepTime(order, 'rejected'),
    });
  if (order.status === 'cancelled')
    events.push({
      label: 'Cancelled',
      detail: 'The customer cancelled the order.',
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
