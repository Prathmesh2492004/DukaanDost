import api from "./api";

// looks like something a barcode scanner produced (not a typed product name)
export const looksLikeBarcode = (text) => /^[0-9A-Za-z-]{6,20}$/.test(text) && /\d{6,}/.test(text);

// { found: true, product } or { found: false, code, suggestion }
export const scanCode = async (code) => (await api.get(`/products/barcode/${encodeURIComponent(code.trim())}`)).data;
