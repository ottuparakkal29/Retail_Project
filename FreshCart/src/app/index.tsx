import { type Href, useRouter } from 'expo-router';

import StorefrontDom from '@/storefront/StorefrontDom';

export default function Home() {
  const router = useRouter();

  return (
    <StorefrontDom
      dom={{ style: { flex: 1 }, scrollEnabled: true }}
      navigate={async (path: string) => {
        router.push(path as Href);
      }}
    />
  );
}
