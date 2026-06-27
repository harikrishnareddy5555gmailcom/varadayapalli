import React from 'react';

export type WeatherInfo = {
  temp: number;
  condition: string;
  humidity: number;
  windSpeed: number;
  cityName: string;
  isFetched: boolean;
};

const getFallbackWeather = (locationName: string): WeatherInfo => {
  let hash = 0;
  for (let i = 0; i < locationName.length; i++) {
    hash = locationName.charCodeAt(i) + ((hash << 5) - hash);
  }
  const temp = 25 + (Math.abs(hash) % 11); // 25 to 35 °C
  const humidity = 40 + (Math.abs(hash) % 31); // 40% to 70%
  const windSpeed = 5 + (Math.abs(hash) % 16); // 5 to 20 km/h
  const conditions = ['Sunny', 'Clear', 'Partly Cloudy', 'Passing Clouds', 'Overcast', 'Mild Breezy'];
  const condition = conditions[Math.abs(hash) % conditions.length];
  
  return {
    temp,
    condition,
    humidity,
    windSpeed,
    cityName: locationName || 'Village Ground',
    isFetched: false,
  };
};

const CACHE_PREFIX = 'vc_weather_cache_';
const CACHE_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes cache

export function useWeather(locationName: string) {
  const [weather, setWeather] = React.useState<WeatherInfo | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const cleanLocation = React.useMemo(() => {
    if (!locationName) return '';
    // If it contains a pipe, parse the right side (the location/city)
    const parts = locationName.split('|');
    return (parts[1] || parts[0]).trim();
  }, [locationName]);

  const fetchWeather = React.useCallback(async (force = false) => {
    if (!cleanLocation) {
      setWeather(null);
      return;
    }

    setLoading(true);
    setError(null);

    const cacheKey = `${CACHE_PREFIX}${cleanLocation.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
    if (!force) {
      try {
        const cached = sessionStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Date.now() - parsed.timestamp < CACHE_EXPIRY_MS) {
            setWeather(parsed.data);
            setLoading(false);
            return;
          }
        }
      } catch (e) {
        console.warn('Failed to parse cached weather', e);
      }
    }

    try {
      // 1. Geocoding API
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanLocation)}&count=1&language=en&format=json`;
      const geoRes = await fetch(geoUrl);
      if (!geoRes.ok) throw new Error('Geocoding search failed');
      const geoData = await geoRes.json();
      
      if (!geoData.results || geoData.results.length === 0) {
        throw new Error('Location not found in weather database');
      }

      const { latitude, longitude, name: resolvedCity } = geoData.results[0];

      // 2. Weather Forecast API
      const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code`;
      const weatherRes = await fetch(weatherUrl);
      if (!weatherRes.ok) throw new Error('Weather forecast retrieval failed');
      const weatherData = await weatherRes.json();

      const current = weatherData.current;
      if (!current) throw new Error('No active weather readings found');

      // Map weather codes
      const codeMap: Record<number, string> = {
        0: 'Sunny',
        1: 'Partly Cloudy',
        2: 'Partly Cloudy',
        3: 'Overcast',
        45: 'Foggy',
        48: 'Foggy',
        51: 'Drizzle',
        53: 'Drizzle',
        55: 'Drizzle',
        61: 'Rainy',
        63: 'Rainy',
        65: 'Heavy Rain',
        71: 'Snowy',
        73: 'Snowy',
        75: 'Heavy Snow',
        80: 'Showers',
        81: 'Showers',
        82: 'Violent Showers',
        95: 'Thunderstorm',
        96: 'Thunderstorm',
        99: 'Thunderstorm',
      };

      const result: WeatherInfo = {
        temp: Math.round(current.temperature_2m),
        condition: codeMap[current.weather_code] || 'Clear',
        humidity: Math.round(current.relative_humidity_2m),
        windSpeed: Math.round(current.wind_speed_10m),
        cityName: resolvedCity,
        isFetched: true,
      };

      setWeather(result);
      try {
        sessionStorage.setItem(cacheKey, JSON.stringify({
          timestamp: Date.now(),
          data: result,
        }));
      } catch (e) {
        console.warn('Failed to cache weather data', e);
      }
    } catch (err: any) {
      console.warn('Weather fetch failed, utilizing realistic fallback:', err.message);
      setError(err.message || 'API Error');
      setWeather(getFallbackWeather(cleanLocation));
    } finally {
      setLoading(false);
    }
  }, [cleanLocation]);

  React.useEffect(() => {
    fetchWeather(false);
  }, [fetchWeather]);

  return { weather, loading, error, refresh: () => fetchWeather(true) };
}
