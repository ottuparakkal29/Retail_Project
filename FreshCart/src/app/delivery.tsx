import { Link } from 'expo-router';
import { Text, View } from 'react-native';

// Placeholder for the delivery partner screen, reached from the profile
// dropdown's "Deliveryman" item. Replace with the real delivery dashboard.
export default function DeliveryScreen() {
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        padding: 24,
        backgroundColor: '#FAFAF9',
      }}
    >
      <Text style={{ fontSize: 22, fontWeight: '700', color: '#111827' }}>
        Deliveryman
      </Text>
      <Text style={{ fontSize: 14, color: '#4B5563', textAlign: 'center' }}>
        The delivery partner dashboard will live here.
      </Text>
      <Link
        href="/"
        style={{
          marginTop: 8,
          paddingHorizontal: 20,
          paddingVertical: 10,
          borderRadius: 12,
          backgroundColor: '#15803D',
          color: '#FFFFFF',
          fontWeight: '600',
          overflow: 'hidden',
        }}
      >
        Back to store
      </Link>
    </View>
  );
}
