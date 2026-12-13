import type { Firestore } from 'firebase-admin/firestore';

type ReservationResult =
  | { ok: true; pointsApplied: number; chargedAmount: number }
  | { ok: false; reason: string };

const whole = (value: unknown) => Math.max(0, Math.floor(Number(value) || 0));

/**
 * Atomically reserves a buyer's Gas Points before a Paystack request is made.
 * The user aggregate prevents two different orders from spending the same balance.
 */
export async function reserveGasPointsForCheckout(
  db: Firestore,
  args: {
    orderId: string;
    buyerId: string;
    requestedPoints: number;
    expectedNaira: number;
    reference: string;
    commissionPercent: number;
    expiresAt: Date;
  },
): Promise<ReservationResult> {
  const orderRef = db.collection('orders').doc(args.orderId);
  const userRef = db.collection('users').doc(args.buyerId);

  return db.runTransaction(async (tx) => {
    const [orderSnap, userSnap] = await Promise.all([tx.get(orderRef), tx.get(userRef)]);
    if (!orderSnap.exists) return { ok: false, reason: 'order_missing' };
    const order = orderSnap.data() || {};
    if ((order.buyerId || order.userId || order.buyerUid) !== args.buyerId) return { ok: false, reason: 'not_order_buyer' };
    if (order.paymentStatus === 'paid' || order.status === 'paid' ||
        order.status === 'cancelled' || order.escrowStatus === 'held' ||
        order.escrowStatus === 'released' || order.paymentMethod === 'cash') {
      return { ok: false, reason: 'order_not_payable' };
    }
    if (order.paymentStatus === 'pending' && order.paystackRef && order.pointsReservationStatus !== 'released') {\n      return { ok: false, reason: 'payment_attempt_active' };\n    }\n    if (order.pointsReservationStatus === 'reserved') {
      return { ok: false, reason: 'reservation_already_active' };
    }

    const balance = whole(userSnap.data()?.gasPoints);
    const alreadyReserved = whole(userSnap.data()?.gasPointsReserved);
    const available = Math.max(0, balance - alreadyReserved);
    const requested = whole(args.requestedPoints);
    const byShare = Math.floor(args.expectedNaira * 0.10);
    const byMinimumCharge = Math.max(0, Math.floor(args.expectedNaira - 100));
    const applied = Math.min(requested, available, byShare, byMinimumCharge);
    const charged = args.expectedNaira - applied;
    if (Math.round(charged * 100) < 10000) return { ok: false, reason: 'below_paystack_minimum' };

    if (applied > 0) {
      tx.set(userRef, { gasPointsReserved: effectiveReserved + applied }, { merge: true });
    }
    tx.update(orderRef, {
      paystackRef: args.reference,
      paymentStatus: 'pending',
      escrowStatus: 'pending',
      ogasCommissionPercent: args.commissionPercent,
      usedSplitPayment: false,
      pointsRedeemed: applied,
      pointsReserved: applied,
      pointsReservationStatus: applied > 0 ? 'reserved' : 'none',
      pointsDeducted: false,
      chargedAmount: charged,
      expiresAt: args.expiresAt,
      checkoutStartedAt: new Date(),
      updatedAt: new Date(),
    });
    return { ok: true, pointsApplied: applied, chargedAmount: charged };
  });
}

/** Release a reservation exactly once after a failed/expired checkout. */
export async function releaseGasPointsReservation(
  db: Firestore,
  orderId: string,
  expectedReference?: string,
  reason = 'checkout_released',
): Promise<boolean> {
  const orderRef = db.collection('orders').doc(orderId);
  return db.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) return false;
    const order = orderSnap.data() || {};
    if (expectedReference && order.paystackRef !== expectedReference) return false;
    if (order.paymentStatus === 'paid' || order.status === 'paid') return false;
    if (order.pointsReservationStatus !== 'reserved') return false;

    const buyerId = String(order.buyerId || '');
    const points = whole(order.pointsReserved ?? order.pointsRedeemed);
    const userRef = buyerId ? db.collection('users').doc(buyerId) : null;
    const userSnap = userRef ? await tx.get(userRef) : null;
    const reserved = whole(userSnap?.data()?.gasPointsReserved);
    if (userRef && points > 0) {
      tx.set(userRef, { gasPointsReserved: Math.max(0, reserved - points) }, { merge: true });
    }
    tx.update(orderRef, {
      pointsReservationStatus: 'released',
      pointsReserved: 0,
      pointsReservationReleasedAt: new Date(),
      pointsReservationReleaseReason: reason,
      updatedAt: new Date(),
    });
    return true;
  });
}

/**
 * Marks a verified payment paid and consumes the exact reservation in the same
 * Firestore transaction. It never partially deducts points.
 */
export async function settleVerifiedPayment(
  db: Firestore,
  args: {
    orderId: string;
    reference: string;
    paidKobo: number;
    expectedKobo: number;
    via: 'api' | 'webhook' | 'reconciliation';
    customerEmail?: string | null;
  },
): Promise<{ status: 'settled' | 'already_paid' | 'reference_mismatch' | 'amount_mismatch' | 'points_review' | 'missing_order' }> {
  const orderRef = db.collection('orders').doc(args.orderId);
  return db.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) return { status: 'missing_order' as const };
    const order = orderSnap.data() || {};
    if (order.paymentStatus === 'paid' || order.status === 'paid') {
      return { status: 'already_paid' as const };
    }
    if (!order.paystackRef || order.paystackRef !== args.reference) {
      return { status: 'reference_mismatch' as const };
    }
    if (!(args.expectedKobo > 0) || args.paidKobo !== args.expectedKobo) {
      return { status: 'amount_mismatch' as const };
    }

    const buyerId = String(order.buyerId || '');
    const reservedPoints = whole(order.pointsReserved ?? order.pointsRedeemed);
    const reservationStatus = order.pointsReservationStatus;
    const userRef = buyerId ? db.collection('users').doc(buyerId) : null;
    const userSnap = userRef ? await tx.get(userRef) : null;
    const balance = whole(userSnap?.data()?.gasPoints);
    const reservedAggregate = whole(userSnap?.data()?.gasPointsReserved);

    let pointsReview = false;
    if (reservedPoints > 0 && userRef) {
      if (reservationStatus === 'reserved') {
        if (balance < reservedPoints || reservedAggregate < reservedPoints) {
          pointsReview = true;
        } else {
          tx.set(userRef, {
            gasPoints: balance - reservedPoints,
            gasPointsReserved: reservedAggregate - reservedPoints,
          }, { merge: true });
        }
      } else if (reservationStatus === 'consumed' || order.pointsDeducted === true) {
        // A legacy/duplicate path already consumed this reservation.
      } else {
        // Legacy orders did not maintain an aggregate reservation. Deduct only
        // if the full promised amount is still available; never partially debit.
        if (balance < reservedPoints) pointsReview = true;
        else tx.set(userRef, { gasPoints: balance - reservedPoints }, { merge: true });
      }
    }

    if (reservedPoints > 0 && userRef && !pointsReview &&
        reservationStatus !== 'consumed' && order.pointsDeducted !== true) {
      tx.set(db.collection('pointsTransactions').doc('spend_' + args.orderId), {
        uid: buyerId,
        type: 'spend',
        points: reservedPoints,
        reason: 'order_discount',
        orderId: args.orderId,
        createdAt: new Date(),
      }, { merge: true });
    }

    tx.update(orderRef, {
      status: 'paid',
      paymentStatus: 'paid',
      escrowStatus: 'held',
      usedSplitPayment: false,
      paystackAmount: args.paidKobo,
      customerEmail: args.customerEmail || null,
      paidAt: order.paidAt || new Date(),
      verifiedAt: new Date(),
      verifiedViaApi: args.via === 'api' ? true : (order.verifiedViaApi || false),
      verifiedViaWebhook: args.via === 'webhook' ? true : (order.verifiedViaWebhook || false),
      verifiedViaReconciliation: args.via === 'reconciliation' ? true : (order.verifiedViaReconciliation || false),
      pointsDeducted: reservedPoints === 0 || (!pointsReview && !!userRef),
      pointsDeductedCount: pointsReview ? 0 : reservedPoints,
      pointsReservationStatus: pointsReview ? 'review' : (reservedPoints > 0 ? 'consumed' : 'none'),
      pointsSettlementStatus: pointsReview ? 'needs_review' : 'settled',
      updatedAt: new Date(),
    });
    return { status: pointsReview ? 'points_review' as const : 'settled' as const };
  });
}
