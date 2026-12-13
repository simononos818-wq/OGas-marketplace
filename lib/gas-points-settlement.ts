import type { Firestore } from 'firebase-admin/firestore';

type ReservationResult =
  | { ok: true; pointsApplied: number; chargedAmount: number }
  | { ok: false; reason: string };

const whole = (value: unknown) => Math.max(0, Math.floor(Number(value) || 0));

/** Atomically reserves points before a Paystack request is sent. */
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
  const legacyPendingQuery = db.collection('orders')
    .where('buyerId', '==', args.buyerId)
    .where('paymentStatus', '==', 'pending');

  return db.runTransaction(async (tx) => {
    const [orderSnap, userSnap, pendingSnap] = await Promise.all([
      tx.get(orderRef),
      tx.get(userRef),
      tx.get(legacyPendingQuery),
    ]);
    if (!orderSnap.exists) return { ok: false, reason: 'order_missing' };
    const order = orderSnap.data() || {};
    if ((order.buyerId || order.userId || order.buyerUid) !== args.buyerId) {
      return { ok: false, reason: 'not_order_buyer' };
    }
    if (order.paymentStatus === 'paid' || order.status === 'paid' ||
        order.status === 'cancelled' || order.escrowStatus === 'held' ||
        order.escrowStatus === 'released' || order.paymentMethod === 'cash') {
      return { ok: false, reason: 'order_not_payable' };
    }
    if (order.paymentStatus === 'pending' && order.paystackRef &&
        order.pointsReservationStatus !== 'released') {
      return { ok: false, reason: 'payment_attempt_active' };
    }
    if (order.pointsReservationStatus === 'reserved') {
      return { ok: false, reason: 'reservation_already_active' };
    }

    const balance = whole(userSnap.data()?.gasPoints);
    const aggregateReserved = whole(userSnap.data()?.gasPointsReserved);
    let legacyHeld = 0;
    pendingSnap.forEach((doc) => {
      if (doc.id === args.orderId) return;
      const pending = doc.data();
      if (pending.pointsReservationStatus === 'reserved' ||
          pending.pointsReservationStatus === 'released' ||
          pending.pointsDeducted === true) return;
      const legacyPoints = whole(pending.pointsRedeemed);
      if (legacyPoints > 0) {
        legacyHeld += legacyPoints;
        tx.update(doc.ref, {
          pointsReserved: legacyPoints,
          pointsReservationStatus: 'reserved',
          legacyPointsReservationMigratedAt: new Date(),
        });
      }
    });
    const effectiveReserved = aggregateReserved + legacyHeld;
    const available = Math.max(0, balance - effectiveReserved);
    const requested = whole(args.requestedPoints);
    const byShare = Math.floor(args.expectedNaira * 0.10);
    const byMinimumCharge = Math.max(0, Math.floor(args.expectedNaira - 100));
    const applied = Math.min(requested, available, byShare, byMinimumCharge);
    const charged = args.expectedNaira - applied;
    if (Math.round(charged * 100) < 10000) {
      return { ok: false, reason: 'below_paystack_minimum' };
    }

    if (applied > 0 || legacyHeld > 0) {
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

/** Release a reservation exactly once after Paystack confirms failure/abandonment. */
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
    if (order.pointsReservationStatus !== 'reserved' && order.pointsReservationStatus !== 'none') return false;

    const buyerId = String(order.buyerId || order.userId || order.buyerUid || '');
    const points = whole(order.pointsReserved ?? order.pointsRedeemed);
    const userRef = buyerId ? db.collection('users').doc(buyerId) : null;
    const userSnap = userRef ? await tx.get(userRef) : null;
    const reserved = whole(userSnap?.data()?.gasPointsReserved);
    if (order.pointsReservationStatus === 'reserved' && userRef && points > 0) {
      tx.set(userRef, { gasPointsReserved: Math.max(0, reserved - points) }, { merge: true });
    }
    tx.update(orderRef, {
      paymentStatus: 'failed',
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
 * Atomically records a verified payment and consumes the exact points
 * reservation. If the full redemption cannot be honoured, the payment remains
 * paid but the points are flagged for review; a partial debit is never made.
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
    if (!order.paystackRef || order.paystackRef !== args.reference) {
      return { status: 'reference_mismatch' as const };
    }
    if (!(args.expectedKobo > 0) || args.paidKobo !== args.expectedKobo) {
      return { status: 'amount_mismatch' as const };
    }

    const wasPaid = order.paymentStatus === 'paid' || order.status === 'paid';
    const points = whole(order.pointsReserved ?? order.pointsRedeemed);
    const buyerId = String(order.buyerId || order.userId || order.buyerUid || '');
    const userRef = buyerId ? db.collection('users').doc(buyerId) : null;
    const userSnap = userRef ? await tx.get(userRef) : null;
    const balance = whole(userSnap?.data()?.gasPoints);
    const reservedAggregate = whole(userSnap?.data()?.gasPointsReserved);
    const reservationState = order.pointsReservationStatus;

    if (wasPaid && points === 0) return { status: 'already_paid' as const };
    if (wasPaid && order.pointsDeducted === true &&
        whole(order.pointsDeductedCount) === points) {
      return { status: 'already_paid' as const };
    }

    let pointsReview = points > 0 && !userRef;
    let needsDebit = points > 0 && !!userRef && order.pointsDeducted !== true;
    if (points > 0 && order.pointsDeducted === true &&
        whole(order.pointsDeductedCount) !== points) {
      // A historical partial debit cannot safely be guessed or repeated.
      pointsReview = true;
      needsDebit = false;
    } else if (points > 0 && reservationState === 'consumed') {
      needsDebit = false;
      pointsReview = true;
    } else if (points > 0 && reservationState === 'review') {
      needsDebit = false;
      pointsReview = true;
    } else if (points > 0 && reservationState === 'reserved') {
      if (balance < points || reservedAggregate < points) pointsReview = true;
    } else if (points > 0 && needsDebit && balance < points) {
      pointsReview = true;
    }

    if (needsDebit && !pointsReview && userRef) {
      if (reservationState === 'reserved') {
        tx.set(userRef, {
          gasPoints: balance - points,
          gasPointsReserved: reservedAggregate - points,
        }, { merge: true });
      } else {
        // Legacy order: debit only if the full promised amount remains available.
        tx.set(userRef, { gasPoints: balance - points }, { merge: true });
      }
      tx.set(db.collection('pointsTransactions').doc('spend_' + args.orderId), {
        uid: buyerId,
        type: 'spend',
        points,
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
      pointsDeducted: points === 0 || (!pointsReview && !!userRef),
      pointsDeductedCount: pointsReview ? 0 : points,
      pointsReservationStatus: pointsReview ? 'review' : (points > 0 ? 'consumed' : 'none'),
      pointsSettlementStatus: pointsReview ? 'needs_review' : 'settled',
      updatedAt: new Date(),
    });
    return { status: pointsReview ? 'points_review' as const : 'settled' as const };
  });
}
