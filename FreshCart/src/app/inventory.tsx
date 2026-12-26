import InventoryDom from '@/inventory/InventoryDom';

export default function InventoryScreen() {
  return <InventoryDom dom={{ style: { flex: 1 }, scrollEnabled: true }} />;
}
