import { NextResponse } from "next/server";

// Live Bengaluru weather from Open-Meteo (free, no key). Cached for 10 minutes.
const URL_ =
  "https://api.open-meteo.com/v1/forecast?latitude=12.9716&longitude=77.5946" +
  "&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,cloud_cover" +
  "&hourly=temperature_2m,precipitation,precipitation_probability,weather_code,wind_gusts_10m" +
  "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max,sunrise,sunset" +
  "&timezone=Asia%2FKolkata&forecast_days=2";

let cache = { at: 0, data: null };

export async function GET() {
  if (cache.data && Date.now() - cache.at < 10 * 60 * 1000) return NextResponse.json(cache.data);
  try {
    const res = await fetch(URL_, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
    const j = await res.json();
    const today = j.daily.time[0];
    const data = {
      source: "open-meteo",
      fetchedAt: new Date().toISOString(),
      current: {
        time: j.current.time,
        temperature: j.current.temperature_2m,
        feelsLike: j.current.apparent_temperature,
        humidity: j.current.relative_humidity_2m,
        precipitation: j.current.precipitation,
        code: j.current.weather_code,
        wind: j.current.wind_speed_10m,
        gusts: j.current.wind_gusts_10m,
        cloud: j.current.cloud_cover,
      },
      hourly: j.hourly.time
        .map((t, i) => ({
          time: t,
          hour: Number(t.slice(11, 13)),
          day: t.slice(0, 10),
          temperature: j.hourly.temperature_2m[i],
          precipitation: j.hourly.precipitation[i],
          prob: j.hourly.precipitation_probability[i],
          code: j.hourly.weather_code[i],
          gusts: j.hourly.wind_gusts_10m[i],
        }))
        .filter((h) => h.day === today),
      daily: j.daily.time.map((t, i) => ({
        date: t,
        code: j.daily.weather_code[i],
        tempMax: j.daily.temperature_2m_max[i],
        tempMin: j.daily.temperature_2m_min[i],
        precipSum: j.daily.precipitation_sum[i],
        precipProbMax: j.daily.precipitation_probability_max[i],
        gustMax: j.daily.wind_gusts_10m_max[i],
        sunrise: j.daily.sunrise[i],
        sunset: j.daily.sunset[i],
      })),
    };
    cache = { at: Date.now(), data };
    return NextResponse.json(data);
  } catch (e) {
    // Offline fallback: typical December day in Bengaluru.
    const hourly = Array.from({ length: 24 }, (_, h) => ({
      hour: h, temperature: 17 + 9 * Math.sin(((h - 8) / 24) * Math.PI * 2 * 0.9 + 0.3), precipitation: 0, prob: 5, code: 1, gusts: 14,
    }));
    return NextResponse.json({
      source: "fallback", error: String(e.message || e),
      current: { temperature: hourly[new Date().getHours()].temperature, feelsLike: null, humidity: 62, precipitation: 0, code: 1, wind: 9, gusts: 14, cloud: 30 },
      hourly,
      daily: [{ tempMax: 27, tempMin: 16, precipSum: 0, precipProbMax: 5, gustMax: 18, code: 1 }],
    });
  }
}
