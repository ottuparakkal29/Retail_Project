import { Pressable, StyleSheet } from 'react-native';

import { AppText as Text } from '@/components/app-text';
import { useLanguage } from '@/context/LanguageContext';

export function LanguageToggle() {
  const { toggleLang, t } = useLanguage();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('language')}
      onPress={toggleLang}
      style={styles.pill}>
      <Text numberOfLines={1} style={styles.text}>{t('toggleLabel')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { minHeight: 30, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: '#138a39', backgroundColor: '#f0f8ee' },
  text: { color: '#07552c', fontSize: 12, fontWeight: '700' },
});
