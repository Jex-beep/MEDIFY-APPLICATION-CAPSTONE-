import { Platform } from 'react-native';

// Web only: show focus rings for keyboard focus, not after a mouse or touch press
// (the same idea as CSS :focus-visible, which React Native styles cannot express).
let isKeyboardModality = false;

if (Platform.OS === 'web' && typeof document !== 'undefined') {
  document.addEventListener(
    'keydown',
    (event) => {
      if (!event.metaKey && !event.altKey && !event.ctrlKey) isKeyboardModality = true;
    },
    true,
  );
  document.addEventListener(
    'pointerdown',
    () => {
      isKeyboardModality = false;
    },
    true,
  );
}

/** True when focus should be drawn (keyboard focus on web; always on native). */
export function shouldShowFocusRing(): boolean {
  return Platform.OS !== 'web' || isKeyboardModality;
}
