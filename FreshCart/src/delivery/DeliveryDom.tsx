'use dom';

import type { DOMProps } from 'expo/dom';

import '../storefront/index.css';
import '../inventory/inventory.css';
import { App } from './App';

// A link, because the development server drops web-font imports from CSS files.
const FONTS_URL =
  'https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..600;1,9..40,400&family=IBM+Plex+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@600;700&display=swap';

interface DeliveryDomProps {
  dom?: DOMProps;
}

/** The delivery person's page. */
export default function DeliveryDom(_props: DeliveryDomProps) {
  return (
    <>
      <link rel="stylesheet" href={FONTS_URL} />
      <App />
    </>
  );
}
