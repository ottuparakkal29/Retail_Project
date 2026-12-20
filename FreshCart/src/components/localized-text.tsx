import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import type { TextProps } from 'react-native';

import { AppText } from '@/components/app-text';
import { useLanguage } from '@/context/LanguageContext';

const CACHE_PREFIX = 'ml_cache_';
const MALAYALAM_RANGE = /[\u0D00-\u0D7F]/;
const HAS_LETTER = /\p{L}/u;

const memoryCache = new Map<string, string>();
const inFlight = new Map<string, Promise<string>>();
// Failures are remembered for the session only, so an offline device doesn't refetch on every render.
const failed = new Set<string>();

function needsTranslation(text: string) {
  return HAS_LETTER.test(text) && !MALAYALAM_RANGE.test(text);
}

async function requestTranslation(text: string): Promise<string> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ml&dt=t&q=${encodeURIComponent(text)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Translation failed (${response.status})`);
  const payload = await response.json();
  const segments: unknown = payload?.[0];
  if (!Array.isArray(segments)) throw new Error('Unexpected translation response');
  const translated = segments.map((segment) => (Array.isArray(segment) ? String(segment[0] ?? '') : '')).join('').trim();
  if (!translated) throw new Error('Empty translation');
  return translated;
}

function translateToMalayalam(text: string): Promise<string> {
  const pending = inFlight.get(text);
  if (pending) return pending;
  const task = (async () => {
    try {
      const stored = await AsyncStorage.getItem(CACHE_PREFIX + text).catch(() => null);
      if (stored) {
        memoryCache.set(text, stored);
        return stored;
      }
      const translated = await requestTranslation(text);
      memoryCache.set(text, translated);
      AsyncStorage.setItem(CACHE_PREFIX + text, translated).catch(() => {});
      return translated;
    } catch {
      failed.add(text);
      return text;
    } finally {
      inFlight.delete(text);
    }
  })();
  inFlight.set(text, task);
  return task;
}

export function useLocalizedText(text: string | null | undefined, fallbackMl?: string | null): string {
  const { lang } = useLanguage();
  const source = text ?? '';
  const override = fallbackMl?.trim() || '';
  const [translated, setTranslated] = useState<{ source: string; value: string } | null>(null);

  const skip = lang !== 'ml' || !!override || !needsTranslation(source) || failed.has(source);

  useEffect(() => {
    if (skip || memoryCache.has(source)) return;
    let active = true;
    void translateToMalayalam(source).then((value) => {
      if (active) setTranslated({ source, value });
    });
    return () => {
      active = false;
    };
  }, [skip, source]);

  if (lang !== 'ml') return source;
  if (override) return override;
  if (skip) return source;
  const cached = memoryCache.get(source);
  if (cached) return cached;
  return translated?.source === source ? translated.value : source;
}

type LocalizedTextProps = Omit<TextProps, 'children'> & {
  text: string | null | undefined;
  fallbackMl?: string | null;
  prefix?: string;
  suffix?: string;
};

export function LocalizedText({ text, fallbackMl, prefix = '', suffix = '', ...props }: LocalizedTextProps) {
  const value = useLocalizedText(text, fallbackMl);
  return <AppText {...props}>{`${prefix}${value}${suffix}`}</AppText>;
}
