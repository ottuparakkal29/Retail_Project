import { type Href, useRouter } from 'expo-router';

import StorefrontDom from '@/storefront/StorefrontDom';

export default function Home() {
  const router = useRouter();

  return (
    <StorefrontDom
      dom={{ style: { flex: 1 }, scrollEnabled: true }}
      navigate={async (path: string) => {
        // Back must not return to a store that only sends the customer to sign in again.
        if (path === '/login') router.replace(path);
        else router.push(path as Href);
      }}
    />
  );
}
