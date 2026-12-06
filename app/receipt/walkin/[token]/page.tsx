'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  CheckCircle,
  Printer,
  Share2,
  Receipt,
  CalendarDays,
  Fuel,
  Store,
  ArrowLeft,
} from 'lucide-react';

type ReceiptData = {
  receiptNumber: string;
  sellerName: string;
  kgDelivered: number;
  pricePerKg: number;
  totalAmount: number;
  deliveryType: string;
  paymentMethod: string;
  cashCollected: boolean;
  createdAt: string | null;
};

const money = (amount: number) =>
  `₦${amount.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function WalkInReceiptPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;

  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();

    async function loadReceipt() {
      try {
        const response = await fetch(
          `/api/public-receipt/${encodeURIComponent(token)}`,
          {
            cache: 'no-store',
            signal: controller.signal,
          }
        );

        const data = await response.json().catch(() => ({}));

        if (!response.ok || !data.success || !data.receipt) {
          setNotFound(true);
          return;
        }

        setReceipt(data.receipt);
      } catch (error) {
        if (!controller.signal.aborted) {
          setNotFound(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadReceipt();

    return () => controller.abort();
  }, [token]);

  const formattedDate = receipt?.createdAt
    ? new Date(receipt.createdAt).toLocaleString('en-NG', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Date unavailable';

  const shareReceipt = () => {
    if (!receipt) return;

    const text = [
      'OGas Walk-in Receipt',
      `Receipt: ${receipt.receiptNumber}`,
      `Seller: ${receipt.sellerName}`,
      `Date: ${formattedDate}`,
      `Gas delivered: ${receipt.kgDelivered} kg`,
      `Price per kg: ${money(receipt.pricePerKg)}`,
      `Total received: ${money(receipt.totalAmount)}`,
      `Payment: ${receipt.paymentMethod}`,
      'Delivery: Pickup',
      'Thank you for choosing OGas.',
      'https://ogaslpgmarketplace.com',
      window.location.href,
    ].join('\n');

    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-[#f4f7fa] flex items-center justify-center">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#12a5b0]/20 border-t-[#12a5b0]" />
          <p className="mt-4 text-sm text-slate-500">Loading receipt...</p>
        </div>
      </main>
    );
  }

  if (notFound || !receipt) {
    return (
      <main className="min-h-screen bg-[#f4f7fa] flex items-center justify-center px-5">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-sm">
          <Receipt className="mx-auto h-12 w-12 text-slate-300" />
          <h1 className="mt-4 text-xl font-bold text-[#16305e]">
            Receipt unavailable
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            This receipt link may be invalid or no longer available. Please
            contact the seller who issued it.
          </p>
          <a
            href="https://ogaslpgmarketplace.com"
            className="mt-6 inline-flex rounded-xl bg-[#16305e] px-5 py-3 text-sm font-semibold text-white"
          >
            Visit OGas
          </a>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f4f7fa] px-4 py-8 text-[#16305e] print:bg-white print:p-0">
      <div className="mx-auto max-w-lg">
        <div className="mb-5 flex items-center justify-between print:hidden">
          <a
            href="https://ogaslpgmarketplace.com"
            className="flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-[#16305e]"
          >
            <ArrowLeft className="h-4 w-4" />
            OGas Marketplace
          </a>
          <div className="flex gap-2">
            <button
              onClick={shareReceipt}
              className="inline-flex items-center gap-2 rounded-xl bg-[#128c52] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0e7544]"
            >
              <Share2 className="h-4 w-4" />
              Share
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#16305e] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#102448]"
            >
              <Printer className="h-4 w-4" />
              Print
            </button>
          </div>
        </div>

        <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm print:rounded-none print:border-0 print:shadow-none">
          <div className="bg-[#16305e] px-6 py-8 text-center text-white">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#12a5b0] text-2xl font-black">
              O
            </div>
            <h1 className="mt-3 text-2xl font-black tracking-tight">OGas</h1>
            <p className="mt-1 text-sm text-blue-100">
              LPG Marketplace · Walk-in Receipt
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold">
              <CheckCircle className="h-4 w-4 text-emerald-300" />
              Payment received
            </div>
          </div>

          <div className="p-6 sm:p-8">
            <div className="text-center">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-400">
                Receipt number
              </p>
              <p className="mt-1 font-mono text-xl font-bold tracking-wider">
                #{receipt.receiptNumber}
              </p>
            </div>

            <div className="my-6 border-t border-dashed border-slate-200" />

            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <Store className="mt-0.5 h-5 w-5 text-[#12a5b0]" />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Sold by
                  </p>
                  <p className="mt-1 font-bold">{receipt.sellerName}</p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <CalendarDays className="mt-0.5 h-5 w-5 text-[#12a5b0]" />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Date and time
                  </p>
                  <p className="mt-1 text-sm font-medium">{formattedDate}</p>
                </div>
              </div>
            </div>

            <div className="my-6 border-t border-slate-100" />

            <div className="mb-3 flex items-center gap-2">
              <Fuel className="h-5 w-5 text-[#12a5b0]" />
              <h2 className="font-bold">Gas refill details</h2>
            </div>

            <div className="rounded-2xl bg-[#f4f7fa] p-4">
              <div className="flex justify-between py-2 text-sm">
                <span className="text-slate-500">Gas delivered</span>
                <span className="font-bold">{receipt.kgDelivered} kg</span>
              </div>
              <div className="flex justify-between py-2 text-sm">
                <span className="text-slate-500">Price per kg</span>
                <span className="font-semibold">{money(receipt.pricePerKg)}</span>
              </div>
              <div className="mt-2 border-t border-slate-200 pt-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-bold">Amount received</span>
                  <span className="text-xl font-black text-[#12a5b0]">
                    {money(receipt.totalAmount)}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-5 space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Payment method</span>
                <span className="font-semibold">{receipt.paymentMethod}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Fulfilment</span>
                <span className="font-semibold">Pickup</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment status</span>
                <span className="font-semibold text-emerald-700">
                  Confirmed
                </span>
              </div>
            </div>

            <div className="my-6 border-t border-dashed border-slate-200" />

            <div className="text-center">
              <p className="font-bold">Thank you for choosing OGas.</p>
              <p className="mt-1 text-xs text-slate-500">
                Your LPG refill transaction has been recorded.
              </p>
              <a
                href="https://ogaslpgmarketplace.com"
                className="mt-4 inline-block text-sm font-semibold text-[#12a5b0]"
              >
                ogaslpgmarketplace.com
              </a>
            </div>
          </div>
        </article>

        <p className="mt-4 text-center text-xs text-slate-400 print:hidden">
          Keep this receipt for your records.
        </p>
      </div>
    </main>
  );
}
