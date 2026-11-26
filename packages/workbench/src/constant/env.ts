export const APP_VERSION = __APP_VERSION__ || "dev";

export const DOCS_URL = import.meta.env.VITE_DOC_URL || "https://docs.canvas.best";

export const NEW_API_URL = (import.meta.env.VITE_NEW_API_URL || "https://newapi.20250230.xyz").replace(/\/+$/, "");
export const NEW_API_QUOTA_PER_UNIT = Number(import.meta.env.VITE_NEW_API_QUOTA_PER_UNIT) || 500000;
export const NEW_API_USD_EXCHANGE_RATE = Number(import.meta.env.VITE_NEW_API_USD_EXCHANGE_RATE) || 1;
export const NEW_API_CURRENCY_SYMBOL = import.meta.env.VITE_NEW_API_CURRENCY_SYMBOL || "¥";
