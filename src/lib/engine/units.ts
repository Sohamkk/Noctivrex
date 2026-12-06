export const kgToLb = (kg: number) => kg * 2.2046226218;
export const lbToKg = (lb: number) => lb / 2.2046226218;
export const cmToIn = (cm: number) => cm / 2.54;
export const inToCm = (i: number) => i * 2.54;
export const kmToMi = (km: number) => km / 1.609344;
export const paceMinPerKm = (seconds: number, meters: number) => (meters > 0 ? seconds / 60 / (meters / 1000) : 0);
export const paceMinPerMi = (seconds: number, meters: number) => paceMinPerKm(seconds, meters) * 1.609344;
