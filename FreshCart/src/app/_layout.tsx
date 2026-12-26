import { Stack } from 'expo-router';

import { LanguageProvider } from '@/context/LanguageContext';
import { CartProvider } from '@/contexts/cart-context';
import { FollowProvider } from '@/contexts/follow-context';
import { NavigationProvider } from '@/contexts/navigation-context';

export default function RootLayout() {
  return (
    <LanguageProvider>
      <CartProvider>
        <NavigationProvider>
          <FollowProvider>
            <Stack screenOptions={{ headerShown: false }} />
          </FollowProvider>
        </NavigationProvider>
      </CartProvider>
    </LanguageProvider>
  );
}
