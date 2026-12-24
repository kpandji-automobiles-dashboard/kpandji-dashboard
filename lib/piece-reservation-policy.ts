export type ReservationInput = {
  orderId: string;
  requirements: { pieceReferenceId: string; quantity: number }[];
  stocks: { pieceReferenceId: string; quantity: number }[];
  activeReservations: {
    orderId: string;
    pieceReferenceId: string;
    quantity: number;
  }[];
};

export type ReservationDecision =
  | {
      ok: true;
      changes: {
        pieceReferenceId: string;
        quantity: number;
        alreadyReserved: boolean;
      }[];
    }
  | {
      ok: false;
      reason: "INVALID_DATA" | "MISSING_LIST" | "INSUFFICIENT_STOCK";
      shortages: {
        pieceReferenceId: string;
        required: number;
        available: number;
      }[];
    };

const validId = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const validQuantity = (value: unknown, allowZero = false): value is number =>
  typeof value === "number" &&
  Number.isSafeInteger(value) &&
  (allowZero ? value >= 0 : value > 0);

/** Les stocks fournis doivent déjà être filtrés sur les pièces RANGE et liées à une référence. */
export function planPieceReservations(input: unknown): ReservationDecision {
  const invalid: ReservationDecision = {
    ok: false,
    reason: "INVALID_DATA",
    shortages: [],
  };
  if (!input || typeof input !== "object") return invalid;
  const data = input as Partial<ReservationInput>;
  if (
    !validId(data.orderId) ||
    !Array.isArray(data.stocks) ||
    !Array.isArray(data.activeReservations)
  )
    return invalid;
  if (!Array.isArray(data.requirements) || data.requirements.length === 0) {
    return { ok: false, reason: "MISSING_LIST", shortages: [] };
  }

  const requirements = new Map<string, number>();
  const stocks = new Map<string, number>();
  const active = new Map<string, { own: number; others: number }>();
  for (const row of data.requirements) {
    if (
      !row ||
      !validId(row.pieceReferenceId) ||
      !validQuantity(row.quantity) ||
      requirements.has(row.pieceReferenceId)
    )
      return invalid;
    requirements.set(row.pieceReferenceId, row.quantity);
  }
  for (const row of data.stocks) {
    if (
      !row ||
      !validId(row.pieceReferenceId) ||
      !validQuantity(row.quantity, true)
    )
      return invalid;
    const total = (stocks.get(row.pieceReferenceId) ?? 0) + row.quantity;
    if (!Number.isSafeInteger(total)) return invalid;
    stocks.set(row.pieceReferenceId, total);
  }
  for (const row of data.activeReservations) {
    if (
      !row ||
      !validId(row.orderId) ||
      !validId(row.pieceReferenceId) ||
      !validQuantity(row.quantity)
    )
      return invalid;
    const counts = active.get(row.pieceReferenceId) ?? { own: 0, others: 0 };
    const key = row.orderId === data.orderId ? "own" : "others";
    counts[key] += row.quantity;
    if (!Number.isSafeInteger(counts[key])) return invalid;
    active.set(row.pieceReferenceId, counts);
  }

  const shortages: {
    pieceReferenceId: string;
    required: number;
    available: number;
  }[] = [];
  const changes: {
    pieceReferenceId: string;
    quantity: number;
    alreadyReserved: boolean;
  }[] = [];
  for (const [pieceReferenceId, required] of requirements) {
    const { own, others } = active.get(pieceReferenceId) ?? {
      own: 0,
      others: 0,
    };
    const physical = stocks.get(pieceReferenceId) ?? 0;
    const available = Math.max(0, physical - others);
    if (own > required) return invalid;
    if (available < required || own + others > physical) {
      shortages.push({ pieceReferenceId, required, available });
    } else {
      changes.push({
        pieceReferenceId,
        quantity: required,
        alreadyReserved: own === required,
      });
    }
  }
  return shortages.length
    ? { ok: false, reason: "INSUFFICIENT_STOCK", shortages }
    : { ok: true, changes };
}
