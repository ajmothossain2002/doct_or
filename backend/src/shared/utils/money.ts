/**
 * Decimal-safe monetary calculation utilities using exact integer scaling (half-up rounding).
 * Avoids IEEE-754 floating-point drift for NUMERIC(12,2), NUMERIC(12,3), and NUMERIC(7,4).
 */

export function parseScaledDecimal(value: string | number, scale: number): bigint {
  const str = String(value).trim();
  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    throw new Error(`Invalid decimal value: ${str}`);
  }
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [intPartRaw, fracPartRaw = ''] = unsigned.split('.');
  const intPart = intPartRaw || '0';
  const paddedFrac = fracPartRaw.padEnd(scale + 1, '0');
  const keptFrac = paddedFrac.slice(0, scale);
  const nextDigit = Number(paddedFrac[scale] ?? '0');

  let scaled = BigInt(intPart + keptFrac);
  if (nextDigit >= 5) {
    scaled += 1n;
  }
  return negative ? -scaled : scaled;
}

export function divideHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new Error('Denominator must be positive');
  }
  if (numerator === 0n) return 0n;
  const negative = numerator < 0n;
  const absNum = negative ? -numerator : numerator;
  const quotient = absNum / denominator;
  const remainder = absNum % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

export function formatMinorUnits(minorUnits: number | bigint, decimals = 2): string {
  const val = typeof minorUnits === 'bigint' ? minorUnits : BigInt(Math.round(minorUnits));
  const negative = val < 0n;
  const abs = negative ? -val : val;
  const divisor = 10n ** BigInt(decimals);
  const intPart = abs / divisor;
  const fracPart = abs % divisor;
  const sign = negative ? '-' : '';
  return decimals > 0
    ? `${sign}${intPart.toString()}.${fracPart.toString().padStart(decimals, '0')}`
    : `${sign}${intPart.toString()}`;
}

export function toMinorUnits(value: string | number): number {
  return Number(parseScaledDecimal(value, 2));
}

export function formatQuantity(value: string | number): string {
  const milli = parseScaledDecimal(value, 3);
  const intPart = milli / 1000n;
  const fracPart = milli % 1000n;
  if (fracPart === 0n) return intPart.toString();
  return `${intPart.toString()}.${fracPart.toString().padStart(3, '0').replace(/0+$/, '')}`;
}

export interface InvoiceLineInput {
  description: string;
  quantity: number | string;
  unitPrice: number | string;
  discountAmount?: number | string | null;
  taxRate?: number | string | null;
}

export interface ComputedInvoiceLine {
  description: string;
  quantityStr: string;
  quantityNum: number;
  unitPriceStr: string;
  lineSubtotalStr: string;
  discountAmountStr: string;
  taxRateStr: string | null;
  taxAmountStr: string;
  lineTotalStr: string;
  lineSubtotalPaise: bigint;
  lineDiscountPaise: bigint;
  lineTaxPaise: bigint;
  lineTotalPaise: bigint;
  sortOrder: number;
}

export interface ComputedInvoiceTotals {
  items: ComputedInvoiceLine[];
  subtotalPaise: bigint;
  discountPaise: bigint;
  taxPaise: bigint;
  totalPaise: bigint;
  subtotalStr: string;
  discountStr: string;
  taxStr: string;
  totalStr: string;
}

export function computeInvoiceTotals(input: {
  lineItems: InvoiceLineInput[];
  discountType?: 'FIXED' | 'PERCENT' | null;
  discountValue?: number | string | null;
  discountAmount?: number | string | null;
  taxRate?: number | string | null;
  taxAmount?: number | string | null;
}): ComputedInvoiceTotals {
  let subtotalPaise = 0n;
  let lineDiscountsPaise = 0n;
  let lineTaxesPaise = 0n;

  const items: ComputedInvoiceLine[] = input.lineItems.map((raw, idx) => {
    const qtyMillis = parseScaledDecimal(raw.quantity, 3);
    if (qtyMillis <= 0n) {
      throw new Error('Line item days must be greater than zero.');
    }
    const unitPaise = parseScaledDecimal(raw.unitPrice, 2);
    if (unitPaise < 0n) {
      throw new Error('Line item unit price cannot be negative.');
    }

    const lineSubtotalPaise = divideHalfUp(qtyMillis * unitPaise, 1000n);
    const lineDiscountPaise =
      raw.discountAmount !== undefined && raw.discountAmount !== null
        ? parseScaledDecimal(raw.discountAmount, 2)
        : 0n;

    if (lineDiscountPaise < 0n || lineDiscountPaise > lineSubtotalPaise) {
      throw new Error('Line item discount cannot exceed the line subtotal.');
    }

    const lineTaxablePaise = lineSubtotalPaise - lineDiscountPaise;
    let lineTaxPaise = 0n;
    let taxRateStr: string | null = null;
    if (raw.taxRate !== undefined && raw.taxRate !== null && Number(raw.taxRate) > 0) {
      const rateScaled = parseScaledDecimal(raw.taxRate, 4);
      if (rateScaled < 0n || rateScaled > 1_000_000n) {
        throw new Error('Line item tax rate must be between 0 and 100%.');
      }
      lineTaxPaise = divideHalfUp(lineTaxablePaise * rateScaled, 1_000_000n);
      taxRateStr = formatMinorUnits(rateScaled, 4);
    }

    const lineTotalPaise = lineTaxablePaise + lineTaxPaise;
    subtotalPaise += lineSubtotalPaise;
    lineDiscountsPaise += lineDiscountPaise;
    lineTaxesPaise += lineTaxPaise;

    return {
      description: raw.description.trim(),
      quantityStr: formatMinorUnits(qtyMillis, 3),
      quantityNum: Number(formatQuantity(raw.quantity)),
      unitPriceStr: formatMinorUnits(unitPaise, 2),
      lineSubtotalStr: formatMinorUnits(lineSubtotalPaise, 2),
      discountAmountStr: formatMinorUnits(lineDiscountPaise, 2),
      taxRateStr,
      taxAmountStr: formatMinorUnits(lineTaxPaise, 2),
      lineTotalStr: formatMinorUnits(lineTotalPaise, 2),
      lineSubtotalPaise,
      lineDiscountPaise,
      lineTaxPaise,
      lineTotalPaise,
      sortOrder: idx,
    };
  });

  const remainingForInvoiceDiscount = subtotalPaise - lineDiscountsPaise;
  let invoiceLevelDiscountPaise = 0n;

  if (input.discountType === 'PERCENT' && input.discountValue !== undefined && input.discountValue !== null) {
    const pctScaled = parseScaledDecimal(input.discountValue, 2); // 0..10000
    if (pctScaled < 0n || pctScaled > 10_000n) {
      throw new Error('Percentage discount must be between 0 and 100%.');
    }
    invoiceLevelDiscountPaise = divideHalfUp(remainingForInvoiceDiscount * pctScaled, 10_000n);
  } else if (input.discountType === 'FIXED' && input.discountValue !== undefined && input.discountValue !== null) {
    invoiceLevelDiscountPaise = parseScaledDecimal(input.discountValue, 2);
  } else if (input.discountAmount !== undefined && input.discountAmount !== null) {
    invoiceLevelDiscountPaise = parseScaledDecimal(input.discountAmount, 2);
  }

  const totalDiscountPaise = lineDiscountsPaise + invoiceLevelDiscountPaise;
  if (totalDiscountPaise < 0n || totalDiscountPaise > subtotalPaise) {
    throw new Error('Discount cannot exceed invoice subtotal.');
  }

  const taxableBasePaise = subtotalPaise - totalDiscountPaise;
  let invoiceLevelTaxPaise = 0n;

  if (lineTaxesPaise === 0n) {
    if (input.taxRate !== undefined && input.taxRate !== null && Number(input.taxRate) > 0) {
      const rateScaled = parseScaledDecimal(input.taxRate, 4);
      if (rateScaled < 0n || rateScaled > 1_000_000n) {
        throw new Error('Tax rate must be between 0 and 100%.');
      }
      invoiceLevelTaxPaise = divideHalfUp(taxableBasePaise * rateScaled, 1_000_000n);
    } else if (input.taxAmount !== undefined && input.taxAmount !== null) {
      invoiceLevelTaxPaise = parseScaledDecimal(input.taxAmount, 2);
      if (invoiceLevelTaxPaise < 0n) {
        throw new Error('Tax amount cannot be negative.');
      }
    }
  }

  const totalTaxPaise = lineTaxesPaise + invoiceLevelTaxPaise;
  const totalPaise = subtotalPaise - totalDiscountPaise + totalTaxPaise;

  return {
    items,
    subtotalPaise,
    discountPaise: totalDiscountPaise,
    taxPaise: totalTaxPaise,
    totalPaise,
    subtotalStr: formatMinorUnits(subtotalPaise, 2),
    discountStr: formatMinorUnits(totalDiscountPaise, 2),
    taxStr: formatMinorUnits(totalTaxPaise, 2),
    totalStr: formatMinorUnits(totalPaise, 2),
  };
}
