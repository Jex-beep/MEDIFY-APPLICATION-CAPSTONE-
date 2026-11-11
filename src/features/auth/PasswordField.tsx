import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { PressableScale } from '@/components/ui/PressableScale';
import { TextField } from '@/components/ui/TextField';
import { palette, touch } from '@/theme';

type PasswordFieldProps = {
  /** Default "Password"; My Account asks for "Current password" and "New password" (it-7). */
  label?: string;
  value: string;
  onChangeText: (text: string) => void;
  hint?: string;
  error?: string | null;
  isInvalid?: boolean;
  /** A new password (sign up) rather than the current one (sign in). */
  isNew?: boolean;
  onSubmitEditing?: () => void;
};

const ICON_SIZE = 20;

/** Password with a show / hide button (D13). */
export function PasswordField({ isNew = false, label = 'Password', ...field }: PasswordFieldProps) {
  const [isShown, setIsShown] = useState(false);
  return (
    <TextField
      {...field}
      label={label}
      secureTextEntry={!isShown}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete={isNew ? 'new-password' : 'current-password'}
      textContentType={isNew ? 'newPassword' : 'password'}
      action={
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={isShown ? 'Hide password' : 'Show password'}
          onPress={() => setIsShown((shown) => !shown)}
          style={styles.toggle}>
          <SymbolView
            name={
              isShown
                ? { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' }
                : { ios: 'eye', android: 'visibility', web: 'visibility' }
            }
            size={ICON_SIZE}
            tintColor={palette.light.textMuted}
            fallback={null}
          />
        </PressableScale>
      }
    />
  );
}

const styles = StyleSheet.create({
  toggle: {
    minWidth: touch.min,
    minHeight: touch.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
