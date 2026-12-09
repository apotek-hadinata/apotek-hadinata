export const TRANSFER_BANK_OPTIONS = [
  { code: "BRI", label: "Bank BRI", desc: "BRI Virtual Account (BRIVA)", simChannel: "VA_BRI" },
  { code: "BNI", label: "Bank BNI", desc: "BNI Virtual Account", simChannel: "VA_BNI" },
  { code: "BCA", label: "Bank BCA", desc: "BCA Virtual Account", simChannel: "VA_BCA" },
  { code: "MANDIRI", label: "Bank Mandiri", desc: "Mandiri Bill Payment", simChannel: "VA_MANDIRI" },
  { code: "PERMATA", label: "Bank Permata", desc: "Permata Virtual Account", simChannel: "VA_PERMATA" },
];

export const formatTransferBankLabel = (bankCode) => {
  const code = String(bankCode || "").toUpperCase();
  if (code === "BRI") return "Transfer Bank (BRI VA)";
  if (code === "BNI") return "Transfer Bank (BNI VA)";
  if (code === "BCA") return "Transfer Bank (BCA VA)";
  if (code === "MANDIRI") return "Transfer Bank (Mandiri)";
  if (code === "PERMATA") return "Transfer Bank (Permata VA)";
  return "Transfer Bank";
};

export const getPaymentMethodInfo = (payment) => {
  if (!payment) {
    return { isCod: false, isQris: false, simChannel: "VA_BRI", label: "Transfer Bank" };
  }

  if (payment.payment_method === "COD" || payment.transaction_reference?.startsWith("COD-")) {
    return { isCod: true, isQris: false, simChannel: null, label: "COD (Bayar di Tempat)" };
  }

  let parsed = null;
  if (payment.raw_response) {
    try {
      parsed = JSON.parse(payment.raw_response);
    } catch {
      parsed = null;
    }
  }

  if (parsed) {
    if (parsed.method === "COD") {
      return { isCod: true, isQris: false, simChannel: null, label: "COD (Bayar di Tempat)" };
    }

    const simChannel = String(parsed.selected_channel || "").toUpperCase();
    if (simChannel === "VA_BRI") return { isCod: false, isQris: false, simChannel: "VA_BRI", label: "Transfer Bank (BRI VA)" };
    if (simChannel === "VA_BNI") return { isCod: false, isQris: false, simChannel: "VA_BNI", label: "Transfer Bank (BNI VA)" };
    if (simChannel === "VA_BCA") return { isCod: false, isQris: false, simChannel: "VA_BCA", label: "Transfer Bank (BCA VA)" };
    if (simChannel === "VA_MANDIRI") return { isCod: false, isQris: false, simChannel: "VA_MANDIRI", label: "Transfer Bank (Mandiri)" };
    if (simChannel === "VA_PERMATA") return { isCod: false, isQris: false, simChannel: "VA_PERMATA", label: "Transfer Bank (Permata VA)" };
    if (simChannel === "GOPAY") return { isCod: false, isQris: true, simChannel: "GOPAY", label: "QRIS / GoPay" };
    if (simChannel === "QRIS") return { isCod: false, isQris: true, simChannel: "QRIS", label: "QRIS" };

    const payType = String(parsed.payment_type || "").toLowerCase();
    if (payType === "bank_transfer") {
      const bank = parsed.va_numbers?.[0]?.bank;
      if (bank) {
        const b = String(bank).toUpperCase();
        return { isCod: false, isQris: false, simChannel: `VA_${b}`, label: `Transfer Bank (${b} VA)` };
      }
      if (parsed.permata_va_number) {
        return { isCod: false, isQris: false, simChannel: "VA_PERMATA", label: "Transfer Bank (Permata VA)" };
      }
      return { isCod: false, isQris: false, simChannel: "VA_BRI", label: "Transfer Bank" };
    }
    if (payType === "echannel") {
      return { isCod: false, isQris: false, simChannel: "VA_MANDIRI", label: "Transfer Bank (Mandiri)" };
    }
    if (payType === "permata") {
      return { isCod: false, isQris: false, simChannel: "VA_PERMATA", label: "Transfer Bank (Permata VA)" };
    }
    if (payType === "qris") {
      return { isCod: false, isQris: true, simChannel: "QRIS", label: "QRIS" };
    }
    if (payType === "gopay") {
      return { isCod: false, isQris: true, simChannel: "GOPAY", label: "QRIS / GoPay" };
    }
    if (payType === "shopeepay") {
      return { isCod: false, isQris: true, simChannel: "QRIS", label: "QRIS / ShopeePay" };
    }

    if (parsed.bank) {
      const code = String(parsed.bank).toUpperCase();
      return {
        isCod: false,
        isQris: false,
        simChannel: `VA_${code}`,
        label: formatTransferBankLabel(code),
      };
    }
    if (parsed.method === "QRIS") {
      return { isCod: false, isQris: true, simChannel: "QRIS", label: "QRIS" };
    }
  }

  if (payment.payment_method === "QRIS") {
    return { isCod: false, isQris: true, simChannel: "QRIS", label: "QRIS" };
  }

  return { isCod: false, isQris: false, simChannel: "VA_BRI", label: "Transfer Bank" };
};
