'use dom';

import type { DOMProps } from 'expo/dom';

import App from './App';
// One shared Tailwind build: a second one would redefine the storefront's theme.
import '../storefront/index.css';
import './inventory.css';

// A link, because the development server drops web-font imports from CSS files.
const FONTS_URL =
  'https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..600;1,9..40,400&family=IBM+Plex+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@600;700&display=swap';

interface InventoryDomProps {
  dom?: DOMProps;
}

// Renders the FreshCart inventory dashboard (React DOM + Tailwind). On web it
// renders directly; on Android/iOS Expo hosts it inside a WebView.
export default function InventoryDom(_props: InventoryDomProps) {
  return (
    <>
      <link rel="stylesheet" href={FONTS_URL} />
      <App />
    </>
  );
}
