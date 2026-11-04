// Use the platform's decimal conversions on both sides of the app.
export const wasmImports = {
  host: {
    formatNumber: (number) => String(Number(number.toPrecision(12))),
    readNumber: Number,
  },
};
