import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText as Text } from '@/components/app-text';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { useFollows } from '@/contexts/follow-context';
import { useLanguage } from '@/context/LanguageContext';
import { useNavigationState } from '@/contexts/navigation-context';

export function FollowButton({ businessId, shopName, compact = false, stretch = false }: { businessId: string; shopName: string; compact?: boolean; stretch?: boolean }) {
  const { userId, isCustomer, followed, loading, error, busyId, refresh, toggle } = useFollows();
  const { t } = useLanguage();
  const [showCustomerOnly, setShowCustomerOnly] = useState(false);
  const { setAuthRequest } = useNavigationState();
  const isFollowing = followed.has(businessId);
  return (
    <View style={[compact ? styles.compactContainer : styles.container, stretch && styles.stretchContainer]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${isFollowing ? 'Unfollow' : 'Follow'} ${shopName}`}
        accessibilityState={{ selected: isFollowing, disabled: loading || Boolean(busyId), busy: busyId === businessId }}
        disabled={loading || Boolean(busyId)}
        onPress={(event) => {
          event.stopPropagation();
          if (!userId) {
            setAuthRequest('login');
            router.push('/');
          } else if (error) {
            void refresh();
          } else if (isCustomer) {
            void toggle(businessId);
          } else {
            setShowCustomerOnly(true);
          }
        }}
        style={[styles.button, compact && styles.compactButton, stretch && styles.stretchButton, isFollowing && styles.following, (loading || busyId) && styles.disabled]}>
        <Text numberOfLines={1} style={[styles.text, isFollowing && styles.followingText]}>
          {loading ? 'Loading…' : busyId === businessId ? 'Saving…' : error ? 'Retry follow' : isFollowing ? `${t('following')} ✓` : `${t('follow')} +`}
        </Text>
      </Pressable>
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      <ConfirmDialog
        visible={showCustomerOnly}
        title={t('customerOnlyTitle')}
        message={t('customerOnlyMessage')}
        confirmLabel={t('ok')}
        cancelLabel={t('ok')}
        onConfirm={() => setShowCustomerOnly(false)}
        onCancel={() => setShowCustomerOnly(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignSelf: 'flex-start', marginTop: 10, maxWidth: '100%' },
  compactContainer: { alignItems: 'flex-end', maxWidth: 130 },
  stretchContainer: { alignSelf: 'stretch', maxWidth: undefined, marginTop: 0 },
  compactButton: { minHeight: 30, paddingHorizontal: 12 },
  stretchButton: { height: 42, minHeight: 42, paddingHorizontal: 12, borderRadius: 21, borderWidth: 1, borderColor: '#138a39' },
  button: { minHeight: 38, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, borderRadius: 20, backgroundColor: '#138a39' },
  following: { backgroundColor: '#eaf5eb', borderWidth: 1, borderColor: '#9ac9a2' },
  text: { color: '#ffffff', fontWeight: '700', fontSize: 12 },
  followingText: { color: '#07552c' },
  disabled: { opacity: 0.6 },
  error: { color: '#a42d26', fontSize: 11, marginTop: 4 },
});
