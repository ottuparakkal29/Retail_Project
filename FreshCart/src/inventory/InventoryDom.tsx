'use dom';

import type { DOMProps } from 'expo/dom';

import App from './App';
// One shared Tailwind build: a second one would redefine the storefront's theme.
import '../storefront/index.css';
import './inventory.css';

interface InventoryDomProps {
  dom?: DOMProps;
}

// Renders the FreshCart inventory dashboard (React DOM + Tailwind). On web it
// renders directly; on Android/iOS Expo hosts it inside a WebView.
export default function InventoryDom(_props: InventoryDomProps) {
  return <App />;
}
