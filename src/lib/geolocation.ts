import { Capacitor } from '@capacitor/core';
import { requestLocationPermission } from '@/lib/mobilePermissions';

export interface AppGeolocationResult {
  latitude: number;
  longitude: number;
  accuracy: number | null;
}

const DEFAULT_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 20000,
  maximumAge: 30000,
};

const toMessage = (error: GeolocationPositionError | Error | unknown) => {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Location works only on HTTPS or inside the mobile app.';
  }

  if (error && typeof error === 'object' && 'code' in error) {
    const geoError = error as GeolocationPositionError;
    if (geoError.code === geoError.PERMISSION_DENIED) {
      return 'Location permission denied. Please allow location access in your browser or app settings.';
    }
    if (geoError.code === geoError.POSITION_UNAVAILABLE) {
      return 'Location is unavailable right now. Try turning on GPS or moving to an open area.';
    }
    if (geoError.code === geoError.TIMEOUT) {
      return 'Location request timed out. Please try again.';
    }
  }

  return 'Could not get your location.';
};

export const getLocationErrorMessage = (error: GeolocationPositionError | Error | unknown) => {
  return toMessage(error);
};

export const getCurrentLocation = async (
  options?: PositionOptions,
): Promise<AppGeolocationResult> => {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('Geolocation is not supported on this device.');
  }

  if (Capacitor.isNativePlatform()) {
    const permission = await requestLocationPermission({ force: true, quiet: true, timeout: options?.timeout });
    if (!permission.granted && permission.state === 'denied') {
      throw new Error('Location permission denied. Please allow location access when prompted.');
    }
  }

  return await new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: typeof position.coords.accuracy === 'number' ? position.coords.accuracy : null,
        });
      },
      (error) => reject(error),
      { ...DEFAULT_OPTIONS, ...options },
    );
  });
};
