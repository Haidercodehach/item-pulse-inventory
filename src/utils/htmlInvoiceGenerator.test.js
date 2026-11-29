import { describe, expect, it } from "bun:test";
import {
  formatPaymentMethod,
  encodeSplitPayment,
  formatSaleType,
  generateInvoicePDF,
  invoiceAddressLines,
  invoiceDeviceLines,
} from "./htmlInvoiceGenerator";

const device = {
  inventory_items: {
    name: "iPhone 13 Pro",
    sku: "353312345678901",
    warranty: "12 months",
    storage: "256 GB",
    color: "Graphite",
    condition: "Usato 94%",
  },
};

describe("invoice device details", () => {
  it("includes every requested device field on the receipt", () => {
    expect(invoiceDeviceLines(device)).toEqual([
      "Device Name: iPhone 13 Pro",
      "IMEI Number: 353312345678901",
      "Warranty: 12 months",
      "Storage: 256 GB",
      "Details: Color: Graphite; Condition: Usato 94%",
      "Sale Type: Used",
    ]);
  });

  it("keeps all fields visible when an older item has missing details", () => {
    const lines = invoiceDeviceLines({ inventory_items: null });
    expect(lines).toHaveLength(6);
    expect(lines).toContain("Warranty: Not provided");
    expect(lines).toContain("Storage: Not provided");
    expect(lines).toContain("Details: Not provided");
    expect(lines).toContain("Sale Type: Other / Not set");
  });

  it("uses the same New and Used condition groups as inventory", () => {
    expect(formatSaleType("Nuovo")).toBe("New");
    expect(formatSaleType("apple refurbished")).toBe("Used");
    expect(formatSaleType("Usato 85%")).toBe("Used");
    expect(formatSaleType("")).toBe("Other / Not set");
  });

  it("labels card and cash payments clearly", () => {
    expect(formatPaymentMethod("card")).toBe("Card");
    expect(formatPaymentMethod("CASH")).toBe("Cash");
    expect(formatPaymentMethod(null)).toBe("Not provided");
    expect(formatPaymentMethod(encodeSplitPayment(120, 80))).toBe("Card €120.00 + Cash €80.00");
  });

  it("writes the device fields and payment method into the PDF", async () => {
    const doc = await generateInvoicePDF({
      sale: {
        invoice_number: "INV-TEST-1",
        created_at: "2026-11-18T12:00:00Z",
        subtotal: 520,
        discount_amount: 0,
        tax_amount: 0,
        total_amount: 520,
        payment_method: "card",
        sale_items: [{ ...device, quantity: 1, unit_price: 520, total_price: 520 }],
      },
      company: { name: "Test Shop" },
      settings: {},
    });
    const pdf = doc.output();
    for (const text of ["Device Name:", "IMEI Number:", "Warranty:", "Storage:", "Details:", "Sale Type:", "Payment Method:", "Card"]) {
      expect(pdf).toContain(text);
    }
  });

  it("prints split card and cash amounts on a separate line from the label", async () => {
    const doc = await generateInvoicePDF({
      sale: {
        invoice_number: "INV-SPLIT-1",
        created_at: "2026-11-29T12:00:00Z",
        subtotal: 950,
        discount_amount: 0,
        tax_amount: 0,
        total_amount: 950,
        payment_method: encodeSplitPayment(400, 550),
        sale_items: [{ ...device, quantity: 1, unit_price: 950, total_price: 950 }],
      },
      company: { name: "S&Z Mobiles" },
      settings: {},
    });
    const pdf = doc.output();
    const label = /([\d.]+) ([\d.]+) Td\n\(Payment Method:\) Tj/.exec(pdf);
    const amount = /([\d.]+) ([\d.]+) Td\n\(Card .*400\.00 \+ Cash .*550\.00\) Tj/.exec(pdf);
    expect(label).not.toBeNull();
    expect(amount).not.toBeNull();
    if (!label || !amount) throw new Error("Split payment text is missing");
    // PDF coordinates prove the amounts sit below the label, not on top of it.
    expect(Number(amount[2])).toBeLessThan(Number(label[2]) - 10);
  });

  it("splits several shop addresses and drops the one no longer used", () => {
    expect(
      invoiceAddressLines({
        address: "Via Vitruvio 47 20124 MILANO, Via vitruvio 40 20124 MILANO, Viale andrea doria 30 20124",
      })
    ).toEqual(["Via Vitruvio 47 20124 MILANO", "Via vitruvio 40 20124 MILANO"]);
    expect(invoiceAddressLines({ address: "" })).toEqual([]);
    expect(invoiceAddressLines({})).toEqual([]);
  });

  it("prints both shop addresses and only the seller signature", async () => {
    const doc = await generateInvoicePDF({
      sale: {
        invoice_number: "INV-TEST-2",
        created_at: "2026-11-18T12:00:00Z",
        subtotal: 520,
        discount_amount: 0,
        tax_amount: 0,
        total_amount: 520,
        payment_method: "cash",
        sale_items: [{ ...device, quantity: 1, unit_price: 520, total_price: 520 }],
      },
      company: {
        name: "S&Z Mobiles",
        address: "Via Vitruvio 47 20124 MILANO, Via vitruvio 40 20124 MILANO, Viale andrea doria 30 20124",
      },
      settings: {},
    });
    const pdf = doc.output();
    expect(pdf).toContain("Via Vitruvio 47 20124 MILANO");
    expect(pdf).toContain("Via vitruvio 40 20124 MILANO");
    expect(pdf).not.toContain("andrea doria");
    expect(pdf).toContain("Seller signature");
    expect(pdf).not.toContain("Customer signature");
  });
});
