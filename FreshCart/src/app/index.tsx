import StorefrontDom from '@/storefront/StorefrontDom';

export default function Home() {
  return <StorefrontDom dom={{ style: { flex: 1 }, scrollEnabled: true }} />;
}
