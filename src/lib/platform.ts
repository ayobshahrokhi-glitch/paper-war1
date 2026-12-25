export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    Capacitor?: {isNativePlatform?: () => boolean; getPlatform?: () => string};
  };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  if (win.Capacitor?.getPlatform?.() === 'android') return true;
  return import.meta.env.VITE_TARGET_PLATFORM === 'android';
}
