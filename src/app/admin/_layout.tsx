import { Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AdminHeader } from '@/features/admin/AdminHeader';
import { AdminNav } from '@/features/admin/AdminNav';
import { palette } from '@/theme';

/**
 * The administrator area (it-7 D6; 166 / 167): its own header and nav, no tab bar. The root
 * guard lets only an administrator in; the server re-checks every call.
 */
export default function AdminLayout() {
  return (
    <View style={styles.root}>
      <AdminHeader />
      <AdminNav />
      <View style={styles.slot}>
        <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.light.background },
  slot: { flex: 1 },
});
