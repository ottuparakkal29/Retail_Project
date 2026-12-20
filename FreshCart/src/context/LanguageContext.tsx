import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

export type Lang = 'en' | 'ml';

const STORAGE_KEY = 'freshcart.language';

const en = {
  home: 'Home',
  categories: 'Categories',
  offers: 'Offers',
  cart: 'Cart',
  myOrders: 'My Orders',
  profile: 'Profile',
  shop: 'Shop',
  businessStudio: 'Business Studio',
  deliveryPartner: 'Delivery Partner',
  searchPlaceholder: 'Search shops or products...',
  searchLabel: 'Search shops or products',
  district: 'District',
  taluk: 'Taluk',
  village: 'Village',
  allDistricts: 'All Districts',
  allTaluks: 'All Taluks',
  allVillages: 'All Villages',
  follow: 'Follow',
  following: 'Following',
  requestProduct: 'Request Product',
  addToCart: 'Add to Cart',
  added: 'Added',
  placeOrder: 'Place Order',
  homeDelivery: 'Home Delivery',
  storePickup: 'Store Pickup',
  cashOnDelivery: 'Cash on Delivery',
  ordered: 'Ordered',
  confirmed: 'Confirmed',
  packed: 'Packed',
  readyForPickup: 'Ready for Pickup',
  outForDelivery: 'Out for Delivery',
  delivered: 'Delivered',
  deliveryVerificationCode: 'Delivery Verification Code',
  dashboard: 'Dashboard',
  todaysUpdate: "Today's Update",
  products: 'Products',
  deliveryTeam: 'Delivery Team',
  incomingOrders: 'Incoming Orders',
  businessPanel: 'Business Panel',
  backToStorefront: 'Back to storefront',
  language: 'Language',
  deliveryPartnerMode: 'Delivery Partner mode',
  signInDeliveryPartner: 'Sign in as a Delivery Partner',
  orderCancelled: 'Order cancelled',
  orderRejected: 'Order rejected',
  customerOnlyTitle: 'Customers only',
  customerOnlyMessage: 'You are not a customer account, so you can’t follow shops. Please log in with a customer account to follow.',
  ok: 'OK',
  todaysRevenue: "Today's Revenue",
  totalDeliveredRevenue: 'Total Delivered Revenue',
  activeOrders: 'Active / Pending Orders',
  totalFollowers: 'Total Followers',
  continueShopping: '‹ Continue shopping',
  myCart: 'My cart',
  shoppingCart: 'Shopping cart',
  orderSummary: 'Order summary',
  subtotal: 'Subtotal',
  proceedToCheckout: 'Proceed to checkout',
  clearCart: 'Clear cart',
  orderingFrom: 'ORDERING FROM',
  refresh: '↻ Refresh',
  cancelOrder: 'Cancel order',
  deliveryAddress: 'Delivery address',
  contactNumber: 'Contact number',
  customerVerification: 'Customer Verification',
  deliveryCodeHint: 'Ask the customer for their 4-digit delivery code.',
  linkMyAccount: 'Link my account',
  linkDeliveryAccount: 'Link your delivery account',
  somethingWentWrong: 'Something went wrong',
  toggleLabel: 'മലയാളം',
  navTagline: 'Grow Together • Trade Better',
  support247: '24/7 Support',
  needHelp: 'Need Help?',
  searchPlaceholderLong: 'Search for businesses, products or categories...',
  searchButton: 'Search',
  signIn: 'Sign In',
  notifications: 'Notifications',
  myBusiness: 'My Business',
  logout: 'Logout',
} as const;

export type TranslationKey = keyof typeof en;

const ml: Record<TranslationKey, string> = {
  home: 'ഹോം',
  categories: 'വിഭാഗങ്ങൾ',
  offers: 'ഓഫറുകൾ',
  cart: 'കാർട്ട്',
  myOrders: 'എന്റെ ഓർഡറുകൾ',
  profile: 'പ്രൊഫൈൽ',
  shop: 'കട',
  businessStudio: 'ബിസിനസ് സ്റ്റുഡിയോ',
  deliveryPartner: 'ഡെലിവറി പാർട്ണർ',
  searchPlaceholder: 'കടകളോ സാധനങ്ങളോ തിരയുക...',
  searchLabel: 'കടകളോ സാധനങ്ങളോ തിരയുക',
  district: 'ജില്ല',
  taluk: 'താലൂക്ക്',
  village: 'വില്ലേജ്',
  allDistricts: 'എല്ലാ ജില്ലകളും',
  allTaluks: 'എല്ലാ താലൂക്കുകളും',
  allVillages: 'എല്ലാ വില്ലേജുകളും',
  follow: 'ഫോളോ ചെയ്യുക',
  following: 'ഫോളോ ചെയ്യുന്നു',
  requestProduct: 'സാധനം ആവശ്യപ്പെടുക',
  addToCart: 'കാർട്ടിലേക്ക് ചേർക്കുക',
  added: 'ചേർത്തു',
  placeOrder: 'ഓർഡർ നൽകുക',
  homeDelivery: 'ഹോം ഡെലിവറി',
  storePickup: 'കടയിൽ നിന്ന് വാങ്ങുക',
  cashOnDelivery: 'ക്യാഷ് ഓൺ ഡെലിവറി',
  ordered: 'ഓർഡർ ചെയ്തു',
  confirmed: 'സ്ഥിരീകരിച്ചു',
  packed: 'പാക്ക് ചെയ്തു',
  readyForPickup: 'എടുക്കാൻ തയ്യാർ',
  outForDelivery: 'ഡെലിവറിക്കായി പുറപ്പെട്ടു',
  delivered: 'ഡെലിവറി ചെയ്തു',
  deliveryVerificationCode: 'ഡെലിവറി സ്ഥിരീകരണ കോഡ്',
  dashboard: 'ഡാഷ്ബോർഡ്',
  todaysUpdate: 'ഇന്നത്തെ അപ്ഡേറ്റ്',
  products: 'ഉൽപ്പന്നങ്ങൾ',
  deliveryTeam: 'ഡെലിവറി ടീം',
  incomingOrders: 'പുതിയ ഓർഡറുകൾ',
  businessPanel: 'ബിസിനസ് പാനൽ',
  backToStorefront: 'സ്റ്റോർഫ്രണ്ടിലേക്ക് മടങ്ങുക',
  language: 'ഭാഷ',
  deliveryPartnerMode: 'ഡെലിവറി പാർട്ണർ മോഡ്',
  signInDeliveryPartner: 'ഡെലിവറി പാർട്ണറായി സൈൻ ഇൻ ചെയ്യുക',
  orderCancelled: 'ഓർഡർ റദ്ദാക്കി',
  orderRejected: 'ഓർഡർ നിരസിച്ചു',
  customerOnlyTitle: 'ഉപഭോക്താക്കൾക്ക് മാത്രം',
  customerOnlyMessage: 'നിങ്ങൾ ഒരു കസ്റ്റമർ അക്കൗണ്ട് അല്ലാത്തതിനാൽ കടകൾ ഫോളോ ചെയ്യാൻ കഴിയില്ല. ഫോളോ ചെയ്യാൻ കസ്റ്റമർ അക്കൗണ്ടിൽ ലോഗിൻ ചെയ്യുക.',
  ok: 'ശരി',
  todaysRevenue: 'ഇന്നത്തെ വരുമാനം',
  totalDeliveredRevenue: 'ആകെ ഡെലിവറി വരുമാനം',
  activeOrders: 'സജീവ / തീർപ്പാക്കാത്ത ഓർഡറുകൾ',
  totalFollowers: 'ആകെ ഫോളോവേഴ്സ്',
  continueShopping: '‹ ഷോപ്പിംഗ് തുടരുക',
  myCart: 'എന്റെ കാർട്ട്',
  shoppingCart: 'ഷോപ്പിംഗ് കാർട്ട്',
  orderSummary: 'ഓർഡർ സംഗ്രഹം',
  subtotal: 'ഉപമൊത്തം',
  proceedToCheckout: 'ചെക്ക്ഔട്ടിലേക്ക് പോകുക',
  clearCart: 'കാർട്ട് ഒഴിവാക്കുക',
  orderingFrom: 'ഓർഡർ ചെയ്യുന്ന കട',
  refresh: '↻ പുതുക്കുക',
  cancelOrder: 'ഓർഡർ റദ്ദാക്കുക',
  deliveryAddress: 'ഡെലിവറി വിലാസം',
  contactNumber: 'ഫോൺ നമ്പർ',
  customerVerification: 'ഉപഭോക്തൃ സ്ഥിരീകരണം',
  deliveryCodeHint: 'ഉപഭോക്താവിനോട് 4 അക്ക ഡെലിവറി കോഡ് ചോദിക്കുക.',
  linkMyAccount: 'എന്റെ അക്കൗണ്ട് ലിങ്ക് ചെയ്യുക',
  linkDeliveryAccount: 'നിങ്ങളുടെ ഡെലിവറി അക്കൗണ്ട് ലിങ്ക് ചെയ്യുക',
  somethingWentWrong: 'എന്തോ പിശക് സംഭവിച്ചു',
  toggleLabel: 'English',
  navTagline: 'ഒരുമിച്ച് വളരാം • മികച്ച വ്യാപാരം',
  support247: '24/7 സഹായം',
  needHelp: 'സഹായം വേണോ?',
  searchPlaceholderLong: 'ബിസിനസുകൾ, ഉൽപ്പന്നങ്ങൾ, വിഭാഗങ്ങൾ എന്നിവ തിരയുക...',
  searchButton: 'തിരയുക',
  signIn: 'സൈൻ ഇൻ',
  notifications: 'അറിയിപ്പുകൾ',
  myBusiness: 'എന്റെ ബിസിനസ്',
  logout: 'ലോഗ്ഔട്ട്',
};

const dictionaries: Record<Lang, Record<TranslationKey, string>> = { en, ml };

type LanguageContextValue = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  toggleLang: () => void;
  t: (key: TranslationKey) => string;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

function readWebValue(): Lang | null {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return null;
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === 'en' || value === 'ml' ? value : null;
  } catch {
    return null;
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => readWebValue() ?? 'en');

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((value) => {
        if (active && (value === 'en' || value === 'ml')) setLangState(value);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Storage may be unavailable (private mode); the in-memory choice still applies.
      }
    }
  }, []);

  const toggleLang = useCallback(() => setLang(lang === 'en' ? 'ml' : 'en'), [lang, setLang]);

  const value = useMemo<LanguageContextValue>(
    () => ({ lang, setLang, toggleLang, t: (key) => dictionaries[lang][key] ?? en[key] }),
    [lang, setLang, toggleLang],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used within LanguageProvider');
  return context;
}
